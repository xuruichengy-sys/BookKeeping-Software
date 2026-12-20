const assert=require('node:assert/strict')
const book=require('../src/book')
const fixture=require('../acceptance/sample.json')
global.localDialogue=require('../src/dialogue')
global.userIntent=require('../src/intent')
const today='2026-12-20'
async function verify(supplement){
 let data=book.empty(fixture)
 const e=require('../src/ledger')(()=>data,t=>{book.validate(t,today);data=t},today)
 const c=require('../src/agent')(e)
 const steps=[
   ['昨天晚餐微信付了 36.5 元',1,3650],['不对，是 32 块',1,3200],['撤销上一笔',1,3650],
   ['昨天微信聚餐 120 元，3 个人 AA',1,3650],['只记我那份',2,7650],['本月餐饮花了多少',2,7650],
   ['记三笔，早餐 8，地铁，打车 22',2,7650],[supplement,5,10950],
   ['打车订单号 3789',5,10950],['明天早餐 9 元',5,10950],
   ['聚餐 100 元，三个人平分',5,10950],['我的部分 33.34 元',6,14284],
   ['不是 33.34 元，是 32 元',6,14150]
 ]
 for(const [t,count,sum] of steps){
   const a=await c.send(t,false)
   if(a.token){assert.ok(e.commit(a.token),t);c.event(a.title)}
   assert.equal(data.entries.length,count,t+' / '+a.message)
   assert.equal(data.entries.reduce((s,r)=>s+r.amountFen,0),sum,t)
   if(a.query)assert.match(a.message,/76.50/)
 }
}
;(async()=>{
 for(const supplement of ['3 元','3元','3','三块',' 3  元 ','３ 元','付了 3 块','花了３元！'])await verify(supplement)
 console.log('PASS offline guide and follow-ups on empty books, 8 spelling/spacing variants x 13 turns')
})()
