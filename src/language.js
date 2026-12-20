// Independent grounding for amounts, dates and payment state.
// Keep uncertainty explicit. Quantities and calendar labels are not money.
const Language=(()=>{
 const calendar=typeof Book==='undefined'?require('./book'):Book
 const digits='零一二三四五六七八九'
 const unit={十:10,百:100,千:1000,万:10000}
 const digit=s=>s.replaceAll('两','二').replaceAll('〇','零').replace(/[零一二三四五六七八九]/g,c=>String(digits.indexOf(c)))
 function integer(value){
   const s=digit(value)
   if(/^\d+$/.test(s))return Number(s)
   if(!/^[0-9十百千万]+$/.test(s)||/[百千万][1-9]$/.test(s))return NaN
   let section=0,total=0,last=Infinity,current='',wan=false
   for(const c of s){
     if(/\d/.test(c)){current+=c;continue}
     if(c==='万'){
       if(wan||!current&&!section)return NaN
       total=(section+Number(current))*10000
       section=0;last=Infinity;current='';wan=true;continue
     }
     if(unit[c]>=last||!current&&!(c==='十'&&last===Infinity))return NaN
     section+=Number(current||1)*unit[c]
     current='';last=unit[c]
   }
   return total+section+Number(current)
 }
 function dayPart(raw,today){
   const hits=[]
   const remaining=raw.replace(/(?:(\d{4})[-年/])?(\d{1,2})[-月/](\d{1,2})[日号]?|(?:上|本|这)?(?:周|星期)[一二三四五六日天1-7]|大前天|前天|昨天|昨晚|昨早|昨日|今天|今日|今晚|今早|明天|后天/g,(v,y,m,d)=>{
     let date
     if(m){
       date=(y||today.slice(0,4))+'-'+m.padStart(2,'0')+'-'+d.padStart(2,'0')
     }else if(/周|星期/.test(v)){
       const dow=new Date(today).getUTCDay()||7
       const day=Number(digit(v.slice(-1)))||7
       date=calendar.shift(today,day-dow-(v.startsWith('上')?7:0))
     }else{
       const delta=v==='大前天'?-3:v==='前天'?-2:v[0]==='昨'?-1:/明|后/.test(v)?1:0
       date=calendar.shift(today,delta)
     }
     hits.push(date)
     return ' '
   })
   const invalid=hits.length>1||hits.some(d=>!calendar.date(d)||d>today)||/\d+\s*(号|日|月|年前|天前)|[上本这]个?周|上个?月|去年|上星期|后天|次日|最近几天/.test(remaining)
   return {date:hits[0],invalid,remaining}
 }
 const aliases={
   food:/晚餐|早饭|午餐|午饭|晚饭|早餐|夜宵|宵夜|饭团|奶茶|咖啡|拿铁|吃饭|外卖|火锅|买菜|饮料|饭钱|聚餐|面包|汉堡|水果|快餐|便利店便当/,
   transit:/地铁|打车|滴滴|公交|出租车|停车费|高铁|车票|过路费|骑车|共享单车|加油费|网约车/,
   shopping:/买衣服|买鞋|买包|日用品/,salary:/薪水|发薪|月薪/,part:/稿费|接单/,
   med:/看病|挂号|买药|医院|药店|门诊|看牙|体检/,bonus:/年终奖|绩效奖/,edu:/买书|课程|学费|培训费/,
   fun:/看电影|电影票|游戏充值|演唱会/,home:/房租|水电|电费|水费|物业|网费|燃气费/
 }
 // A reused built-in ID may have been renamed to something unrelated.
 const meanings={food:'餐饮',transit:'交通',shopping:'购物',salary:'工资',part:'兼职',med:'医疗',bonus:'奖金',edu:'学习',fun:'娱乐',home:'居住'}
 const paymentNames={wechat:'微信',alipay:'支付宝',cash:'现金',bank:'银行卡'}
 const editing=/刚才那笔|刚刚那笔|上笔|上一笔|这笔改|说错|记错|不对[,， ]*(?:是|应该|改)|刚才的那笔/
 function slots(raw,ctx){
   const note=/清空备注|去掉备注/.test(raw)?'':/备注(?:改成|改为|是|写上|写|为)?[：: ]*(.+)$/.exec(raw)?.[1]?.trim()
   const text=raw.split(/备注/)[0].trim()
   const kind=/收入|赚了|到账|收了/.test(text)?'income':/支出|消费|花了|买了|付了|支付了/.test(text)?'expense':undefined
   const named=ctx.categories.filter(([k,n])=>text.includes(n)&&(!kind||k===kind))
   const matched=named.filter(([,name])=>!named.some(([,n])=>n!==name&&n.includes(name)))
   const choices=Object.keys(aliases).filter(k=>aliases[k].test(text)&&ctx.aliases[k]===meanings[k]).map(k=>ctx.aliases[k])
   const category=matched[0]?.[1]||choices[0]
   const methods=Object.keys(paymentNames).filter(k=>text.includes(paymentNames[k]))
   const tool=/预算/.test(text)?'budget':editing.test(text)?'edit':'add'
   const ambiguous=matched.length===2&&matched[0][1]===matched[1][1]&&!kind
   return {tool,kind,category,method:methods[0],note,ambiguous,multiple:matched.length>1||!matched.length&&choices.length>1,mixed:methods.length>1}
 }
 function evidence(raw,today){
   const normalized=String(raw).normalize('NFKC').trim().split(/备注/)[0]
     .replace(/(?:凌晨|早上|上午|中午|下午|傍晚|晚上)?(?:[01]?\d|2[0-3]):[0-5]\d(?::[0-5]\d)?/g,' ')
     .replace(/(?:凌晨|早上|上午|中午|下午|傍晚|晚上)?(?:[01]?\d|2[0-3]|[零一二三四五六七八九十]{1,3})\s*点(?:半|整|\d{1,2}分|钟|(?![0-9零一二三四五六七八九]))/g,' ')
   const {date,remaining,invalid}=dayPart(normalized,today)
   const prices=remaining.replace(/(?:原价|标价|用券|优惠券|满减|优惠|折扣|立减|抵扣)\s*[0-9]+(?:\.[0-9]{1,2})?\s*元?(?=[\s,，。]|$)/g,' ')
   const paid=/实付|实际支付|实际扣款/.test(remaining)?prices:remaining
   const clean=paid.replace(/\d(?:\.\d)?折/g,' ').replace(/(\d{1,3}(?:,\d{3})+)(?!\d)/g,m=>m.replaceAll(',',''))
     .replace(/(?:[零一二两三四五六七八九十百千\d]+)(?:笔|杯|份|袋|件|瓶|个|趟|次|盒|包|张|双|斤|公里|单|人份)/g,' ')
     .replace(/([0-9零一二两三四五六七八九十百千万])\s*(块|元|点)\s*(?=[0-9零一二两三四五六七八九])/g,'$1$2')
   const reasons=[]
   if(invalid)reasons.push('请说明这笔实际发生的日期。')
   if(/[-−负]|美元|外币|港币|日元|美金|欧元|英镑|澳元|新台币|韩元|泰铢|USD|JPY|EUR|[$€£]/i.test(clean))reasons.push('请提供实际入账的正数人民币金额。')
   if(/已撤销|撤回|撤单|待支付|支付中|待付款|未付款|未付|待入账|未收|没到账|未到账|沒到賬|没扣|未扣|取消|失败|被拒|拒绝|处理中|未成功|已关闭|没付|别人请|朋友请客|朋友请我|朋友买了|别人的|是假的|朋友工资|同事工资|对象工资|还差|未结算|免单|没买|没花|没消费|没支付/.test(clean))reasons.push('这笔还不能认定为已完成交易，没有记账。')
   if(/平摊|均摊|平分|AA|代垫|垫付|各付|各自|替我付|报销/i.test(clean))reasons.push('要记全部实付还是个人承担的部分？请补充实际要记的金额。')
   if(/可能|估计|约\s*[\d一二三四五六七八九十]|明年|下次|等下|稍后|回头再|下次再|以后再|下回|想要|贵不贵|合适吗|正常吗|多少钱|值不值|要不要|能否|能不能|想买|计划|假如|准备|比如|举例|预算内|够不够|[?？]|吗[。！! ]*$/.test(clean))reasons.push('这是咨询或计划，未改动账本。')
   if(/\d+\.\d{3,}|[0-9]\.[0-9]*\.|(?:^|[^\d])\.\d|\d[eE][+-]?\d/.test(clean))reasons.push('金额格式不正确，最多保留两位小数。')
   const amounts=[]
   const number=/([0-9零〇一二两三四五六七八九十百千万]+)(?:[点.]([0-9零一二三四五六七八九]+)(万)?)?(?:\s*(?:块钱?|元|圆)(?:([0-9零一二两三四五六七八九]{1,2})(?:[角毛]([0-9零一二三四五六七八九])?分?|分)?)?|([0-9零一二三四五六七八九])?[角毛]([0-9零一二三四五六七八九])?分?|分)?/g
   for(const hit of clean.matchAll(number)){
     const [literal,whole,decimal,wan,fraction,cent]=hit
     if(!/\d|元|块|点|毛|角|分|万|千|百|十/.test(literal)&&clean.trim()!==literal)continue
     let fen=integer(whole)*100
     if(decimal){
       if(decimal.length>2||fraction)fen=NaN
       else fen+=Number(digit(decimal).padEnd(2,'0'))
       if(wan)fen*=10000
     }else if(fraction){
       const frac=digit(fraction)
       if(/[毛角]/.test(literal))fen+=Number(frac)*10+Number(digit(cent||'0'))
       else fen+=Number(literal.endsWith('分')?frac:frac.padEnd(2,'0'))
     }else if(/[毛角]/.test(literal))fen=integer(whole)*10+Number(digit(hit[7]||'0'))
     else if(literal.endsWith('分'))fen=integer(whole)
     if(!calendar.amount(fen))reasons.push('金额有歧义或超出范围，请用数字填写到分。')
     else amounts.push(fen)
   }
   if(amounts.length>1)reasons.push('发现多个金额。请逐笔说明分类与实付金额。')
   return {date,amount:amounts.length===1?(amounts[0]/100).toFixed(2):undefined,error:reasons[0],amounts}
 }
 return {integer,evidence,dayPart,slots}
})()
if(typeof module!=='undefined')module.exports=Language
