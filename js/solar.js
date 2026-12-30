"use strict"
;(()=>{
 const el=id=>document.getElementById(id)
 const card=el("solar")
 const clock=new Intl.DateTimeFormat("es-ES",{hour:"2-digit",minute:"2-digit",timeZone:"Europe/Madrid"})
 const date=new Intl.DateTimeFormat("es-ES",{day:"numeric",month:"short",timeZone:"Europe/Madrid"})
 const number=new Intl.NumberFormat("es-ES")
 let current=null
 function draw(){
   if(!current) return
   const {reading,failed,ready}=current
   const stamp=Date.parse(reading?.sampled_at)
   const age=Date.now()-stamp
   const valid=reading && Number.isInteger(reading.watts) && reading.watts>=0 &&
     reading.watts<=5000 && Number.isFinite(stamp)
   const live=valid && age>=-30000 && age<180000 && !failed
   card.dataset.live=live?"yes":"no"
   el("pvValue").textContent=live?number.format(reading.watts)+" W":"—"
   el("pvStamp").textContent=valid?
     (live?"Lectura · "+clock.format(stamp):"Última señal · "+date.format(stamp)+" · "+clock.format(stamp)):"Home Assistant"
   el("pvState").textContent=failed?"Sin conexión":live?"En directo":
     !ready?"Conectando":valid?"Sin datos recientes":"Esperando al inversor"
 }
 async function refresh(){
   const ctx=current
   if(!ctx || ctx.loading || document.hidden) return
   ctx.loading=true
   const abort=new AbortController()
   const timer=setTimeout(()=>abort.abort(),12000)
   try{
     const {data,error}=await ctx.client.from("kilovuelta_solar")
       .select("watts,sampled_at").eq("owner_id",ctx.id).abortSignal(abort.signal).maybeSingle()
     if(error) throw error
     ctx.reading=data
     ctx.failed=false
   }catch{ctx.failed=true}
   finally{
     clearTimeout(timer)
     ctx.ready=true
     ctx.loading=false
     if(ctx===current) draw()
   }
 }
 function connect(client,id){
   current=null
   card.hidden=true
   card.querySelector("details").open=false
   el("pvValue").textContent="—"
   el("pvStamp").textContent="Home Assistant"
   el("pvState").textContent="Conectando"
   if(!id) return
   current={client,id}
   card.hidden=false
   draw()
   refresh()
 }
 window.kvSolar={connect}
 document.addEventListener("visibilitychange",()=>{draw();refresh()})
 window.addEventListener("online",refresh)
 window.addEventListener("offline",()=>{if(current){current.failed=true;draw()}})
 window.addEventListener("pageshow",refresh)
 setInterval(refresh,30000)
 setInterval(()=>{if(!document.hidden)draw()},10000)
})()
