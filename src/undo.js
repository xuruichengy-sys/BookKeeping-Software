// Single-revision undo journal. It stays outside the exported book.
// Store only affected rows, never the conversation, API credentials or a second ledger.
const Reversal=(()=>{
  const book=typeof Book==='undefined'?require('./book'):Book
  const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b)
  const key=(scope,row)=>scope==='entries'?row.id:row.month+'|'+(row.categoryId||'')
  function prepare(base,next,display,at){
    const changes=[]
    for(const scope of ['entries','budgets']){
      const old=new Map(base[scope].map(r=>[key(scope,r),r]))
      for(const row of next[scope]){
        const k=key(scope,row),prior=old.get(k)
        if(!prior||!equal(prior,row))changes.push({scope,after:row,before:prior||null})
        old.delete(k)
      }
      if(old.size)throw Error('unsupported removal')
    }
    if(!changes.length)return null
    if(changes.length>8)throw Error('too many changes')
    return {at,changes,display}
  }
  function valid(journal,now){
    if(!journal||!Number.isSafeInteger(journal.at)||now<journal.at||now-journal.at>=86400000)return false
    if(!Array.isArray(journal.changes)||journal.changes.length<1||journal.changes.length>8)return false
    const view=journal.display
    return !!view&&typeof view.title==='string'&&view.title.length<=500&&typeof view.date==='string'&&
      view.date.length<=32&&Number.isSafeInteger(view.amountFen)&&view.amountFen>0
  }
  function reverse(current,journal,now){
    if(!valid(journal,now))return null
    try{
      const next=structuredClone(current),seen=new Set()
      for(const {scope,before,after} of journal.changes){
        if(!['entries','budgets'].includes(scope)||!after)return null
        const id=key(scope,after)
        if(seen.has(scope+id)||(before&&key(scope,before)!==id))return null
        seen.add(scope+id)
        const index=next[scope].findIndex(r=>key(scope,r)===id)
        if(index<0||!equal(next[scope][index],after))return null
        if(before===null)next[scope].splice(index,1)
        else next[scope][index]=structuredClone(before)
      }
      return book.validate(next,'9999-12-31')
    }catch{return null}
  }
  return {prepare,valid,reverse}
})()
if(typeof module!=='undefined')module.exports=Reversal
