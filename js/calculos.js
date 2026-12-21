function estimate(start,end,capacity,loss,measured,rate,minutes){
 const energy=measured??(end-start)*capacity/100/(1-loss/100)
 return {energy,cents:Math.round((energy*rate+Number.EPSILON)*100),power:minutes>0?energy*60/minutes:null}
}
function rowsByDate(rows){
 let previous
 return rows.slice().sort((a,b)=>a.date.localeCompare(b.date)||a.km-b.km).map(r=>{
  const delta=previous===undefined?null:r.km-previous
  previous=r.km
  return {...r,delta}
 })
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
    result.cents+=row.cents
    result.energy+=row.energy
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
  return typeof date==="string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(date) &&
    Number.isFinite(Date.parse(date)) && Number.isSafeInteger(km) && km>=0 &&
    Number.isFinite(start) && Number.isFinite(end) && start>=0 && end<=100 && start<end &&
    (minutes===null || (Number.isSafeInteger(minutes) && minutes>0)) &&
    (measured===null || (Number.isFinite(measured) && measured>0)) &&
    typeof provider==="string" && provider.length<=70 &&
    (place==="Casa" || (place==="Fuera" && provider.trim() && measured!==null)) &&
    Number.isFinite(rate) && rate>=0 && Number.isFinite(energy) && energy>0 &&
    Number.isSafeInteger(cents) && cents>=0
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
  return rowsByDate(data.rows).every(r=>r.delta===null || r.delta>=0)
}
