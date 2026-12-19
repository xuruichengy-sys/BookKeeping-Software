const { chromium }=require('playwright')
const assert=require('node:assert/strict')
;(async()=>{
 const browser=await chromium.launch({channel:'chrome'})
 try{
 const p=await browser.newPage({viewport:{width:390,height:844},hasTouch:true})
 p.setDefaultTimeout(3000)
 p.on('pageerror',console.error)
 await p.goto(require('node:url').pathToFileURL(require('node:path').resolve('index.html')).href)
 const add=p.locator('[data-act="tab:add"]')
 await add.click({delay:650})
 await p.locator('#assistant[open]').waitFor()
 for(const text of ['晚餐微信付了36.50','刚才那笔是26.50，用的支付宝']){
 await p.fill('[name=ask]',text)
 await p.click('form .primary')
 await p.locator('#assistant .review').nth(text.startsWith('晚餐')?0:1).waitFor()
 assert.equal(await p.getByText('确认保存',{exact:true}).count(),0)
 }
 assert.match(await p.locator('#assistant section').innerText(),/26.50/)
 p.on('dialog',d=>d.accept())
 await p.getByText('撤销这次操作').click()
 await p.click('#exit')
 assert.match(await p.locator('.yscreen').innerText(),/3,736.50/)
 await add.click()
 assert.equal(await p.locator('#assistant[open]').count(),0)
 console.log('PASS browser')
 }finally{await browser.close()}
})()
