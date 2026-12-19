// Android bridge contract in Chromium. No credentials, network calls or real books.
const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const path=require('node:path')
const app='https://appassets.androidplatform.net/index.html'
;(async()=>{
 const browser=await chromium.launch({channel:'chrome'})
 try{
  const p=await browser.newPage({viewport:{width:360,height:740},isMobile:true,hasTouch:true})
  const errors=[]
  p.on('pageerror',e=>errors.push(e.message))
  p.setDefaultTimeout(4200)
  await p.addInitScript(()=>{
    window.requests=[]
    window.failWrite=null
    window.LedgerDevice={
      readBook:()=>localStorage.mockBook||'',
      writeBook(rev,raw){
        if(window.failWrite!==null)return window.failWrite
        if(JSON.parse(localStorage.mockBook||'{"rev":0}').rev!==rev)return 2
        localStorage.mockBook=raw
        return 1
      },
      post(id,route,json){
        if(route==='chat'){requests.push({requestId:id,...JSON.parse(json)});return}
        setTimeout(()=>window.ledgerResult(id,200,route==='restore'?{id:'opaque-test',provider:'openai',model:'offline-mock'}:{}),2)
      },abort(){window.aborted=(window.aborted||0)+1}
    }
  })
  await p.route('**/*',r=>r.request().url()===app?r.fulfill({path:path.resolve('index.html'),contentType:'text/html;charset=utf-8'}):r.abort())
  const open=async()=>{
    await p.click('[data-act="tab:mine"]')
    await p.click('[data-act="assistant"]')
    await p.getByText(/管理密钥/).waitFor()
  }
  const submit=async(text='今天晚餐30元')=>{
    const n=await p.evaluate(()=>requests.length)
    await p.fill('[name=ask]',text)
    await p.click('#assistant .primary')
    await p.waitForFunction(n=>requests.length>n,n)
  }
  const respond=async(status=200,amount=30)=>{
    await p.evaluate(({status,amount})=>{
      window.ledgerResult(requests.at(-1).requestId,status,{message:{tool_calls:[{type:'function',id:'t1',function:{
        name:'add',arguments:JSON.stringify({category:'餐饮',direction:'expense',amount})
      }}]}})
    },{status,amount})
    await p.waitForFunction(()=>!document.querySelector('#assistant .primary').disabled)
  }
  const state=()=>p.evaluate(()=>JSON.parse(localStorage.mockBook||'{"book":{"entries":[]}}').book.entries)
  const last=()=>p.locator('#assistant .bubble').last().innerText()
  await p.goto(app)
  await open()
  await submit()
  await p.getByRole('button',{name:'停止',exact:true}).click()
  await respond()
  assert.equal((await state()).length,0)
  await submit()
  await p.selectOption('[aria-label="权限"]',{index:1})
  await respond()
  assert.equal((await state()).length,0)
  await submit()
  assert.deepEqual(await p.evaluate(()=>requests.at(-1).tools.map(t=>t.function.name)),['query'])
  await respond()
  assert.match(await last(),/只读/)
  await p.selectOption('[aria-label="权限"]',{index:0})
  await submit()
  await p.click('#exit')
  await p.waitForFunction(()=>!document.querySelector('#assistant').open)
  await respond()
  assert.equal((await state()).length,0)
  await open()
  for(const [status,reason] of [[401,/密钥/],[429,/限流/],[504,/超时/],[502,/请求失败/]]){
    await submit()
    await respond(status)
    assert.match(await last(),reason)
    assert.equal(await p.inputValue('[name=ask]'),'今天晚餐30元')
    assert.equal((await state()).length,0)
  }
  await submit()
  await respond(200,3000)
  assert.match(await last(),/金额/)
  for(const code of [0,2]){
    await p.evaluate(code=>window.failWrite=code,code)
    await submit()
    await respond()
    assert.equal((await state()).length,0)
    assert.match(await last(),code===2?/新版本/:/存储空间/)
    assert.equal(await p.locator('#assistant .receipt').count(),0)
  }
  await p.evaluate(()=>window.failWrite=null)
  await submit()
  await respond()
  assert.equal((await state()).length,1)
  assert.equal((await state())[0].amountFen,3000)
  assert.equal(await p.locator('#assistant .receipt').count(),1)
  await p.reload()
  await open()
  await p.getByText(/最近一次助手操作/).waitFor()
  await p.evaluate(()=>window.failWrite=null)
  await p.getByRole('button',{name:'撤销这次操作'}).click()
  assert.equal((await state()).length,0)
  await p.reload()
  await open()
  assert.equal(await p.locator('.recovered').count(),0)
  assert.deepEqual(errors,[])
  console.log('PASS stopped requests, read-only changes, exit, network and quota errors, forged amount, storage conflict, restart and undo')
 }finally{await browser.close()}
})()
