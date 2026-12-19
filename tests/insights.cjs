const assert=require('node:assert/strict')
const ledger=require('../src/ledger')
global.localDialogue=require('../src/dialogue')
global.userIntent=require('../src/intent')
const conversation=require('../src/agent')
const data=require('../acceptance/sample.json')
async function test(){
 const engine=ledger(()=>data,()=>assert.fail('read-only test'),'2026-12-18')
 const chat=conversation(engine)
 const check=async (text,expected)=>{
   const result=await chat.send(text,false)
   assert.ok(result.query&&!result.token,text+' '+result.message)
   for(const pattern of expected)assert.match(result.message,pattern,text)
   assert.ok(!data.entries.some(r=>r.note&&result.message.includes(r.note)))
 }
 await check('这个月餐饮花了多少',[/2026-12 · 餐饮/,/820.50 元/,/179.50 元/])
 await check('上个月呢',[/2026-11 · 餐饮/,/0 笔/])
 await check('那购物呢',[/2026-11 · 购物/,/120.00 元/])
 await check('这周钱主要花在哪',[/2026-12-14 至 2026-12-18/,/1. 餐饮  394.50 元/,/购物  -100.00 元/])
 await check('这周工资收入多少',[/2026-12-14 至 2026-12-18/,/收入 0.00 元/])
 await check('近 7 天微信支出多少',[/2026-12-12 至 2026-12-18/,/微信/,/246.00 元/])
 await check('昨天支出多少',[/2026-12-17/,/186.00 元/])
 await check('上周呢',[/2026-12-07 至 2026-12-13/,/434.50 元/])
 await check('本月支付方式排行',[/支付宝/,/微信/,/银行卡/])
 await check('今年收入来源',[/2026-01-01 至 2026-12-18/,/工资  10000.00/,/兼职  600.00/])
 await check('本月支付宝购物支出多少',[/净支出 179.00/,/退款 220.00/])
 for(const args of [{start:'2026-01-01'},{month:'2026-12',date:'2026-12-05'},{start:'2024-03-04',end:'2026-01-01'},{date:'2026-12-19'},{group:'raw'},{method:'all'}]){
   assert.ok(!engine.propose({tool:'query',...args}).query)
 }
 const online=conversation(engine,(messages,tools)=>{
   const last=messages.at(-1)
   if(last.role==='tool'){
     assert.match(last.content,/1. 餐饮  394.50/)
     assert.doesNotMatch(last.content,/早餐|午餐|聚餐|originalId/)
     return {content:'查询结束'}
   }
   assert.deepEqual(tools.map(t=>t.function.name),['query'])
   return {tool_calls:[{type:'function',id:'q1',function:{name:'query',arguments:JSON.stringify({start:'2026-12-14',end:'2026-12-18',group:'categories',direction:'expense'})}}]}
 })
 engine.mode(true)
 assert.equal((await online.send('本周支出排行',true)).notes.length,1)
 console.log('PASS contextual queries, range and method filters, ranking, refund attribution, disclosure limits')
}
test()
