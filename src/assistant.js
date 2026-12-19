function mountAssistant({root,nav,engine,methods,yuan,refresh}){
  const panel=document.createElement('dialog')
  panel.id='assistant'
  panel.innerHTML=`
    <header><button id="exit">‹ 返回</button><strong>记账助手</strong><select aria-label="权限"><option>自动记账</option><option>只读</option></select></header>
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
  let url
  const credentials=credentialService(),local=credentials.available
  const settings=document.createElement('div')
  settings.className='provider'
  settings.innerHTML=`<button type="button" id="configure">连接对话模型 · API Key</button>
    <div hidden id="config">
    ${local?`<select aria-label="服务商"><option value="openai">OpenAI</option><option value="deepseek">DeepSeek</option></select>
    <input aria-label="模型" value="gpt-5.4-mini" maxlength="80">
    <input type="password" aria-label="API Key" placeholder="粘贴 API Key" autocomplete="off">
    <label><input type="checkbox" id="remember" checked> 在本机加密保存，自动连接</label>
    <p>密钥仅用于所选服务商。发送会上传对话、分类、最近操作摘要、所需汇总和所附图片，可能计费。若多人使用本机，请取消勾选。只用虚构数据。</p>
    <button id="forget">忘记密钥</button>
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
  const post=credentials.post
  let paused=false,retained=false
  function activate(r){
    session=r.id
    provider.value=r.provider
    settings.querySelector('[aria-label="模型"]').value=r.model
    configure.textContent=r.model+' · 管理密钥'
    config.hidden=true
    busy(false)
  }
  const chat=conversation(engine,async(messages,tools,signal)=>{
    try{
      return (await post('chat',{id:session,messages,tools},signal)).message
    }catch(e){
      if(e.message!=='410'||!retained||signal.aborted)throw e
      const next=await credentials.restore()
      if(!next?.id||signal.aborted||!panel.open){
        if(next?.id)post('close',{id:next.id}).catch(()=>{})
        throw Error('401')
      }
      activate(next)
      busy(true)
      return (await post('chat',{id:session,messages,tools},signal)).message
    }
  })
  function busy(value){
    stop.hidden=!value
    form.querySelector('.primary').disabled=value
    status.textContent=value?'正在理解与核对…':session?'云端对话 · 当前账本':'离线辅助 · 连接 API Key 启用对话模型'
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
    if(connecting)return
    if(session){
      paused=false
      disconnect();clear()
      bubble('已断开本次连接。可更换配置或忘记本机密钥。')
    }
    config.hidden=!config.hidden
    if(config.hidden&&key)key.value=''
  }
  if(local){
    const remember=settings.querySelector('#remember')
    settings.querySelector('#forget').onclick=async()=>{
      if(connecting)return
      paused=true
      disconnect();clear()
      try{
        await credentials.forget()
        retained=false
        paused=false
        bubble('已从本机移除密钥。此操作不会在服务商处撤销密钥。')
      }catch{bubble('清除失败，请重试或清理本应用数据。')}
    }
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
        retained=remember.checked
        const r=await credentials.connect(body,retained)
        if(ticket!==version||!panel.open||config.hidden){post('close',{id:r.id}).catch(()=>{});return}
        clear()
        paused=false
        activate(r)
        bubble((retained?'已在本机加密保存。':'仅本次连接。')+'首次发送验证密钥。')
      }catch(e){bubble(e.message==='storage'?'本机保存失败，未建立连接。请检查存储权限。':'未连接，请检查密钥格式、模型名和本机服务。')}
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
  async function open(){
    if(panel.open)return
    clear()
    panel.showModal()
    bubble(panel.querySelector('header select').selectedIndex===1?'当前为只读，允许查询，不会改账。':'可以直接说“晚餐微信付了 36.50”。信息明确就记账并显示回执，有疑问再追问。')
    if(!local||paused)return
    const ticket=version
    connecting=true
    busy(true)
    status.textContent='检查本机配置…'
    try{
      const r=await credentials.restore()
      if(!r?.id)return
      if(ticket!==version||!panel.open){post('close',{id:r.id}).catch(()=>{});return}
      retained=true
      activate(r)
    }catch{if(panel.open)bubble('未能恢复配置，请检查本机服务或重新设置密钥。')}
    finally{connecting=false;if(ticket===version)busy(false)}
  }
  panel.querySelector('#exit').onclick=()=>panel.close()
  panel.onclose=()=>{disconnect();clear()}
  const mode=panel.querySelector('header select')
  try{mode.selectedIndex=localStorage.getItem('yiyezhang.readonly')==='yes'?1:0}catch{}
  engine.mode(mode.selectedIndex===1)
  mode.onchange=e=>{
    try{localStorage.setItem('yiyezhang.readonly',mode.selectedIndex===1?'yes':'no')}catch{}
    invalidate()
    chat.clear()
    engine.mode(e.target.selectedIndex===1)
    bubble('已切换至'+e.target.value+'，之前的请求已停止。')
  }
  async function submit(text){
    if(!text&&!attachment||!stop.hidden||connecting)return
    if(/\bsk-[\w-]{10,}|Bearer\s+\S{10,}/i.test(text)){
      bubble('输入疑似包含密钥，未发送。请使用上方密钥设置。')
      return
    }
    invalidate()
    const ticket=version
    const file=attachment
    bubble(text+(file?' [附图]':''),'mine')
    busy(true)
    let committed=false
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
      if(ticket!==version||!panel.open||document.hidden||!engine.commit(p.token)){
        engine.cancel()
        return bubble('状态已变化，未保存。请重新说明操作。')
      }
      committed=true
      chat.event('已保存 '+detail)
      const receipt=bubble('✓ 已保存\n'+detail,'review')
      log.querySelectorAll('button').forEach(el=>el.remove())
      button(receipt,'撤销这次操作',()=>{
        invalidate()
        if(!engine.undo())return bubble('无法撤销，请核对权限与当前记录。')
        chat.clear()
        receipt.remove()
        refresh()
        bubble('已撤销，统计已更新。')
      })
      try{refresh()}catch{bubble('已写入，但页面刷新失败。请返回明细核对，勿重复记账。')}
      log.scrollTop=log.scrollHeight
    }catch(e){
      if(ticket!==version)return
      if(committed)return bubble('操作已存入账本，显示回执时出错，请勿重复发送。')
      chat.clear()
      const reason={'410':'连接已过期，请重新连接','401':'密钥无效或已过期，请在管理密钥中更新','403':'访问被拒绝','429':'服务限流或额度不足','504':'模型超时','400':'模型不支持该输入或参数','402':'账户额度不足','404':'模型不可用'}[e.message]
      bubble((reason||'请求失败或模型返回异常')+'。未写入，可修改后再次发送。')
      if(!field.value)field.value=text
    }finally{if(ticket===version)busy(false)}
  }
  form.onsubmit=e=>{e.preventDefault();if(!stop.hidden||connecting)return;submit(field.value.trim());field.value=''}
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
  document.addEventListener('visibilitychange',()=>{if(document.hidden && panel.open && !globalThis.LedgerDevice)panel.close()})
}
