function mountAssistant({root,nav,engine,methods,yuan,refresh}){
  const panel=document.createElement('dialog')
  panel.id='assistant'
  panel.innerHTML=`
    <header><button id="exit">‹ 返回</button><strong>记账助手</strong><select aria-label="权限"><option>逐笔确认</option><option>只读</option></select></header>
    <section aria-live="polite"></section>
    <footer>
      <div class="chips"></div>
      <form><label title="选择图片">＋<input type="file" accept="image/png,image/jpeg,image/webp" hidden></label>
      <input name="ask" autocomplete="off" placeholder="例如，晚餐微信付了36.5" maxlength="120" aria-label="记账请求">
      <button class="primary">发送</button></form>
      <small>本机规则演示 · 虚构样账 · 退出会话清空对话</small>
    </footer>`
  document.body.append(panel)
  const log=panel.querySelector('section'),form=panel.querySelector('form')
  const field=form.elements.ask, picker=form.querySelector('[type=file]')
  let url,card
  function clear(){
    card?.remove()
    card=null
    engine.close()
    log.replaceChildren()
    form.reset()
    if(url) URL.revokeObjectURL(url)
    url=null
  }
  function bubble(text,cls=''){
    const node=document.createElement('div')
    node.className='bubble '+cls
    node.textContent=text
    log.append(node)
    log.scrollTop=log.scrollHeight
    return node
  }
  function button(parent,label,click,cls=''){
    const el=document.createElement('button')
    el.type='button'
    el.textContent=label
    el.className=cls
    el.onclick=click
    parent.append(el)
  }
  function open(){
    if(panel.open)return
    clear()
    panel.showModal()
    bubble('12 月 18 日   /   本机演示\n\n可以帮你记收支、改刚才那笔，或查餐饮预算。点下方例句试试。')
  }
  panel.querySelector('#exit').onclick=()=>panel.close()
  panel.onclose=clear
  panel.querySelector('select').onchange=e=>{
    engine.mode(e.target.selectedIndex===1)
    card?.remove()
    bubble('已切换至'+e.target.value+'，旧确认已失效。')
  }
  function submit(text,sample=false){
    if(!text)return
    card?.remove()
    bubble(text,'mine')
    const p=engine.preview(text)
    if(p.message)return bubble(p.message)
    if(p.food!==undefined)return bubble('本月餐饮 '+yuan(p.food)+'\n'+(p.remaining===null?'未设置预算':'预算剩余 '+yuan(p.remaining)))
    const detail=p.date+'  '+(methods[p.method]||'')+'\n'+p.title+'\n'+(p.before?yuan(p.before)+' → ':'')+yuan(p.amountFen)
    card=bubble((sample?'示例小票  /  模拟识别\n原价 29.60 − 优惠 6.00\n':'')+detail+(p.duplicate?'\n发现同日同额流水，请核实。':''),'review')
    button(card,'取消',()=>{card.remove();engine.preview('');bubble('已取消，未写入。')})
    button(card,p.duplicate?'确认另记或修改':'确认保存',()=>{
      card.remove()
      if(!engine.commit(p.token))return bubble('未保存。确认已过期或账本有变化，请重新发送。')
      refresh()
      const receipt=bubble('✓ 已保存\n'+detail,'review')
      log.querySelectorAll('button').forEach(el=>el.remove())
      button(receipt,'撤销这次操作',()=>{
        if(!confirm('确认撤销刚才的修改？'))return
        card?.remove()
        if(!engine.undo())return bubble('无法撤销，请核对权限与当前记录。')
        receipt.remove()
        refresh()
        bubble('已撤销，统计已更新。')
      })
    },'primary')
    log.scrollTop=log.scrollHeight
  }
  form.onsubmit=e=>{e.preventDefault();submit(field.value.trim());field.value=''}
  const chips=panel.querySelector('.chips')
  for(const text of ['晚餐微信付了36.50','刚才那笔是26.50，用的支付宝','本月餐饮还剩多少','餐饮预算改成800元','兼职到账600']){
    button(chips,text,()=>{field.value=text;field.focus()})
  }
  button(chips,'示例小票',()=>submit('晚餐微信付了23.60',true))
  chips.prepend(chips.lastChild)
  picker.onchange=()=>{
    const file=picker.files[0]
    if(!file)return
    picker.value=''
    card?.remove()
    engine.preview('')
    if(file.size>10000000||!['image/png','image/jpeg','image/webp'].includes(file.type))return bubble('请选择 10 MB 内的 PNG、JPEG 或 WebP。')
    if(url) URL.revokeObjectURL(url)
    log.querySelector('img')?.remove()
    const img=document.createElement('img')
    img.onerror=()=>{if(panel.open && img.isConnected)bubble('图片无法读取，账本未更改。')}
    img.src=url=URL.createObjectURL(file)
    bubble('仅本地预览，尚未接入 OCR。请对照图片输入分类和实付金额。').append(img)
    img.onload=()=>log.scrollTop=log.scrollHeight
  }
  const add='[data-act="tab:add"]'
  let timer,held=false
  nav.onpointerdown=e=>{
    clearTimeout(timer)
    held=false
    if(e.isPrimary && e.button===0 && e.target.closest(add))
      timer=setTimeout(()=>{held=true;open()},550)
  }
  for(const type of ['pointerup','pointercancel','pointerleave'])
    nav.addEventListener(type,()=>clearTimeout(timer))
  nav.oncontextmenu=e=>{if(e.target.closest(add))e.preventDefault()}
  root.addEventListener('click',e=>{
    if(e.target.closest('[data-act="assistant"]')){e.stopImmediatePropagation();open()}
    if(held && e.target.closest(add)){e.stopImmediatePropagation();held=false}
  },true)
  document.querySelector('#launch').onclick=open
  document.addEventListener('visibilitychange',()=>{if(document.hidden && panel.open)panel.close()})
}
