function estimate(start,end,capacity,loss,measured,rate,minutes){
 const energy=measured??(end-start)*capacity/100/(1-loss/100)
 return {energy,cents:Math.round((energy*rate+Number.EPSILON)*100),power:minutes>0?energy*60/minutes:null}
}
function rowsByDate(rows){
 let previous
 return rows.slice().sort((a,b)=>a.date.localeCompare(b.date)||a.km-b.km).map(r=>{
  const delta=previous==null || r.km===null ? null : r.km-previous
  previous=r.km
  return {...r,delta}
 })
}
// Se emparejan las cargas antes de filtrar el mes, incluso en cambios de año.
function tripsForMonth(sorted,month){
  const trips=[]
  for(let i=1;i<sorted.length;i++){
    const from=sorted[i-1],to=sorted[i]
    if(!to.date.startsWith(month)) continue
    const used=from.end==null || to.start==null ? null : from.end-to.start
    trips.push({from,to,distance:to.delta,used})
  }
  return trips.reverse()
}
// Las semanas van de lunes a domingo y se recortan en los límites del mes.
function tripWeeks(sorted,month,today){
  const [year,m]=month.split("-").map(Number)
  const last=new Date(Date.UTC(year,m,0)).getUTCDate()
  const offset=(new Date(Date.UTC(year,m-1,1)).getUTCDay()+6)%7
  const weeks=[]
  for(let day=1;day<=last;){
    const end=Math.min(last,day===1?7-offset:day+6)
    const start=month+"-"+String(day).padStart(2,"0")
    const finish=month+"-"+String(end).padStart(2,"0")
    weeks.push({start,finish,current:start<=today && today<=finish,trips:[]})
    day=end+1
  }
  for(const trip of tripsForMonth(sorted,month)){
    const index=Math.floor((Number(trip.to.date.slice(8,10))-1+offset)/7)
    weeks[index].trips.push(trip)
  }
  return weeks
}
function homeRate(config){
  return config.price*(1+config.tax/100)*(1+config.vat/100)
}
function duration(minutes){
  if(!Number.isFinite(minutes)) return "—"
  const total=Math.round(minutes)
  return Math.floor(total/60)+" h "+String(total%60).padStart(2,"0")+" min"
}
function aggregate(rows){
  return rows.reduce((result,row)=>{
    if(!row.pending){
      result.cents+=row.cents
      result.energy+=row.energy
    }
    result.distance+=row.delta??0
    return result
  },{cents:0,energy:0,distance:0})
}

function validConfig(config){
  if(!config || typeof config!=="object") return false
  const keys=["capacity","loss","price","tax","vat","peak","valley","peakRate","valleyRate","surplus"]
  return keys.every(k=>(k==="price" && config[k]===null) || (Number.isFinite(config[k]) && config[k]>=0)) &&
    config.capacity>=1 && config.capacity<=500 && config.loss<=95 && Number.isFinite(homeRate(config))
}

