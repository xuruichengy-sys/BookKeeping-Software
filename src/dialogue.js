// Offline fallback. Keep a draft across turns and discard it on cancel or mode change.
function localDialogue(){
  const language=typeof Language==='undefined'?require('./language'):Language
  const insights=typeof Insights==='undefined'?require('./insights'):Insights
  let draft
  const aliases={food:/晚餐|早饭|午餐|午饭|晚饭|早餐|奶茶|咖啡|吃饭|外卖|火锅/,transit:/地铁|打车|滴滴|公交|出租车/,shopping:/买衣服|买鞋/,salary:/薪水|发薪/,part:/稿费|接单/,med:/看病|挂号|买药|医院|药店/,bonus:/年终奖|绩效奖/,edu:/买书|课程|学费/,fun:/看电影|电影票/,home:/房租|水电|物业|网费/}
  function next(raw,ctx){
    const text=raw.trim(),proof=language.evidence(text,ctx.today)
    const reply=message=>({tool:'reply',message})
    if(/你好|能做什么|怎么用/.test(text))return reply('可以按你的分类记收支，核对本月或上月数据，也能修改这次会话刚记的那笔。')
    const kind=/收入|赚了|到账|收了/.test(text)?'income':/支出|消费|花了|买了/.test(text)?'expense':undefined
    const matched=ctx.categories.filter(([k,n])=>raw.includes(n)&&(!kind||k===kind))
    if(matched.length>1)return reply('涉及多个分类，请一次说一个，并区分收入和支出。')
    let category=matched[0]?.[1]
    const alias=Object.entries(aliases).find(([,r])=>r.test(text))
    if(!category&&alias)category=ctx.aliases[alias[0]]
    const method=/微信/.test(text)?'wechat':/支付宝/.test(text)?'alipay':/现金/.test(text)?'cash':/银行卡/.test(text)?'bank':undefined
    const date=proof.date
    const follow=draft?.tool==='query'&&/呢|换成|那就|再看/.test(text)
    if(follow||/多少|查查|统计|剩下|还有多|结余|看看|还剩|情况|上个月呢|花在哪|花到哪|去哪了|花哪|最[高多]|排行|排名|分布|大头|支出去向|还能花|几笔|收入来源/.test(text)){
      const interval=insights.period(text,ctx.today)
      if(!interval){draft=null;return reply('请指定一个日期或时间段，例如上周、近 7 天或本月。')}
      const group=/支付方式|付款方式|收款方式/.test(text)?'methods':/花在哪|花到哪|去哪了|花哪|最[高多]|排行|排名|分布|大头|去向|来源/.test(text)?'categories':undefined
      const direction=kind||(/花|开销|开支/.test(text)?'expense':undefined)
      const q=follow?{...draft}:{tool:'query'}
      if(Object.keys(interval).length){for(const k of ['start','end','date','month'])delete q[k];Object.assign(q,interval)}
      if(group){q.group=group;if(!category)delete q.category}
      if(direction){q.direction=direction;if(!category&&direction!==draft?.direction)delete q.category}
      if(category){q.category=category;if(!direction)delete q.direction}
      if(method)q.method=method
      if(/全部|所有|总的/.test(text)){delete q.method;delete q.category}
      draft=q
      return q
    }
    if(proof.error){draft=null;return reply(proof.error)}
    const tool=/预算/.test(text)?'budget':/刚刚那笔|刚才那笔|上笔|上次|那笔/.test(text)?'edit':'add'
    const continuing=draft&&draft.tool!=='query'&&tool==='add'&&(!draft.amount||!draft.category||/改|其实|用的/.test(text))
    const a=continuing?{...draft}:{tool}
    if(category)a.category=category
    if(kind&&a.tool!=='budget')a.direction=kind
    if(method)a.method=method
    if(date&&a.tool==='add')a.date=date
    if(proof.amount)a.amount=proof.amount
    draft=a
    if(a.tool==='add'&&!a.category)return reply('这笔属于哪类？可直接回复分类名，例如 '+ctx.categories.filter(([k])=>!kind||k===kind).slice(0,5).map(c=>c[1]).join('、')+'。')
    if(a.tool!=='edit'&&!a.amount)return reply('请补充'+(a.category||'这笔')+'的金额，例如 28.50 元。')
    if(a.tool==='budget'&&!a.category&&!/总预算/.test(text))return reply('请说明要调整哪个分类的预算，或明确说总预算。')
    return a
  }
  return {next,clear(){draft=null}}
}
if(typeof module!=='undefined')module.exports=localDialogue
