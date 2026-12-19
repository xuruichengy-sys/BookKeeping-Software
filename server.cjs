// Local single-user broker. Never serve project files, persist keys, or follow redirects.
const http=require('node:http')
const fs=require('node:fs')
const {randomUUID}=require('node:crypto')
const providers={openai:'https://api.openai.com/v1/chat/completions',deepseek:'https://api.deepseek.com/chat/completions'}
function broker(port=47831, request=fetch){
  const sessions=new Map(), origin='http://127.0.0.1:'+port
  const server=http.createServer(async(req,res)=>{
    res.setHeader('Cache-Control','no-store')
    res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src blob: data:; connect-src 'self'; frame-ancestors 'none'; form-action 'none'; base-uri 'none'")
    res.setHeader('X-Content-Type-Options','nosniff')
    const send=(status,data={})=>{
      if(!res.headersSent)res.writeHead(status,{'Content-Type':'application/json'}).end(JSON.stringify(data))
    }
    if(req.headers.host!==origin.slice(7))return send(403)
    if(req.method==='GET' && req.url==='/'){
      res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'})
      return res.end(fs.readFileSync(__dirname+'/index.html'))
    }
    if(req.method!=='POST'||req.headers.origin!==origin||req.headers['content-type']!=='application/json')return send(403)
    try{
      const chunks=[]
      let size=0
      for await(const chunk of req){
        size+=chunk.length
        if(size>4500000)return send(413)
        chunks.push(chunk)
      }
      const body=JSON.parse(Buffer.concat(chunks).toString())
      if(req.url==='/session'){
        const {provider,key,model}=body
        if(!Object.hasOwn(providers,provider)||typeof key!=='string'||!/^\S{8,512}$/.test(key)||
          typeof model!=='string'||!/^[-\w.]{1,80}$/.test(model))return send(400)
        const id=randomUUID()
        sessions.set(id,{provider,key,model,expires:Date.now()+1800000})
        return send(200,{id})
      }
      const s=sessions.get(body.id)
      if(!s||Date.now()>=s.expires)return send(410)
      if(req.url==='/close'){sessions.delete(body.id);return send(200)}
      if(req.url!=='/chat'||!Array.isArray(body.messages)||!Array.isArray(body.tools))return send(400)
      if(s.busy)return send(409)
      s.busy=true
      const abort=new AbortController()
      res.on('close',()=>abort.abort())
      const timer=setTimeout(()=>abort.abort(),45000)
      try{
        const response=await request(providers[s.provider],{
          method:'POST',redirect:'error',signal:abort.signal,
          headers:{Authorization:'Bearer '+s.key,'Content-Type':'application/json'},
          body:JSON.stringify({model:s.model,messages:body.messages,tools:body.tools,
            ...(s.provider==='deepseek'?{max_tokens:1500,thinking:{type:'disabled'}}:{max_completion_tokens:2400})})
        })
        if(!response.ok)return send(response.status===410?502:response.status)
        const answer=(await response.json()).choices?.[0]
        if(!answer?.message||answer.finish_reason==='length')return send(502)
        if(!sessions.has(body.id)||Date.now()>=s.expires)return send(401)
        return send(200,{message:answer.message})
      }finally{clearTimeout(timer);s.busy=false}
    }catch(e){send(e.name==='AbortError'?504:502)}
  })
  const cleanup=setInterval(()=>{for(const [id,s] of sessions)if(Date.now()>=s.expires)sessions.delete(id)},15000)
  cleanup.unref()
  server.on('close',()=>{clearInterval(cleanup);sessions.clear()})
  return server.listen(port,'127.0.0.1')
}
if(require.main===module){
  broker().on('listening',()=>{
    console.log('http://127.0.0.1:47831/  (Ctrl+C to stop)')
    if(process.platform==='win32')require('node:child_process').execFile('explorer.exe',['http://127.0.0.1:47831/'])
  })
}
module.exports=broker
