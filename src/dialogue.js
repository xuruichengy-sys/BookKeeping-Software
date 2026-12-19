// Offline fallback. Keep a draft across turns and discard it on cancel or mode change.
function localDialogue(){
  const dates=typeof Book==='undefined'?require('./book'):Book
  let draft
  const aliases={food:/晚餐|早饭|午餐|午饭|晚饭|早餐|奶茶|咖啡|吃饭|外卖|火锅/,transit:/地铁|打车|滴滴|公交|出租车/,shopping:/买衣服|买鞋/,salary:/薪水|发薪/,part:/稿费|接单/,med:/看病|挂号|买药/}
  const numeral=s=>{
    const digits='零一二三四五六七八九'
    let total=0,n=0
    for(const c of s.replaceAll('两','二')){
      if(digits.includes(c))n=digits.indexOf(c)
      else{total+=(n||1)*({十:10,百:100,千:1000}[c]);n=0}
    }
    return total+n
  }
  function next(raw,ctx){
    const text=raw.replace(/([零一二两三四五六七八九十百千]+)(块|元|点)([零一二三四五六七八九]?)/g,
      (_,a,u,b)=>numeral(a)+(b?'.'+numeral(b):'')+'元')
      .replace(/([零一二两三四五六七八九十百千]+)/g,(s)=>s.length>1?String(numeral(s)):s)
    const reply=message=>({tool:'reply',message})
    if(/你好|能做什么|怎么用/.test(text))return reply('可以按你的分类记收支，核对本月或上月数据，也能修改这次会话刚记的那笔。')
    const kind=/收入|赚了|到账|收了/.test(text)?'income':/支出|消费|花了|买了/.test(text)?'expense':undefined
    const matched=ctx.categories.filter(([k,n])=>raw.includes(n)&&(!kind||k===kind))
    if(matched.length>1)return reply('涉及多个分类，请一次说一个，并区分收入和支出。')
    let category=matched[0]?.[1]
    const alias=Object.entries(aliases).find(([,r])=>r.test(text))
    if(!category&&alias)category=ctx.aliases[alias[0]]
    const method=/微信/.test(text)?'wechat':/支付宝/.test(text)?'alipay':/现金/.test(text)?'cash':/银行卡/.test(text)?'bank':undefined
    const date=/昨天/.test(text)?dates.shift(ctx.today,-1):/今天/.test(text)?ctx.today:undefined
    const amounts=text.match(/\d+(?:\.\d+)?/g)||[]
    if(/多少|查查|统计|剩下|还有多|结余|看看|还剩|情况|上个月呢/.test(text)){
      const q={tool:'query',category:category||(/呢/.test(text)?draft?.category:undefined),direction:kind,month:/上个?月/.test(text)?dates.monthShift(ctx.today.slice(0,7),-1):undefined,date}
      draft=q
      return q
    }
    if(amounts.length>1||/[-负]|美元|日元|上周|下周|明天|上个月/.test(text))return reply('暂时无法确定这笔的日期或金额，请逐笔说明日期和人民币金额。')
    const tool=/预算/.test(text)?'budget':/刚刚那笔|刚才那笔|上笔|上次|那笔/.test(text)?'edit':'add'
    const continuing=draft&&draft.tool!=='query'&&tool==='add'&&(!draft.amount||!draft.category||/改|其实|用的/.test(text))
    const a=continuing?{...draft}:{tool}
    if(category)a.category=category
    if(kind&&a.tool!=='budget')a.direction=kind
    if(method)a.method=method
    if(date&&a.tool==='add')a.date=date
    if(amounts.length)a.amount=amounts[0]
    draft=a
    if(a.tool==='add'&&!a.category)return reply('这笔属于哪类？可直接回复分类名，例如 '+ctx.categories.filter(([k])=>!kind||k===kind).slice(0,5).map(c=>c[1]).join('、')+'。')
    if(a.tool!=='edit'&&!a.amount)return reply('请补充'+(a.category||'这笔')+'的金额，例如 28.50 元。')
    if(a.tool==='budget'&&!a.category&&!/总预算/.test(text))return reply('请说明要调整哪个分类的预算，或明确说总预算。')
    return a
  }
  return {next,clear(){draft=null}}
}
if(typeof module!=='undefined')module.exports=localDialogue
