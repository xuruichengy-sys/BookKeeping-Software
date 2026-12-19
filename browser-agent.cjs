const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const broker=require('./server.cjs')
async function main(){
  let requests=0
  const server=broker(47835,async(url,opts)=>{
    requests++
    const body=JSON.parse(opts.body)
    const text=JSON.stringify(body)
    assert(!text.includes('dummy-test-key'))
    assert(!text.includes('家庭聚餐'))
    const message=requests===1?{role:'assistant',content:'请补充金额'}:
      {role:'assistant',tool_calls:[{id:'abc',type:'function',function:{name:'add',arguments:JSON.stringify({direction:'income',category:'副业',amount:39})}}]}
    if(requests===2)assert(text.includes('请补充金额'))
    return Response.json({choices:[{message}]})
  })
  const browser=await chromium.launch({channel:'chrome'})
  try{
    const p=await browser.newPage({viewport:{width:390,height:844}})
    p.setDefaultTimeout(3500)
    p.on('pageerror',console.error)
    await p.route('http://127.0.0.1:47835/',async route=>{
      const response=await route.fetch()
      await route.fulfill({response,body:(await response.text()).replaceAll('127.0.0.1:47831','127.0.0.1:47835')})
    })
    await p.goto('http://127.0.0.1:47835/')
    const click=act=>p.click('[data-act="'+act+'"]')
    await click('tab:mine')
    await click('categories')
    for(const [kind,value] of [['income','副业'],['expense','宠物']]){
      await click('newcat:'+kind)
      await p.fill('#category-editor input',value)
      await p.click('#category-editor button:last-child')
      assert((await p.locator('.yscreen').innerText()).includes(value))
    }
    await p.reload()
    await click('tab:add')
    await p.getByText('宠物',{exact:true}).click()
    await click('kind:income')
    await p.getByText('副业',{exact:true}).click()
    await click('back')
    await click('tab:mine')
    await click('assistant')
    await p.waitForFunction(()=>document.querySelector('#assistant .primary').disabled===false)
    await p.click('#configure')
    await p.fill('[aria-label="API Key"]','dummy-test-key')
    await p.click('#connect')
    await p.getByText(/首次发送验证/).waitFor()
    async function send(text){
      await p.fill('[name=ask]',text)
      await p.click('#assistant .primary')
    }
    await send('帮我记一笔副业')
    await p.getByText(/请补充金额/).waitFor()
    await send('三十九元')
    assert.equal(await p.getByText('确认保存',{exact:true}).count(),0)
    await p.getByText(/✓ 已保存/).waitFor()
    assert.equal(requests,2)
    await p.click('#exit')
    await click('tab:home')
    assert.equal(await p.locator('.hero [data-act="filter:income"] strong').innerText(),'39.00')
    await p.reload()
    await click('tab:mine')
    await click('assistant')
    await p.getByText(/管理密钥/).waitFor()
    assert.equal(await p.locator('[aria-label="API Key"]').inputValue(),'')
    const protectedKey=await p.evaluate(async()=>{
      const req=indexedDB.open('yiyezhang-device')
      const db=await new Promise(res=>req.onsuccess=()=>res(req.result))
      const get=db.transaction('vault').objectStore('vault').get('provider')
      const box=await new Promise(res=>get.onsuccess=()=>res(get.result))
      db.close()
      return !box.wrap.extractable && !JSON.stringify(box).includes('dummy-test-key') && !JSON.stringify(localStorage).includes('dummy-test-key')
    })
    assert.ok(protectedKey)
    await p.click('#configure')
    await p.click('#forget')
    await p.getByText(/已从本机移除/).waitFor()
    await p.reload()
    await click('tab:mine')
    await click('assistant')
    await p.waitForFunction(()=>document.querySelector('#assistant .primary').disabled===false)
    assert.equal(await p.getByText(/管理密钥/).count(),0)
    assert.equal(requests,2)
    console.log('PASS category persistence, browser key restore and deletion, automatic chat')
    // Verify the Android transport contract in Chromium, without Android OS or real keys.
    const mobile=await browser.newPage({viewport:{width:390,height:844}})
    mobile.setDefaultTimeout(4000)
    let saved=false
    await mobile.exposeFunction('fixtureRequest',async(route,input)=>{
      if(route==='forget'){saved=false;return {}}
      if(route==='session')saved=input.remember
      if(['restore','session'].includes(route)&&saved)return {id:'demo',model:'demo',provider:'openai'}
      return {}
    })
    await mobile.addInitScript(()=>{
      window.LedgerDevice={
        readBook(){return localStorage.mockBook||''},
        writeBook(expected,raw){
          if(expected!==JSON.parse(this.readBook()||'{"rev":0}').rev)return 2
          localStorage.mockBook=raw
          return 1
        },
        post:async(id,route,body)=>{
        const result=await window.fixtureRequest(route,JSON.parse(body))
        window.ledgerResult(id,200,result)
      },abort(){}}
    })
    await mobile.route('https://appassets.androidplatform.net/index.html',route=>route.fulfill({
      contentType:'text/html; charset=utf-8',path:require('node:path').resolve('index.html')
    }))
    await mobile.goto('https://appassets.androidplatform.net/index.html')
    const enter=async()=>{
      await mobile.click('[data-act="tab:mine"]')
      await mobile.click('[data-act="assistant"]')
      await mobile.waitForFunction(()=>!document.querySelector('#assistant .primary').disabled)
    }
    await enter()
    await mobile.click('#configure')
    await mobile.fill('[aria-label="API Key"]','dummy-test-key')
    await mobile.click('#connect')
    await mobile.getByText(/首次发送验证/).waitFor()
    await mobile.reload()
    await enter()
    await mobile.getByText(/管理密钥/).waitFor()
    await mobile.click('#configure')
    await mobile.click('#forget')
    await mobile.getByText(/已从本机移除/).waitFor()
    assert.equal(saved,false)
    console.log('PASS Android bridge contract (mock device)')
  }finally{await browser.close();server.close()}
}
main()
