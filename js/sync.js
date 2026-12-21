// Se carga después de calculos.js. Los objetos JSON pueden llegar con otro orden de claves.
function sameData(a,b){
  if(a===b) return true
  if(!a || !b || typeof a!=="object" || typeof b!=="object" || Array.isArray(a)!==Array.isArray(b)) return false
  const keys=Object.keys(a)
  return keys.length===Object.keys(b).length && keys.every(k=>Object.hasOwn(b,k) && sameData(a[k],b[k]))
}

// base es la última copia compartida, o null la primera vez que se conecta un navegador.
// Un conflicto se presenta al usuario antes de escribir en cualquiera de las copias.
function mergeHistory(base,local,remote,defaults,decide){
  for(const copy of [local,remote,...(base?[base]:[])]){
    if(!validState(copy)) throw Error("El historial no es válido. Se conservan ambas copias.")
  }
  function choose(label,previous,left,right){
    if(sameData(left,right) || sameData(previous,left)) return right
    if(sameData(previous,right)) return left
    const resolution=decide?.({label,previous,local:left,remote:right})
    if(resolution==="local") return left
    if(resolution==="remote") return right
    throw Error("Cambios pendientes de revisar en "+label+".")
  }
  function combine(group,key){
    const [before,here,there]=[base,local,remote].map(data=>{
      const items=data?.[group]||[]
      const map=new Map(items.map(item=>[item[key],item]))
      if(map.size!==items.length) throw Error("Hay registros duplicados en el historial.")
      return map
    })
    const merged=[]
    for(const id of new Set([...there.keys(),...here.keys()])){
      const sample=here.get(id)??there.get(id)
      const label=group==="rows"?"la carga del "+sample.date.replace("T"," "):"la factura de "+sample.month
      const value=choose(label,before.get(id),here.get(id),there.get(id))
      if(value!==undefined) merged.push(value)
    }
    return merged
  }
  const config=choose("los ajustes",base?.config??defaults,local.config,remote.config)
  const rows=combine("rows","id")
  const bills=combine("bills","month").sort((a,b)=>b.month.localeCompare(a.month))
  // La misma carga manual puede tener identificadores distintos en dos navegadores.
  const knownSets=[local,remote].map(data=>new Set(data.rows.map(row=>row.id)))
  const seen=new Map()
  const unique=[]
  for(const row of rows){
    const key=JSON.stringify([row.date,row.place,row.km])
    const match=seen.get(key)
    if(match && !knownSets.some(ids=>ids.has(row.id) && ids.has(match.id))){
      if(sameData({...row,id:match.id},match)) continue
      throw Error("Revisa las dos cargas del "+row.date.replace("T"," ")+" antes de sincronizar.")
    }
    seen.set(key,row)
    unique.push(row)
  }
  const data={version:1,config,rows:unique}
  if(bills.length || local.bills || remote.bills) data.bills=bills
  if(!validState(data)) throw Error("Comprueba las fechas y el orden del kilometraje en los dos dispositivos.")
  return data
}

// El servidor debe comprobar la versión en la misma operación de escritura.
// write devuelve null si otro dispositivo se adelantó. No se sobrescribe su versión.
async function reconcileHistory({base,local,defaults,read,write,decide}){
  for(let attempt=0;attempt<3;attempt++){
    const current=await read()
    if(!current && base) throw Error("No se encuentra el historial vinculado a esta cuenta.")
    if(current && !Number.isSafeInteger(current.revision)) throw Error("Versión de historial no válida.")
    const data=mergeHistory(base,local,current?current.data:{version:1,config:defaults,rows:[]},defaults,decide)
    if(current && sameData(current.data,data)) return current
    const saved=await write(current?.revision??null,data)
    if(saved && Number.isSafeInteger(saved.revision) && sameData(saved.data,data)) return saved
    if(saved!==null) throw Error("No se ha podido confirmar la sincronización.")
  }
  throw Error("El historial está cambiando en otro dispositivo. Vuelve a intentarlo.")
}
