const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const path=require('node:path')
const fs=require('node:fs')
const url=require('node:url').pathToFileURL(path.resolve('index.html')).href
const shots='output/review'
fs.mkdirSync(shots,{recursive:true})
;(async()=>{
 const browser=await chromium.launch({channel:'chrome'})
 try{
  for(const [width,height,colorScheme] of [[390,844,'light'],[320,568,'light'],[360,740,'dark'],[412,420,'dark']]){
   const p=await browser.newPage({viewport:{width,height},isMobile:true,hasTouch:true,locale:'zh-CN',colorScheme})
   p.setDefaultTimeout(4000)
   const errors=[]
   p.on('pageerror',e=>errors.push(e.message))
   const state=()=>p.evaluate(()=>JSON.parse(localStorage.getItem('yiyezhang.book.v1'))?.book.entries||[])
   const save=async name=>{
     await p.screenshot({path:shots+'/chat-'+width+'-'+name+'.png'})
     const overflow=await p.evaluate(()=>[...document.querySelectorAll('#assistant,#assistant .welcome,#assistant .bubble,#assistant form,#assistant header,#assistant footer')].filter(el=>el.scrollWidth>el.clientWidth+1).map(el=>el.tagName+'.'+el.className))
     assert.deepEqual(overflow,[],'horizontal overflow '+width+' '+name+' '+overflow)
     const bounds=await p.locator('#assistant .primary').boundingBox()
     assert.ok(bounds&&bounds.x+bounds.width<=width&&bounds.y+bounds.height<=height,'composer '+width)
   }
   const send=async text=>{
     await p.fill('[name=ask]',text)
     await p.click('#assistant .primary')
   }
   await p.clock.setFixedTime(new Date('2026-12-18T09:00:00Z'))
   await p.goto(url)
   await p.click('[data-act="tab:mine"]')
   await p.click('[data-act="assistant"]')
   await save('intro')
   await p.locator('#assistant .welcome button').first().click()
   assert.equal((await state()).length,0)
   assert.match(await p.inputValue('[name=ask]'),/昨天晚餐/)
   await p.click('#assistant .primary')
   await p.waitForSelector('#assistant .receipt')
   await save('receipt')
   await send('不对，是32块')
   assert.equal((await state())[0].amountFen,3200)
   await save('edit')
   await p.selectOption('[aria-label="权限"]',{index:1})
   await send('午餐20')
   assert.equal((await state()).length,1)
   await send('本月支出排行')
   await save('readonly')
   await p.click('#exit')
   await p.reload()
   await p.click('[data-act="tab:mine"]')
   await p.click('[data-act="assistant"]')
   assert.equal(await p.locator('[aria-label="权限"]').inputValue(),'只读')
   assert.equal(await p.locator('#assistant .mine').count(),0)
   assert.deepEqual(errors,[])
   console.log('PASS assistant UI',width,height,colorScheme)
   await p.close()
  }
 }finally{await browser.close()}
})()
