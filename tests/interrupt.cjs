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
  const attach=async buffer=>p.setInputFiles('#assistant [type=file]',{name:'fixture.png',mimeType:'image/png',buffer})
  const fixture=await p.screenshot()
  const count=async()=>p.evaluate(()=>requests.length)
  const n=await count()
  await attach(Buffer.from('this is not an image'))
  await p.click('#assistant .primary')
  await p.getByText(/无法读取图片/).waitFor()
  assert.equal(await count(),n)
  await attach(fixture)
  await p.click('.remove-image')
  assert.equal(await p.locator('.pending-image').count(),0)
  const scan=async()=>{
    await attach(fixture)
    await submit('')
    const imageOnly=await p.evaluate(()=>{
      const {messages,tools}=requests.at(-1)
      return messages.length===2&&tools.length===1&&tools[0].function.name==='read_receipt'&&
        messages.at(-1).content.at(-1).image_url.url.startsWith('data:image/jpeg;base64,')
    })
    assert.ok(imageOnly)
    await p.evaluate(()=>{
      const args={status:'completed',currency:'CNY',amount:19.35,method:'wechat',direction:'expense',category:'餐饮',date:'2026-12-15'}
      ledgerResult(requests.at(-1).requestId,200,{message:{tool_calls:[{id:'shot',type:'function',function:{name:'read_receipt',arguments:JSON.stringify(args)}}]}})
    })
    await p.getByText('按图中信息记账',{exact:true}).waitFor()
    assert.equal((await state()).length,0)
  }
  await p.clock.setFixedTime(new Date('2026-12-20T03:00:00Z'))
  await scan()
  await p.clock.setFixedTime(new Date('2026-12-20T03:04:00Z'))
  await p.getByText('按图中信息记账',{exact:true}).click()
  assert.match(await last(),/过期/)
  assert.equal((await state()).length,0)
  await scan()
  await p.getByText('按图中信息记账',{exact:true}).click()
  await p.getByText(/✓ 已保存/).waitFor()
  assert.equal((await state())[0].amountFen,1935)
  assert.equal((await state())[0].date,'2026-12-15')
  assert.equal(await count(),n+2)
  assert.ok(!await p.evaluate(()=>localStorage.mockBook.includes('base64')))
  await submit('本月支出多少')
  assert.ok(!await p.evaluate(()=>JSON.stringify(requests.at(-1)).includes('base64')))
  await p.getByRole('button',{name:'停止',exact:true}).click()
  console.log('PASS invalid image, detach, isolated JPEG transport, expiry, one-time local apply, no image retention')
  assert.deepEqual(errors,[])
  console.log('PASS stopped requests, read-only changes, exit, network and quota errors, forged amount, storage conflict, restart and undo')
 }finally{await browser.close()}
})()
