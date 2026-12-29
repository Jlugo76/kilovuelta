"use strict"

const $=id=>document.getElementById(id)
const form=$("session")
const field=name=>form.elements.namedItem(name)
const guestKey="kilovuelta.ev3.v1"
let storageKey=guestKey
let cloudBase=null
let afterSave=()=>{}
const defaults={
  capacity:58.3, loss:0, price:null, tax:0, vat:0,
  peak:0, valley:0, peakRate:0, valleyRate:0, surplus:0
}
const fmt=(n,d=2)=>n.toLocaleString("es-ES",{minimumFractionDigits:d,maximumFractionDigits:d})
const money=cents=>fmt(cents/100)+" €"
const two=n=>String(n).padStart(2,"0")
function localTime(){
  const d=new Date()
  return d.getFullYear()+"-"+two(d.getMonth()+1)+"-"+two(d.getDate())+"T"+two(d.getHours())+":"+two(d.getMinutes())
}
function element(tag,value,cls){
  const node=document.createElement(tag)
  if(value!==undefined) node.textContent=value
  if(cls) node.className=cls
  return node
}
function action(label,fn){
  const button=element("button",label)
  button.type="button"
  button.onclick=fn
  return button
}
function showMessage(message){
  $("message").textContent=message
}
let state={version:1,config:{...defaults},rows:[]}
let snapshot=null
let metric="energy"
let editing=null
let sessionConfig
let openedAt,openedDate
let period=localTime().slice(0,7)
function reload(){
  try{
    snapshot=localStorage.getItem(storageKey)
    cloudBase=null
    if(snapshot){
      const cache=JSON.parse(snapshot)
      const loaded=storageKey===guestKey?cache:cache.local
      if(storageKey!==guestKey){
        if(cache.base!==null && !validState(cache.base)) throw Error()
        cloudBase=cache.base
      }
      if(!validState(loaded)) throw new Error()
      state=loaded
    }else state={version:1,config:{...defaults},rows:[]}
    showMessage("")
    return true
  }catch{
    showMessage("No se pudo leer el almacenamiento del navegador. Revisa los permisos antes de guardar.")
    return false
  }
}
function persist(next,replace=false,synced=false){
  if(!validState(next)) throw new Error("Revisa las fechas, el precio y el orden del kilometraje.")
  const base=synced?next:cloudBase
  const data=JSON.stringify(storageKey===guestKey?next:{local:next,base})
  try{
    if(!replace && (localStorage.getItem(storageKey)!==snapshot || (snapshot && !validState(storageKey===guestKey?JSON.parse(snapshot):JSON.parse(snapshot).local)))){
      throw new Error("conflict")
    }
    localStorage.setItem(storageKey,data)
  }catch(error){
    if(error.message==="conflict") throw new Error("El historial ha cambiado. Cierra el formulario y actualiza la página antes de guardar.")
    throw new Error("No se pudo guardar en el navegador. Comprueba los permisos y el espacio disponible.")
  }
  snapshot=data
  state=next
  cloudBase=base
  if(!synced) afterSave()
  showMessage("")
}
function selectPeriod(value){
  if(/^\d{4}-(0[1-9]|1[0-2])$/.test(value) && Number(value.slice(0,4))>=1900) period=value
  render()
}
function moveMonth(offset){
  const d=new Date(period+"-01T12:00")
  d.setMonth(d.getMonth()+offset)
  selectPeriod(d.getFullYear()+"-"+two(d.getMonth()+1))
}
function summaryTile(label,value){
  const box=element("div",undefined,"metric")
  box.append(element("small",label),element("strong",value))
  return box
}
function drawChart(rows){
  const [year,month]=period.split("-").map(Number)
  const days=new Date(year,month,0).getDate()
  const values=Array(days).fill(0)
  const counts=Array(days).fill(0)
  for(const row of rows){
    const index=Number(row.date.slice(8,10))-1
    values[index]+=row[metric]
    counts[index]++
  }
  const max=Math.max(0.001,...values)
  $("chart").replaceChildren()
  $("detail").textContent=rows.length?"Pulsa una barra para ver el total del día.":"Sin cargas este mes."
  values.forEach((value,i)=>{
    const label="Día "+(i+1)+" · "+(metric==="energy"?fmt(value)+" kWh":money(value))
    const bar=counts[i]?action("",()=>{$("detail").textContent=label}):element("span")
    if(counts[i]){
      bar.title=label
      bar.setAttribute("aria-label",label)
      bar.style.height=Math.max(6,100*value/max)+"%"
    }
    $("chart").append(bar)
  })
}
function drawBreakdown(rows,total){
  $("places").replaceChildren()
  $("split").replaceChildren()
  for(const place of ["Casa","Fuera"]){
    const data=aggregate(rows.filter(row=>row.place===place))
    const cls=place==="Casa"?"home":"away"
    const segment=element("div",undefined,cls)
    segment.style.width=(total.energy?100*data.energy/total.energy:0)+"%"
    $("split").append(segment)
    const line=element("div",undefined,"row")
    const label=element("span",place)
    label.prepend(element("i",undefined,"dot "+cls))
    line.append(label,element("span",fmt(data.energy)+" kWh"),element("b",money(data.cents)))
    $("places").append(line)
  }
  $("highlights").replaceChildren()
  for(const [key,title,format] of [["cents","Más cara",money],["minutes",rows.some(r=>r.minutes===null)?"Más larga con tiempo conocido":"Más larga",duration]]){
    const best=rows.filter(r=>r[key]!=null).sort((a,b)=>b[key]-a[key])[0]
    const box=element("div")
    box.append(element("small",title),element("strong",best?format(best[key]):"—"))
    if(best) box.append(element("small",shortDate(best)+" · "+(best.provider||best.station||best.place)))
    $("highlights").append(box)
  }
}
function shortDate(row){
  return new Date(row.date).toLocaleDateString("es-ES",{day:"numeric",month:"short"})
}
let liveTimer=null
let currentClocks=[]
let meterRow=null
function tickCharges(){
  if(document.hidden) return
  const now=Date.now()
  for(const update of currentClocks) update(now)
}
document.addEventListener("visibilitychange",tickCharges)
function clockText(seconds){
  return [Math.floor(seconds/3600),Math.floor(seconds/60)%60,seconds%60].map(two).join(":")
}
function meterRate(row){
  return row.rate??(row.place==="Casa" && state.config.price!==null?homeRate(state.config):null)
}
let startId=null
function previewStart(){
  const initial=state.rows.find(r=>r.id===startId)
  const day=$("startDay").value
  const time=$("startTime").value
  $("startError").textContent=""
  $("startPreview").textContent=""
  try{
    if(!initial?.pending) throw Error("Esta carga ya no está en curso.")
    const date=day+"T"+time
    const now=Date.now()
    const updated=reviseStart(initial,date,now)
    if(state.rows.some(r=>r.id!==initial.id && r.date===date && r.km===initial.km)){
      throw Error("Ya hay otra carga a esa hora con el mismo kilometraje.")
    }
    const live=liveCost(updated,state.config,now)
    const details=[clockText(live.elapsed)]
    if(live.kwh!==null) details.push(fmt(live.kwh,3)+" kWh")
    if(live.cost!==null) details.push((live.fixed?"":"≈ ")+money(Math.round(live.cost*100)))
    const forecast=forecastCharge(updated,live,now)
    if(forecast.finish!=null) details.push("Fin aprox. "+endText(forecast.finish,now))
    $("startPreview").textContent=details.join(" · ")
    return updated
  }catch(error){
    $("startError").textContent=error.message
    return null
  }
}
function openStart(row){
  startId=row.id
  $("startDay").max=localTime().slice(0,10)
  $("startDay").value=row.date.slice(0,10)
  $("startTime").value=row.date.slice(11)
  const m=meterFor(row)
  $("startNote").textContent=m.accumulated && !m.segments && !m.measuredAt?
    "Se recalculará el tramo anterior con su potencia media. La carga seguirá en curso.":
    "Se actualizarán el tiempo y el coste estimado. La carga seguirá en curso."
  previewStart()
  $("editStart").showModal()
}
$("startForm").oninput=previewStart
$("startForm").onsubmit=event=>{
  event.preventDefault()
  const updated=previewStart()
  if(!updated) return
  try{
    persist({...state,rows:state.rows.map(r=>r.id===updated.id?updated:r)})
    $("editStart").close()
    selectPeriod(updated.date.slice(0,7))
  }catch(error){$("startError").textContent=error.message}
}
function readOptional(input){
  return input.value===""?null:input.valueAsNumber
}
function setTargetHint(input,start){
  input.placeholder=String(defaultTarget(start))
  input.setCustomValidity(input.value!=="" && start!=null && input.valueAsNumber<=start?
    "El objetivo debe superar el porcentaje inicial.":"")
}
function spanText(ms){
  return ms<60000?"< 1 min":duration(ms/60000)
}
function endText(ms,now){
  const at=new Date(Math.round(ms/60000)*60000)
  const day=d=>Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())
  const days=(day(at)-day(new Date(now)))/86400000
  const prefix=days===0?"":days===1?"Mañana ":at.toLocaleDateString("es-ES",{day:"numeric",month:"short"})+" "
  return prefix+two(at.getHours())+":"+two(at.getMinutes())
}
function levelText(f){
  if(f.level==null)return f.gain==null?"—":"+"+fmt(f.gain,1)+" puntos"
  if(!f.reached && Math.round(f.level*10)/10>=f.target)return "< "+f.target.toLocaleString("es-ES")+" %"
  return "≈ "+fmt(f.level,1)+" %"
}
function previewForecast(row,now){
  const live=liveCost(row,state.config,now)
  const f=forecastCharge(row,live,now)
  if(f.reason)return (f.level!=null?("Batería "+levelText(f)+" · "):"")+f.reason
  return "Batería "+levelText(f)+" · Objetivo "+f.target+" % · Total "+spanText(f.total)+
    " · Faltan "+spanText(f.remaining)+" · Fin aprox. "+endText(f.finish,now)
}
function forecastPanel(item){
  const band=element("div",undefined,"chargeForecast")
  const level=element("div",undefined,"socEstimate")
  const label=element("div")
  const value=element("b"),goal=element("span")
  label.append(value,goal)
  const track=element("div",undefined,"socTrack")
  track.setAttribute("aria-hidden","true")
  const fill=element("i"),mark=element("em")
  track.append(fill,mark)
  level.append(label,track)
  const times=element("div",undefined,"forecastTimes")
  const cells=["Duración total","Faltan","Fin previsto"].map(title=>{
    const col=element("div"),v=element("b")
    col.append(element("small",title),v)
    times.append(col)
    return v
  })
  const note=element("div",undefined,"forecastNote")
  band.append(level,times,note)
  item.append(band)
  const stage=item.querySelector(".chargeStage")
  return (row,live,now)=>{
    const f=forecastCharge(row,live,now)
    value.textContent=(f.level==null&&f.gain!=null?"Ganancia ":"Batería ")+levelText(f)
    goal.textContent="Objetivo "+f.target.toLocaleString("es-ES")+" %"
    track.hidden=f.level==null
    if(f.level!=null){
      fill.style.width=f.level+"%"
      mark.style.left=f.target+"%"
      if(stage && Number(stage.dataset.level)!==Math.round(f.level*10)/10)stage.dataset.level=String(Math.round(f.level*10)/10)
    }
    note.hidden=!f.reason
    times.hidden=!!f.reason
    note.textContent=f.reason||""
    if(!f.reason){
      cells[0].textContent=spanText(f.total)
      cells[1].textContent=spanText(f.remaining)
      cells[2].textContent=endText(f.finish,now)
    }
  }
}
function meterDraft(row,now){
  const start=readOptional($("meterStart"))
  const target=readOptional($("meterTarget"))
  const kw=readOptional($("meterPower"))
  const reading=readOptional($("meterRead"))
  const rate=meterRate(row)??readOptional($("meterRate"))
  const meter=changePower({...row,start},kw,reading,now)
  return {...row,start,target,meter,rate,calculatedRate:false}
}
function previewMeter(){
  setTargetHint($("meterTarget"),readOptional($("meterStart")))
  const now=Date.now()
  $("meterForecast").textContent=meterRow && $("meterForm").matches(":valid")?
    previewForecast(meterDraft(meterRow,now),now):""
}
$("meterForm").oninput=previewMeter
function pendingDraft(row,now){
  const previous=state.rows.find(r=>r.id===editing)
  const origin=!previous && row.date===openedDate?openedAt:Date.parse(row.date)
  const same=previous?.pending && previous.place===row.place
  const kw=readOptional(field("chargePower"))
  const target=readOptional(field("chargeTarget"))
  let meter=same?changePower({...reviseStart(previous,row.date,now),start:row.start},kw,null,now):{origin,kwh:null,at:null,kw}
  if(!same || previous.measured!==row.measured){
    // Una lectura introducida con la potencia se toma en el instante de guardar.
    meter={origin,kw,kwh:row.measured,at:row.measured===null?null:Math.max(origin,now)}
  }
  return {...row,target,meter,pending:true,energy:null,cents:null,finish:"",rate:Number.isFinite(row.rate)?row.rate:null}
}
function openMeter(row){
  meterRow=row
  const meter=meterFor(row)
  $("meterError").textContent=""
  $("meterPower").value=meter.kw??""
  $("meterStart").value=row.start??""
  $("meterTarget").value=row.target??""
  const price=meterRate(row)
  $("meterRate").readOnly=price!==null
  $("meterRate").value=price===null?"":Number(price.toFixed(6))
  $("meterPower").required=meter.kw!==null
  $("meterHelp").textContent=meter.kw===null && meter.at===null?
    "La primera potencia se aplica desde el inicio de la carga. Indica los cambios cuando se produzcan.":
    "La nueva potencia se aplica al guardar. Se conserva el coste acumulado. Usa Pausa si dejas de cargar."
  $("meterRead").value=""
  $("meterPrevious").textContent=meter.at!==null?
    (meter.accumulated?"Acumulado · ":"Última lectura · ")+fmt(meter.kwh,3)+" kWh a las "+new Date(meter.at).toLocaleTimeString("es-ES"):
    row.measured!==null?"Lectura guardada · "+fmt(row.measured,3)+" kWh":""
  previewMeter()
  $("meter").showModal()
}
for(const [id,power] of [["pausePower",0],["slowPower",2],["regularPower",3.6]]){
  $(id).onclick=()=>{$("meterPower").value=power;previewMeter()}
}
$("meterForm").onsubmit=event=>{
  event.preventDefault()
  const row=state.rows.find(r=>r.id===meterRow?.id)
  try{
    if(!row?.pending) throw Error("Esta carga ya no está en curso.")
    const updated=meterDraft(row,Date.now())
    persist({...state,rows:state.rows.map(r=>r.id===row.id?updated:r)})
    $("meter").close()
    render()
  }catch(error){$("meterError").textContent=error.message}
}
function drawActive(rows){
  const active=$("activeCharges")
  clearInterval(liveTimer)
  currentClocks=[]
  active.replaceChildren()
  for(const row of rows.slice().reverse()){
    const meter=meterFor(row)
    const item=element("article",undefined,meter.kw===0?"activeCharge isPaused":"activeCharge")
    const info=element("div",undefined,"chargeInfo")
    const place=row.provider||row.station||(row.place==="Casa"?"En casa":"Fuera")
    const clock=element("span",undefined,"liveClock")
    clock.setAttribute("role","timer")
    const status=element("div",undefined,"chargeStatus")
    status.append(element("b",meter.kw===0?"En pausa":"En curso"),clock)
    const details=[shortDate(row)+" · "+row.date.slice(11)]
    if(row.start!==null) details.push("Inicio "+row.start+" %")
    if(row.km!==null) details.push(fmt(row.km,0)+" km")
    const tariff=meterRate(row)
    const editStart=action("Inicio · "+details[0],()=>openStart(row))
    editStart.className="editStartButton"
    editStart.setAttribute("aria-label","Editar inicio de la carga del "+details[0])
    editStart.setAttribute("aria-haspopup","dialog")
    info.append(status,element("strong",place),editStart)
    if(details.length>1) info.append(element("small",details.slice(1).join(" · ")))
    if(tariff!==null) info.append(element("small",fmt(tariff,6)+" €/kWh","liveTariff"))
    const price=element("div",undefined,"livePrice")
    const caption=element("small")
    const amount=element("div",undefined,"liveAmount")
    const whole=element("strong")
    const fraction=element("span",undefined,"liveFraction")
    const currency=element("b","€")
    const stats=element("small",undefined,"liveStats")
    const actual=element("small",undefined,"liveActual")
    amount.append(whole,fraction,currency)
    price.append(caption,amount,stats,actual)
    const buttons=element("div",undefined,"chargeButtons")
    const adjust=action(meter.kw===null?"Indicar kW":"Cambiar kW",()=>openMeter(row))
    const finish=action("Finalizar",()=>openCharge(row))
    finish.setAttribute("aria-label","Finalizar carga del "+details[0])
    adjust.setAttribute("aria-label","Ajustar contador del "+details[0])
    buttons.append(adjust,finish)
    item.append($("evArt").content.cloneNode(true),info,price,buttons)
    const updateForecast=forecastPanel(item)
    currentClocks.push(now=>{
      const live=liveCost(row,state.config,now)
      const value=live.cost==null?"—":fmt(live.cost,live.fixed?2:4)
      updateForecast(row,live,now)
      clock.textContent=clockText(live.elapsed)
      caption.textContent=live.cost===null?"Coste pendiente":row.paid!=null?"Total del recibo":
        live.fixed?"Coste según lectura":live.limited?"Límite estimado":"Coste estimado"
      whole.textContent=live.fixed || live.cost===null?value:value.slice(0,-2)
      fraction.textContent=live.fixed || live.cost===null?"":value.slice(-2)
      currency.hidden=live.cost===null
      const facts=[]
      if(live.kwh!==null) facts.push(fmt(live.kwh,3)+" kWh")
      if(!live.fixed && live.kw!==null) facts.push(live.kw.toLocaleString("es-ES",{maximumFractionDigits:3})+" kW")
      if(live.rate===null && row.paid==null) facts.push("Falta tarifa")
      if(live.kwh===null && row.paid==null) facts.push("Falta potencia")
      stats.textContent=facts.join(" · ")
      actual.textContent=live.limited?"Comprueba si ya ha terminado":
        meter.kwh!==null && !meter.accumulated && live.rate!==null && !live.fixed?
        "Última lectura · "+money(Math.round((meter.kwh*live.rate+Number.EPSILON)*100)):""
      actual.hidden=!actual.textContent
    })
    currentClocks[currentClocks.length-1](Date.now())
    active.append(item)
  }
  if(currentClocks.length){
    liveTimer=setInterval(tickCharges,1000)
  }
}
function drawHistory(rows,hasPending){
  const list=$("history")
  list.replaceChildren()
  if(!rows.length){
    if(hasPending) list.append(element("p","Aún no hay cargas finalizadas este mes."))
    else list.append(element("p","No hay registros en el mes seleccionado."),action("Registrar carga",()=>openCharge()))
  }
  for(const row of [...rows].reverse()){
    const entry=element("details")
    const header=element("summary")
    const info=element("div")
    const amount=element("div")
    const title=row.provider||row.station||(row.place==="Casa"?"En casa":"Fuera")
    const when=shortDate(row)+" · "+row.date.slice(11)+(row.finish?" – "+row.finish:"")
    info.append(element("b",title),element("small",when+(row.km===null?"":" · "+fmt(row.km,0)+" km")))
    amount.append(element("b",money(row.cents)),element("small",(row.measured===null?"≈ ":"")+fmt(row.energy)+" kWh"))
    header.append(info,amount)
    const facts=[]
    if(row.station && row.provider) facts.push(row.station)
    if(row.start!==null && row.end!==null) facts.push(row.start+" % → "+row.end+" %")
    else if(row.start!==null) facts.push("Inicio "+row.start+" %")
    else if(row.end!==null) facts.push("Final "+row.end+" %")
    facts.push((row.calculatedRate?"Precio medio ":"")+fmt(row.rate,row.calculatedRate?4:5)+" €/kWh")
    if(row.minutes) facts.push(duration(row.minutes),fmt(row.energy*60/row.minutes,1)+" kW de media")
    if(row.delta!==null) facts.push(fmt(row.delta,0)+" km desde la carga anterior")
    facts.push(row.measured===null?"Energía estimada":"Energía medida")
    entry.append(header,element("p",facts.join(" · ")),action("Editar carga",()=>openCharge(row)))
    list.append(entry)
  }
}
function drawYear(rows){
  const year=period.slice(0,4)
  const totals=Array.from({length:12},(_,i)=>aggregate(rows.filter(r=>r.date.startsWith(year+"-"+two(i+1)))))
  const max=Math.max(1,...totals.map(t=>t.cents))
  $("year").textContent="Gasto en "+year+" · "+money(totals.reduce((sum,t)=>sum+t.cents,0))
  $("annual").replaceChildren()
  totals.forEach((total,i)=>{
    const month=year+"-"+two(i+1)
    const name=new Date(month+"-01T12:00").toLocaleString("es-ES",{month:"short"})
    const button=action(name,()=>{selectPeriod(month);window.scrollTo({top:0,behavior:"smooth"})})
    button.setAttribute("aria-current",String(month===period))
    const bar=element("i")
    const percent=total.cents*100/max
    bar.style.background="linear-gradient(to top,#139a82 "+percent+"%,#edf3f1 "+percent+"%)"
    button.append(bar,document.createTextNode(money(total.cents)))
    $("annual").append(button)
  })
  const all=aggregate(rows)
  $("all").textContent="Total acumulado · "+rows.length+" cargas · "+fmt(all.energy)+" kWh · "+money(all.cents)
}
function distanceTile(value){
  const button=action(undefined,()=>{
    drawTrips("")
    $("trips").showModal()
    $("tripScroll").scrollTop=0
  })
  button.className="metric distanceTile"
  button.setAttribute("aria-haspopup","dialog")
  button.setAttribute("aria-controls","trips")
  button.append(element("small","Km entre cargas"),element("strong",value),element("span","Ver tramos ›"))
  return button
}
function tripEndpoint(row,first){
  const soc=first?row.end:row.start
  const label=first?"Tras cargar":"Antes de cargar"
  const date=shortDate(row)+" · "+row.date.slice(11)
  const button=action(undefined,()=>openCharge(row))
  button.className="tripEndpoint"
  button.setAttribute("aria-label","Editar carga del "+date+", "+label.toLowerCase()+", "+
    (row.km===null?"sin kilometraje":fmt(row.km,0)+" km")+", "+(soc===null?"sin batería registrada":soc+" %"))
  button.append(element("small",label),element("b",date),
    element("span",(row.km===null?"—":fmt(row.km,0))+" km"),
    element("span",(soc===null?"—":fmt(soc,Number.isInteger(soc)?0:2))+" %"),
    element("small","Editar","tripEdit"))
  return button
}
function tripEnds(from,to){
  const ends=element("div",undefined,"tripEnds")
  const arrow=element("span","→")
  arrow.setAttribute("aria-hidden","true")
  ends.append(tripEndpoint(from,true),arrow,tripEndpoint(to,false))
  return ends
}
function changeTripWeek(offset){
  const picker=$("tripWeek")
  if(offset) picker.selectedIndex+=offset
  drawTrips(picker.value)
  $("tripScroll").scrollTop=0
}
$("tripWeek").onchange=()=>changeTripWeek(0)
$("weekPrev").onclick=()=>changeTripWeek(-1)
$("weekNext").onclick=()=>changeTripWeek(1)
function drawTrips(selected=$("tripWeek").value){
  const weeks=tripWeeks(rowsByDate(state.rows),period,localTime().slice(0,10))
  const week=weeks.find(w=>w.start===selected) || weeks.find(w=>w.current) ||
    weeks.filter(w=>w.trips.length).at(-1) || weeks[0]
  const monthDate=new Date(period+"-01T12:00")
  $("tripMonth").textContent=monthDate.toLocaleDateString("es-ES",{month:"long",year:"numeric"})
  const monthName=monthDate.toLocaleDateString("es-ES",{month:"short"})
  const picker=$("tripWeek")
  picker.replaceChildren()
  for(const w of weeks){
    const first=Number(w.start.slice(-2)),last=Number(w.finish.slice(-2))
    const range=(first===last?String(first):first+"–"+last)+" "+monthName
    const option=element("option",(w.current?"Actual · ":"")+range)
    option.value=w.start
    picker.append(option)
  }
  picker.value=week.start
  $("weekPrev").disabled=week===weeks[0]
  $("weekNext").disabled=week===weeks.at(-1)
  const known=week.trips.filter(t=>t.distance!==null)
  const missing=week.trips.filter(t=>t.distance===null)
  const total=known.reduce((sum,t)=>sum+t.distance,0)
  const list=$("tripList")
  list.replaceChildren()
  $("tripSummary").textContent=known.length?
    fmt(total,0)+" km · "+known.length+(known.length===1?" tramo":" tramos"):""
  for(const {from,to,distance,used} of known){
    const card=element("article",undefined,"tripCard")
    const result=element("div",undefined,"tripResult")
    const km=fmt(distance,0)+" km"
    const battery=used===null?"— %":fmt(Math.abs(used),Math.abs(used-Math.round(used))<1e-8?0:2)+" %"
    for(const [label,value] of [["Recorridos",km],[used<0?"Aumento de batería":"Batería usada",battery]]){
      const metric=element("div")
      metric.append(element("small",label),element("strong",value))
      result.append(metric)
    }
    card.append(result,tripEnds(from,to))
    list.append(card)
  }
  const empty="Sin datos de km suministrados"
  if(missing.length){
    const details=element("details",undefined,"tripMissing")
    details.append(element("summary",empty))
    for(const trip of missing) details.append(tripEnds(trip.from,trip.to))
    list.append(details)
  }else if(!known.length){
    list.append(element("p",empty,"tripMissing"))
  }
}
function render(){
  displayBills()
  $("month").value=period
  $("next").disabled=period>=localTime().slice(0,7)
  $("setup").hidden=state.config.price!==null
  const rows=rowsByDate(state.rows)
  const month=rows.filter(r=>r.date.startsWith(period))
  const completed=month.filter(r=>!r.pending)
  const current=localTime().slice(0,7)
  const active=rows.filter(r=>r.pending && (period===current || r.date.startsWith(period)))
  drawActive(active)
  const total=aggregate(month)
  $("metrics").replaceChildren(
    summaryTile("Gasto mensual",money(total.cents)),
    summaryTile("Energía",fmt(total.energy)+" kWh"),
    summaryTile("Sesiones",completed.length),
    distanceTile(month.some(r=>r.delta!==null)?fmt(total.distance,0):"—")
  )
  drawChart(completed)
  drawBreakdown(completed,total)
  drawHistory(completed,active.length>0)
  drawYear(rows.filter(r=>!r.pending))
  if($("trips").open) drawTrips()
}
$("prev").onclick=()=>moveMonth(-1)
$("next").onclick=()=>moveMonth(1)
$("month").onchange=e=>selectPeriod(e.target.value)
for(const [id,key] of [["energy","energy"],["money","cents"]]){
  $(id).onclick=()=>{
    metric=key
    $("energy").setAttribute("aria-pressed",String(key==="energy"))
    $("money").setAttribute("aria-pressed",String(key==="cents"))
    render()
  }
}

