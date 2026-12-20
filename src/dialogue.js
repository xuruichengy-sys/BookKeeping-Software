// Offline fallback. Keep a draft across turns and discard it on cancel or mode change.
function localDialogue(){
  const language=typeof Language==='undefined'?require('./language'):Language
  const insights=typeof Insights==='undefined'?require('./insights'):Insights
  let draft
  function next(raw,ctx){
    const text=raw.trim(),proof=language.evidence(text,ctx.today)
    const reply=message=>({tool:'reply',message})
    if(/你好|能做什么|怎么用/.test(text))return reply('可以按你的分类记收支，核对本月或上月数据，也能修改这次会话刚记的那笔。')
    const {kind,category,method,note,tool,multiple,mixed,ambiguous}=language.slots(text,ctx)
    if(ambiguous)return reply('「'+category+'」同时有收入和支出分类。这笔是收入还是支出？')
    if(multiple)return reply('涉及多个分类，请区分收入和支出或分别说明。')
    if(mixed)return reply('请说明实际使用的收付款方式。')
    const date=proof.date
    const follow=draft?.tool==='query'&&/呢|换成|那就|再看/.test(text)
    const compare=/同比|环比|比上个?月|跟上个?月比|和上个?月比|比昨天/.test(text)
    if(compare||follow||/多少|查查|统计|剩下|还有多|结余|看看|还剩|情况|上个月呢|花在哪|花到哪|去哪了|花哪|最[高多]|排行|排名|分布|大头|支出去向|还能花|几笔|收入来源/.test(text)){
      const interval=compare&&/上个?月/.test(text)?{month:ctx.today.slice(0,7)}:compare&&/昨天/.test(text)?{date:ctx.today}:insights.period(text,ctx.today)
      if(!interval){draft=null;return reply('请指定一个日期或时间段，例如上周、近 7 天或本月。')}
      const flow=/退款|退回/.test(text)?'refund':/转账|互转/.test(text)?'transfer':undefined
      const group=/支付方式|付款方式|收款方式/.test(text)?'methods':/花在哪|花到哪|去哪了|花哪|最[高多]|排行|排名|分布|大头|去向|来源/.test(text)?'categories':undefined
      const direction=kind||(/花|开销|开支/.test(text)?'expense':undefined)
      const q=follow?{...draft}:{tool:'query'}
      if(Object.keys(interval).length){for(const k of ['start','end','date','month'])delete q[k];Object.assign(q,interval)}
      if(group){q.group=group;if(!category)delete q.category}
      if(direction){q.direction=direction;if(!category&&direction!==draft?.direction)delete q.category}
      if(category){q.category=category;if(!direction)delete q.direction}
      if(method)q.method=method
      if(/全部|所有|总的/.test(text)){delete q.method;delete q.category}
      if(flow){q.flow=flow;delete q.direction;delete q.group}
      else if(category||direction)delete q.flow
      if(compare)q.compare=true
      else delete q.compare
      draft=q
      return q
    }
    if(proof.error){draft=null;return reply(proof.error)}
    const a={tool}
    if(note!==undefined&&tool!=='budget')a.note=note
    if(category)a.category=category
    if(kind&&a.tool!=='budget')a.direction=kind
    if(method)a.method=method
    if(date&&a.tool!=='budget')a.date=date
    if(proof.amount)a.amount=proof.amount
    draft=null
    if(a.tool==='add'&&!a.category)return reply('这笔属于哪类？可直接回复分类名，例如 '+ctx.categories.filter(([k])=>!kind||k===kind).slice(0,5).map(c=>c[1]).join('、')+'。')
    if(a.tool!=='edit'&&!a.amount)return reply('请补充'+(a.category||'这笔')+'的金额，例如 28.50 元。')
    if(a.tool==='budget'&&!a.category&&!/总预算/.test(text))return reply('请说明要调整哪个分类的预算，或明确说总预算。')
    return a
  }
  return {next,clear(){draft=null}}
}
if(typeof module!=='undefined')module.exports=localDialogue
