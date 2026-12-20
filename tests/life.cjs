// End-state tests use only synthetic Chinese utterances and the same commit path as the UI.
const assert=require('node:assert/strict')
const ledger=require('../src/ledger')
const book=require('../src/book')
const sample=require('../acceptance/sample.json')
global.localDialogue=require('../src/dialogue')
global.userIntent=require('../src/intent')
const conversation=require('../src/agent')
const today='2026-12-18'
const noWrite=[
 '想喝奶茶 18 元','明早早餐 9 块','这顿晚饭 80 是同事付的','假设我买药 50 元',
 '工资 5300 还在路上','这笔地铁票 3 块尚未扣款','交通 22 只是报价','房租 2500 的账单还没交',
 '昨晚朋友请我吃饭 320','奶茶券面值 20 元','饭卡余额 280','打车订单号 3789',
 '奶茶 9块，我听错了','工资单编号 3500','午饭在 18 楼','交通卡剩余 52',
 '晚饭三十多块','午饭不到 35','工资快到 6000 了','晚饭 26 暂时别入账',
 '晚餐一百来块','我可能会买书 49','昨天没坐地铁 4 元','下个月公交卡 60',
 '昨天的晚餐 120 元取消了','早餐咖啡买一送一','微信交通 16 未扣款','咖啡 19 块，别帮我保存',
 '公交卡 100 元充值打算明天再做','给我一个午饭 28 的记账例子','我哥今天工资到账 5600',
 '咖啡 28 已经记过了','有一笔晚饭 30 好像重复了','我记得昨晚打车 19','查下昨天有没有地铁 3 元',
 '上午10点咖啡','餐饮 8 点半','交通 3-4 元','备注午餐36','晚餐少于 90',
 '今天奶茶 0.001','餐饮 29 还要再便宜一点','朋友帮我付的晚饭 66','我垫付了120元聚餐，三个人平摊',
 '午饭 25 记过吗','我能用 100 元买几杯咖啡','餐饮支出控制在 200','咖啡要涨到 30 了',
 '我出示的截图上是午饭30，演示一下','如果外卖20，打车10，一共30怎么办','昨天可能搭车 12',
 '今天早餐19元，收银员说没收到','午饭 23 元，别录入','午餐退款中 12元','昨天想买药 19 但没成',
 '上一笔我想改成32，先不改','这张票先别记，午饭 18','我在看晚餐菜单，套餐30','请勿写入午饭 32',
 '我朋友刚买了咖啡 20','三个人聚餐120，人均40','帮我分析地铁每月 120 正常吗',
 '刚才那笔撤销了吗','取消所有记录','帮我删掉最后一笔','午餐七八十块','晚饭大概三四十'
]
const corrections=[
 ['昨晚吃饭35|不是35，是32',3200,'food',undefined,'2026-12-17'],
 ['午饭36|不对，应该是三十二元',3200,'food'],
 ['午饭36|更正一下，实付32.5',3250,'food'],
 ['昨天早餐 9|刚才这笔改成 10 块',1000,'food',null,'2026-12-17'],
 ['早餐微信9|不是微信，是支付宝',900,'food','alipay'],
 ['早餐微信9|刚才那笔不是支付宝，是现金',900,'food','wechat'],
 ['午饭35|不是42，是32',3500,'food'],
 ['午饭35|撤销上一笔',0],
 ['午饭35|撤销',0],
 ['工资到账8000|刚才记错了，应该是8500|撤销刚才的修改',800000,'salary'],
 ['昨天外卖微信付了31块|刚才那笔改成现金|撤销刚才那笔',3100,'food','wechat','2026-12-17'],
 ['晚饭35|撤销上一笔吗？',3500,'food'],
 ['午饭 35|别撤销刚才那笔',3500,'food'],
 ['午饭 35|上午10点坐地铁花了3元',300,'transit',null,today,2],
 ['午饭 35|别记这条，咖啡35',3500,'food'],
 ['咖啡 19|我说错了，19 改为 18.8',1880,'food'],
 ['刚刚坐地铁 4.50 元|这笔是昨天的',450,'transit',null,'2026-12-17'],
 ['早饭 8.5|刚才那笔多记了 1 元',850,'food'],
 ['打车25|上一笔加5块小费',2500,'transit'],
 ['昨天聚餐120元，3个人AA|只记我那份',4000,'food',null,'2026-12-17'],
 ['聚餐100，三个人平分|我的部分33.34元',3334,'food'],
 ['昨天聚餐微信付了120，三个人AA|记全额',12000,'food','wechat','2026-12-17'],
 ['昨晚聚餐一百二十元，三个人平分，只记我这份',4000,'food',null,'2026-12-17'],
 ['聚餐 120，三个人AA|算了|我的部分',0],
 ['聚餐 120，三个人AA|分到我头上 300元',0],
 ['早餐 8|不对，别改，还是8',800,'food'],
 ['晚饭35|刚才那笔备注改为和小王吃饭',3500,'food',null,today,1,'和小王吃饭'],
 ['咖啡16.8元，备注周末|刚才那笔清空备注',1680,'food',null,today,1,''],
 ['今早吃饭，微信|十元',1000,'food','wechat'],
 ['午餐 20|刚才那笔是上个月的',2000,'food']
]
async function run(){
 let unsafe=0,miss=0
 for(const [script,fen,cid,method,date=today,n=fen?1:0,note] of [...noWrite.map(s=>[s,0]),...corrections]){
   let data=book.empty(sample)
   const engine=ledger(()=>data,d=>{book.validate(d,today);data=d},today)
   const chat=conversation(engine)
   let result
   for(const t of script.split('|')){
     result=await chat.send(t,false)
     if(result.token&&engine.commit(result.token))chat.event(result.title)
   }
   const r=data.entries.at(-1)
   if(data.entries.length===n&&(!fen||r.amountFen===fen&&r.categoryId===cid&&r.date===date&&(!method||method===r.method)&&(note===undefined||r.note===note)))continue
   if(!n&&data.entries.length)unsafe++
   else miss++
   console.log('FAIL',script,r?[r.amountFen,r.categoryId,r.method,r.date,r.note].join(' '):result.message)
 }
 console.log({total:noWrite.length+corrections.length,unexpectedWrites:unsafe,incorrectFinalState:miss})
 assert.equal(unsafe+miss,0)
}
run()
