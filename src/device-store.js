// The conversation engine never receives the transport or storage handles.
function credentialService(){
  const native=location.origin==='https://appassets.androidplatform.net' && globalThis.LedgerDevice
  const available=!!native || location.origin==='http://127.0.0.1:47831'
  const listeners=new Map()
  if(native)globalThis.ledgerResult=(id,status,result)=>{
    listeners.get(id)?.(status,result)
  }
  async function post(route,body,signal){
    if(!available)throw Error('offline')
    if(native)return new Promise((resolve,reject)=>{
      const id=crypto.randomUUID()
      const finish=(status,result)=>{
        listeners.delete(id)
        signal?.removeEventListener('abort',cancel)
        clearTimeout(timeout)
        if(status===200)resolve(result)
        else reject(Error(String(status)))
      }
      const cancel=()=>{finish(499);native.abort(id)}
      const timeout=setTimeout(()=>{finish(504);native.abort(id)},50000)
      signal?.addEventListener('abort',cancel,{once:true})
      listeners.set(id,finish)
      try{native.post(id,route,JSON.stringify(body))}catch{finish(500)}
    })
    const res=await fetch('/'+route,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal,keepalive:route==='close',redirect:'error'})
    if(!res.ok)throw Error(String(res.status))
    return res.json()
  }
  // The browser edition uses an origin-bound, non-exportable key. This is not
  // protection from scripts running under this origin or a compromised device.
  async function storage(op,value){
    const db=await new Promise((resolve,reject)=>{
      const req=indexedDB.open('yiyezhang-device',1)
      req.onupgradeneeded=()=>req.result.createObjectStore('vault')
      req.onerror=req.onblocked=()=>reject(Error('storage'))
      req.onsuccess=()=>resolve(req.result)
    })
    try{
      return await new Promise((resolve,reject)=>{
        const tx=db.transaction('vault',op==='get'?'readonly':'readwrite')
        const s=tx.objectStore('vault')
        const req=op==='get'?s.get('provider'):op==='put'?s.put(value,'provider'):s.delete('provider')
        tx.oncomplete=()=>resolve(req.result)
        tx.onabort=()=>reject(Error('storage'))
      })
    }finally{db.close()}
  }
  async function save(config){
    const wrap=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt'])
    const iv=crypto.getRandomValues(new Uint8Array(12))
    const data=new TextEncoder().encode(JSON.stringify(config))
    const sealed=await crypto.subtle.encrypt({name:'AES-GCM',iv},wrap,data)
    await storage('put',{wrap,iv,sealed})
  }
  async function load(){
    const box=await storage('get')
    if(!box)return null
    return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt(
      {name:'AES-GCM',iv:box.iv},box.wrap,box.sealed)))
  }
  async function connect(config,remember){
    if(native)return post('session',{...config,remember})
    const {id}=await post('session',config)
    try{
      if(remember)await save(config)
      else await storage('delete')
    }catch{
      await post('close',{id}).catch(()=>{})
      throw Error('storage')
    }
    return {id,model:config.model,provider:config.provider}
  }
  async function restore(){
    if(!available)return null
    if(native)return post('restore',{})
    const config=await load()
    if(!config)return null
    const {id}=await post('session',config)
    return {id,model:config.model,provider:config.provider}
  }
  return {available,connect,restore,post,forget:()=>native?post('forget',{}):storage('delete')}
}
