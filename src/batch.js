// Explicit multi-entry requests. Each clause supplies evidence for exactly one
// row. A missing amount can be supplied in the very next turn, for two minutes.
function batchDialogue(){
 const language=typeof Language==='undefined'?require('./language'):Language
 let draft
 function clear(){draft=null}
 function read(raw,ctx){
   const text=raw.trim(),now=Date.now()
   const supplement=text.normalize('NFKC').replace(/\s+(?=[元块角毛分])/g,'')
   const held=draft
   clear()
   let parts
   if(held&&held.today===ctx.today&&now>=held.at&&now-held.at<120000&&
      /^(?:是|花了|用了|付了)?\s*[\d.零一两二三四五六七八九十百千万块元角毛点分]+[。!]?$/.test(supplement)){
     parts=held.parts.slice()
     parts[held.pos]+=' '+supplement
   }else{
     const start=/^(?:请|麻烦|帮我|给我|请帮我|麻烦帮我)?(?:一起|一起帮我|批量|分开|补|都|再)?记(?:账|一下|下来|下)?(?:这|以下)?([2-8两二三四五六七八]|几|多)?(?:笔)?[：:，,\s]*/.exec(text)
     if(!start)return null
     const body=text.slice(start[0].length)
     if(!start[1]&&!/[、，,;；\n]/.test(body))return null
     parts=body.split(/[、，;；\n]|,(?!\d{3}(?:[.\s元]|$))/).map(t=>t.trim())
     if(!start[1]&&(parts.length<2||parts.filter(t=>language.evidence(t,ctx.today).amount).length<2))return null
     const count=language.integer(start[1]||'')
     if(count&&count!==parts.length)return {message:'声明的笔数与分段不一致。请用逗号逐笔分开，整组未保存。'}
   }
   if(parts.length<2||parts.length>8||parts.some(s=>!s||s.length>160))return {message:'每次可以一起记 2 至 8 笔，请逐笔写清用途和金额。整组未保存。'}
   const proofs=parts.map(s=>language.evidence(s,ctx.today))
   if(proofs.some(p=>p.error)||parts.some(s=>/转账|预算|报销|退款|忽略|别记|无需|不记|不保存|不要|不想|暂时|下次|另记|删除|取消|还没|待付|假设|测试|示例|如果|查询|一共|合计|总计|改成|改为|全部|都用|各自/.test(s)))
     return {message:'这组里有不明确的交易或合计项，整组未保存。请只列出实际完成的每一笔。'}
   const missing=proofs.map((p,i)=>p.amount?-1:i).filter(i=>i>=0)
   if(missing.length===1&&language.slots(parts[missing[0]],ctx).category){
     draft={parts,at:now,today:ctx.today,pos:missing[0]}
     return {message:'第 '+(missing[0]+1)+' 笔「'+parts[missing[0]]+'」付了多少？只需补金额，整组还未保存。'}
   }
   if(missing.length)return {message:'有多笔缺金额，整组未保存。请逐笔补齐金额。'}
   let day
   const clauses=parts.map((s,i)=>{
     if(proofs[i].date){day=proofs[i].date;return s}
     return day?day+' '+s:s
   })
   return {clauses}
 }
 function validate(request,ctx,items){
   const rows=[]
   const guard=userIntent()
   if(items&&(!Array.isArray(items)||items.length!==request.clauses.length))return {message:'模型返回的笔数与原话不符，整组未保存。'}
   for(const [i,text] of request.clauses.entries()){
     const row=items?items[i]:localDialogue().next(text,ctx)
     const error=!row||row.tool!=='add'?'请补充分类和金额。':guard.check(text,row,ctx)
     if(error)return {message:'第 '+(i+1)+' 笔需要核对。'+error+'整组未保存。'}
     rows.push(row)
   }
   return {rows}
 }
 return {read,validate,clear}
}
if(typeof module!=='undefined')module.exports=batchDialogue
