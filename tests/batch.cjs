const assert=require('node:assert/strict')
const book=require('../src/book')
const ledger=require('../src/ledger')
global.localDialogue=require('../src/dialogue')
global.userIntent=require('../src/intent')
const conversation=require('../src/agent')
const today='2026-12-18'
const base=require('../acceptance/sample.json')
let data=structuredClone(base),count=0,fail=false
const engine=ledger(()=>data,d=>{book.validate(d,today);if(fail)throw Error('disk');data=d;count++},today)
const first={direction:'expense',category:'餐饮',amount:8,date:'2026-12-17'}
const second={direction:'expense',category:'交通',amount:3,date:'2026-12-17'}
const valid=[first,second]
let answer=valid
const chat=conversation(engine,async(messages,tools)=>{
 assert.deepEqual(tools.map(t=>t.function.name),['add_many'])
 return {tool_calls:[{type:'function',id:'m',function:{name:'add_many',arguments:JSON.stringify({items:answer})}}]}
})
async function test(){
 const example='记两笔：昨天早餐8元，地铁3元'
 for(const online of [false,true]){
   count=0
   const result=await chat.send(example,online)
   assert.ok(result.token,result.message)
   assert.equal(result.items.length,2)
   assert.ok(engine.commit(result.token))
   assert.equal(count,1)
   assert.equal(engine.context().last,null)
   assert.deepEqual(data.entries.slice(-2).map(r=>[r.categoryId,r.amountFen,r.date]),[['food',800,'2026-12-17'],['transit',300,'2026-12-17']])
   assert.equal(engine.commit(result.token),false)
   assert.ok(engine.undo())
   assert.deepEqual(data,base)
 }
 const ask=await chat.send('补记三笔：早餐8，地铁，晚餐22',false)
 assert.match(ask.message,/第 2 笔/)
 const group=await chat.send('3元',false)
 assert.ok(engine.commit(group.token),group.message)
 assert.equal(data.entries.length,24)
 assert.ok(engine.undo())
 const both=await chat.send('帮我记一下：兼职到账 600；打车 16 块；前天晚餐微信付了 35',false)
 assert.ok(engine.commit(both.token),both.message)
 assert.deepEqual(data.entries.slice(-3).map(r=>r.kind),['income','expense','expense'])
 assert.ok(engine.undo())
 for(const bad of [
   '记两笔：晚饭28，打车15','记两笔：地铁3，公交3','记三笔：地铁3，晚饭35',
   '记两笔：奶茶9，晚餐支付失败15','记两笔：昨天午饭26，明天交通10',
   '记两笔：买药30，未到账工资300','记两笔：交通20，假设收入30',
   '记两笔：地铁3，早餐9，总计12','记两笔：地铁3，午饭9，别记了',
   '记九笔：早餐1，地铁2，午饭3，奶茶4，外卖5，打车6，交通7，居住8，学习9',
   '地铁3，晚饭25','记账：昨天餐饮5，工资0元'
 ]){
   assert.ok(!(await chat.send(bad,false)).token,bad)
 }
 for(answer of [[second,first],[first],[first,second,second],[first,{...second,amount:30}],[first,{...second,method:'cash'}],[{...first,approved:true},second],[first,null],[{...first,direction:'income'},second]]){
   assert.ok(!(await chat.send(example,true)).token)
 }
 answer=valid
 fail=true
 const plan=await chat.send(example,true)
 assert.throws(()=>engine.commit(plan.token),/disk/)
 assert.ok(!engine.commit(plan.token))
 assert.deepEqual(data,base)
 engine.mode(true)
 assert.ok(!(await chat.send(example,false)).token)
 console.log('PASS atomic batches, missing amount, inherited dates, duplicate, partial and forged responses, failure and undo')
}
test()
