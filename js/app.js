"use strict"

const $=id=>document.getElementById(id)
const form=$("session")
const field=name=>form.elements.namedItem(name)
const storageKey="kilovuelta.ev3.v1"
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
let period=localTime().slice(0,7)
function reload(){
  try{
    snapshot=localStorage.getItem(storageKey)
    if(snapshot){
      const loaded=JSON.parse(snapshot)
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
function persist(next,replace=false){
  if(!validState(next)) throw new Error("Revisa las fechas, el precio y el orden del kilometraje.")
  const data=JSON.stringify(next)
  try{
    if(!replace && (localStorage.getItem(storageKey)!==snapshot || (snapshot && !validState(JSON.parse(snapshot))))){
      throw new Error("conflict")
    }
    localStorage.setItem(storageKey,data)
  }catch(error){
    if(error.message==="conflict") throw new Error("El historial ha cambiado. Cierra el formulario y actualiza la página antes de guardar.")
    throw new Error("No se pudo guardar en el navegador. Comprueba los permisos y el espacio disponible.")
  }
  snapshot=data
  state=next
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
  for(const [key,title,format] of [["cents","Más cara",money],["minutes","Más larga",duration]]){
    const best=rows.filter(r=>r[key]!=null).sort((a,b)=>b[key]-a[key])[0]
    const box=element("div")
    box.append(element("small",title),element("strong",best?format(best[key]):"—"))
    if(best) box.append(element("small",shortDate(best)+" · "+(best.provider||best.place)))
    $("highlights").append(box)
  }
}
function shortDate(row){
  return new Date(row.date).toLocaleDateString("es-ES",{day:"numeric",month:"short"})
}
function drawHistory(rows){
  const list=$("history")
  list.replaceChildren()
  if(!rows.length){
    list.append(element("p","No hay registros en el mes seleccionado."),action("Registrar carga",()=>openCharge()))
  }
  for(const row of [...rows].reverse()){
    const entry=element("details")
    const header=element("summary")
    const info=element("div")
    const amount=element("div")
    info.append(element("b",row.provider||"En casa"),element("small",shortDate(row)+" · "+row.date.slice(11)+" · "+fmt(row.km,0)+" km"))
    amount.append(element("b",money(row.cents)),element("small",(row.measured===null?"≈ ":"")+fmt(row.energy)+" kWh"))
    header.append(info,amount)
    const facts=[row.start+" % → "+row.end+" %",fmt(row.rate,5)+" €/kWh"]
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
function render(){
  displayBills()
  $("month").value=period
  $("next").disabled=period>=localTime().slice(0,7)
  $("setup").hidden=state.config.price!==null
  const rows=rowsByDate(state.rows)
  const month=rows.filter(r=>r.date.startsWith(period))
  const total=aggregate(month)
  $("metrics").replaceChildren(
    summaryTile("Gasto mensual",money(total.cents)),
    summaryTile("Energía",fmt(total.energy,1)+" kWh"),
    summaryTile("Sesiones",month.length),
    summaryTile("Km entre cargas",month.some(r=>r.delta!==null)?fmt(total.distance,0):"—")
  )
  drawChart(month)
  drawBreakdown(month,total)
  drawHistory(month)
  drawYear(rows)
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
  $("title").textContent=row?"Editar carga":"Nueva carga"
  $("delete").hidden=!row
  $("alert").textContent=""
  const now=localTime()
  field("date").max=now
  field("date").value=now
  if(row){
    for(const key of ["date","km","minutes","start","end","provider","place","measured","rate"]){
      field(key).value=row[key]??""
    }
  }
  form.querySelector("details").open=false
  updateEstimate()
  $("charge").showModal()
}
function draft(){
  const get=key=>field(key).valueAsNumber
  const place=field("place").value
  const outside=place==="Fuera"
  const provider=outside?field("provider").value.trim():""
  const measured=field("measured").value===""?null:get("measured")
  const minutes=field("minutes").value===""?null:get("minutes")
  const rate=field("rate").value===""&&!outside && sessionConfig.price!==null?homeRate(sessionConfig):get("rate")
  const start=get("start"),end=get("end")
  const {capacity,loss}=sessionConfig
  const {energy,cents}=estimate(start,end,capacity,loss,measured,rate,minutes)
  return {id:editing,date:field("date").value,km:get("km"),start,end,minutes,place,provider,measured,rate,energy,cents,config:sessionConfig}
}
function updateEstimate(){
  const row=draft()
  const outside=row.place==="Fuera"
  $("company").hidden=!outside
  field("provider").disabled=!outside
  for(const key of ["provider","rate","measured"]) field(key).required=outside
  field("rate").required=outside || sessionConfig.price===null
  field("rate").placeholder=field("rate").required?"Obligatorio":fmt(homeRate(sessionConfig),6)
  field("measured").placeholder=outside?"Según el recibo":"Opcional en casa"
  field("end").setCustomValidity(row.end<=row.start?"El porcentaje final debe ser mayor que el inicial.":"")
  const ready=row.energy>0 && (!outside||row.measured!==null) && !(row.end<=row.start)
  const amount=Number.isFinite(row.cents)?money(row.cents):"Añade el precio"
  $("estimate").textContent=ready?fmt(row.energy)+" kWh "+(row.measured===null?"estimados":"medidos")+" · "+amount:""
}
form.oninput=updateEstimate
field("place").onchange=()=>{
  field("rate").value=""
  updateEstimate()
}
field("date").onfocus=()=>{field("date").max=localTime()}
field("date").oninput=()=>{field("date").max=localTime()}
$("new").onclick=()=>openCharge()
form.onsubmit=event=>{
  event.preventDefault()
  const row=draft()
  row.id=editing??(crypto.randomUUID?.()??Date.now()+"-"+Math.random())
  const rows=state.rows.filter(r=>r.id!==editing)
  if(rows.some(r=>r.date===row.date && r.km===row.km)){
    $("alert").textContent="Ya hay una carga a esa hora con el mismo kilometraje."
    return
  }
  try{
    persist({...state,rows:[...rows,row]})
    $("charge").close()
    selectPeriod(row.date.slice(0,7))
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
    const ok=confirm("La copia contiene "+copy.rows.length+" cargas. ¿Sustituir los "+state.rows.length+" registros y la tarifa de este navegador?")
    if(!ok) return
    persist(copy,true)
    const last=rowsByDate(copy.rows).at(-1)
    selectPeriod(last?last.date.slice(0,7):localTime().slice(0,7))
  }catch(error){alert("No se pudo importar. "+error.message)}
  finally{event.target.value=""}
}
window.addEventListener("storage",event=>{
  if((event.key===storageKey || event.key===null) && !document.querySelector("dialog[open]")){
    if(reload()) render()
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
  const prompt="Importar "+bills.length+" factura(s) de luz en este navegador y usar la tarifa de "+latest.month+" para nuevas cargas en casa ("+fmt(homeRate(latest.config),6)+" €/kWh). ¿Continuar?"
  if(!confirm(prompt)){clean();return}
  try{
    persist({...state,bills:sorted,config:{...state.config,...latest.config}})
    clean()
    render()
    showMessage("Tarifa de casa actualizada. Consulta las facturas en Ajustes.")
  }catch(error){showMessage(error.message)}
}

reload()
render()
importBills()
window.addEventListener("hashchange",importBills)
