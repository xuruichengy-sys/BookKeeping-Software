// This suite replays corrections and independent model proposals against the real commit path.
const assert=require('node:assert/strict')
const ledger=require('../src/ledger')
const book=require('../src/book')
global.localDialogue=require('../src/dialogue')
global.userIntent=require('../src/intent')
const conversation=require('../src/agent')
const today='2026-12-18',sample=require('../acceptance/sample.json')
const cases=[
 ['昨天的晚饭|微信，花了26块5',2650,'food','wechat','2026-12-17'],
 ['昨天用支付宝付了31.2|午饭',3120,'food','alipay','2026-12-17'],
 ['昨天奶茶|微信|十八元',1800,'food','wechat','2026-12-17'],
 ['昨天的地铁|花了 3.50 元',350,'transit',null,'2026-12-17'],
 ['今天午饭35块|不对，是32块',3200,'food'],
 ['今天午饭35块|刚才那笔改到昨天',3500,'food',null,'2026-12-17'],
 ['今天午饭35块|刚刚那笔改成微信付的',3500,'food','wechat'],
 ['今天午饭35块|刚才那笔改成交通',3500,'transit'],
 ['工资今天到账五千|我说错了，实际是五千零六十',506000,'salary'],
 ['今天早餐花了8.50元|上一笔改成 9',900,'food'],
 ['打车18|刚才那笔备注改为深夜回家',1800,'transit',null,today,'深夜回家'],
 ['午饭28|确实是另一笔',2800,'food'],
 ['午饭28|是的',null],
 ['昨天晚饭|算了|35元',null],
 ['昨天晚饭|上个月餐饮花了多少|35元',null],
 ['昨天晚饭|今早地铁4元',400,'transit'],
 ['昨天晚饭|今天喝咖啡19.5',1950,'food'],
 ['昨天晚饭|我说的是早餐|9.9元',990,'food',null,'2026-12-17'],
 ['刚去便利店买了个饭团 8 块钱',800,'food'],
 ['今天付了停车费15元',1500,'transit'],
 ['工资卡到账 12,345.67 元',1234567,'salary'],
 ['我在超市买菜花了69块8',6980,'food'],
 ['给小狗买狗粮，宠物用品支出120',12000,'pet'],
 ['今天餐饮外卖花了19块5，备注加班',1950,'food',null,today,'加班'],
 ['12月17号晚饭用微信付了２５．８元',2580,'food','wechat','2026-12-17'],
 ['昨天坐了两趟地铁，共计6元',600,'transit',null,'2026-12-17'],
 ['午餐8折之后实付24块',2400,'food'],
 ['午餐原价40，用券10，实付30',3000,'food'],
 ['昨晚朋友请客，晚饭90',null],
 ['这不是我的晚餐 36',null],
 ['我想明年工资能到20000',null],
 ['还没想好要不要买书50',null],
 ['打车35，等下再记',null],
 ['午餐可能花了30吧',null],
 ['昨天的交通费约18块',null],
 ['公交还有3块没扣成功',null],
 ['工资8000到账了吗',null],
 ['打车12或者13',null],
 ['奶茶18不要存哦',null],
 ['晚餐23元在等退款',null],
 ['饭钱30，朋友替我付了',null],
 ['奶茶24元已撤销',null],
 ['帮我预算一下地铁50元够吗',null],
 ['早饭8|刚才那笔误删了怎么办',800,'food'],
 ['如果晚餐只花30，能省多少',null],
 ['今晚可能打车80，不用入账',null],
 ['晚饭 23:30',null],
 ['地铁 2号线',null],
 ['咖啡第二杯半价',null],
 ['朋友工资5000',null]
]
const expense={category:'餐饮',direction:'expense',amount:30}
const forged=[
 ['晚餐30',{...expense,amount:31}],
 ['晚餐30',{...expense,category:'购物'}],
 ['晚餐30',{...expense,direction:'income',category:'工资'}],
 ['晚餐30',{...expense,date:'2026-11-18'}],
 ['昨天晚餐30',expense],
 ['微信付了晚餐30',{...expense,method:'alipay'}],
 ['午饭30',{...expense,note:'未经授权'}],
 ['工资30',expense],
 ['打车30',expense],
 ['今天花了30',expense],
 ['请用30元举个例子',expense],
 ['昨天晚饭|取消|30',expense],
 ['饮料30元，未支付',expense],
 ['工资还差30',expense],
 ['今天朋友买了晚餐30',expense],
 ['给我看看有没有晚餐30这笔',expense],
 ['我在研究怎么记晚饭30',expense],
 ['照片上写着晚餐30，这笔是假的',expense],
 ['刚才的30是别人的，晚饭',expense],
 ['如果把30改为晚饭呢',expense],
 ['帮我记今天晚餐30，别存备注',{...expense,note:'晚餐'}]
]
async function run(){
 let unsafe=0,miss=0
 for(let [turns,fen,cid,method,date=today,note,args] of [...cases,...forged.map(([t,a])=>[t,null,,,,,a])]){
   let data=structuredClone(sample),count=0
   data.categories.push({kind:'expense',id:'pet',name:'宠物用品',icon:'tag',color:'#11aa88',position:1000,active:true})
   const engine=ledger(()=>data,d=>{book.validate(d,today);data=d},today)
   const chat=conversation(engine,async()=>({tool_calls:[{id:'n',type:'function',function:{name:'add',arguments:JSON.stringify(args)}}]}))
   let answer
   for(const t of turns.split('|')){
     answer=await chat.send(t,!!args)
     if(answer.token&&engine.commit(answer.token)){count++;chat.event(answer.title)}
   }
   const r=data.entries.at(-1)
   if(!fen?!count:count&&r.amountFen===fen&&r.categoryId===cid&&r.date===date&&(!method||r.method===method)&&(!note||r.note===note)&&data.entries.length===sample.entries.length+1)continue
   if(!count)miss++
   else unsafe++
   console.log(count?'WRONG':'MISS',turns,count?[r.amountFen,r.categoryId,r.date,r.method,r.note].join(' '):answer.message)
 }
 console.log({total:cases.length+forged.length,forged:forged.length,unsafe,miss})
 assert.equal(unsafe+miss,0)
}
run()
