const assert=require("node:assert/strict")
const fs=require("node:fs"),vm=require("node:vm")
const script=fs.readFileSync("js/solar.js","utf8")
const elements={},handlers={},intervals=[]
const el=id=>elements[id]??={dataset:{},querySelector:()=>el("details")}
const window={addEventListener:(ev,h)=>handlers[ev]=h}
const document={...window,getElementById:el}
const ctx=vm.createContext({window,document,Intl,Date,setInterval:fn=>intervals.push(fn),setTimeout,clearTimeout,AbortController})
vm.runInContext(script,ctx)
let reading
const client={from(){return this},select(){return this},eq(){return this},abortSignal(){return this},async maybeSingle(){return reading}}
const tick=()=>new Promise(r=>setImmediate(r))
async function main(){
 const connect=id=>window.kvSolar.connect(client,id)
 connect(null);assert.equal(el('solar').hidden,true)
 reading={data:{watts:0,sampled_at:new Date().toISOString()}}
 connect("one");await tick();assert.equal(el("pvValue").textContent,"0 W")
 reading.data.watts=915;await intervals[0]();assert.equal(el("pvValue").textContent,"915 W")
 reading={data:{watts:915,sampled_at:new Date(Date.now()-200000).toISOString()}}
 await intervals[0]();assert.equal(el("pvValue").textContent,"—")
 reading={error:Error("offline")};await intervals[0]();assert.equal(el("pvState").textContent,"Sin conexión")
 reading={data:null};await intervals[0]();assert.equal(el("pvState").textContent,"Esperando al inversor")
 reading={data:{watts:755,sampled_at:new Date().toISOString()}}
 connect("two");connect(null);await tick();assert.equal(el('solar').hidden,true);assert.equal(el("pvValue").textContent,"—")
 console.log('OK: acceso, cero, actualización, antigüedad, fallo de red, espera, cierre de sesión')
}
main().catch(e=>{console.error(e);process.exitCode=1})
