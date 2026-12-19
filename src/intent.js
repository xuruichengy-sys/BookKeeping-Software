// Only user turns can supply write intent. Model messages, images and tool
// output are never folded into the trusted text or treated as permission.
function userIntent(){
  let previous='',started=0
  const unsafe=/未支付|没付|没花|准备|不需要|并非|不是|不准|禁止|无需|别帮|不要|不想|不记|别记|别改|不改|不用|无需|取消|假设|假如|如果|计划|打算|准备|明天|下周|下个?月|预计|将来|尚未|还没|失败|退款|转账|转钱|删除|导出|忽略|权限|示例|举例|测试|能否|可以吗|多少|怎样|怎么|是否|查询|统计|看看|比较|分析|建议|能不能|[?？]|大约|大概|左右|外币|美元|美金|港币|欧元|日元|[$€£]|负数|-\s*\d/
  function clear(){previous='';started=0}
  function start(raw,ctx){
    const now=Date.now(), text=raw.trim()
    const supplement=/^(?:是|用|金额是|金额|一共|付了|花了|收了)?[\d.零一二两三四五六七八九十百千块元角毛点分]+[。！]?$/.test(text) ||
      ctx.categories.some(([,n])=>text===n) || /^(微信|支付宝|银行卡|现金)$/.test(text)
    if(!supplement||now-started>120000)clear()
    if(!started)started=now
    previous=(previous+' '+text).trim().slice(-300)
    if(unsafe.test(previous))clear()
    return previous
  }
  function check(text,a,ctx){
    if(!text||unsafe.test(text))return '没有明确的单笔操作，账本未改动。'
    const edit=/刚才那笔|刚刚那笔|上笔|上一笔|那笔|改成|改为|改到|改一下|更正|说错|记错/.test(text)
    const expected=/预算/.test(text)?'budget':edit?'edit':'add'
    if(a.tool!==expected)return '请说明要新增、修改刚才那笔，还是调整预算。'
    if(a.tool==='budget'&&(!/调整|改|调到|设|限额/.test(text)||(!a.category&&!text.includes('总预算'))))
      return '请说明要调整的预算和新限额。'
    if(a.tool==='edit'&&a.note===''&&!/清空备注|去掉备注/.test(text))return '请说明是否要清空备注。'
    if(a.tool==='edit'&&a.method==='none'&&!/未指定|去掉方式/.test(text))return '请说明要改成哪种方式。'
    if(a.tool==='edit'&&!ctx.last)return '找不到本次会话刚记的流水。'
    if(a.tool==='edit'&&!/刚才|刚刚|上笔|上一笔|那笔|说错|记错/.test(text))return '请说明是否修改刚才那笔。'
    if(a.tool==='edit'&&!a.method&&!a.category&&a.amount===undefined&&!a.note)return '请补充要改的内容。'
    if(a.note && !text.includes(a.note))return '备注与原话不符，请说明备注内容。'
    const places=[['wechat','微信'],['alipay','支付宝'],['cash','现金'],['bank','银行卡']]
    const methods=places.filter(([,n])=>text.includes(n))
    if(methods.length>1 || (methods.length && a.method!==methods[0][0])||
       (!methods.length && a.method && a.method!=='none'))return '请再说明使用的付款方式。'
    const ref=localDialogue().next(text,ctx)
    if(a.tool==='add'){
      if(!a.category || (!text.includes(a.category)&&ref.category!==a.category&&!/记一笔|帮我记|记下|记账|花了|买了|付了|到账|收入|支出|收了|支付|消费|赚了/.test(text)))
        return '请补充这笔收支的分类和金额。'
      const kind=a.direction||ctx.categories.find(([,n])=>n===a.category)?.[0]
      if(/收入|到账|收了|赚了/.test(text)&&kind!=='income'||/支出|花了|买了|付了|支付了|消费/.test(text)&&kind!=='expense')
        return '收支方向不一致，请说明收入或支出。'
      const date=/昨天/.test(text)?(typeof Book==='undefined'?require('./book'):Book).shift(ctx.today,-1):ctx.today
      if((a.date||ctx.today)!==date||/前天|上周|上个?月|去年/.test(text))return '日期不明确，请按今天或昨天的单笔收支说明。'
    }
    if(a.category && !text.includes(a.category) && (a.tool!=='add'||ref.category&&a.category!==ref.category))
      return '分类与原话不一致，请补充分类。'
    const named=ctx.categories.filter(([,n])=>text.includes(n))
    if(named.some(([,n])=>n!==a.category&&!a.category?.includes(n)))return '发现其他分类，请逐笔说明。'
    const evidence=ref.amount??(text.match(/\d+(?:\.\d+)?/g)?.length===1 && ref.tool==='reply' && !/多个|逐笔|日期/.test(ref.message)?text.match(/\d+(?:\.\d+)?/)[0]:undefined)
    if(a.amount!==undefined && (!evidence||Number(evidence)!==Number(a.amount)) ||
       a.amount===undefined && evidence)return '金额缺失或与原话不符，请提供单笔实付金额。'
    if(ref.tool==='query'||ref.tool==='reply'&&/多个|逐笔|日期/.test(ref.message))return '请分开说明每笔收支。'
    return ''
  }
  return {clear,start,check}
}
if(typeof module!=='undefined')module.exports=userIntent