function openCharge(row){
  form.reset()
  $("charge").scrollTop=0
  editing=row?.id??null
  sessionConfig={...(row?.config??state.config)}
  if(row?.pending && sessionConfig.price===null && state.config.price!==null){
    for(const key of billKeys) sessionConfig[key]=state.config[key]
  }
  $("title").textContent=row?.pending?"Carga en curso":row?"Editar carga":"Nueva carga"
  $("saveCharge").textContent=row?.pending?"Finalizar carga":"Guardar carga"
  $("delete").hidden=!row
  $("alert").textContent=""
  const now=localTime()
  field("date").max=now
  field("date").value=now
  openedDate=now
  openedAt=Date.now()
  field("chargePower").value=row?.pending?meterFor(row).kw??"":""
  field("chargeTarget").value=row?.pending?row.target??"":""
  field("chargePower").required=!!row?.pending && meterFor(row).kw!==null
  if(row){
    for(const key of ["date","km","minutes","start","end","provider","station","paid","place","measured","rate"]){
      field(key).value=key==="rate" && row.calculatedRate?"":row[key]??""
    }
  }
  form.querySelector("details").open=false
  updateEstimate()
  $("charge").showModal()
  if(row?.pending) field("end").focus()
}
function draft(){
  const number=key=>field(key).value===""?null:field(key).valueAsNumber
  const place=field("place").value
  const outside=place==="Fuera"
  const provider=outside?field("provider").value.trim():""
  const station=outside?field("station").value.trim():""
  const measured=number("measured"),minutes=number("minutes")
  const paid=outside?number("paid"):null
  const calculatedRate=paid!==null && number("rate")===null && measured>0
  const rate=calculatedRate?paid/measured:number("rate")??(!outside && sessionConfig.price!==null?homeRate(sessionConfig):NaN)
  const start=number("start"),end=number("end")
  const {capacity,loss}=sessionConfig
  const result=estimate(start??NaN,end??NaN,capacity,loss,measured,rate,minutes)
  const cents=paid!==null?Math.round((paid+Number.EPSILON)*100):result.cents
  const date=field("date").value
  const original=editing?state.rows.find(r=>r.id===editing):null
  const finish=original?.date===date && original.minutes===minutes?original.finish||"":""
  return {id:editing,date,km:number("km"),start,end,minutes,place,provider,station,measured,rate,
    energy:result.energy,cents,paid,calculatedRate,finish,config:sessionConfig}
}
function updateEstimate(){
  const row=draft()
  const outside=row.place==="Fuera"
  $("company").hidden=!outside
  for(const key of ["provider","station","paid"]) field(key).disabled=!outside
  const canFinish=row.end!==null || row.measured!==null
  const canPend=row.end===null && (row.measured===null || !editing || state.rows.some(r=>r.id===editing && r.pending))
  $("saveCharge").hidden=!canFinish
  $("savePending").hidden=!canPend
  $("planning").hidden=!canPend
  field("chargeTarget").disabled=!canPend
  setTargetHint(field("chargeTarget"),row.start)
  $("sessionForecast").textContent=""
  if(canPend && field("chargePower").value!=="" && row.date && field("chargePower").validity.valid &&
     field("chargeTarget").validity.valid && (row.start===null || (row.start>=0 && row.start<=100))){
    const now=Date.now()
    try{
      $("sessionForecast").textContent=previewForecast(pendingDraft(row,now),now)
    }catch(error){$("sessionForecast").textContent=error.message}
  }
  field("chargePower").disabled=!canPend
  $("pendingHelp").hidden=!canPend
  field("measured").required=canFinish && outside
  field("start").required=canFinish && row.measured===null
  field("end").required=false
  field("rate").required=canFinish && (outside?row.paid===null:sessionConfig.price===null)
  field("rate").placeholder=field("rate").required?"Obligatorio":outside?
    (row.calculatedRate?fmt(row.rate,5):row.paid===null?"Al terminar":"Automático"):
    sessionConfig.price===null?"Al terminar":fmt(homeRate(sessionConfig),6)
  field("measured").placeholder=outside?"Según el recibo":"Opcional en casa"
  const invalid=row.start!==null && row.end!==null && row.end<=row.start
  field("end").setCustomValidity(invalid?"El porcentaje final debe ser mayor que el inicial.":"")
  const ready=row.energy>0 && (!outside||row.measured!==null) && !invalid
  const amount=Number.isFinite(row.cents)?money(row.cents):"Añade el precio"
  $("estimate").textContent=ready?fmt(row.energy)+" kWh "+(row.measured===null?"estimados":"medidos")+" · "+amount:""
}
form.oninput=updateEstimate
field("place").onchange=()=>{
  field("rate").value=""
  field("chargePower").value=""
  field("chargePower").required=false
  updateEstimate()
}
field("date").onfocus=()=>{field("date").max=localTime()}
field("date").oninput=()=>{field("date").max=localTime()}
$("new").onclick=()=>openCharge()
form.onsubmit=event=>{
  event.preventDefault()
  let row=draft()
  // Un recibo medido puede estar completo aunque no indique los porcentajes.
  const pending=event.submitter===$("savePending") || (row.end===null && row.measured===null)
  if(pending){
    if(row.end!==null) return
    // Se aplazan solo los datos de cierre. Se validan los valores ya escritos.
    const fields=["start","end","rate","measured"].map(field)
    for(const input of fields) input.required=false
    const valid=form.reportValidity()
    updateEstimate()
    if(!valid) return
    try{
      row=pendingDraft(row,Date.now())
    }catch(error){$("alert").textContent=error.message;return}
  }
  row.id=editing??(crypto.randomUUID?.()??Date.now()+"-"+Math.random())
  const rows=state.rows.filter(r=>r.id!==editing)
  if(rows.some(r=>r.date===row.date && r.km===row.km)){
    $("alert").textContent="Ya hay una carga a esa hora con el mismo kilometraje."
    return
  }
  try{
    persist({...state,rows:[...rows,row]})
    $("charge").close()
    selectPeriod($("trips").open?period:row.date.slice(0,7))
    if(pending && !$("trips").open) $("activeCharges").scrollIntoView({block:"nearest"})
  }catch(error){$("alert").textContent=error.message}
}
$("delete").onclick=()=>{
  if(!editing||!confirm("¿Eliminar esta carga?")) return
  try{
    persist({...state,rows:state.rows.filter(r=>r.id!==editing)})
    $("charge").close()
    render()
  }catch(error){$("alert").textContent=error.message}
}
setupPhoto(form)

