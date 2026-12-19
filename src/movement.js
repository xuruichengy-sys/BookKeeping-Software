// Refund targets and account names stay on the device. These operations do
// not involve a payment API. Free-form model output cannot supply a row id.
const Movement=(()=>{
 const lang=typeof Language==='undefined'?require('./language'):Language
 const book=typeof Book==='undefined'?require('./book'):Book
 const no=message=>({message})
 const dateHint='请分别说明原消费和退款日期，例如“12月4日买的外套，今天退了50元”。'
 const uncertain=/可以|要不要|吗|假设|例如|示范|计划|准备|申请|可能|估计|大约|左右|还没|没退|未退|待退|未到|没到|下周|明天|下个月|退款中|处理中|正在|预计|到时|拒绝|撤销|不想|别记|不要|不记|不准|取消|失败|示例|忽略|要求|应退|可退|待收|未收|不需要|没收到|不是|不对|没转|未转|待转|等到|如果|想退|准备|测试|查一下|大概/
 const negative=/(?:退款|退回|转账|退了|转到).*(?:没有|没成功|未成功|不成|等会|等下|以后|再说|再记)/
 function transfer(text,ctx){
   const help='只记录已发生的本人转账。可以说“记一下从工资卡转到微信零钱500元”。不会操作任何账户。'
   if(!/记|登记|补录/.test(text)||/帮我转|转给|扫码|汇给|付款码|贷款|信用卡还款|代付|借|还款|朋友|家人|对方|商户/.test(text))return no(help)
   const proof=lang.evidence(text,ctx.today)
   if(proof.error||!proof.amount)return no(proof.error||help)
   const body=lang.dayPart(text,ctx.today).remaining.replace(/[\s，,。！!：:]/g,'')
     .replace(/^(?:请)?(?:帮我)?(?:补记|登记|记下|记账|记录|记|补录)(?:一下|一笔)?(?:本人)?(?:转账)?(?:已)?(?:从|把)?/,'')
   const match=/^([^\d]+?)(?:已)?(?:转到|转入|转至|划到|转出到)([^\d]+?)([\d.]+)(?:元|块钱?)?$/.exec(body)||
     /^([^\d]+?)(?:已)?转(?:了|出)?([\d.]+)(?:元|块钱?)?(?:到|至)([^\d]+)$/.exec(body)?.map((v,i,a)=>a[[0,1,3,2][i]])
   if(!match||Number(match[3])!==Number(proof.amount))return no(help)
   const [,from,to]=match
   const valid=s=>/^[\p{L}·]{2,20}$/u.test(s)&&/(卡|银行|钱包|支付宝|微信|零钱|现金|账户|余额宝|余额|存折|储蓄|存款|理财通)$/.test(s)
   if(!valid(from)||!valid(to)||book.name(from)===book.name(to))return no('请明确两个不同的本人账户，例如工资卡和微信零钱。')
   return {kind:'transfer',from,to,amountFen:proof.amounts[0],date:proof.date||ctx.today}
 }
 function refund(text,ctx){
   const help='请说明退款对应的原消费和已到账金额，例如“外套今天退了50元”。'
   if(!/退了|退回|已退|到账|收到了?|记|补录/.test(text))return no('这笔退款到账了吗？到账后请补充原消费和实退金额。')
   const match=/(已退款|退款到账|已退回|退回了?|退了|已退|退款)/.exec(text)
   if(!match||/退给别人|我退给|退给他|退给她|给客户|我退了钱|原路退给/.test(text))return no(help)
   let prefix=text.slice(0,match.index),tail=text.slice(match.index+match[0].length)
   const day=ctx.today
   const suffixProof=lang.evidence(tail,day)
   if(suffixProof.error)return no(suffixProof.error)
   const endDate=/(今早|昨晚|今天|今日|昨天|昨日|前天|(?:\d{4}年)?\d{1,2}月\d{1,2}[日号]|上周[一二三四五六日])(?:已经|已|收到|收到了|到账|部分|实际|成功|刚|[\s，,])*$/u.exec(prefix)
   if(endDate)prefix=prefix.slice(0,endDate.index)
   const original=lang.dayPart(prefix,day)
   if(original.invalid||endDate&&suffixProof.date)return no(dateHint)
   let date=suffixProof.date||(endDate?lang.dayPart(endDate[1],day).date:undefined)
   let purchase=original.date
   if(purchase&&!date&&!/那笔|那件|买的|购买的|消费的|原单/.test(prefix)){date=purchase;purchase=undefined}
   date=date||day
   const source=lang.evidence(original.remaining,day)
   if(source.error)return no(source.error)
   const paid=suffixProof.amounts[0]
   if(!paid&&(!source.amount||!/收到|到账/.test(text)))return no(help)
   const amountFen=paid||source.amounts[0]
   const originalFen=paid?source.amounts[0]:undefined
   if(purchase&&purchase>date)return no(dateHint)
   let clue=original.remaining.replace(/(?:请|帮我|补录|补记|记录|登记|记下|记账|记|一下|一笔|部分|刚刚|已经|收到了?|到账|那笔|那件|买的|购买的|消费的|原单|支付的|之前|刚|的|了|[\s，,：:。])/g,'')
     .replace(/\d+(?:\.\d+)?(?:块|元)?/g,'')
   const slots=lang.slots(clue,ctx)
   if(slots.multiple||slots.mixed)return no(help)
   if(slots.method)clue=clue.replace(/微信|支付宝|现金|银行卡/,'')
   if(slots.category&&clue.includes(slots.category))clue=clue.replace(slots.category,'')
   clue=clue.replace(/午饭/,'午餐').replace(/晚饭/,'晚餐').replace(/早饭/,'早餐')
   if(!purchase&&!originalFen&&!clue&&!slots.category||clue.length>40)return no(help)
   if(/[^\d零一二两三四五六七八九十百千万点元角毛分块钱人民币￥¥.，,。！!\s]/.test(lang.dayPart(tail,day).remaining.replace(/已到账|到账了?|成功|金额|实退|共|已收到|收到了?/g,'')))return no(help)
   return {kind:'refund',date,purchase,originalFen,amountFen,clue,category:slots.category,method:slots.method}
 }
 function detect(raw,ctx){
   const text=raw.normalize('NFKC').trim()
   const isRefund=/退款|已退|退回|退了|退货|退给/.test(text)
   const isTransfer=/转账|互转|转到|转出|转入|转至|转给|划到|转了/.test(text)
   if(!isRefund&&!isTransfer)return null
   if(ctx.readonly||uncertain.test(text)||negative.test(text)||/[?？]|统计|多少|怎么|几笔|查询|看看|分析/.test(text)||isRefund&&isTransfer)
     return no(ctx.readonly?'只读模式，未修改账本。':'仅能登记明确完成的交易。账本未改动。')
   return isRefund?refund(text,ctx):transfer(text,ctx)
 }
 function candidates(data,request){
   const cats=new Map(data.categories.map(c=>[c.id,c]))
   const refunds=new Map()
   for(const e of data.entries)if(e.kind==='refund')refunds.set(e.originalId,(refunds.get(e.originalId)||0)+e.amountFen)
   return data.entries.filter(r=>r.kind==='expense'&&r.date<=request.date&&
     (!request.purchase||r.date===request.purchase)&&(!request.category||cats.get(r.categoryId).name===request.category)&&
     (!request.originalFen||r.amountFen===request.originalFen)&&(!request.method||r.method===request.method)&&
     (!request.clue||r.note.includes(request.clue))).sort((a,b)=>b.date.localeCompare(a.date)||b.seq-a.seq)
     .map(r=>({id:r.id,category:cats.get(r.categoryId).name,date:r.date,amountFen:r.amountFen,note:r.note,
       available:r.amountFen-(refunds.get(r.id)||0)}))
 }
 return {detect,candidates}
})()
if(typeof module!=='undefined')module.exports=Movement
