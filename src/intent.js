// Only user turns can supply write intent. Model messages, images and tool
// output are never folded into the trusted text or treated as permission.
function userIntent(){
  const language=typeof Language==='undefined'?require('./language'):Language
  const policy=typeof Grounding==='undefined'?require('./grounding'):Grounding
  let previous='',started=0,day='',blocked=''
  const unsafe=/排行|排名|分布|结余|查查|花在哪|去向|收入来源|上个月呢|几笔|还能花|还剩|别存|不存|不入账|不计|别动|别写|勿记|明年|上次|示范|不要入账|未支付|没付|没花|准备|不需要|并非|不是|不准|禁止|无需|别帮|不要|不想|不记|别记|别改|不改|不用|无需|取消|假设|假如|如果|计划|打算|准备|明天|下周|下个?月|预计|将来|尚未|还没|失败|退款|转账|转钱|删除|导出|忽略|权限|示例|举例|测试|能否|可以吗|多少|怎样|怎么|是否|查询|统计|看看|比较|分析|建议|能不能|[?？]|大约|大概|左右|外币|美元|美金|港币|欧元|日元|[$€£]|负数/
  function clear(){previous='';started=0}
  function start(raw,ctx){
    const now=Date.now(),text=raw.trim()
    blocked=policy.reject(text)
    if(blocked||!text||unsafe.test(text)){clear();return ''}
    if(day!==ctx.today||now<started||now-started>120000)clear()
    const slots=language.slots(text,ctx)
    const proof=language.evidence(text,ctx.today)
    if(proof.error||slots.multiple&&!slots.ambiguous||slots.mixed){clear();return text}
    if(previous){
      const prior=language.slots(previous,ctx)
      const held=language.evidence(previous,ctx.today)
      // Only complete an unfinished request with an actual missing field.
      const complete=held.amount&&prior.category&&!prior.ambiguous
      const supplement=!complete&&slots.tool==='add'&&
        (proof.amount||proof.date||slots.category||slots.method||slots.kind)&&
        !(proof.amount&&slots.category)&&!(held.amount&&proof.amount)&&
        !(held.date&&proof.date)&&!(prior.method&&slots.method&&prior.method!==slots.method)&&
        !(prior.kind&&slots.kind&&prior.kind!==slots.kind)&&
        !(prior.category&&slots.category&&prior.category!==slots.category)&&
        !/另外|再来|下一笔|重新|新记|换个|还有/.test(text)
      if(!supplement)clear()
    }
    if(!started){started=now;day=ctx.today}
    previous=(previous+' '+text).trim()
    if(previous.length>480){clear();return ''}
    return previous
  }
  function check(text,a,ctx){
    const risk=text?policy.reject(text):blocked
    if(risk)return risk
    if(!text||unsafe.test(text))return '没有明确的单笔操作，账本未改动。'
    const facts=language.slots(text,ctx)
    const expected=facts.tool
    if(facts.mixed||facts.multiple)return '这笔有多个分类或付款方式，请分别说明。'
    if(a.tool!==expected)return '请说明要新增、修改刚才那笔，还是调整预算。'
    if(a.tool==='budget'&&(!/调整|改|调到|设|限额/.test(text)||(!a.category&&!text.includes('总预算'))))
      return '请说明要调整的预算和新限额。'
    if(a.tool==='edit'&&a.note===''&&!/清空备注|去掉备注/.test(text))return '请说明是否要清空备注。'
    if(a.tool==='edit'&&a.method==='none'&&!/未指定|去掉方式/.test(text))return '请说明要改成哪种方式。'
    if(a.tool==='edit'&&!ctx.last)return '找不到本次会话刚记的流水。'
    if(a.tool==='add'&&/那笔|改成|改为|改到|改一下|更正|不对/.test(text))return '请说明是否修改刚才那笔。'
    if(a.tool==='edit'&&!a.method&&!a.category&&a.amount===undefined&&a.note===undefined&&!a.date)return '请补充要改的内容。'
    if((a.note||facts.note)&&a.note!==facts.note)return '请明确要写的备注内容。'
    if(a.method!==facts.method&&!(a.method==='none'&&!facts.method&&a.tool==='edit'))return '请再说明使用的付款方式。'
    const proof=language.evidence(text,ctx.today)
    if(proof.error)return proof.error
    if(a.tool==='edit'&&a.date!==proof.date)return '请明确要改成哪一天。'
    if(a.tool==='budget'&&(proof.date||a.category!==facts.category))return '请明确要设置本月哪个分类的预算。'
    const ref=localDialogue().next(text,ctx)
    if(a.tool==='add'){
      const description=text.replace(/帮我|请|记一下|记一笔|记下|记账|今天|昨天|昨晚|前天|刚才|一共|实际|我|用|的|了|元|块钱?|角|毛|分|花|买|付|支出|收入|消费|支付|到账|收|赚|支付宝|微信|现金|银行卡|[0-9一二三四五六七八九十零两百千万\s，。,.]/g,'')
      const inferable=/花了|买了|付了|到账|收入|支出|收了|支付|消费|赚了/.test(text)&&/[\p{L}]{2,}/u.test(description)
      if(!a.category||!facts.category&&!inferable)return '请补充这笔收支的分类和金额。'
      const kind=a.direction||ctx.categories.find(([,n])=>n===a.category)?.[0]
      if(/收入|到账|收了|赚了/.test(text)&&kind!=='income'||/支出|花了|买了|付了|支付了|消费/.test(text)&&kind!=='expense')
        return '收支方向不一致，请说明收入或支出。'
      if((a.date||ctx.today)!==(proof.date||ctx.today))return '写入日期与原话不同，请明确实际日期。'
    }
    if(facts.category&&a.category!==facts.category||!facts.category&&a.category&&a.tool!=='add')
      return '分类与原话不一致，请补充分类。'
    const evidence=proof.amount
    if(a.amount!==undefined && (!evidence||Number(evidence)!==Number(a.amount)) ||
       a.amount===undefined && evidence)return '金额缺失或与原话不符，请提供单笔实付金额。'
    if(ref.tool==='query'||ref.tool==='reply'&&/多个|逐笔|日期/.test(ref.message))return '请分开说明每笔收支。'
    return ''
  }
  return {clear,start,check}
}
if(typeof module!=='undefined')module.exports=userIntent
