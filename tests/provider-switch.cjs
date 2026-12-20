// Exercise the actual client with a deliberately idle local Android bridge.
const { chromium }=require('playwright')
const path=require('node:path')
const assert=require('node:assert/strict')
const app='https://appassets.androidplatform.net/index.html'
const shots='output/review'
require('node:fs').mkdirSync(shots,{recursive:true})
;(async()=>{
 const browser=await chromium.launch({channel:'chrome'})
 try{
   const p=await browser.newPage({viewport:{width:360,height:740},isMobile:true,hasTouch:true,locale:'zh-CN'})
   p.setDefaultTimeout(6500)
   const errors=[]
   p.on('pageerror',e=>errors.push(e.message))
   await p.route('**/*',r=>r.request().url()===app?r.fulfill({path:path.resolve('index.html'),contentType:'text/html;charset=utf-8'}):r.abort())
   await p.addInitScript(()=>{
     let profile={id:'fixture-one',provider:'openai',model:'vision-fixture'}
     window.trace=[]
     window.LedgerDevice={
       readBook:()=>'', writeBook:()=>0,abort(){},
       post(id,route,raw){
         const body=JSON.parse(raw)
         const send=(status,payload)=>setTimeout(()=>window.ledgerResult(id,status,payload),4)
         if(route==='restore')return send(200,profile)
         if(route==='session'){
           profile={id:'fixture-two',model:body.model,provider:body.provider}
           return send(200,profile)
         }
         if(route==='chat'){
           trace.push(body)
           if(trace.length===3){
             profile={id:'fixture-three',provider:'openai',model:'other'}
             return send(410,{})
           }
           return send(200,{message:{content:'没有执行任何操作。'}})
         }
         send(200,{})
       }
     }
   })
   await p.goto(app)
   await p.click('[data-act="assistant"]')
   await p.getByText(/管理密钥/).waitFor()
   const field=p.locator('[name=ask]')
   await field.fill('我上一轮的私人内容')
   await field.press('Enter')
   await p.getByText(/没有执行任何操作/).waitFor()
   const file=await p.screenshot()
   await p.setInputFiles('#assistant [type=file]',{name:'receipt.png',mimeType:'image/png',buffer:file})
   await p.waitForSelector('.pending-image')
   await p.click('#configure')
   await p.fill('[aria-label="API Key"]','mock-input-value')
   await p.selectOption('[aria-label="服务商"]','deepseek')
   assert.equal(await p.inputValue('[aria-label="API Key"]'),'')
   assert.equal(await p.inputValue('[aria-label="模型"]'),'deepseek-flash')
   await p.screenshot({path:shots+'/settings.png'})
   await p.click('#exit')
   assert.match(await p.locator('#configure').innerText(),/OpenAI/)
   await p.click('#configure')
   assert.equal(await p.inputValue('[aria-label="服务商"]'),'openai')
   await p.selectOption('[aria-label="服务商"]','deepseek')
   await p.fill('[aria-label="API Key"]','mock-input-value')
   await p.click('#connect')
   await p.getByText(/首次发送验证/).waitFor()
   assert.equal(await p.locator('.pending-image').count(),0)
   assert.equal(await p.inputValue('[aria-label="API Key"]'),'')
   assert.doesNotMatch(await p.locator('#assistant section').innerText(),/私人内容/)
   await p.setInputFiles('#assistant [type=file]',{name:'receipt.png',mimeType:'image/png',buffer:file})
   await p.click('#assistant .primary')
   await p.waitForFunction(()=>trace.length===2)
   const last=await p.evaluate(()=>trace.at(-1))
   assert.equal(last.id,'fixture-two')
   assert.equal(last.tools[0].function.name,'read_receipt')
   assert.doesNotMatch(JSON.stringify(last),/mock-input-value|私人内容|fixture-one/)
   assert.equal(last.messages.length,2)
   await p.waitForFunction(()=>!document.querySelector('#assistant .primary').disabled)
   await field.fill('请查查本月结余')
   await p.click('#assistant .primary')
   await p.getByText(/未向新服务商重发/).waitFor()
   assert.equal(await p.evaluate(()=>trace.length),3)
   await field.fill('今天有三项小额消费要记录')
   await field.press('Shift+Enter')
   await field.pressSequentially('123')
   assert.match(await field.inputValue(),/\n123$/)
   await field.evaluate(el=>el.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',isComposing:true,bubbles:true})))
   assert.match(await field.inputValue(),/\n123$/)
   assert.deepEqual(errors,[])
   console.log('PASS model settings, provider switch, image isolation, stale session refused, IME and multiline input')
 }finally{await browser.close()}
})()
