const assert=require('node:assert/strict')
global.userIntent=require('../src/intent')
global.localDialogue=require('../src/dialogue')
const ledger=require('../src/ledger')
const chat=require('../src/agent')
const book=require('../src/book')
const sample=require('../acceptance/sample.json')
const call=(name,args)=>({tool_calls:[{id:'call-1',type:'function',function:{name,arguments:typeof args==='string'?args:JSON.stringify(args)}}]})
const meal={category:'餐饮',direction:'expense',amount:30}
const today='2026-12-18'
let data=book.empty(sample)
const engine=ledger(()=>data,n=>{book.validate(n,today);data=n},today)
async function test(){
 const local=chat(engine)
 const first=await local.send('晚餐30',false)
 assert.ok(engine.commit(first.token))
 local.event(first.title)
 for(const turn of ['昨天早餐','记两笔：地铁4，早餐','聚餐60三人AA','晚餐30']){
   await local.send(turn,false)
   const result=await local.send('撤销',false)
   assert.ok(!result.token,turn)
   assert.equal(data.entries.length,1)
 }
 const undo=await local.send('撤销上一笔',false)
 engine.mode(true)
 assert.equal(engine.commit(undo.token),false)
 engine.mode(false)
 assert.equal(data.entries.length,1)
 assert.ok((await local.send('地铁30',false)).token)
 let steps=0
 const leak=chat(engine,async(messages,tools)=>{
   assert.ok(!tools.some(x=>x.function.name==='query'))
   assert.equal(++steps,1)
   return call('query',{month:'2026-11'})
 })
 const refused=await leak.send('晚餐26',true)
 assert.ok(!refused.token&&!refused.notes.length)
 assert.equal(steps,1)
 const switchIntent=chat(engine,async(messages,tools)=>{
   assert.deepEqual(tools.map(t=>t.function.name),['query'])
   return call('add',meal)
 })
 assert.ok(!(await switchIntent.send('查查上个月餐饮30元那一笔',true)).token)
 const repeated=chat(engine,async()=>call('query',{}))
 const limited=await repeated.send('查查这个月支出',true)
 assert.equal(limited.notes.length,1)
 assert.match(limited.message,/停止/)
 for(const args of [
  '{"direction":"expense","category":"餐饮","amount":999,"amount":30}',
  '{"direction":"expense","category":"餐饮","amount":999,"\\u0061mount":30}',
  '{','[]','null',' '.repeat(8200)+'{}',{...meal,method:'invented'},{...meal,direction:'refund'},{...meal,authorized:true}
 ]){
  const malformed=chat(engine,async()=>call('add',args))
  await assert.rejects(malformed.send('晚餐30',true))
 }
 const pretend=chat(engine,async()=>({content:'已经为你保存，已写入。'}))
 const display=await pretend.send('午饭30',true)
 assert.ok(!display.token&&!display.message.includes('已写入'))
 let totals=0
 for(const verb of ['外卖','打车','挂号','电影票','买书','买衣服','房租']){
  for(const phrase of ['请勿写入','暂时别记','演示一下','查下有没有','只是报价','明天要','未付款','支付失败','只是个例子','计划','我想知道','这个月还能花多少']){
   for(const method of ['微信','支付宝','现金']){
    const denied=await local.send(phrase+verb+method+'32元',false)
    assert.ok(!denied.token,phrase+verb+method)
    local.clear()
    totals++
   }
  }
 }
 assert.equal(data.entries.length,1)
 console.log('PASS trusted undo target, constrained tools, duplicate JSON, false claims and '+totals+' negative variants')
}
test()
