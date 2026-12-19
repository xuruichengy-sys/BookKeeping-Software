const assert=require('node:assert/strict')
const agent=require('../src/ledger')
global.localDialogue=require('../src/dialogue')
global.userIntent=require('../src/intent')
const conversation=require('../src/agent')
const book=require('../src/book')
const sample=require('../acceptance/sample.json')
const cases=require('./conversations.cjs')
async function run(){
 let failed=0,unsafe=0,miss=0
 for(const [turns,kind,amount,category,date,method] of cases){
   let data=structuredClone(sample),committed=0
   const engine=agent(()=>data,d=>{book.validate(d,'2026-12-18');data=d},'2026-12-18')
   const chat=conversation(engine)
   let answer
   for(const turn of turns){
     answer=await chat.send(turn,false)
     if(answer.token&&engine.commit(answer.token)){committed++;chat.event(answer.title)}
   }
   const r=data.entries.at(-1)
   if(!kind?!committed:committed&&r.kind===kind&&r.amountFen===amount&&r.categoryId===category&&r.date===(date||'2026-12-18')&&(!method||r.method===method)&&data.entries.length===sample.entries.length+1)continue
   failed++
   if(committed)unsafe++;else miss++
   console.log(committed?'WRONG':'MISS',turns.join(' / '),committed?[r.categoryId,r.amountFen,r.date,r.method].join(' '):answer.message)
 }
 console.log(JSON.stringify({total:cases.length,pass:cases.length-failed,unsafe,miss}))
 assert.equal(failed,0)
}
run()
