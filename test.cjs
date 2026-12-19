const assert=require('node:assert/strict')
const agent=require('./src/ledger')
global.localDialogue=require('./src/dialogue')
const conversation=require('./src/agent')
const broker=require('./server.cjs')
let now=0,data=structuredClone(require('./acceptance/sample.json'))
const a=agent(()=>data,d=>data=d,'2026-12-18',()=>now)
const dinner=()=>a.propose({tool:'add',category:'餐饮',amount:36.5}).token
assert.equal(a.propose({tool:'query',category:'餐饮'}).remaining,17950)
assert.equal(a.propose({tool:'add',category:'餐饮',amount:28}).duplicate,true)
const stale=dinner()
now+=120000
assert.equal(a.commit(stale),false)
const token=dinner()
assert.ok(a.commit(token))
assert.equal(a.commit(token),false)
assert.ok(a.commit(a.propose({tool:'edit',amount:26.5,method:'alipay'}).token))
assert.equal(data.entries.at(-1).method,'alipay')
assert.equal(data.entries.length,22)
assert.ok(a.undo())
assert.equal(data.entries.at(-1).amountFen,3650)
a.mode(true)
assert.equal(dinner(),undefined)
a.mode(false)
assert.ok(a.commit(a.propose({tool:'budget',category:'餐饮',amount:800}).token))
assert.equal(a.propose({tool:'query',category:'餐饮'}).remaining,-5700)
data.entries.at(-1).amountFen++
assert.equal(a.undo(),false)
assert.equal(a.propose({tool:'add',category:'餐饮',amount:1,confirmed:true}).token,undefined)
const call=(name,args)=>({tool_calls:[{type:'function',id:'t1',function:{name,arguments:JSON.stringify(args)}}]})
async function run(){
  const queue=[call('query',{month:'2026-11'}),call('query',{month:'2026-12'}),{content:'核对完成'},
    call('add',{direction:'income',category:'工资',amount:31}),call('add',{direction:'income',category:'工资',amount:30,approved:true})]
  const chat=conversation(a,async(messages,tools)=>{
    if(!queue.length)throw Error('unexpected')
    assert.ok(!tools.some(t=>t.function.name==='commit'))
    return queue.shift()
  })
  assert.equal((await chat.send('比较收支',true)).notes.length,2)
  const preview=await chat.send('工资31',true)
  assert.ok(preview.token)
  assert.equal(data.entries.length,22)
  await assert.rejects(chat.send('工资30',true))
  assert.equal(a.commit(preview.token),false)
  let finish
  const delayed=conversation(a,()=>new Promise(r=>finish=r))
  const pending=delayed.send('晚饭30',true)
  delayed.cancel()
  finish(call('add',{direction:'expense',category:'餐饮',amount:30}))
  assert.equal(await pending,undefined)
  assert.ok(!(await chat.send('晚饭',false)).token)
  assert.ok((await chat.send('32元',false)).token)
  assert.equal((await chat.send('晚餐36.5先别记',false)).token,undefined)
  const origin='http://127.0.0.1:47839'
  let seen=false
  const server=broker(47839,async(url,options)=>{
    seen=options.headers.Authorization==='Bearer dummy-test-key'&&!options.body.includes('dummy-test-key')
    return Response.json({choices:[{message:{content:'test'}}]})
  })
  try{
    const post=(route,body,site=origin)=>fetch(origin+'/'+route,{method:'POST',headers:{origin:site,'Content-Type':'application/json'},body:JSON.stringify(body)})
    assert.equal((await post('session',{},'https://example.org')).status,403)
    const {id}=await (await post('session',{provider:'openai',model:'demo',key:'dummy-test-key'})).json()
    assert.ok(id)
    assert.equal((await post('chat',{id,messages:[],tools:[]})).status,200)
    assert.ok(seen)
    await post('close',{id})
    assert.equal((await post('chat',{id,messages:[],tools:[]})).status,401)
  }finally{server.close()}
  console.log('PASS ledger, agent, isolation, session broker')
}
run()
