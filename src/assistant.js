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
  const local=location.origin==='http://127.0.0.1:47831'
  const settings=document.createElement('div')
  settings.className='provider'
  settings.innerHTML=`<button type="button" id="configure">连接对话模型 · API Key</button>
    <div hidden id="config">
    ${local?`<select aria-label="服务商"><option value="openai">OpenAI</option><option value="deepseek">DeepSeek</option></select>
    <input aria-label="模型" value="gpt-5.4-mini" maxlength="80">
    <input type="password" aria-label="API Key" placeholder="粘贴 API Key" autocomplete="off">
    <p>密钥经本机服务发给所选服务商。发送时会上传对话、分类、最近操作摘要、所需汇总和主动附加的图片，可能计费。只用虚构数据。退出助手即断开，最长 30 分钟。</p>
    <button id="connect">同意并连接</button>`:'请在项目文件夹运行「启动一页账.cmd」，通过本机服务连接模型。'}
    </div>`
  panel.querySelector('header').after(settings)
  const config=settings.querySelector('#config'),configure=settings.querySelector('#configure')
  const key=settings.querySelector('[type=password]'),provider=settings.querySelector('select')
  const status=panel.querySelector('footer small')
  const stop=document.createElement('button')
  stop.type='button'
  stop.hidden=true
  stop.textContent='停止'
  form.append(stop)
  let session='',version=0,attachment,connecting=false
  async function post(route,body,signal){
    const res=await fetch('/'+route,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal,keepalive:route==='close'})
    if(!res.ok)throw Error(String(res.status))
    return res.json()
  }
  const chat=conversation(engine,async(messages,tools,signal)=>{
    const r=await post('chat',{id:session,messages,tools},signal)
    return r.message
  })
  function busy(value){
    stop.hidden=!value
    form.querySelector('.primary').disabled=value
    status.textContent=value?'正在理解与核对…':session?'云端对话 · 保存需应用确认':'离线辅助 · 连接 API Key 启用对话模型'
  }
  function detach(){
    attachment=null
    log.querySelectorAll('img,.remove-image').forEach(x=>x.remove())
    if(url)URL.revokeObjectURL(url)
    url=null
  }
  function invalidate(){
    version++
    chat.cancel()
    card?.remove()
    card=null
    busy(false)
  }
  function disconnect(){
    if(session)post('close',{id:session}).catch(()=>{})
    session=''
    if(key)key.value=''
    config.hidden=true
    configure.textContent='连接对话模型 · API Key'
    busy(false)
  }
  function clear(){
    invalidate()
    chat.clear()
    detach()
    engine.close()
    log.replaceChildren()
    form.reset()
  }
  stop.onclick=()=>{invalidate();bubble('已停止，本轮未写入。')}
  configure.onclick=()=>{
    if(session){disconnect();clear();bubble('已断开，密钥会话已关闭。');return}
    config.hidden=!config.hidden
    if(config.hidden&&key)key.value=''
  }
  if(local){
    const model=settings.querySelector('[aria-label="模型"]')
    provider.onchange=()=>{model.value=provider.value==='openai'?'gpt-5.4-mini':'deepseek-v4-flash';key.value=''}
    settings.querySelector('#connect').onclick=async()=>{
      if(connecting)return
      const body={model:model.value.trim(),key:key.value.trim(),provider:provider.value}
      key.value=''
      if(!body.key)return bubble('请填写 API Key。')
      connecting=true
      invalidate()
      const ticket=version
      try{
        const r=await post('session',body)
        if(ticket!==version||!panel.open||config.hidden){post('close',{id:r.id}).catch(()=>{});return}
        clear()
        config.hidden=true
        session=r.id
        configure.textContent=body.model+' · 断开'
        busy(false)
        bubble('已配置模型。首次发送时验证密钥。可继续追问，写入前请核对应用卡片。')
      }catch{bubble('未连接，请检查密钥格式、模型名和本机服务。')}
      finally{connecting=false}
    }
  }
  window.addEventListener('pagehide',disconnect)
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
    bubble('想记一笔，还是看看钱花在哪儿了？\n连接模型后可以连续追问、对比收支或发小票。离线时可用分类名和金额记账。')
  }
  panel.querySelector('#exit').onclick=()=>panel.close()
  panel.onclose=()=>{disconnect();clear()}
  panel.querySelector('header select').onchange=e=>{
    invalidate()
    chat.clear()
    engine.mode(e.target.selectedIndex===1)
    bubble('已切换至'+e.target.value+'，旧确认已失效。')
  }
  async function submit(text){
    if(!text&&!attachment||!stop.hidden)return
    invalidate()
    const ticket=version
    const file=attachment
    bubble(text+(file?' [附图]':''),'mine')
    busy(true)
    try{
      const image=file?await new Promise((resolve,reject)=>{
        const reader=new FileReader()
        reader.onload=()=>resolve(reader.result)
        reader.onerror=()=>reject(Error('image'))
        reader.readAsDataURL(file)
      }):undefined
      if(ticket!==version)return
      const p=await chat.send(text,!!session,image)
      if(ticket!==version||!p||!panel.open)return
      detach()
      for(const note of p.notes||[])bubble('账本核对\n'+note,'review')
      if(p.message)return bubble((p.model?'模型回复 · 本轮未写入\n':'')+p.message)
      const old=p.previous?'原记录 '+p.previous.title+' '+(methods[p.previous.method]||'')+'\n':''
      const detail=old+p.date+'  '+(methods[p.method]||'')+'\n'+p.title+'\n'+(p.before?yuan(p.before)+' → ':'')+yuan(p.amountFen)
      const review=card=bubble('待核对 · 尚未保存\n'+detail+(p.duplicate?'\n发现同日同额流水，请核实。':''),'review')
      button(review,'取消',()=>{invalidate();chat.clear();bubble('已取消，未写入。')})
      button(review,p.duplicate?'确认另记或修改':'确认保存',()=>{
        if(ticket!==version||!panel.open||document.hidden)return
        review.remove()
        if(!engine.commit(p.token))return bubble('未保存。确认已失效，请重新发送。')
        chat.event('已保存 '+detail)
        refresh()
        const receipt=bubble('✓ 已保存\n'+detail,'review')
        log.querySelectorAll('button').forEach(el=>el.remove())
        button(receipt,'撤销这次操作',()=>{
          if(!confirm('确认撤销刚才的修改？'))return
          invalidate()
          if(!engine.undo())return bubble('无法撤销，请核对权限与当前记录。')
          chat.clear()
          receipt.remove()
          refresh()
          bubble('已撤销，统计已更新。')
        })
      },'primary')
      log.scrollTop=log.scrollHeight
    }catch(e){
      if(ticket!==version)return
      engine.cancel()
      const reason={'401':'密钥无效或已过期，请断开重连','403':'访问被拒绝','429':'服务限流或额度不足','504':'模型超时','400':'模型不支持该输入或参数','402':'账户额度不足','404':'模型不可用'}[e.message]
      bubble((reason||'请求失败或模型返回异常')+'。未写入，可修改后再次发送。')
      if(!field.value)field.value=text
    }finally{if(ticket===version)busy(false)}
  }
  form.onsubmit=e=>{e.preventDefault();if(!stop.hidden)return;submit(field.value.trim());field.value=''}
  const chips=panel.querySelector('.chips')
  for(const text of ['晚餐微信付了36.50','刚才那笔是26.50，用的支付宝','本月餐饮还剩多少','餐饮预算改成800元','兼职到账600']){
    button(chips,text,()=>{field.value=text;field.focus()})
  }
  picker.onchange=()=>{
    const file=picker.files[0]
    if(!file)return
    picker.value=''
    invalidate()
    detach()
    if(!session||provider.value!=='openai')return bubble('请先连接支持图片的 OpenAI 模型，图片未上传。')
    if(file.size>3000000||!['image/png','image/jpeg','image/webp'].includes(file.type))return bubble('请选择 3 MB 内的 PNG、JPEG 或 WebP。')
    attachment=file
    const img=document.createElement('img')
    img.src=url=URL.createObjectURL(file)
    const box=bubble('待发送 · 将上传整张图片，请先遮挡隐私信息。')
    box.append(img)
    button(box,'移除图片',detach,'remove-image')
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
