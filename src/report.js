// Date boundaries, ordering and amounts are shared by lists, charts and queries.
const Reports=(()=>{
 const cal=typeof Book==='undefined'?require('./book'):Book
 function range(day,month,mode='month',from,to){
   let start=month+'-01',end=cal.end(month)
   if(mode==='year'){start=month.slice(0,4)+'-01-01';end=month.slice(0,4)+'-12-31'}
   if(mode==='custom'){start=from;end=to}
   if(mode==='all')return {mode,start:'1900-01-01',end:'9999-12-31',title:'全部日期'}
   if(!cal.date(start)||!cal.date(end)||start>end||start>day||mode==='custom'&&end>day)throw Error('请选择有效的日期范围，不能晚于今天')
   if(end>day)end=day
   const length=1+(Date.parse(end)-Date.parse(start))/86400000
   if(mode==='custom'&&length>366)throw Error('统计区间最多 366 天')
   const unit=mode==='year'||length>62?'month':'day'
   const title=mode==='month'?month:mode==='year'?start.slice(0,4)+' 年':start+' 至 '+end
   return {mode,start,end,unit,title,length}
 }
 // Compare like-for-like calendar periods. A current partial month ends on
 // the same day of the previous month, clipped to the available dates.
 function previous(period){
   const {mode,start,end,length}=period
   let low,high
   if(mode==='month'||mode==='year'){
     const first=cal.monthShift(start.slice(0,7),mode==='month'?-1:-12)
     const last=cal.monthShift(end.slice(0,7),mode==='month'?-1:-12)
     low=first+'-01'
     const full=mode==='month'?end===cal.end(start.slice(0,7)):end.endsWith('-12-31')
     const matching=last+'-'+end.slice(-2)
     high=full||matching>cal.end(last)?cal.end(last):matching
   }else if(mode==='custom'){
     low=cal.shift(start,-length)
     high=cal.shift(start,-1)
   }else return null
   if(!cal.date(low)||!cal.date(high))return null
   return range(end,start.slice(0,7),'custom',low,high)
 }
 function buckets(period){
   const {start,end,unit}=period
   const list=[]
   if(unit==='month'){
     for(let m=start.slice(0,7);m<=end.slice(0,7);m=cal.monthShift(m,1)){
       list.push({key:m,start:m+'-01'<start?start:m+'-01',end:cal.end(m)>end?end:cal.end(m),label:Number(m.slice(5))+' 月'})
     }
   }else{
     for(let d=start;d<=end;d=cal.shift(d,1)){
       list.push({key:d,start:d,end:d,label:period.mode==='month'?Number(d.slice(8))+' 日':Number(d.slice(5,7))+'/'+Number(d.slice(8))})
     }
   }
   return list
 }
 function totals(arr){
   const t={income:0,expense:0,refund:0,transfer:0,cost:0,net:0}
   for(const r of arr)t[r.kind]+=r.amountFen
   t.cost=t.expense-t.refund;t.net=t.income-t.cost
   return t
 }
 function percentage(value,limit){
   if(!limit)return ''
   const scaled=Number((BigInt(value)*10000n+BigInt(limit)/2n)/BigInt(limit))
   if(scaled===8000&&value*5<limit*4)return '不足 80%'
   if(scaled===10000&&value!==limit)return value<limit?'不足 100%':'超过 100%'
   return scaled/100+'%'
 }
 function create(data){
   const byId=new Map(data.entries.map(e=>[e.id,e]))
   const cats=new Map(data.categories.map(c=>[c.id,c]))
   const original=e=>e.kind==='refund'?byId.get(e.originalId):e
   const category=e=>original(e).categoryId
   const key=text=>text.normalize('NFC').trim().toLowerCase()
   function select(period,f={}){
     const q=key(f.query||'')
     return data.entries.filter(e=>{
       if(e.date<period.start||e.date>period.end)return false
       if(f.start&&e.date<f.start||f.end&&e.date>f.end)return false
       if(f.minimum!==undefined&&e.amountFen<f.minimum||f.maximum!==undefined&&e.amountFen>f.maximum)return false
       if(f.cid&&category(e)!==f.cid||f.method&&original(e).method!==f.method)return false
       if(f.which==='both'&&e.kind==='transfer'||f.which==='cost'&&!['expense','refund'].includes(e.kind))return false
       if(f.which&&!['both','cost','all'].includes(f.which)&&e.kind!==f.which)return false
       if(q&&!key([cats.get(category(e))?.name,e.note,e.from,e.to,e.kind==='transfer'?'本人转账':e.kind==='refund'?'退款':''].join(' ')).includes(q))return false
       return true
     }).sort((a,b)=>(f.order==='amount'?b.amountFen-a.amountFen:0)||b.date.localeCompare(a.date)||b.seq-a.seq)
   }
   function summary(period,filters={}){
     const list=select(period,filters)
     const cost=new Map(),income=new Map()
     for(const r of list){
       if(r.kind==='transfer')continue
       const id=category(r), m=r.kind==='income'?income:cost
       const row=m.get(id)||{cat:cats.get(id),num:0,total:0}
       row.num++
       row.total+=r.kind==='refund'?-r.amountFen:r.amountFen
       m.set(id,row)
     }
     const rank=m=>[...m.values()].sort((a,b)=>b.total-a.total||a.cat.position-b.cat.position||a.cat.id.localeCompare(b.cat.id))
     return {list,totals:totals(list),ranks:{cost:rank(cost),income:rank(income)}}
   }
   return {select,summary,byId,cats,category,original}
 }
 return {range,previous,buckets,totals,create,percentage}
})()
if(typeof module!=='undefined')module.exports=Reports
