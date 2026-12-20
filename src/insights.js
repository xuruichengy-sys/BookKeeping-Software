// Only aggregate answers cross the model boundary. No notes, identifiers or raw rows.
const Insights=(()=>{
  const report=typeof Reports==='undefined'?require('./report'):Reports
  const cal=typeof Book==='undefined'?require('./book'):Book
  const labels={none:'未指定',wechat:'微信',alipay:'支付宝',bank:'银行卡',cash:'现金',other:'其他方式'}
  const money=n=>(n/100).toFixed(2)+' 元'
  function query(data,today,opt,cat){
    const {date,month,start,end,method,category,direction,group,compare,flow}=opt
    const invalid={message:'请提供一个有效的统计时间段，最多 366 天且不能晚于今天。'}
    if([date,month,start].filter(x=>x!==undefined).length>1||
       (start===undefined)!==(end===undefined)||
       (month!==undefined&&(typeof month!=='string'||!cal.date(month+'-01')))||
       (flow!==undefined&&(!['refund','transfer'].includes(flow)||direction||group&&group!=='total'||flow==='transfer'&&(method||category)))||
       (compare!==undefined&&typeof compare!=='boolean')||
       (group!==undefined&&!['total','categories','methods'].includes(group)))return invalid
    let range
    try{
      range=date||start?report.range(today,currentMonth(today),'custom',date||start,date||end):
        report.range(today,month||currentMonth(today))
    }catch{return invalid}
    const kind=cat?.kind||direction
    const filters={which:flow||(kind==='income'?'income':kind==='expense'?'cost':'both'),cid:cat?.id,method}
    const index=report.create(data)
    const {list,totals:t,ranks}=index.summary(range,filters)
    const period=date||range.title
    const budget=range.mode==='month'&&!method&&kind!=='income'&&data.budgets.find(b=>b.month===period&&b.categoryId===(cat?.id??null))
    const remaining=budget?budget.limitFen-Math.max(0,t.cost):null
    const parts=[[period,category||'全部',labels[method],list.length+' 笔'].filter(Boolean).join(' · ')]
    const link={period:{start:range.start,end:range.end,title:period},...filters}
    if(flow){
      parts.push((flow==='refund'?'到账退款 ':'本人转账 ')+money(t[flow]))
      parts.push(flow==='refund'?'已按到账日冲减支出。':'本人账户互转不计入收支。')
      return {message:parts.join('\n'),link,query:true}
    }
    if(kind!=='expense')parts.push('收入 '+money(t.income))
    if(kind!=='income'){
      parts.push('净支出 '+money(t.cost)+(t.refund?'（已扣退款 '+money(t.refund)+'）':''))
      if(remaining!==null)parts.push((remaining<0?'超出预算 ':'预算剩余 ')+money(Math.abs(remaining)))
    }
    if(!kind)parts.push('结余 '+money(t.net))
    if(group&&group!=='total'){
      for(const key of ['cost','income']){
        let items=ranks[key].map(({cat,total})=>({name:cat.name,total}))
        if(group==='methods'){
          const sums=new Map()
          for(const r of list){
            if((key==='income')!==(r.kind==='income'))continue
            const label=labels[index.original(r).method]
            sums.set(label,(sums.get(label)||0)+(r.kind==='refund'?-r.amountFen:r.amountFen))
          }
          items=[...sums].map(([name,total])=>({name,total})).sort((a,b)=>b.total-a.total)
        }
        if(items.length)parts.push((key==='income'?'收入':'净支出')+'排行'+(items.length>5?'（前五）':'')+'\n'+items.slice(0,5).map((r,i)=>(i+1)+'. '+r.name+'  '+money(r.total)).join('\n'))
      }
    }
    if(compare){
      const prior=report.previous(range)
      if(prior){
        const other=index.summary(prior,filters)
        parts.push('对比 '+prior.title+' · '+other.list.length+' 笔')
        if(!other.list.length)parts.push('上期没有匹配记录，无法比较。')
        else{
          for(const [key,label] of [['income','收入'],['cost','净支出']]){
            if(kind==='expense'&&key==='income'||kind==='income'&&key==='cost')continue
            const delta=t[key]-other.totals[key]
            parts.push(label+'上期 '+money(other.totals[key])+'，'+(delta===0?'持平':(delta>0?'增加 ':'减少 ')+money(Math.abs(delta))))
          }
        }
      }
    }
    return {message:parts.join('\n'),remaining,query:true,link}
  }
  function currentMonth(today){return today.slice(0,7)}
  function period(text,today){
    const current=currentMonth(today)
    const week=/上周|上星期|本周|这周|这个星期/.exec(text)
    const days=/(?:最近|近)\s*(\d+|七|三十|一周|一个月)\s*天?/.exec(text)
    const named=/(?:(\d{4})年)?(\d{1,2})月(?!\d)/.exec(text)
    const day=typeof Language==='undefined'?require('./language'):Language
    const d=day.dayPart(text,today)
    if(d.date)return d.invalid?null:{date:d.date}
    if(days){
      const length=({'一周':7,'七':7,'三十':30,'一个月':30})[days[1]]||Number(days[1])
      if(!length||length>366)return null
      return {start:cal.shift(today,1-length),end:today}
    }
    if(week){
      const mon=cal.shift(today,1-(new Date(today).getUTCDay()||7))
      return week[0][0]==='上'?{start:cal.shift(mon,-7),end:cal.shift(mon,-1)}:{start:mon,end:today}
    }
    if(named)return {month:(named[1]||today.slice(0,4))+'-'+named[2].padStart(2,'0')}
    if(/上个?月/.test(text))return {month:cal.monthShift(current,-1)}
    if(/今年/.test(text))return {start:today.slice(0,4)+'-01-01',end:today}
    if(/去年/.test(text))return {start:(+today.slice(0,4)-1)+'-01-01',end:(+today.slice(0,4)-1)+'-12-31'}
    if(/这个?月|本月/.test(text))return {month:current}
    if(d.invalid||/近|年前|上半年|季度|周末|下月|下周|最近|过去|年度/.test(text))return null
    return {}
  }
  return {query,period}
})()
if(typeof module!=='undefined')module.exports=Insights
