const assert=require('node:assert/strict')
const book=require('../src/book')
const ledger=require('../src/ledger')
const sample=require('../acceptance/sample.json')
let now=2000000000
const day='2026-12-18'
const data=new Map()
const key='yiyezhang.book.v1'
const local={setItem:(k,v)=>data.set(k,v),getItem:k=>data.get(k)}
function open(){
 let live
 const store=book.storage(null,local)
 live=store.load(sample)
 const agent=ledger(()=>live,(next,journal)=>{live=store.put(next,day,false,journal)},day,()=>now,store.receipt())
 return {store,agent,read:()=>live}
}
const create={tool:'add',category:'餐饮',amount:16.5,note:'外卖'}
function issue(a,action){assert.ok(a.commit(a.propose(action).token))}
let app=open()
issue(app.agent,create)
const once=app.read()
assert.equal(JSON.parse(data.get(key)).undo.changes.length,1)
assert.ok(!JSON.stringify(once).includes('undo'))
issue(app.agent,{tool:'edit',amount:18})
app.agent.close()
assert.equal(app.agent.context().last,null)
app=open()
assert.equal(app.agent.receipt().amountFen,1800)
assert.equal(app.agent.context().last,null)
assert.ok(!app.agent.propose({tool:'edit',amount:50}).token)
app.agent.mode(true)
assert.equal(app.agent.receipt(),null)
assert.ok(!app.agent.undo())
app.agent.mode(false)
assert.ok(app.agent.undo())
assert.deepEqual(app.read(),once)
assert.equal(open().agent.receipt(),null)
issue(app.agent,{tool:'budget',amount:650})
assert.ok(open().agent.undo())
assert.deepEqual(open().read(),once)
app=open()
issue(app.agent,{tool:'budget',amount:320})
issue(app.agent,{tool:'budget',amount:430})
const state=data.get(key)
let restored=open()
assert.ok(restored.agent.undo())
assert.equal(restored.read().budgets[0].limitFen,32000)
data.set(key,state)
for(const corrupt of [
 s=>s.undo.rev--,s=>s.undo.changes[0].after.limitFen++,
 s=>s.undo.changes[0].before.limitFen=-1,s=>s.undo.changes[0].scope='settings',
 s=>s.undo.changes.push(s.undo.changes[0]),s=>s.undo.at=now+1,s=>s.undo.at=now-86400000
]){
 const s=JSON.parse(state)
 corrupt(s)
 data.set(key,JSON.stringify(s))
 const fresh=open()
 assert.equal(fresh.agent.receipt(),null)
 assert.equal(fresh.agent.undo(),false)
 assert.equal(fresh.read().budgets[0].limitFen,43000)
}
data.set(key,state)
restored=open()
local.setItem=()=>{throw Error('device full')}
assert.throws(()=>restored.agent.undo(),/保存失败/)
assert.equal(restored.read().budgets[0].limitFen,43000)
local.setItem=(k,v)=>data.set(k,v)
const competing=open()
competing.store.put(structuredClone(competing.read()),day,true)
assert.throws(()=>restored.agent.undo(),/新版本/)
assert.equal(open().agent.receipt(),null)
console.log('PASS journal recovery, one-use undo, expiry, read-only, corrupt journal, concurrent replace and disk errors')
