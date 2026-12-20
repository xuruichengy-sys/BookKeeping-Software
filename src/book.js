// Calendar dates represent the user's local day. UTC arithmetic is used only
// on explicit date strings to avoid daylight-saving gaps during date shifts.
const Book = (()=>{
  const pad=n=>String(n).padStart(2,'0')
  function today(d=new Date()){return [d.getFullYear(),pad(d.getMonth()+1),pad(d.getDate())].join('-')}
  const shift=(s,n)=>new Date(Date.parse(s)+n*86400000).toISOString().slice(0,10)
  const monthShift=(m,n)=>new Date(Date.UTC(+m.slice(0,4),+m.slice(5)-1+n,1)).toISOString().slice(0,7)
  const end=m=>shift(monthShift(m,1)+'-01',-1)
  const date=s=>typeof s==='string' && /^\d{4}-\d\d-\d\d$/.test(s)&&s>='1900-01-01'&&Number.isFinite(Date.parse(s))&&shift(s,0)===s
  const amount=n=>Number.isSafeInteger(n)&&n>0&&n<=9999999999
  const sequence=n=>Number.isSafeInteger(n)&&n>0&&n<=2147483647
  const id=s=>typeof s==='string'&&/^[a-zA-Z0-9_-]{1,64}$/.test(s)
  const name=s=>s.trim().normalize('NFC').toLocaleLowerCase()
  const str=(s,max)=>typeof s==='string'&&Array.from(s).length<=max&&!/[\u0000-\u001F\u007F]/.test(s)
  const methods=['none','wechat','alipay','bank','cash','other']
  const icons='meal ride bag house play health book gift more salary work bonus growth tag'.split(' ')
  const demand=(condition,msg)=>{if(!condition)throw Error(msg)}
  function shape(obj,fields){
    const keys=fields.split(' ')
    demand(obj&&typeof obj==='object'&&!Array.isArray(obj)&&Object.keys(obj).length===keys.length&&keys.every(k=>Object.hasOwn(obj,k)),'文件字段不完整或包含未知字段')
  }
  function validate(b,asOf=today()){
    shape(b,'format version currency exportedAt settings categories entries budgets')
    demand(b.format==='yiyezhang'&&b.version===1&&b.currency==='CNY','只支持一页账 V1 人民币备份')
    demand(typeof b.exportedAt==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z$/.test(b.exportedAt)&&date(b.exportedAt.slice(0,10))&&Number.isFinite(Date.parse(b.exportedAt)),'导出时间无效')
    shape(b.settings,'defaultMethod')
    demand(methods.includes(b.settings.defaultMethod),'默认方式无效')
    demand([b.categories,b.entries,b.budgets].every(Array.isArray),'缺少分类、流水或预算')
    const cats=new Map(),labels=new Set(),pos=new Set(),rows=new Map(),seqs=new Set(),plans=new Set(),remaining=new Map()
    for(const c of b.categories){
      shape(c,'id kind name icon color position active')
      demand(id(c.id)&&!cats.has(c.id)&&['expense','income'].includes(c.kind)&&typeof c.active==='boolean','分类编号重复或类型不正确')
      demand(str(c.name,12)&&c.name.trim()&&!/[<>]/.test(c.name)&&!labels.has(c.kind+name(c.name)),'分类名称重复或无效')
      demand(typeof c.color==='string'&&/^#[0-9a-f]{6}$/i.test(c.color)&&icons.includes(c.icon),'分类图标或颜色无效')
      demand(sequence(c.position)&&!pos.has(c.kind+c.position),'分类顺序重复或无效')
      cats.set(c.id,c);pos.add(c.kind+c.position);labels.add(c.kind+name(c.name))
    }
    for(const kind of ['expense','income'])demand(b.categories.some(c=>c.kind===kind&&c.active),'每个方向至少要有一个启用分类')
    let volume=0
    for(const r of b.entries){
      const suffix={expense:'categoryId method',income:'categoryId method',refund:'originalId',transfer:'from to'}
      demand(r&&Object.hasOwn(suffix,r.kind)&&typeof r.kind==='string','无法识别的流水类型')
      shape(r,'id seq kind date amountFen note '+suffix[r.kind])
      demand(id(r.id)&&!rows.has(r.id)&&sequence(r.seq)&&!seqs.has(r.seq),'流水编号或顺序号重复、无效')
      demand(date(r.date)&&r.date<=asOf,'请选择不晚于今天的有效日期')
      demand(str(r.note,100)&&amount(r.amountFen),'流水金额或备注无效')
      volume+=r.amountFen
      demand(Number.isSafeInteger(volume),'流水合计超过安全计算范围')
      if(r.kind==='transfer'){
        demand(str(r.from,20)&&str(r.to,20)&&name(r.from)&&name(r.to)&&name(r.from)!==name(r.to),'请选择两个不同的本人账户')
      }else if(r.kind!=='refund'){
        demand(cats.get(r.categoryId)?.kind===r.kind&&methods.includes(r.method),'流水分类或支付方式无效')
      }
      rows.set(r.id,r);seqs.add(r.seq)
      if(r.kind==='expense')remaining.set(r.id,r.amountFen)
    }
    for(const r of b.entries)if(r.kind==='refund'){
      const source=rows.get(r.originalId)
      demand(source?.kind==='expense','原单有关联退款，请先处理退款')
      demand(source.date<=r.date,'退款日不能早于原消费日')
      const rest=remaining.get(source.id)-r.amountFen
      demand(rest>=0,'累计退款不能超过原消费金额')
      remaining.set(source.id,rest)
    }
    for(const p of b.budgets){
      shape(p,'month categoryId limitFen')
      demand(typeof p.month==='string'&&date(p.month+'-01')&&p.month+'-01'<=asOf&&amount(p.limitFen),'预算月份或金额不正确')
      demand(p.categoryId===null||cats.get(p.categoryId)?.kind==='expense','预算只能关联支出分类')
      const key=JSON.stringify([p.month,p.categoryId])
      demand(!plans.has(key),'预算重复');plans.add(key)
    }
    return b
  }
  // JSON.parse silently overwrites duplicate keys. Inspect keys before import.
  const maxBackupBytes=24*1024*1024
  function parseStrict(raw,max){
    demand(typeof raw==='string'&&raw.length<=max,'文件或工具参数过大')
    raw=raw.replace(/^\uFEFF/,'')
    let b
    try{b=JSON.parse(raw)}catch{throw Error('无法读取 JSON，请检查文件是否完整')}
    const stack=[]
    for(const [v] of raw.matchAll(/"(?:[^"\\]|\\.)*"\s*:?|[{}\[\]]/g)){
      if(v==='{'||v==='['){demand(stack.length<12,'数据层级异常');stack.push(new Set())}
      else if(v==='}'||v===']')stack.pop()
      else if(v.endsWith(':')){
        const k=JSON.parse(v.slice(0,-1)),keys=stack.at(-1)
        demand(!keys.has(k),'备份内出现同名字段')
        keys.add(k)
      }
    }
    return b
  }
  function parseBackup(raw,asOf){
    return validate(parseStrict(raw,maxBackupBytes),asOf)
  }
  function empty(seed){
    return {...structuredClone(seed),entries:[],budgets:[],exportedAt:new Date().toISOString()}
  }
  function freshRow(data){
    const seq=data.entries.reduce((m,e)=>Math.max(m,e.seq),0)+1
    demand(sequence(seq),'流水顺序号已到上限')
    return {seq,id:'r'+crypto.randomUUID().replaceAll('-','')}
  }
  function storage(device,local){
    const key='yiyezhang.book.v1'
    let revision=0,receipt=null
    function read(){
      const raw=device?device.readBook():local.getItem(key)
      if(raw==='!')throw Error('本机账本暂时无法读取')
      if(!raw)return null
      const saved=JSON.parse(raw)
      demand(Number.isSafeInteger(saved.rev)&&saved.rev>=1,'账本版本异常')
      return saved
    }
    function load(seed){
      const saved=read()
      receipt=null
      if(!saved){revision=0;return empty(seed)}
      revision=saved.rev
      if(saved.undo?.rev===revision)receipt=saved.undo
      return validate(saved.book,'9999-12-31')
    }
    function put(book,day=today(),replace=false,journal=null){
      validate(book,replace?day:'9999-12-31')
      const next=revision+1,undo=!replace&&journal?{...journal,rev:next}:undefined
      const raw=JSON.stringify({rev:next,book,undo})
      const conflict='账本已有新版本，请重新打开后再试'
      const error='保存失败，请检查可用存储空间'
      if(device){
        const result=device.writeBook(revision,raw)
        demand(result===1,result===2?conflict:result===3?'应用已不在前台，请重新打开后再试':error)
      }else{
        demand((read()?.rev||0)===revision,conflict)
        try{local.setItem(key,raw)}catch{throw Error(error)}
      }
      revision=next
      receipt=undo||null
      return book
    }
    return {load,put,version:()=>revision,receipt:()=>receipt}
  }
  return {today,shift,monthShift,end,date,amount,name,methods,validate,parseStrict,maxBackupBytes,parseBackup,empty,freshRow,storage}
})()
if(typeof module!=='undefined')module.exports=Book
