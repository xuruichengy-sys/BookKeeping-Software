const assert=require('node:assert/strict')
const book=require('../src/book')
const report=require('../src/report')
const ledger=require('../src/ledger')
global.localDialogue=require('../src/dialogue')
global.userIntent=require('../src/intent')
const conversation=require('../src/agent')
const today='2026-12-18'
const base=require('../acceptance/sample.json')
let data=structuredClone(base)
const engine=ledger(()=>data,d=>{book.validate(d,today);data=d},today)
const chat=conversation(engine,()=>assert.fail('private source lookup must stay local'))
const totals=()=>report.create(data).summary(report.range(today,'2026-12')).totals
let failures=0
async function test(){
 const before=totals()
 const cases=[
  ['外套今天退了50元','refund',5000,today,'冬季外套'],
  ['今天收到外套退款40','refund',4000,today,'冬季外套'],
  ['12月4日买的外套，昨天退了 50 元','refund',5000,'2026-12-17','冬季外套'],
  ['打车已退款12元','refund',1200,today,'打车'],
  ['今天工作午餐已退回 10.5 元','refund',1050,today,'工作午餐'],
  ['记一下，外套退款到账 20','refund',2000,today,'冬季外套'],
  ['12月3日那笔餐饮今天退了15元','refund',1500,today,'晚餐'],
  ['记一下从工资卡转到微信零钱500元','transfer',50000,today,'工资卡','微信零钱'],
  ['昨天记一下从银行卡转了200元到支付宝','transfer',20000,'2026-12-17','银行卡','支付宝'],
  ['登记本人转账：现金转入储蓄卡100','transfer',10000,today,'现金','储蓄卡']
 ]
 for(const [text,kind,amount,date,source,dest] of cases){
   const proposal=await chat.send(text,true)
   if(!proposal.token||!engine.commit(proposal.token)){console.log('MISS',text,proposal.message);failures++;continue}
   const r=data.entries.at(-1)
   const original=data.entries.find(e=>e.id===r.originalId)
   if(r.date!==date||r.kind!==kind||r.amountFen!==amount||
      (kind==='refund'?original.note!==source||totals().cost!==before.cost-amount||totals().income!==before.income:r.from!==source||r.to!==dest||totals().cost!==before.cost||totals().income!==before.income)){
     console.log('WRONG',text,r,original?.note);failures++
   }
   assert.ok(engine.undo())
   assert.deepEqual(data,base)
 }
 for(const text of ['帮我转500元到支付宝','记一下从微信零钱转到微信零钱20','我下周想记一下工资卡转到支付宝200',
   '记一下从工资卡转到朋友银行卡10','帮我转给朋友500元','打车退款申请12元','打车正在退款12元',
   '外套退了300元','外套昨天退了1000','退货的背包退了1元','打车退款还没到账10元','退款到账50元',
   '订单退款失败30元','打车12元退款怎么样','外套退了10美元','打车退了0元','外套已退了40元吗',
   '11月4日买的外套今天退了20元','如果今天打车退了20元','商品已经退货，退款没到，餐饮50元',
   '昨天外套退了80元，今天又退了10元','今天收到了别人的外套退款10元','补记外套还没退回50','我退给客户打车10元']){
    const result=await chat.send(text,false)
    if(result.token){failures++;console.log('UNSAFE',text)}
 }
 let group=await chat.send('交通今天退了2元',true)
 assert.equal(group.choices.length,3)
 assert.ok(!group.choices.some(item=>Object.hasOwn(item,'id')))
 let picked=await chat.send('第二笔',true)
 assert.ok(engine.commit(picked.token))
 assert.equal(data.entries.find(r=>r.id===data.entries.at(-1).originalId).note,'打车')
 chat.event('已保存退款')
 assert.ok(!(await chat.send('打车今天退了2元',true)).token)
 assert.ok(engine.undo())
 group=await chat.send('交通今天退了2元',true)
 data.entries[0].note='新版本'
 assert.ok(!(await chat.send('第1笔',true)).token)
 data=structuredClone(base)
 data.entries[0].amountFen=14000
 const bridge=await chat.send('背包今天退款到账10元',false)
 assert.ok(engine.commit(bridge.token),bridge.message)
 assert.equal(totals().cost,before.cost-1000)
 assert.ok(engine.undo())
 engine.mode(true)
 for(const [text] of cases)assert.ok(!(await chat.send(text,true)).token)
 assert.equal(failures,0)
 console.log('PASS transfers, partial refunds, original disambiguation, cross-month, remaining amount, stale choice, duplicates, read-only')
}
test()
