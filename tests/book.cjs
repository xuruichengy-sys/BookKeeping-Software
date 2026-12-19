const assert=require('node:assert/strict')
const Book=require('../src/book')
const sample=require('../acceptance/sample.json')
const day='2026-12-18'
const from=b=>Book.parseBackup(JSON.stringify(b),day)
assert.deepEqual(from(sample),sample)
assert.equal(Book.monthShift('2025-01',-1),'2024-12')
assert.equal(Book.end('2024-02'),'2024-02-29')
assert.equal(Book.shift('2026-01-01',-1),'2025-12-31')
assert.equal(Book.date('2026-02-29'),false)
assert.throws(()=>Book.parseBackup('{"version":1,'+JSON.stringify(sample).slice(1),day),/同名/)
const invalid=[
  b=>b.version++, b=>b.currency='EUR', b=>b.entries[1].id='e01',
  b=>b.categories[1].id='food', b=>b.categories[0].active=1,
  b=>b.categories[0].name='<b>', b=>b.categories[0].color='url(https://example.org)',
  b=>b.categories[1].name=' 餐饮', b=>b.categories[0].position=2,
  b=>b.entries[0].amountFen=0, b=>b.entries[0].amountFen=1e10,
  b=>b.entries[0].amountFen=true, b=>b.entries[0].amountFen=0.001,
  b=>b.entries[2].date='2026-02-29', b=>b.entries[1].date='2026-12-19',
  b=>b.entries[1].categoryId='salary', b=>b.entries[2].originalId='bad',
  b=>b.entries[2].amountFen=12001, b=>b.entries[2].date='2026-11-27',
  b=>b.entries[8].from=b.entries[8].to, b=>b.budgets.push({...b.budgets[0]}),
  b=>b.budgets[0].month='2027-01', b=>b.settings.secret='invalid',
  b=>b.entries[0].seq=2, b=>b.entries[15].originalId='e06',
  b=>b.entries[4].amountFen=9999,b=>b.entries[4].date='2026-12-17'
]
for(const change of invalid){
 const b=structuredClone(sample)
 change(b)
 assert.throws(()=>from(b),String(change))
}
let contents=null,full=false
const local={getItem:()=>contents,setItem:(k,value)=>{if(full)throw Error('full');contents=value}}
const a=Book.storage(null,local),b=Book.storage(null,local)
assert.deepEqual(a.load(sample).entries,[])
b.load(sample)
a.put(sample,day,true)
assert.throws(()=>b.put(sample,day),/版本/)
assert.deepEqual(b.load(sample),sample)
full=true
assert.throws(()=>b.put(Book.empty(sample)),/空间/)
assert.deepEqual(a.load(sample),sample)
const large=Book.empty(sample)
for(let i=1;i<=10000;i++)large.entries.push({...sample.entries[3],seq:i,id:'p'+i,note:'性能样本'+i})
console.time('validate 10k')
assert.deepEqual(from(large),large)
console.timeEnd('validate 10k')
assert.equal(Book.freshRow(large).seq,10001)
console.log('PASS backup, references, '+invalid.length+' corruptions, conflicts, storage errors, 10000 rows')