function readConfig(){
  return Object.fromEntries(Object.keys(defaults).map(key=>[key,$("config").elements.namedItem(key).valueAsNumber]))
}
function showPrices(){
  const cfg=readConfig()
  const valid=cfg.price!==null && validConfig(cfg)
  $("tariff").textContent=valid?"Tarifa de casa · "+fmt(homeRate(cfg),6)+" €/kWh con impuestos":"Completa los datos de la tarifa."
  const cost=Math.round(cfg.peak*cfg.peakRate*3000)+Math.round(cfg.valley*cfg.valleyRate*3000)
  $("fixed").textContent=valid?"Potencia en 30 días · "+money(cost)+" antes de impuestos":""
}
$("preset").oninput=()=>{
  const keys=billKeys
  const terms=$("preset").value.trim().split(";")
  const numbers=terms.map(t=>Number(t.trim().replace(",",".")))
  const ok=terms.length===keys.length && terms.every(t=>t.trim()) && numbers.every(n=>Number.isFinite(n)&&n>=0)
  $("preset").setCustomValidity(ok||!$("preset").value?"":"Se esperan ocho números separados por punto y coma.")
  if(ok) keys.forEach((key,i)=>$("config").elements.namedItem(key).value=numbers[i])
}
$("config").oninput=showPrices
$("config").onsubmit=event=>{
  event.preventDefault()
  try{
    persist({...state,config:readConfig()})
    $("settings").close()
  }catch(error){$("tariff").textContent=error.message}
}
function simulate(){
  const start=$("from").valueAsNumber,end=$("to").valueAsNumber
  $("times").replaceChildren()
  if(!(end>start && start>=0 && end<=100)){
    $("basis").textContent="Revisa los porcentajes de la batería."
    return
  }
  const {capacity,loss}=state.config
  const {energy}=estimate(start,end,capacity,loss,null,0,null)
  for(const power of [1.4,1.8,2,2.3,2.5,3,3.6,4.6,11,50,100]){
    const effectivePower=power===100?98:power
    const label=power===100?"100 kW (98 kW efectivos)":fmt(power,power<10?1:0)+" kW"
    const minutes=energy*60/effectivePower
    const time=minutes<1?"Menos de 1 min":duration(minutes)
    const line=element("tr")
    line.append(element("td",label),element("td",time))
    $("times").append(line)
  }
  $("basis").textContent="Potencia constante · "+fmt(capacity,1)+" kWh de referencia · "+fmt(loss,1)+" % de pérdidas. En carga rápida, la potencia puede bajar durante la sesión y alargar el tiempo real."
}
$("simulator").oninput=simulate
document.querySelectorAll("[data-show]").forEach(button=>{
  button.onclick=()=>{
    if(button.dataset.show==="settings"){
      $("preset").value=""
      $("preset").setCustomValidity("")
      for(const key of Object.keys(defaults)) $("config").elements.namedItem(key).value=state.config[key]
      showPrices()
    }else simulate()
    $(button.dataset.show).showModal()
  }
})
document.querySelectorAll(".close").forEach(button=>{
  button.onclick=()=>button.closest("dialog").close()
})
$("backup").onclick=()=>{
  const data=new Blob([JSON.stringify(state,null,2)],{type:"application/json"})
  const url=URL.createObjectURL(data)
  const link=element("a")
  link.href=url
  link.download="Kilovuelta-"+localTime().slice(0,10)+".json"
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(()=>URL.revokeObjectURL(url),30000)
}
$("restore").onclick=()=>$("json").click()
$("json").onchange=async event=>{
  const file=event.target.files[0]
  if(!file) return
  try{
    const copy=JSON.parse(await file.text())
    if(!validState(copy)) throw new Error("Copia no válida.")
    const ok=confirm("La copia contiene "+copy.rows.length+" cargas. ¿Sustituir los "+state.rows.length+" registros y la tarifa"+(storageKey===guestKey?" de este navegador?":" de tu cuenta en todos los dispositivos?"))
    if(!ok) return
    persist(copy,true)
    const last=rowsByDate(copy.rows).at(-1)
    selectPeriod(last?last.date.slice(0,7):localTime().slice(0,7))
  }catch(error){alert("No se pudo importar. "+error.message)}
  finally{event.target.value=""}
}
window.addEventListener("storage",event=>{
  if((event.key===storageKey || event.key===null) && !document.querySelector("dialog[open]")){
    if(reload()){render();afterSave()}
  }
})
// El fragmento del enlace se procesa en el navegador. No se guarda en GitHub.
const billKeys=["price","tax","vat","peak","valley","peakRate","valleyRate","surplus"]
function parseBill(text){
  const [month,...values]=text.split(",")
  if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month) || values.length!==9 ||
     values.some(v=>!/^\d+(\.\d{1,10})?$/.test(v) || Number(v)>1000000)) return null
  const config=Object.fromEntries(billKeys.map((key,i)=>[key,Number(values[i])]))
  if(config.vat>100 || config.tax>100) return null
  return {month,config,total:Number(values[8])}
}
function displayBills(){
  const target=$("bills")
  target.replaceChildren()
  target.hidden=!state.bills?.length
  if(target.hidden) return
  target.append(element("summary","Facturas de luz · "+state.bills.length))
  for(const bill of state.bills){
    const entry=element("p")
    const month=new Date(bill.month+"-01T12:00").toLocaleString("es-ES",{month:"long",year:"numeric"})
    entry.append(element("b",month+" · "+money(Math.round(bill.total*100))),
      element("small","Total de la vivienda · "+fmt(homeRate(bill.config),6)+" €/kWh con impuestos"))
    target.append(entry)
  }
}
function importBills(){
  if(!location.hash.startsWith("#luz=")) return
  const bills=location.hash.slice(5).split("_").map(parseBill)
  if(!bills.length || bills.includes(null) || bills.length>60){
    showMessage("El enlace de tarifa está incompleto.")
    return
  }
  const byMonth=new Map((state.bills||[]).map(b=>[b.month,b]))
  for(const bill of bills) byMonth.set(bill.month,bill)
  const sorted=[...byMonth.values()].sort((a,b)=>b.month.localeCompare(a.month))
  const latest=sorted[0]
  const clean=()=>history.replaceState(null,"",location.pathname+location.search)
  if(JSON.stringify(sorted)===JSON.stringify(state.bills) && billKeys.every(k=>state.config[k]===latest.config[k])){
    clean()
    showMessage("La tarifa ya estaba guardada en este navegador.")
    return
  }
  const prompt="Importar "+bills.length+" factura(s) de luz en "+(storageKey===guestKey?"este navegador":"tu cuenta")+" y usar la tarifa de "+latest.month+" para nuevas cargas en casa ("+fmt(homeRate(latest.config),6)+" €/kWh). ¿Continuar?"
  if(!confirm(prompt)){clean();return}
  try{
    persist({...state,bills:sorted,config:{...state.config,...latest.config}})
    clean()
    render()
    showMessage("Tarifa de casa actualizada. Consulta las facturas en Ajustes.")
  }catch(error){showMessage(error.message)}
}

