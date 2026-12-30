"use strict"
;(()=>{
const project="https://xsrrqnvvhhpfwoyssqlk.supabase.co"
const publishable="sb_publishable_lB8v8763EnxZSNZwQ2dxvQ_eBwI4PpQ"
const panel=$("account")
let service,account=null,busy=false,dirty=false,blocked=false,ready=false,authBusy=false
let pendingTransfer=null
let timer
const blank=()=>({version:1,config:{...defaults},rows:[]})
function note(label,message="",warn=false){
  $("accountButton").textContent=label
  $("accountButton").dataset.tone=$("cloudNote").dataset.tone=warn?"warn":""
  $("cloudNote").textContent=message
  $("saveMode").textContent=account?"Mi cuenta · "+label:"Los registros se guardan en este navegador."
  const openCount=state.rows.filter(r=>r.pending).length
  $("syncSummary").textContent=(state.rows.length-openCount)+" cargas"+(openCount?" · "+openCount+" en curso":"")+" · "+money(aggregate(state.rows).cents)+" · "+(state.bills?.length||0)+" facturas"
}
function localData(){
  const raw=localStorage.getItem(guestKey)
  if(!raw) return null
  const data=JSON.parse(raw)
  if(!validState(data)) throw Error("Revisa la copia local antes de importarla.")
  return sameData(data,blank())?null:{raw,data}
}
function accountView(){
  $("connected").hidden=!account
  $("login").hidden=!!account
  $("identity").textContent=account?.email||""
  $("transfer").hidden=true
  if(account){
    try{
      const guest=localData()
      if(guest){
        $("transfer").textContent="Incorporar datos locales ("+guest.data.rows.length+" cargas)"
        $("transfer").hidden=false
      }
    }catch{note("Revisar datos","No se puede leer el historial local.",true)}
  }
}
function controls(){
  $("refreshCloud").disabled=$("transfer").disabled=busy||authBusy
  $("logout").disabled=busy||authBusy
  $("loginSubmit").disabled=!service||authBusy||!ready
}
function schedule(){
  if(!account || !ready) return
  dirty=true
  blocked=false
  note("Pendiente","Cambios guardados en este dispositivo. Sincronizando…")
  clearTimeout(timer)
  timer=setTimeout(()=>sync(),100)
}
afterSave=schedule
function describe(value){
  if(!value) return "eliminado"
  if(value.date) return [value.date.replace("T"," "),value.pending?"En curso":money(value.cents),value.km==null?"sin km":value.km+" km", (value.start??"—")+" % → "+(value.end??"—")+" %",value.provider].join(" · ")
  if(value.month) return value.month+" · "+fmt(value.total)+" €"
  return fmt(value.capacity,1)+" kWh · "+(value.price==null?"sin tarifa":fmt(homeRate(value),6)+" €/kWh")
}
function chooseCopy({label,local,remote}){
  const detail="Hay dos cambios en "+label+".\nEste dispositivo · "+describe(local)+"\nNube · "+describe(remote)
  if(confirm(detail+"\n\n¿Conservar el cambio de este dispositivo?")) return "local"
  if(confirm("¿Usar el cambio de la nube? Cancela para mantener ambas copias pendientes.")) return "remote"
  throw Error("Queda un conflicto por resolver. Pulsa Sincronizar ahora para revisarlo.")
}
function adapter(uid){
  const table=()=>service.from("kilovuelta")
  const check=()=>{
    if(account?.id!==uid) throw Error("La sesión ha cambiado.")
  }
  return {
    async read(){
      check()
      const {data,error}=await table().select("revision,data").eq("owner_id",uid).maybeSingle()
      if(error) throw Error("No se pudo leer la nube. Comprueba tu conexión y tu sesión.")
      return data
    },
    async write(revision,data){
      check()
      const query=revision===null?table().insert({data}):
        table().update({data}).eq("owner_id",uid).eq("revision",revision)
      const result=await query.select("revision,data").maybeSingle()
      if(result.error?.code==="23505") return null
      if(result.error) throw Error("No se pudo guardar en la nube. Los cambios siguen en este navegador.")
      return result.data
    }
  }
}
async function sync(manual=false){
  if(!account || !ready || busy || authBusy || (blocked && !manual)) return
  if(document.querySelector("dialog[open]:not(#account)")) return
  const uid=account.id
  busy=true
  dirty=false
  controls()
  const before=snapshot
  try{
    if(localStorage.getItem(storageKey)!==before) throw Error("El historial cambió en otra pestaña. Actualiza la página.")
    if(manual || !cloudBase || !sameData(state,cloudBase)) note("Sincronizando…")
    const result=await reconcileHistory({base:cloudBase,local:state,defaults,...adapter(uid),decide:manual?chooseCopy:undefined})
    if(account?.id!==uid) return
    if(before!==snapshot){
      dirty=true
      return
    }
    const changed=!sameData(state,result.data)
    if(changed && document.querySelector("dialog[open]:not(#account)")){
      dirty=true
      return
    }
    if(changed || !sameData(cloudBase,result.data)){
      persist(result.data,false,true)
      if(changed) render()
    }
    blocked=false
    if(pendingTransfer){
      if(localStorage.getItem(guestKey)===pendingTransfer) localStorage.removeItem(guestKey)
      pendingTransfer=null
    }
    note("Sincronizado","Actualizado a las "+localTime().slice(11)+". Los cambios se guardan automáticamente.")
    accountView()
  }catch(error){
    if(account?.id!==uid) return
    blocked=/pendientes|conflicto|dos cargas|kilometraje/.test(error.message)
    note(blocked?"Revisar cambios":"Sin sincronizar",error.message,true)
  }finally{
    busy=false
    controls()
    if(dirty && !document.querySelector("dialog[open]:not(#account)")) schedule()
  }
}
function refresh(){
  if(!document.hidden && account) sync()
}
function switchAccount(user){
  clearTimeout(timer)
  pendingTransfer=null
  account=user
  window.kvSolar?.connect(service,user?.id)
  blocked=dirty=false
  storageKey=user?guestKey+".account."+user.id:guestKey
  state=blank()
  snapshot=null
  cloudBase=null
  if(!reload()){
    note("Revisar datos","No se pudo leer la copia de este navegador.",true)
    ready=false
  }
  render()
  accountView()
  controls()
  if(account){
    note("Sincronizando…")
    sync()
  }else note("Iniciar sesión")
}
$("accountButton").onclick=()=>{
  accountView()
  panel.showModal()
  if(account) refresh()
}
$("refreshCloud").onclick=()=>sync(true)
$("transfer").onclick=async()=>{
  if(!account || busy) return
  try{
    const guest=localData()
    if(!guest) return accountView()
    if(!confirm("¿Mover a "+account.email+" las "+guest.data.rows.length+" cargas, las facturas y los ajustes de este navegador? Se combinarán con los datos de tu cuenta. Cuando se guarden, dejarán de aparecer sin iniciar sesión.")) return
    const next=mergeHistory(null,guest.data,state,defaults,chooseCopy)
    persist(next)
    pendingTransfer=guest.raw
    render()
    await sync(true)
  }catch(error){note("Revisar cambios",error.message,true)}
}
$("login").onsubmit=async event=>{
  event.preventDefault()
  if(!service || authBusy || account || !ready) return
  authBusy=true
  controls()
  note("Entrando…")
  try{
    const email=$("loginEmail").value.trim()
    const password=$("loginPassword").value
    $("loginPassword").value=""
    const {data,error}=await service.auth.signInWithPassword({email,password})
    if(error || !data.session) throw Error()
    authBusy=false
    switchAccount(data.session.user)
  }catch{
    note("Iniciar sesión","No se pudo iniciar sesión. Revisa tu correo, la contraseña y la conexión.",true)
  }finally{
    authBusy=false
    controls()
  }
}
panel.addEventListener("close",()=>{$("loginPassword").value=""})
$("logout").onclick=async()=>{
  if(!account || busy || authBusy) return
  if(!sameData(state,cloudBase) && !confirm("Hay cambios pendientes. Se quedarán guardados en este dispositivo hasta que vuelvas a entrar con tu cuenta. ¿Cerrar sesión?")) return
  authBusy=true
  const key=storageKey
  try{
    controls()
    const {error}=await service.auth.signOut({scope:"local"})
    if(error) throw error
    if(sameData(state,cloudBase) && localStorage.getItem(key)===snapshot) localStorage.removeItem(key)
    switchAccount(null)
    $("loginEmail").value=""
    panel.close()
  }catch{
    note("Revisar sesión","No se pudo cerrar la sesión. Comprueba tu conexión.",true)
  }finally{authBusy=false;controls()}
}
window.addEventListener("online",refresh)
window.addEventListener("focus",refresh)
document.addEventListener("visibilitychange",refresh)
document.addEventListener("close",()=>{if(dirty) refresh()},true)
setInterval(refresh,30000)

async function connect(){
  try{
    service=window.supabase.createClient(project,publishable,{auth:{storageKey:"kilovuelta.auth.v1",persistSession:true,autoRefreshToken:true,detectSessionInUrl:false}})
    const {data,error}=await service.auth.getSession()
    if(error) throw error
    ready=true
    if(data.session && document.querySelector("dialog[open]:not(#account)")) {
      note("Recargar","Cierra el formulario y actualiza la página para usar tu cuenta.",true)
      ready=false
      controls()
      return
    }
    switchAccount(data.session?.user??null)
    service.auth.onAuthStateChange((event,session)=>{
      if(authBusy || event==="INITIAL_SESSION") return
      if((session?.user.id??null)!==(account?.id??null)) location.reload()
    })
    if(account && !$("transfer").hidden && !document.querySelector("dialog[open]")) panel.showModal()
  }catch{
    note("Sin conexión","No se pudo conectar con Supabase. Actualiza la página para volver a intentarlo.",true)
  }
  if(ready || !service) importLink()
}
controls()
const sdk=document.createElement("script")
sdk.src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.1"
function fallback(){
  const alternate=document.createElement("script")
  alternate.src="https://unpkg.com/@supabase/supabase-js@2"
  alternate.onload=connect
  alternate.onerror=()=>{note("Sin conexión","No se cargó la sincronización. Actualiza la página con internet.",true);importLink()}
  document.head.append(alternate)
}
sdk.onload=()=>window.supabase?.createClient?connect():fallback()
sdk.onerror=fallback
document.head.append(sdk)
})()
