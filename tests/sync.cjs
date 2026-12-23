// Ejecutar con node tests/sync.cjs
const fs=require("node:fs")
const path=require("node:path")
const assert=require("node:assert/strict")
const source=["calculos.js","sync.js"].map(file=>fs.readFileSync(path.join(__dirname,"../js",file),"utf8")).join("\n")
const {mergeHistory,reconcileHistory,aggregate,rowsByDate,validSession,liveCost,changePower,reviseStart}=new Function(source+"\nreturn {mergeHistory,reconcileHistory,aggregate,rowsByDate,validSession,liveCost,changePower,reviseStart}")()

// Datos sintéticos.
const defaults={capacity:60,loss:0,price:null,tax:0,vat:0,peak:0,valley:0,peakRate:0,valleyRate:0,surplus:0}
const row=n=>({id:"test"+n,date:"2020-05-0"+n+"T00:00",km:n*10,start:10,end:60,place:"Fuera",
  measured:30,energy:30,provider:"test",minutes:60,cents:1500,rate:0.5,config:defaults})
const data=(...rows)=>({version:1,config:defaults,rows})
const a=row(1),b=row(2),c=row(3)
const changed={...a,end:70}
const fromCloud={...data(a),config:{...defaults,price:0.5}}
const merge=(base,x,y)=>mergeHistory(base,x,y,defaults)
assert.deepEqual(merge(null,data(),fromCloud),fromCloud)
assert.deepEqual(merge(null,data(a,b),data(a,c)),data(a,c,b))
assert.deepEqual(merge(null,data({...a,id:"alt"}),data(a)),data(a))
assert.deepEqual(merge(data(a),data(),data(a,b)),data(b))
assert.deepEqual(merge(data(a),data(a,b),data(changed)),data(changed,b))
assert.deepEqual(merge(data(a),data(a),data()),data())
assert.throws(()=>merge(data(a),data(changed),data()),/pendientes/)
assert.throws(()=>merge(data(a),data(changed),data({...a,end:65})),/pendientes/)
assert.deepEqual(mergeHistory(data(a),data(changed),data(),defaults,()=>"local"),data(changed))
assert.throws(()=>merge(null,data(a),data({...b,km:1})),/kilometraje/)
assert.throws(()=>merge(null,data(),{version:0}),/válido/)
const bill={month:"2020-05",total:30,config:fromCloud.config}
assert.deepEqual(merge(null,{...data(),bills:[bill]},{...data(),bills:[bill]}).bills,[bill])
const ongoing={...b,pending:true,end:null,rate:null,measured:null,cents:null,energy:null,minutes:null}
assert.equal(validSession(ongoing),true)
assert.equal(validSession({...ongoing,place:"Casa"}),true)
assert.equal(validSession({...ongoing,end:50}),false)
assert.equal(validSession({...ongoing,pending:false}),false)
assert.equal(validSession({...b,end:null,start:null}),true)
assert.deepEqual(aggregate(rowsByDate([a,ongoing])),{cents:1500,energy:30,distance:10})
// El contador no escribe importes provisionales en el historial.
const startTime=Date.parse(ongoing.date)
const home={...ongoing,place:"Casa",rate:.2,meter:{kw:3.6,kwh:null,at:null,origin:startTime}}
const hour=3600000
const approx=(n,expected)=>assert.equal(Math.abs(n-expected)<1e-8,true)
const live=liveCost(home,defaults,startTime+hour)
approx(live.cost,.72)
approx(live.kwh,3.6)
assert.equal(live.elapsed,3600)
assert.equal(liveCost(ongoing,defaults,startTime+hour).cost,null)
assert.equal(liveCost(home,defaults,startTime-hour).cost,0)
assert.equal(liveCost(home,defaults,startTime+24*hour).limited,true)
approx(liveCost({...home,config:{...defaults,loss:10}},defaults,startTime+hour).cost,.72)
const slow={...home,meter:changePower(home,2,null,startTime+hour)}
approx(liveCost(slow,defaults,startTime+2*hour).kwh,5.6)
const paused={...slow,meter:changePower(slow,0,null,startTime+2*hour)}
approx(liveCost(paused,defaults,startTime+3*hour).cost,1.12)
const resumed={...paused,meter:changePower(paused,1.4,null,startTime+3*hour)}
approx(liveCost(resumed,defaults,startTime+4*hour).kwh,7)
assert.equal(liveCost({...home,meter:undefined},defaults,startTime+hour).cost,null)
const reading={...home,meter:{kw:2,origin:startTime,kwh:3,at:startTime+hour}}
assert.equal(validSession(reading),true)
assert.equal(validSession({...home,meter:{...reading.meter,kw:-1}}),false)
approx(liveCost(reading,defaults,startTime+1.5*hour).cost,.8)
approx(liveCost({...reading,paid:2},defaults,startTime+hour).cost,2)
assert.deepEqual(merge(null,data(),data(reading)),data(reading))
const active=data(a,ongoing)
assert.deepEqual(merge(null,data(),active),active)
assert.deepEqual(merge(active,active,data(a,b)),data(a,b))
assert.deepEqual(merge(active,data(a,b),active),data(a,b))
const later=reviseStart(resumed,"2020-05-02T00:30",startTime+4*hour)
assert.equal(later.pending,true)
assert.equal(later.id,resumed.id)
assert.equal(validSession(later),true)
approx(liveCost(later,defaults,startTime+4*hour).kwh,5.2)
const before=reviseStart(resumed,"2020-05-01T23:00",startTime+4*hour)
approx(liveCost(before,defaults,startTime+4*hour).kwh,10.6)
const delayed=reviseStart(resumed,"2020-05-02T03:30",startTime+4*hour)
approx(liveCost(delayed,defaults,startTime+4*hour).kwh,.7)
assert.equal(liveCost(delayed,defaults,startTime+4*hour).elapsed,1800)
const old={...slow,meter:{...slow.meter,segments:undefined}}
const adjusted=reviseStart(old,"2020-05-02T00:30",startTime+2*hour)
approx(liveCost(adjusted,defaults,startTime+2*hour).kwh,3.8)
assert.throws(()=>reviseStart(old,"2020-05-02T03:00",startTime+hour),/hora actual/)
assert.throws(()=>reviseStart(reading,"2020-05-02T01:15",startTime+2*hour),/lectura/)
assert.equal(reviseStart(reading,"2020-05-02T00:05",startTime+2*hour).meter.kwh,3)
assert.deepEqual(merge(data(resumed),data(later),data(resumed)),data(later))
async function test(){
  let current=null,writes=0
  const read=async()=>current
  const write=async(version,payload)=>{
    writes++
    if(writes===2) current={revision:2,data:data(a,c)}
    if((current?.revision??null)!==version) return null
    current={revision:(version??0)+1,data:payload}
    return current
  }
  const sync=(base,local)=>reconcileHistory({base,local,defaults,read,write})
  assert.deepEqual((await sync(null,data(a))).data,data(a))
  assert.deepEqual((await sync(null,data())).data,data(a))
  assert.equal(writes,1)
  assert.deepEqual((await sync(data(a),data(a,b))).data,data(a,c,b))
  assert.equal(writes,3)
  current=null
  await assert.rejects(sync(data(a),data(a,b)),/vinculado/)
}
test().then(()=>console.log("OK")).catch(e=>{console.error(e);process.exitCode=1})
