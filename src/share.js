// A shared bill has two different legitimate amounts. Preserve the original
// facts locally and let the owner choose. Do not round another person's share.
function sharedBill(){
 const lang=typeof Language==='undefined'?require('./language'):Language
 const guard=typeof Grounding==='undefined'?require('./grounding'):Grounding
 let draft
 const clear=()=>{draft=null}
 const yuan=fen=>(fen/100).toFixed(2)
 const own=/(?:只记|记|算)?(?:我自己|我个人|个人|自己|我)(?:的|那|这)?(?:一?份|部分|承担的|分摊的)/
 const all=/^(?:全额|记全额|全记|都记|全部|记全部|全款|记实际支付|记实付|全部实付)[。！! ]*$/
 const trigger=/平摊|均摊|平分|AA(?:制)?|各付|各自付|人均|均分/i
 const owners=/(\d+|[零一两二三四五六七八九十百]+)\s*个?人/
 const stop=/取消|算了|不用|不记|别记|别算|不需要|不要|不想|不是|明天|别写|假如|如果|假设|失败|待付款|未付款|计划|打算|准备|退回|退款|转给|转账|借给|借了|还款|报销|修改|更正|错了|撤|预计|大约|可能|没付|支付中|怎么|怎样|几笔|分析|统计|看看|查询|能不能|吗|[?？]/
 function next(text,ctx,anchor){
   text=text.trim().normalize('NFKC').replace(/\s+(?=[元块角毛分])/g,'')
   const held=draft
   clear()
   const now=Date.now()
   if(held&&(all.test(text)||own.test(text)||/^分到我/.test(text))){
     if(stop.test(text)||guard.reject(text))return {message:'未记录这笔分账。'}
     if(ctx.readonly||ctx.today!==held.day||now<held.at||now-held.at>=120000||!held.unchanged())
       return {message:'上次分账已过期或账本已更新，请重新说明。'}
     if(all.test(text))return finish(held,held.total)
     const match=text.match(/^(?:(?:只记|记|算)?(?:我自己|我个人|个人|自己|我)(?:的|那|这)?(?:一?份|部分|承担的|分摊的)|分到我头上)(?:是|为|实付)?\s*([0-9零一二三四五六七八九十百千万两.块元角毛分点]*)[。！! ]*$/)
     if(!match)return {message:'请单独说明自己实际负担的金额，这笔没有保存。'}
     if(!match[1]&&held.own)return finish(held,held.own)
     const amount=lang.evidence(match[1],ctx.today)
     if(!amount.error&&amount.amount&&amount.amounts[0]<=held.total)return finish(held,amount.amounts[0])
     draft=held
     return {message:'请写出你实际承担的金额，例如“我的部分 33.34 元”，不能超过总额。'}
   }
   if(!trigger.test(text))return null
   if(ctx.readonly||stop.test(text)||guard.reject(text)||/人均|每人|各付|各自|我只付了|我已付/.test(text))
     return {message:'这笔分账尚未记录。可以直接说自己的实付金额和用途，例如“午餐支出 32 元”。'}
   const party=text.match(owners)
   const n=party?lang.integer(party[1]):0
   const clearText=text.replace(owners,' ').replace(/平摊|均摊|平分|AA制?|均分|代垫|垫付(?:了)?|垫了/gi,' ').replace(own,' ')
   const info=lang.slots(clearText,ctx)
   const proof=lang.evidence(clearText,ctx.today)
   if(proof.error||!proof.amount||info.kind==='income'||info.multiple||info.mixed||
      !info.category||info.tool!=='add'||info.note||info.ambiguous||
      !ctx.categories.some(([k,name])=>k==='expense'&&name===info.category))
     return {message:'请把总额、用途和人数一起告诉我，例如“聚餐 120 元，3 个人 AA”。这笔还没记。'}
   const total=proof.amounts[0]
   const share=n>=2&&n<=100&&total%n===0?total/n:0
   const record={category:info.category,method:info.method,date:proof.date||ctx.today,
     total,own:share,at:now,day:ctx.today,unchanged:anchor()}
   if(own.test(text)&&share)return finish(record,share)
   if(/记全额|全额记|记全部实付/.test(text))return finish(record,total)
   draft=record
   const options=[{label:'记全额 ¥'+yuan(total),text:'记全额'}]
   if(share)options.unshift({label:'只记我的 ¥'+yuan(share),text:'只记我那份'})
   return {message:info.category+'共 ¥'+yuan(total)+'。'+(share?n+' 人平分，每人 ¥'+yuan(share)+'。要记哪一个？':
     n>=2?'平分后有不足一分的尾数。请说“我的部分”加个人实付金额，或记全额。':'请说“我的部分”加实付金额，或记全额。'),options}
 }
 function finish(item,amountFen){
   const row={tool:'add',direction:'expense',amount:yuan(amountFen),category:item.category,date:item.date}
   if(item.method)row.method=item.method
   return {row}
 }
 return {next,clear}
}
if(typeof module!=='undefined')module.exports=sharedBill
