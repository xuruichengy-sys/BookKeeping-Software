// Import valid legacy preferences on first launch; subsequent edits use the ledger transaction.
function categoryManager(seed, read, commit, redraw) {
  const key='yiyezhang.categories.v2'
  const kinds=['income','expense']
  const valid=name=>typeof name==='string' && /^[\p{L}\p{N} ·_+-]{1,12}$/u.test(name) && !!name.trim()
  const normalize=name=>name.normalize('NFKC').trim().toLowerCase()
  const dialog=document.createElement('dialog')
  dialog.id='category-editor'
  dialog.innerHTML=`<form><h2></h2><label>分类名称<input maxlength="12" required autocomplete="off" placeholder="如 宠物、稿酬"></label>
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
    const base=read(),next=structuredClone(base),list=next.categories
    const target=list.find(c=>c.id===id)
    if(!kinds.includes(kind))return
    error.textContent=''
    dialog.querySelector('h2').textContent=(target?'编辑':'新增')+(kind==='income'?'收入':'支出')+'分类'
    input.value=target?.name||''
    dialog.querySelector('form').onsubmit=e=>{
      e.preventDefault()
      const name=input.value.trim()
      if(!valid(name))return error.textContent='请输入 1 到 12 个文字、数字或常用分隔符。'
      if(list.some(c=>c!==target && c.kind===kind && normalize(c.name)===normalize(name)))return error.textContent='该分类已存在，请检查已停用分类。'
      const row=target||custom(kind,'custom'+crypto.randomUUID().replaceAll('-',''),name)
      if(!target)list.push(row)
      row.name=name
      if(read()!==base)return error.textContent='账本已更新，请重新选择'
      try{commit(next)}catch(e){error.textContent=e.message;return}
      dialog.close()
      redraw(true,!target?row:null)
    }
    dialog.showModal()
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