function importCharges(){
  if(!location.hash.startsWith("#cargas=")) return
  const clean=()=>history.replaceState(null,"",location.pathname+location.search)
  try{
    const parts=location.hash.slice(8).split("_")
    if(parts.length>100) throw Error("El enlace contiene demasiadas cargas.")
    const batch=parts.map(value=>parseReceipt(value,state.config))
    const fresh=[]
    for(const row of batch){
      const matches=r=>r.id===row.id || (r.place==="Fuera" && r.date===row.date)
      if(!state.rows.some(matches) && !fresh.some(matches)) fresh.push(row)
    }
    const total=aggregate(fresh)
    const summary=fresh.length+" "+(fresh.length===1?"recarga":"recargas")+" · "+fmt(total.energy)+" kWh · "+money(total.cents)
    const skipped=batch.length-fresh.length
    const note=skipped?" Ya registradas en este navegador o repetidas en el enlace: "+skipped+".":""
    if(fresh.length){
      if(!confirm("¿Añadir al historial de "+(storageKey===guestKey?"este navegador":"tu cuenta")+"?\n"+summary+"\nSe conservarán los registros anteriores."+note)){
        clean()
        return
      }
      persist({...state,rows:[...state.rows,...fresh]})
    }
    clean()
    selectPeriod(rowsByDate(batch).at(-1).date.slice(0,7))
    showMessage(fresh.length?"Importación completada · "+summary+note:"Estas recargas ya están guardadas.")
  }catch(error){
    showMessage(error instanceof URIError?"El enlace de recargas está incompleto.":error.message)
  }
}
function importLink(){
  importBills()
  importCharges()
}
window.addEventListener("hashchange",importLink)
reload()
render()
