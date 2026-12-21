// Keep drafts and previews alive across independent history entries.
const narrow=matchMedia('(max-width:820px)')
const isPhone=()=>narrow.matches
let route='work'
const titles={work:'作业排版',preview:'纸面预览',library:'我的字体库',detailPage:'字形管理',generate:'生成候选字',capture:'字样采集'}
function closeDialogs(){
 for(const d of document.querySelectorAll('dialog[open]'))d.close()
}
function openDialog(id){
 closeDialogs()
 const d=$(id)
 d.querySelector('.dialogError').hidden=true
 d.showModal();d.scrollTop=0
}
function go(next,historyMode='push',bookId=editing){
 closeDialogs()
 tell('')
 if(!Object.hasOwn(titles,next))next='work'
 if(next==='detailPage'||next==='generate'){
  if(!books.has(bookId))next='library'
  else if(editing!==bookId)edit(bookId)
  if(next==='generate'&&!selected.size)next='detailPage'
 }
 if(next==='preview'&&($('peek').disabled||!isPhone()))next='work'
 if(route==='generate'&&next!=='generate')discard()
 if(next==='library')drawShelf()
 if(next==='detailPage')drawGrid()
 const screen=next==='preview'?'work':next
 const tab=['detailPage','generate'].includes(screen)?'library':screen
 for(const el of document.querySelectorAll('[data-screen]'))el.hidden=el.id!==screen
 for(const el of document.querySelectorAll('nav button')){
  if(el.dataset.to===tab)el.setAttribute('aria-current','page')
  else el.removeAttribute('aria-current')
 }
 $('work').classList.toggle('proof',next==='preview')
 document.title=titles[next]+' · WriteLikeU'
 const state={screen:next,bookId:tab==='library'&&next!=='library'?editing:''}
 if(historyMode==='push'&&(next!==route||history.state?.bookId!==state.bookId))history.pushState(state,'','#'+next)
 else if(historyMode==='replace')history.replaceState(state,'','#'+next)
 route=next
 window.scrollTo(0,0)
 if(screen==='work')requestAnimationFrame(fit)
}
for(const btn of document.querySelectorAll('[data-to]'))btn.onclick=()=>go(btn.dataset.to)
for(const d of document.querySelectorAll('dialog')){
 const err=document.createElement('p')
 err.className='dialogError';err.hidden=true;err.setAttribute('role','alert');d.append(err)
 if(['guide','storageDialog'].includes(d.id))continue
 const close=document.createElement('button')
 close.className='closeDialog';close.textContent=['layoutDialog','photoDialog'].includes(d.id)?'完成':'关闭'
 close.onclick=()=>d.close();d.prepend(close)
}
for(const [key,id] of Object.entries({layoutButton:'layoutDialog',photoButton:'photoDialog',draftButton:'draftDialog',bookMenu:'menuDialog'})){
 $(key).onclick=()=>openDialog(id)
}
$('peek').onclick=()=>go('preview')
$('backWork').onclick=()=>go('work')
$('collectHere').onclick=$('addHere').onclick=()=>{$('editing').value=editing;go('capture')}
$('useBook').onclick=()=>{refreshLists(editing,'');dirty();go('work')}
$('useImages').onclick=()=>{refreshLists('','');dirty();go('work')}
$('load').addEventListener('click',closeDialogs)
$('shareBook').addEventListener('click',closeDialogs)
$('shuffle').addEventListener('click',closeDialogs)
$('targets').oninput=discard
$('nameDialog').addEventListener('close',()=>{if(!$('nameDialog').open)pendingImport=null})
window.addEventListener('wlu:saved',e=>tell('已保存到 '+e.detail))
window.onpopstate=e=>go(e.state?.screen||location.hash.slice(1),'pop',e.state?.bookId)
narrow.addEventListener('change',()=>{if(route==='preview'&&!isPhone())go('work','replace');fit()})
window.wluBack=()=>{
 if(document.querySelector('dialog[open]'))closeDialogs()
 else if(route==='detailPage'&&selected.size)$('clearSelection').click()
 else if(route==='generate')go('detailPage','replace')
 else if(route==='detailPage')go('library','replace')
 else if(route!=='work')go('work','replace')
 else return false
 return true
}
booksReady.then(()=>go(history.state?.screen||location.hash.slice(1),'replace',history.state?.bookId))

