// Synchronous, in-memory port. Only the host can issue confirmation tokens.
function ledgerAgent(read, write, today, clock = Date.now) {
  let pending, last, readonly = false
  const snapshot = () => JSON.stringify(read())
  const fail = message => ({message})
  const fen = raw => {
    const [whole, fraction = ''] = raw.split('.')
    return Number(whole)*100 + Number(fraction.padEnd(2,'0'))
  }
  const categories = [
    [/晚餐|早餐|午餐|餐饮|咖啡|吃饭/, 'food'],
    [/地铁|交通|打车/, 'transit'], [/工资/, 'salary'],
    [/兼职|稿费/, 'part'], [/购物/, 'shopping']
  ]
  function preview(text) {
    pending = null
    const data = read()
    const month = today.slice(0,7)
    const foodPlan = data.budgets.find(b=>b.month===month && b.categoryId==='food')
    const food = data.entries.reduce((sum,r)=>{
      const source = r.kind==='refund' ? data.entries.find(e=>e.id===r.originalId) : r
      if(!r.date.startsWith(month) || source?.categoryId!=='food') return sum
      return sum + (r.kind==='refund' ? -r.amountFen : r.amountFen)
    },0)
    if (/^(这个?月|本月)(吃饭|餐饮)(花了多少|还剩多少|花了多少钱)[？?]?$/.test(text))
      return {food,remaining:foodPlan ? foodPlan.limitFen-food : null}
    if(readonly) return fail('只读模式，账本未改动。')
    // Full matches prevent negations, mixed requests and unsupported actions.
    const amount = '([0-9]{1,8}(?:[.][0-9]{1,2})?)'
    const budget = text.match(new RegExp('^(?:这个月|本月)?餐饮预算改(?:成|为|到)'+amount+'元?$'))
    const edit = text.match(new RegExp('^刚才那笔(?:改成|改为|是)'+amount+'元?[，,]?(?:用的)?(支付宝|微信|现金)?$'))
    const add = text.match(new RegExp('^(?:记一笔[，,]?)?(今天|昨天)?(晚餐|早餐|午餐|吃饭|咖啡|餐饮|地铁|打车|交通|工资|兼职|稿费|购物)(微信|支付宝|现金)?(付了|花了|到账|收入|支出)?'+amount+'元?$'))
    if(!budget && !edit && !add) return fail('没有记账。请参考示例，说明一笔交易的分类和数字金额。')
    const amountFen = fen((budget||edit)?.[1] || add[5])
    if(!amountFen) return fail('金额必须大于零。')
    const next = structuredClone(data)
    const method = s=>({'微信':'wechat','支付宝':'alipay','现金':'cash'}[s])
    let row, title, before, duplicate=false
    if(budget){
      const plan = next.budgets.find(b=>b.month===month && b.categoryId==='food')
      if(!plan) return fail('请先在月预算中设置餐饮限额。')
      before=plan.limitFen
      plan.limitFen=amountFen
      title='调整本月餐饮预算'
    } else if(edit){
      if(!last?.id || last.after!==snapshot()) return fail('无法确定刚才的记录，请从明细中核对。')
      row=next.entries.find(r=>r.id===last.id)
      before=row.amountFen
      row.amountFen=amountFen
      row.method=method(edit[2]) || row.method
      title='更正'+row.note
    } else {
      const [,when,note,channel,verb]=add
      const categoryId=categories.find(([pattern])=>pattern.test(note))[1]
      const cat=data.categories.find(c=>c.id===categoryId && c.active)
      if(!cat || (verb && (cat.kind==='income')!==/到账|收入/.test(verb))) return fail('收支方向与分类不匹配，请核对。')
      const date=when==='昨天'?new Date(Date.parse(today)-86400000).toISOString().slice(0,10):today
      const seq=Math.max(0,...data.entries.map(e=>e.seq))+1
      row={id:'a'+seq,seq,kind:cat.kind,categoryId,note,amountFen,date,method:method(channel)||data.settings.defaultMethod}
      next.entries.push(row)
      title=(row.kind==='income'?'收入 · ':'支出 · ')+cat.name+' · '+note
    }
    if(row) duplicate=data.entries.some(r=>r.id!==row.id && r.date===row.date && r.amountFen===row.amountFen && r.kind===row.kind)
    const token=Symbol()
    pending={token,at:clock(),base:snapshot(),next,id:row?.id}
    return {token,title,before,amountFen,date:row?.date||month,method:row?.method,duplicate}
  }
  function commit(token) {
    const p=pending
    pending=null
    if(readonly || !p || token!==p.token || clock()-p.at>=120000 || snapshot()!==p.base) return false
    write(p.next)
    last={after:snapshot(),base:p.base,id:p.id,at:clock()}
    return true
  }
  function undo(){
    pending=null
    if(readonly || !last || snapshot()!==last.after || clock()-last.at>=86400000) return false
    write(JSON.parse(last.base))
    last=null
    return true
  }
  return {preview,commit,undo,mode(value){readonly=value;pending=null},close(){pending=last=null}}
}
if(typeof module!=='undefined') module.exports=ledgerAgent
