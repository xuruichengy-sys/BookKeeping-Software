const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const broker=require('./server.cjs')
async function main(){
  let requests=0
  const server=broker(47831,async(url,opts)=>{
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
    await p.goto('http://127.0.0.1:47831/')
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
    await p.click('#configure')
    await p.fill('[aria-label="API Key"]','dummy-test-key')
    await p.click('#connect')
    await p.getByText(/首次发送时验证/).waitFor()
    async function send(text){
      await p.fill('[name=ask]',text)
      await p.click('#assistant .primary')
    }
    await send('帮我记一笔副业')
    await p.getByText(/请补充金额/).waitFor()
    await send('三十九元')
    await p.getByText('确认保存',{exact:true}).click()
    await p.getByText(/✓ 已保存/).waitFor()
    assert.equal(requests,2)
    await p.click('#exit')
    await click('tab:home')
    assert.match(await p.locator('.yscreen').innerText(),/10,639.00/)
    console.log('PASS category persistence and browser chat with mock provider')
  }finally{await browser.close();server.close()}
}
main()
