// Import valid legacy preferences on first launch; subsequent edits use the ledger transaction.
function categoryManager(seed, read, commit, redraw, icon) {
  const key='yiyezhang.categories.v2'
  const kinds=['income','expense']
  const valid=name=>typeof name==='string' && /^[\p{L}\p{N} ·_+-]{1,12}$/u.test(name) && !!name.trim()
  const normalize=name=>name.normalize('NFKC').trim().toLowerCase()
  const icons={bag:'购物袋',work:'铅笔',meal:'餐具',ride:'地铁',house:'居住',health:'医疗',book:'学习',gift:'礼物',play:'电影',salary:'公文包',bonus:'星星',growth:'增长',tag:'标签',more:'更多'}
  const palette=['#135C4B','#227661','#27709B','#6368AE','#8E4DA3','#AB4466','#BD523C','#AB622B','#877226','#667C43','#657572']
  const dialog=document.createElement('dialog')
  dialog.id='category-editor'
  dialog.innerHTML=`<form><h2></h2><label>分类名称<input maxlength="12" required autocomplete="off" placeholder="如 宠物、稿酬"></label>
    <fieldset><legend>图标</legend><div class="category-icons"></div></fieldset>
    <fieldset><legend>颜色</legend><div class="category-colors"></div></fieldset>
    <label class="order">排列位置<select name="position"></select></label>
    <p role="alert"></p><div><button type="button">取消</button><button>保存分类</button></div></form>`
  document.body.append(dialog)
  const input=dialog.querySelector('input'),error=dialog.querySelector('p')
  dialog.querySelector('button').onclick=()=>dialog.close()
  function custom(kind,id,name){
    return {id,kind,name,icon:kind==='expense'?'bag':'work',color:kind==='expense'?'#AB622B':'#227661',active:true,position:Math.max(0,...read().categories.filter(c=>c.kind===kind).map(c=>c.position))+1}
  }
  function restore(){
    try{
      const stored=JSON.parse(localStorage.getItem(key))
      if(!Array.isArray(stored))return
      const seen=new Set(), names=new Set(), list=[]
      for(const {id,kind,name,active} of stored){
        const n=kind+':'+normalize(name)
        if(!valid(name)||!kinds.includes(kind)||seen.has(id)||names.has(n)||typeof active!=='boolean')return
        const base=seed.categories.find(c=>c.id===id && c.kind===kind)
        if(!base && !(typeof id==='string' && /^custom[0-9a-f]{32}$/.test(id)))return
        seen.add(id);names.add(n)
        list.push({...base||custom(kind,id,name),name,active,position:list.length+1})
      }
      if(seed.categories.every(c=>seen.has(c.id)) && kinds.every(k=>list.some(c=>c.kind===k&&c.active)))read().categories=list
    }catch{}
  }
  function edit(kind,id){
    const base=read(),target=base.categories.find(c=>c.id===id)
    if(!kinds.includes(kind)||id&&!target)return
    const initial=target||custom(kind,'custom'+crypto.randomUUID().replaceAll('-',''),'')
    const form=dialog.querySelector('form')
    error.textContent=''
    dialog.querySelector('h2').textContent=(target?'编辑':'新增')+(kind==='income'?'收入':'支出')+'分类'
    input.value=initial.name
    const options=(group,choices,current,render)=>choices.map(([value,label])=>
      '<label title="'+label+'"><input aria-label="'+label+'" type="radio" name="'+group+'" value="'+value+'" '+(current===value?'checked':'')+'><span>'+render(value)+'</span></label>').join('')
    const colors=palette.includes(initial.color)?palette:[...palette,initial.color]
    dialog.querySelector('.category-icons').innerHTML=options('symbol',Object.entries(icons),initial.icon,x=>icon(x,20))
    dialog.querySelector('.category-colors').innerHTML=options('shade',colors.map(c=>[c,'颜色 '+c]),initial.color,c=>'<i style="background:'+c+'"></i>')
    const order=form.elements.position
    const siblings=base.categories.filter(c=>c.kind===kind).sort((a,b)=>a.position-b.position)
    const count=siblings.length+(target?0:1)
    order.replaceChildren()
    for(let i=0;i<count;i++)order.add(new Option(i===0?'最前面':i===count-1?'最后面':'第 '+(i+1)+' 位',String(i)))
    order.value=String(target?siblings.indexOf(target):count-1)
    form.onsubmit=e=>{
      e.preventDefault()
      const name=input.value.trim()
      if(!valid(name))return error.textContent='请输入 1 到 12 个文字、数字或常用分隔符。'
      if(siblings.some(c=>c!==target&&normalize(c.name)===normalize(name)))return error.textContent='该分类已存在，请检查已停用分类。'
      if(read()!==base)return error.textContent='账本已更新，请重新选择'
      const next=structuredClone(base)
      const same=next.categories.filter(c=>c.kind===kind&&c.id!==id).sort((a,b)=>a.position-b.position)
      const row={...initial,name,icon:form.elements.symbol.value,color:form.elements.shade.value}
      same.splice(Number(order.value),0,row)
      same.forEach((c,i)=>c.position=i+1)
      next.categories=[...same,...next.categories.filter(c=>c.kind!==kind)].sort((a,b)=>a.kind.localeCompare(b.kind)||a.position-b.position)
      try{commit(next)}catch(e){error.textContent=e.message;return}
      dialog.close()
      redraw(true,!target?row:null)
    }
    dialog.showModal()
    dialog.scrollTop=0
    input.focus()
  }
  function toggle(id){
    const next=structuredClone(read()),list=next.categories, c=list.find(x=>x.id===id)
    if(!c)return
    if(c.active&&!list.some(x=>x!==c&&x.kind===c.kind&&x.active))return redraw(null)
    c.active=!c.active
    try{commit(next)}catch{return redraw(false)}
    redraw(true)
  }
  return {restore,edit,toggle}
}
