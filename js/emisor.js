"use strict"
;(()=>{
  const byId=id=>document.getElementById(id)
  const hex=bytes=>Array.from(bytes,b=>b.toString(16).padStart(2,"0")).join("")
  byId("make").onclick=async()=>{
    byId("make").disabled=true
    const key=hex(crypto.getRandomValues(new Uint8Array(32)))
    const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(key))
    byId("hash").textContent=hex(new Uint8Array(digest)).match(/.{8}/g).join(" ")
    byId("result").hidden=false
    byId("copy").onclick=async()=>{
      try{
        await navigator.clipboard.writeText("kilovuelta_solar_key: "+JSON.stringify(key))
        byId("feedback").textContent="Línea copiada. Borra el portapapeles después de pegarla."
      }catch{
        byId("feedback").textContent="Activa el permiso para copiar en el navegador."
      }
    }
  }
})()