function validSession(row){
  if(!row || typeof row.id!=="string" || !row.id || !validConfig(row.config)) return false
  const {date,km,start,end,minutes,place,provider,measured,rate,energy,cents}=row
  if(row.pending!==undefined && typeof row.pending!=="boolean") return false
  if(row.meter!==undefined && !validMeter(row.meter)) return false
  if(row.pending){
    if(row.target!=null && (!Number.isFinite(row.target)||row.target<=0||row.target>100||(start!=null&&row.target<=start)))return false
    if(end!==null || energy!==null || cents!==null || row.finish) return false
    if(rate!==null && (!Number.isFinite(rate) || rate<0)) return false
  }else if(!((measured!==null || (start!==null && end!==null)) &&
    (place==="Casa" || measured!==null) && Number.isFinite(rate) && rate>=0 &&
    Number.isFinite(energy) && energy>0 && Number.isSafeInteger(cents) && cents>=0)) return false
  return typeof date==="string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(date) &&
    Number.isFinite(Date.parse(date)) && (km===null || (Number.isSafeInteger(km) && km>=0)) &&
    [start,end].every(v=>v===null || (Number.isFinite(v) && v>=0 && v<=100)) &&
    (start===null || end===null || start<end) &&
    (row.station===undefined || (typeof row.station==="string" && row.station.length<=120)) &&
    (row.paid==null || (Number.isFinite(row.paid) && row.paid>=0 && (row.pending || Math.round((row.paid+Number.EPSILON)*100)===cents))) &&
    (!row.finish || (typeof row.finish==="string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(row.finish))) &&
    (minutes===null || (Number.isSafeInteger(minutes) && minutes>0)) &&
    (measured===null || (Number.isFinite(measured) && measured>0)) &&
    typeof provider==="string" && provider.length<=70 &&
    (place==="Casa" || place==="Fuera")
}

function validState(data){
  if(data?.version!==1 || !validConfig(data.config) || !Array.isArray(data.rows)) return false
  if(data.bills!==undefined){
    if(!Array.isArray(data.bills) || data.bills.some(b=>!b || !/^\d{4}-(0[1-9]|1[0-2])$/.test(b.month) ||
      !Number.isFinite(b.total) || b.total<0 || !b.config ||
      !["price","tax","vat","peak","valley","peakRate","valleyRate","surplus"].every(k=>Number.isFinite(b.config[k]) && b.config[k]>=0))) return false
  }
  const ids=new Set()
  for(const row of data.rows){
    if(!validSession(row) || ids.has(row.id)) return false
    ids.add(row.id)
  }
  return rowsByDate(data.rows.filter(r=>r.km!==null)).every(r=>r.delta===null || r.delta>=0)
}

// Cada recibo contiene inicio local, centésimas de kWh, céntimos y minutos.
// Los últimos campos son operador, estación, tarifa en céntimos y hora final.
function parseReceipt(value,config){
  if(value.split(",").length>8) throw Error("Demasiados campos en el recibo.")
  const [stamp,units,amount,elapsed,company="",site="",price="",finish=""]=value.split(",")
  if(!/^\d{12}$/.test(stamp) || ![units,amount,elapsed].every(v=>/^\d{1,8}$/.test(v)) ||
     (price && !/^\d{1,6}$/.test(price)) || (finish && !/^([01]\d|2[0-3])[0-5]\d$/.test(finish))) throw Error("Formato de recibo no válido.")
  const date=stamp.replace(/^(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)$/,"$1-$2-$3T$4:$5")
  const energy=Number(units)/100
  const cents=Number(amount)
  const decode=s=>decodeURIComponent(s.replaceAll("+"," ")).trim()
  const row={
    id:"ticket-"+stamp,date,place:"Fuera",km:null,start:null,end:null,
    provider:decode(company),station:decode(site),minutes:Number(elapsed)||null,
    measured:energy,energy,cents,rate:price?Number(price)/100:cents/100/energy,
    paid:cents/100,calculatedRate:!price,finish:finish?finish.slice(0,2)+":"+finish.slice(2):"",config:{...config}
  }
  if(!validSession(row) || new Date(date+"Z").toISOString().slice(0,16)!==date) throw Error("Revisa los datos del recibo.")
  return row
}

// El reloj se reconstruye desde la sesión guardada, sin escribir cada segundo.
function meterFor(row){
  return row.meter??{origin:Date.parse(row.date),kw:null,kwh:null,at:null}
}
function validMeter(m){
  if(!m || !Number.isSafeInteger(m.origin) || !Number.isFinite(new Date(m.origin).getTime())) return false
  if(m.kw!==null && (!Number.isFinite(m.kw) || m.kw<0 || m.kw>1000)) return false
  if(m.accumulated!==undefined && typeof m.accumulated!=="boolean") return false
  if(m.measuredAt!==undefined && (!Number.isSafeInteger(m.measuredAt) || m.at===null ||
    m.measuredAt<m.origin || m.measuredAt>m.at)) return false
  if(m.segments!==undefined && (!Array.isArray(m.segments) || m.at===null ||
    !m.segments.every((s,i)=>s && Number.isSafeInteger(s.until) && s.until>=(i?m.segments[i-1].until:m.origin)
      && s.until<=m.at && Number.isFinite(s.kw) && s.kw>=0 && s.kw<=1000))) return false
  if(m.kwh===null) return m.at===null
  return Number.isFinite(m.kwh) && m.kwh>=0 && Number.isSafeInteger(m.at) && m.at>=m.origin &&
    Number.isFinite(new Date(m.at).getTime())
}
function liveCost(row,config,now){
  const m=meterFor(row)
  const elapsed=Math.max(0,Math.floor((now-m.origin)/1000))
  const hours=Math.max(0,now-(m.at??m.origin))/3600000
  const rate=row.rate??(row.place==="Casa" && config.price!==null?homeRate(config):null)
  const maximum=row.config.capacity*(100-(row.start??0))/(100-row.config.loss)
  const base=m.kwh??0
  const projected=base+hours*(m.kw??0)
  const limited=m.kw>0 && projected>=maximum
  const estimate=m.kw===null?m.kwh:Math.max(base,Math.min(maximum,projected))
  // Las lecturas y los importes facilitados tienen prioridad sobre la estimación.
  const kwh=m.kwh===null && row.measured!==null?row.measured:estimate
  const cost=row.paid??(rate!==null && kwh!==null?rate*kwh:null)
  const fixed=row.paid!=null || (row.measured!==null && m.kwh===null) || (m.kwh!==null && m.kw===null && !m.accumulated)
  return {elapsed,rate,cost,kwh,fixed,limited:limited && !fixed,kw:m.kw}
}

// Cerrar el tramo anterior sin redondear. El nuevo valor se aplica desde ahora.
function changePower(row,kw,reading,now){
  const before=meterFor(row)
  if(reading!==null) return {origin:before.origin,kw,kwh:reading,at:now,accumulated:false}
  if(kw===before.kw || (before.kw===null && before.kwh===null)) return {...before,kw}
  const live=liveCost(row,row.config,now)
  const next={origin:before.origin,kw,kwh:live.kwh,at:now,accumulated:!live.fixed || !!before.accumulated}
  if(before.measuredAt || (before.at!==null && !before.accumulated) || row.measured!==null){
    next.measuredAt=before.measuredAt??before.at??now
  }else if(before.at===null || before.segments){
    next.segments=[...(before.segments??[]),{until:now,kw:before.kw}]
  }
  return next
}

// Una lectura real ya incluye toda la energía anterior a su hora.
function reviseStart(row,date,now){
  if(date===row.date) return row
  const origin=Date.parse(date)
  if(!Number.isFinite(origin) || origin>now) throw Error("Elige una fecha y hora de inicio válidas, sin superar la hora actual.")
  const m=meterFor(row)
  const meter={...m,origin}
  if(m.at!==null){
    if(m.measuredAt!=null || !m.accumulated){
      if(origin>(m.measuredAt??m.at)) throw Error("El inicio debe ser anterior a la lectura del cargador.")
    }else if(origin>=m.at){
      meter.kwh=null
      meter.at=null
      delete meter.segments
      delete meter.accumulated
    }else if(m.segments?.length){
      let t=origin,energy=0
      meter.segments=m.segments.filter(s=>s.until>origin)
      for(const s of meter.segments){
        energy+=(s.until-t)*s.kw/3600000
        t=s.until
      }
      meter.kwh=energy
    }else{
      // En sesiones antiguas solo tenemos los kWh acumulados, sin los cambios individuales.
      const mean=m.at>m.origin?m.kwh*3600000/(m.at-m.origin):(m.kw??0)
      meter.kwh=mean*(m.at-origin)/3600000
    }
  }
  return {...row,date,meter}
}

// El objetivo sirve para la previsión. Solo el usuario confirma el porcentaje final.
function defaultTarget(start){
  return start>=80?100:80
}
function forecastCharge(row,live,now){
  const {capacity,loss}=row.config
  const target=row.target??defaultTarget(row.start)
  const meter=meterFor(row)
  const gain=live.kwh==null?null:live.kwh*(100-loss)/capacity
  const level=row.start==null||gain===null?null:Math.min(100,row.start+gain)
  const result={target,level,gain,remaining:null,total:null,finish:null}
  if(row.start==null)return {...result,reason:"Añade la batería inicial para calcular el fin."}
  if(level!=null && level>=target-1e-8){
    return {...result,remaining:0,reached:true,reason:"Objetivo estimado alcanzado. Comprueba el coche."}
  }
  if(live.kw===0)return {...result,reason:"En pausa · El fin se recalculará al reanudar."}
  if(!(live.kw>0)||level===null)return {...result,reason:"Indica la potencia para calcular el fin."}
  if(meter.kwh===null && row.measured!=null){
    return {...result,reason:"Confirma los kWh actuales en «Cambiar kW»."}
  }
  const need=(target-level)*capacity/(100-loss)
  const remaining=need*3600000/live.kw
  const finish=Math.max(now,meter.origin,meter.at??0)+remaining
  if(!Number.isFinite(new Date(finish).getTime()))return {...result,reason:"Revisa la potencia indicada."}
  return {...result,finish,remaining:finish-now,total:finish-meter.origin}
}
