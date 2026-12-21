// Solo se ofrecen valores con unidades reconocibles. El usuario decide qué aplicar.
function photoValues(text){
  const found=[]
  function add(name,label,pattern,parse=raw=>Number(raw.replace(",","."))){
    const match=text.match(pattern)
    if(match){
      const value=parse(match[1])
      if(Number.isFinite(value)) found.push({name,label,value})
    }
  }
  add("km","Odómetro (km)",/(\d{1,3}(?:[. ]\d{3})+|\d+)\s*km\b(?!\s*\/)/i,s=>Number(s.replace(/[. ]/g,"")))
  add("measured","Energía (kWh)",/(\d+(?:[.,]\d+)?)\s*kwh\b/i)
  add("rate","Precio (€/kWh)",/(\d+(?:[.,]\d+)?)\s*€\s*\/\s*kwh/i)
  const time=text.match(/(\d+)\s*h(?:oras?)?\s*(\d{1,2})?\s*(?:min)?/i)
  if(time) found.push({name:"minutes",label:"Minutos",value:Number(time[1])*60+Number(time[2]||0)})
  else add("minutes","Minutos",/(\d+)\s*min/i)
  const levels=Array.from(text.matchAll(/\b(100|\d{1,2})\s*%/g),m=>Number(m[1]))
  for(const value of new Set(levels)){
    found.push({name:"start",label:"Batería inicial (%)",value},{name:"end",label:"Batería final (%)",value})
  }
  return found
}

function setupPhoto(form){
  const photo=document.getElementById("photo")
  const image=document.getElementById("image")
  const start=document.getElementById("recognize")
  const status=document.getElementById("ocrStatus")
  const suggestions=document.getElementById("suggestions")
  const initial=status.textContent
  let url,reader
  function reset(){
    if(url) URL.revokeObjectURL(url)
    url=null
    image.hidden=true
    image.removeAttribute("src")
    start.disabled=true
    suggestions.replaceChildren()
    status.textContent=initial
  }
  function loadReader(){
    if(window.Tesseract) return Promise.resolve()
    if(!reader) reader=new Promise((resolve,reject)=>{
      const script=document.createElement("script")
      script.src="https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js"
      script.onload=resolve
      script.onerror=()=>{reader=null;reject(new Error("lector"))}
      document.head.append(script)
    })
    return reader
  }
  photo.onchange=()=>{
    reset()
    if(!photo.files[0]) return
    url=URL.createObjectURL(photo.files[0])
    image.src=url
    image.hidden=false
    start.disabled=false
  }
  form.closest("dialog").addEventListener("close",()=>{reset();photo.value=""})
  start.onclick=async()=>{
    const active=url
    if(!active) return
    const file=photo.files[0]
    start.disabled=true
    suggestions.replaceChildren()
    status.textContent="Leyendo la foto…"
    let worker
    try{
      await loadReader()
      if(active!==url) return
      worker=await window.Tesseract.createWorker("spa")
      if(active!==url) return
      const result=await worker.recognize(file)
      if(active!==url) return
      const values=photoValues(result.data.text)
      status.textContent=values.length?"Pulsa cada dato que quieras usar y revísalo antes de guardar.":"No se reconocieron datos con unidades. Puedes completar la carga a mano."
      for(const {name,label,value} of values){
        const button=document.createElement("button")
        button.type="button"
        button.textContent=label+" · "+value.toLocaleString("es-ES",{maximumFractionDigits:6})
        button.onclick=()=>{
          form.elements.namedItem(name).value=value
          form.dispatchEvent(new Event("input",{bubbles:true}))
        }
        suggestions.append(button)
      }
    }catch{
      if(active===url) status.textContent="No se pudo leer la imagen. Puedes transcribirla desde la vista previa."
    }finally{
      if(active===url) start.disabled=false
      if(worker) await worker.terminate()
    }
  }
}
