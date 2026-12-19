function mountAssistant({root,nav,engine,methods,yuan,logo,refresh}){
  const panel=document.createElement('dialog')
  panel.id='assistant'
  panel.innerHTML=`
    <header><button id="exit">‹ 返回</button><strong>记账助手</strong><select aria-label="权限"><option>自动记账</option><option>只读</option></select></header>
    <section role="log" aria-label="对话" aria-live="polite"></section>
    <footer>
      <div class="chips"></div>
      <form><label class="photo" title="选择票据图片" aria-label="选择票据图片" role="button" tabindex="0"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="4"/><path d="M4 17l5-5 3 3 3-3 5 5"/><circle cx="15.5" cy="8.5" r="1"/></svg><input type="file" accept="image/png,image/jpeg,image/webp" hidden></label>
      <input name="ask" autocomplete="off" placeholder="说说刚才那笔…" maxlength="360" aria-label="记账请求">
      <button class="primary">发送</button></form>
      <small>离线辅助 · 对话在退出时清空</small>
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
    <p>密钥仅用于所选服务商。发送会上传对话、分类、最近操作摘要、所需汇总和所附图片，可能计费。若多人使用本机，请取消勾选。请先遮挡敏感信息。</p>
    <button type="button" id="offline" hidden>暂时离线</button><button id="forget">忘记密钥</button>
    <button id="connect">同意并连接</button>`:'请在项目文件夹运行「启动一页账.cmd」，通过本机服务连接模型。'}
    </div>`
  panel.querySelector('header').after(settings)
  const config=settings.querySelector('#config'),configure=settings.querySelector('#configure')
  const key=settings.querySelector('[type=password]'),provider=settings.querySelector('select')
  const status=panel.querySelector('footer small')
  const offline=settings.querySelector('#offline')
  function showConfig(show){
    config.hidden=!show
    settings.classList.toggle('expanded',show)
    if(!show&&key)key.value=''
    if(offline)offline.hidden=!session
    if(show)settings.scrollTop=0
    configure.setAttribute('aria-expanded',String(show))
  }
  panel.querySelector('.photo').onkeydown=e=>{
    if(e.key==='Enter'||e.key===' '){e.preventDefault();picker.click()}
  }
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
    showConfig(false)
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
    status.textContent=value?'正在理解与核对…':session?'云端对话 · 退出时清空对话':'离线辅助 · 对话保留到本次退出'
    configure.disabled=value
    form.classList.toggle('thinking',value)
    panel.classList.toggle('connected',Boolean(session))
  }
  function detach(){
    attachment=null
    log.querySelectorAll('.pending-image').forEach(x=>x.remove())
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
    showConfig(false)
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
  stop.onclick=()=>{invalidate();chat.clear();bubble('已停止，本轮未写入。')}
  configure.onclick=()=>{
    if(!connecting)showConfig(config.hidden)
  }
  if(local){
    offline.onclick=()=>{
      paused=true
      disconnect();clear()
      bubble('已切换到离线辅助。已存密钥保留在本机，可重新打开助手恢复。')
      paused=false
    }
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
      if(!body.key){key.focus();return bubble('请填写 API Key。')}
      connecting=true
      invalidate()
      const ticket=version
      try{
        retained=remember.checked
        const prior=session
        const r=await credentials.connect(body,retained)
        if(prior&&prior!==r.id)post('close',{id:prior}).catch(()=>{})
        if(ticket!==version||!panel.open||config.hidden){post('close',{id:r.id}).catch(()=>{});return}
        clear()
        paused=false
        activate(r)
        bubble((retained?'已在本机加密保存。':'仅本次连接。')+'首次发送验证密钥。')
      }catch(e){disconnect();bubble(e.message==='storage'?'本机保存失败，未建立连接。请检查存储权限。':'未连接，请检查密钥格式、模型名和本机服务。')}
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
  function offerUndo(receipt,prior){
    button(receipt,'撤销这次操作',()=>{
      invalidate()
      try{
        if(!engine.undo())return bubble('无法撤销。请检查是否只读、已过 24 小时或账本已有其他修改。')
      }catch{return bubble('撤销未保存，请检查存储空间和账本版本。')}
      suggestions()
      chat.clear()
      if(prior){
        prior.classList.remove('superseded')
        prior.querySelector('strong').textContent='✓ 已保存'
      }
      receipt.remove()
      refresh()
      bubble('已撤销，统计已更新。')
    })
  }
  function restoredReceipt(){
    const r=engine.receipt()
    if(!r)return
    const box=bubble('最近一次助手操作 · 24 小时内可撤销\n'+r.date+'  '+r.title+'  '+yuan(r.amountFen),'review recovered')
    offerUndo(box)
  }
  function intro(){
    const readonly=mode.selectedIndex===1
    const box=document.createElement('div')
    box.className='welcome'
    box.innerHTML=logo+'<h2>'+(readonly?'想查哪一笔？':'今天记点什么？')+'</h2><p>'+(readonly?'只读已开启，可以查询收支和预算。':'说清金额和用途，我会直接记账。<br>有疑问时会先问你。')+'</p>'
    const examples=readonly?
      [['看支出','这周钱主要花在哪？'],['查预算','本月餐饮预算还剩多少？'],['看收入','今年收入来源排行']]:
      [['记支出','昨天晚餐微信付了 36.50 元'],['记收入','兼职到账 600 元'],['看统计','这周钱主要花在哪？']]
    for(const [label,text] of examples){
      const item=document.createElement('button')
      item.type='button'
      item.innerHTML='<span>'+label+'</span><b>'+text+'</b><i>↗</i>'
      item.onclick=()=>{field.value=text;field.focus()}
      box.append(item)
    }
    log.append(box)
  }
  function suggestions(afterWrite=false){
    chips.replaceChildren()
    const list=mode.selectedIndex===1?
      ['本月支出排行','近 7 天收支情况','上月结余多少']:
      afterWrite?['刚才那笔改成','今天花了多少','这周支出排行']:['查本月结余','本月餐饮还剩多少','餐饮预算设为']
    for(const label of list)button(chips,label,()=>{field.value=label;field.focus()})
  }
  async function open(){
    if(panel.open)return
    clear()
    panel.showModal()
    restoredReceipt()
    intro()
    suggestions()
    busy(false)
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
    for(const btn of log.querySelectorAll('.review button'))btn.disabled=e.target.selectedIndex===1
    if(!e.target.selectedIndex&&!log.querySelector('.review button'))restoredReceipt()
    log.querySelector('.welcome')?.remove()
    if(!log.children.length)intro()
    suggestions()
    field.value=''
    detach()
    bubble('已切换至'+e.target.value+'，之前的请求已停止。')
  }
  async function receiptImage(file){
    // Re-encode locally to drop original file metadata and limit transmitted pixels.
    let bitmap
    try{
      bitmap=await createImageBitmap(file)
      if(!bitmap.width||!bitmap.height||bitmap.width*bitmap.height>32000000)throw Error()
      const canvas=document.createElement('canvas')
      const ratio=Math.min(1,1800/Math.max(bitmap.width,bitmap.height))
      canvas.width=Math.max(1,Math.floor(bitmap.width*ratio))
      canvas.height=Math.max(1,Math.floor(bitmap.height*ratio))
      const ctx=canvas.getContext('2d')
      ctx.fillStyle='white'
      ctx.fillRect(0,0,canvas.width,canvas.height)
      ctx.drawImage(bitmap,0,0,canvas.width,canvas.height)
      const data=canvas.toDataURL('image/jpeg',0.91)
      if(!data.startsWith('data:image/jpeg;base64,')||data.length>4000000)throw Error()
      return data
    }catch{throw Error('image')}
    finally{bitmap?.close()}
  }
  async function submit(text,localOnly=false){
    if(!text&&!attachment||!stop.hidden||connecting)return
    if(/\bsk-[\w-]{10,}|Bearer\s+\S{10,}|(?:api[ _-]?key|访问令牌|密钥|token|password)\s*[:：=是]?\s*[\w_.-]{8,}/i.test(text)){
      bubble('输入疑似包含密钥，未发送。请使用上方密钥设置。')
      return
    }
    invalidate()
    const ticket=version
    log.querySelectorAll('.scan button,.targets button').forEach(btn=>btn.remove())
    const file=attachment
    showConfig(false)
    log.querySelector('.welcome')?.remove()
    bubble(text+(file?' [附图]':''),'mine')
    busy(true)
    let committed=false
    try{
      const image=file?await receiptImage(file):undefined
      if(ticket!==version)return
      const p=await chat.send(text,!localOnly&&!!session,image)
      if(ticket!==version||!p||!panel.open)return
      detach()
      for(const note of p.notes||[])bubble('账本核对\n'+note,'review')
      if(p.choices){
        const card=bubble(p.message,'review targets')
        p.choices.forEach((r,i)=>{
          const label=(i+1)+'. '+r.date+' · '+r.category+' '+yuan(r.amountFen)+(r.note?' · '+r.note:'')+'\n可退 '+yuan(r.available)
          button(card,label,()=>submit('第'+(i+1)+'笔',true))
        })
        log.scrollTop=log.scrollHeight
        return
      }
      if(p.suggested){
        const card=bubble(p.message,'review scan')
        const expire=Date.now()+120000
        const apply=()=>{
          if(!stop.hidden||connecting)return
          if(mode.selectedIndex===1||Date.now()>expire||attachment){
            card.querySelectorAll('button').forEach(btn=>btn.remove())
            return bubble('识别已过期或权限已变更，请重新说明。')
          }
          card.querySelectorAll('button').forEach(btn=>btn.remove())
          submit(p.suggested,true)
        }
        button(card,'按图中信息记账',apply)
        button(card,'修改后再记',()=>{field.value=p.suggested;field.focus()})
        log.scrollTop=log.scrollHeight
        return
      }
      if(p.query)return bubble('账本核对\n'+p.message,'review')
      if(p.message)return bubble((p.model?'模型回复 · 本轮未写入\n':'')+p.message)
      const items=p.items?.map(r=>r.date+' · '+r.category+' · '+methods[r.method]+'  '+(r.direction==='expense'?'−':'+')+yuan(r.amountFen)+(r.note?' · '+r.note:''))||[]
      const old=p.previous?'原记录 '+p.previous.title+' '+(methods[p.previous.method]||'')+'\n':''
      const detail=old+p.date+'  '+(methods[p.method]||'')+'\n'+p.title+'\n'+(p.before?yuan(p.before)+' → ':'')+yuan(p.amountFen)
      if(ticket!==version||!panel.open||document.hidden||!engine.commit(p.token)){
        engine.cancel()
        return bubble('状态已变化，未保存。请重新说明操作。')
      }
      committed=true
      chat.event(p.kind?'已登记'+(p.kind==='transfer'?'本人转账':'退款'):'已保存 '+detail+(items.length?'\n'+items.join('\n'):''))
      const prior=p.previous?Array.from(log.querySelectorAll('.receipt')).at(-1):null
      if(prior){
        prior.classList.add('superseded')
        prior.querySelector('strong').textContent='已更正 · 以下方记录为准'
      }
      log.querySelector('.recovered')?.remove()
      const receipt=bubble('','review receipt')
      const line=(tag,content)=>{
        const node=document.createElement(tag)
        node.textContent=content
        receipt.append(node)
      }
      line('strong','✓ 已保存')
      line('p',p.title)
      line('b',(p.before&&p.before!==p.amountFen?yuan(p.before)+' → ':'')+yuan(p.amountFen))
      for(const item of items)line('span',item)
      if(!items.length)line('span',p.date+(methods[p.method]?'  ·  '+methods[p.method]:''))
      if(p.kind==='transfer')line('span','仅记账 · 未转出资金，不计入收支')
      if(p.kind==='refund')line('span','已按到账日冲减支出')
      if(p.previous)line('span','原记录  '+p.previous.title+'  '+(methods[p.previous.method]||'')+'  '+p.previous.date)
      suggestions(!items.length&&!p.kind)
      log.querySelectorAll('button').forEach(el=>el.remove())
      offerUndo(receipt,prior)
      try{refresh()}catch{bubble('已写入，但页面刷新失败。请返回明细核对，勿重复记账。')}
      log.scrollTop=log.scrollHeight
    }catch(e){
      if(ticket!==version)return
      if(committed)return bubble('操作已存入账本，显示回执时出错，请勿重复发送。')
      chat.clear()
      const localProblem=['账本已有新版本，请重新打开后再试','保存失败，请检查可用存储空间','累计退款不能超过原消费金额','退款日不能早于原消费日','本机账本暂时无法读取'].includes(e.message)
      if(e.message==='image'){detach();bubble('无法读取图片或图片过大。没有上传，请更换清晰的票据截图。');if(!field.value)field.value=text;return}
      const reason=localProblem?e.message:{'410':'连接已过期，请重新连接','401':'密钥无效或已过期，请在管理密钥中更新','403':'访问被拒绝','429':'服务限流或额度不足','504':'模型超时','400':'模型不支持该输入或参数','402':'账户额度不足','404':'模型不可用'}[e.message]
      bubble((reason||'请求失败或模型返回异常')+(localProblem?'。本轮未写入。':'。未写入，可修改后再次发送。'))
      if(!field.value)field.value=text
    }finally{if(ticket===version)busy(false)}
  }
  form.onsubmit=e=>{e.preventDefault();if(!stop.hidden||connecting)return;submit(field.value.trim());field.value=''}
  const chips=panel.querySelector('.chips')
  picker.onchange=()=>{
    const file=picker.files[0]
    if(!file)return
    picker.value=''
    invalidate()
    detach()
    if(!session||provider.value!=='openai')return bubble('请先连接支持图片的 OpenAI 模型，图片未上传。')
    if(file.size>12000000||!['image/png','image/jpeg','image/webp'].includes(file.type))return bubble('请选择 12 MB 内的 PNG、JPEG 或 WebP。')
    attachment=file
    const img=document.createElement('img')
    img.src=url=URL.createObjectURL(file)
    log.querySelector('.welcome')?.remove()
    const box=bubble('待发送 · 将上传整张图片，请先遮挡隐私信息。','pending-image')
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
