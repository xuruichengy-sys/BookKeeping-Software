// Sole authority for ledger changes. The inference layer never sees these closures.
function ledgerAgent(read, write, calendar, clock = Date.now, recovery = null) {
  const nowDay=()=>typeof calendar==='function'?calendar():calendar
  const dates=typeof Book==='undefined'?require('./book'):Book
  const reversal=typeof Reversal==='undefined'?require('./undo'):Reversal
  let pending, last, readonly=false
  const snapshot=()=>JSON.stringify(read())
  if(reversal.valid(recovery,clock())&&reversal.reverse(read(),recovery,clock()))
    last={after:snapshot(),journal:recovery}
  const message=text=>({message:text})
  const insights=typeof Insights==='undefined'?require('./insights'):Insights
  const methods=['none','wechat','alipay','bank','cash','other']
  function parse(raw){
    if(!['number','string'].includes(typeof raw)||!/^\d{1,8}(?:\.\d{1,2})?$/.test(String(raw)))return 0
    const [whole,d='']=String(raw).split('.')
    return Number(whole)*100+Number(d.padEnd(2,'0'))
  }
  const fields={
    query:['category','direction','month','date','start','end','method','group'],
    add:['category','direction','amount','date','method','note'],
    edit:['category','direction','amount','method','note','date'],
    budget:['category','amount']
  }
  function context(){
    return {today:nowDay(),readonly,aliases:Object.fromEntries(read().categories.filter(c=>c.active).map(c=>[c.id,c.name])), categories:read().categories.filter(c=>c.active).map(c=>[c.kind,c.name]),
      last:last?.id && last.after===snapshot()?last.description:null}
  }
  function propose(action){
    pending=null
    const today=nowDay(),data=read(), month=today.slice(0,7)
    const invalid=()=>message('请求超出可用范围，未写入。请重新说明操作。')
    if(!action || typeof action.tool!=='string' || !Object.hasOwn(fields,action.tool))return invalid()
    const {tool,category,direction,amount,method,note,date}=action
    if(Object.keys(action).some(k=>k!=='tool'&&!fields[tool].includes(k)))return invalid()
    if(tool!=='query' && readonly)return message('只读模式，账本未改动。')
    if(direction!==undefined&&!['income','expense'].includes(direction))return invalid()
    if(method!==undefined&&!methods.includes(method))return invalid()
    if(note!==undefined&&(typeof note!=='string'||note.length>40||/[\u0000-\u001f<>]/.test(note)))return invalid()
    if(date!==undefined&&(!dates.date(date)||date>today))return invalid()
    const candidates=data.categories.filter(c=>c.name===category && (!direction||c.kind===direction))
    const cat=candidates[0]
    if(category!==undefined && candidates.length!==1)return message('分类不存在或方向不明确，请说明是收入还是支出，并选用已有分类。')
    if(tool==='query')return insights.query(data,today,action,cat)
    if(cat&&!cat.active)return message('该分类已停用，请选择其他分类。')
    const next=structuredClone(data)
    let row,before,title,previous,amountFen=parse(amount)
    if(tool==='edit'){
      if(!last?.id||last.after!==snapshot())return message('无法确定刚才的记录，请从明细中核对。')
      row=next.entries.find(r=>r.id===last.id)
      if((cat&&row.kind!==cat.kind)||(direction&&direction!==row.kind))return invalid()
      if(amount===undefined)amountFen=row.amountFen
      before=row.amountFen
      previous=last.description
    }
    if(!amountFen)return message('请提供大于零、最多两位小数的金额。')
    if(tool==='budget'){
      if(cat&&cat.kind!=='expense')return invalid()
      let plan=next.budgets.find(b=>b.month===month&&b.categoryId===(cat?.id??null))
      if(!plan){plan={month,categoryId:cat?.id??null};next.budgets.push(plan)}
      before=plan.limitFen
      plan.limitFen=amountFen
      title='调整本月'+(category||'总')+'预算'
    }else{
      if(tool==='add'){
        if(!cat)return message('请补充具体分类。')
        row={...dates.freshRow(data),kind:cat.kind,date:date||today,method:data.settings.defaultMethod,note:''}
        next.entries.push(row)
      }
      if(date)row.date=date
      row.amountFen=amountFen
      if(cat)row.categoryId=cat.id
      if(method)row.method=method
      if(note!==undefined)row.note=note
      title=(tool==='edit'?'更正 · ':'')+(row.kind==='income'?'收入':'支出')+' · '+next.categories.find(c=>c.id===row.categoryId).name
      if(row.note)title+=' · '+row.note
    }
    const duplicate=row && data.entries.some(r=>r.id!==row.id&&r.date===row.date&&r.amountFen===amountFen&&r.kind===row.kind)
    const token=Symbol()
    const description={title,amount:amountFen/100,method:row?.method,date:row?.date||month}
    const display={title,date:description.date,method:row?.method,amountFen}
    pending={token,day:today,description,display,at:clock(),base:snapshot(),next,id:row?.id}
    return {token,previous,title,before,amountFen,date:description.date,method:row?.method,duplicate}
  }
  function commit(token){
    const p=pending
    pending=null
    if(readonly||!p||p.day!==nowDay()||token!==p.token||clock()<p.at||clock()-p.at>=120000||snapshot()!==p.base)return false
    const journal=reversal.prepare(read(),p.next,p.display,clock())
    if(!journal)return false
    write(p.next,journal)
    last={after:snapshot(),journal,id:p.id,description:p.description}
    return true
  }
  function receipt(){
    if(readonly||!last||!reversal.valid(last.journal,clock())||snapshot()!==last.after)return null
    return structuredClone(last.journal.display)
  }
  function undo(){
    pending=null
    if(!receipt())return false
    const previous=reversal.reverse(read(),last.journal,clock())
    if(!previous)return false
    write(previous,null)
    last=null
    return true
  }
  return {context,propose,commit,undo,receipt,forget(){pending=last=null},cancel(){pending=null},mode(value){readonly=value;pending=null},close(){pending=null;if(last){last.id=null;last.description=null}}}
}
if(typeof module!=='undefined')module.exports=ledgerAgent
