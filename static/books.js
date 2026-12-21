// Named libraries are separate from the existing, local-only raw photo draft.
const mobile=typeof window.WluAndroid!=='undefined'
const desktop=window.wluDesktop
const books=new Map()
let editing='',glyphPage=0,candidates=[],selected=new Set(),approved=new Set()
const perPage=16
let noticeTimer,busy=false
function tell(msg){
 const el=$('libraryMessage')
 el.textContent=msg;el.hidden=!msg
 clearTimeout(noticeTimer)
 if(msg)noticeTimer=setTimeout(()=>el.hidden=true,3600)
}
function reportError(e){
 const error=document.querySelector('dialog[open] .dialogError')
 if(error){error.textContent=e.message;error.hidden=false}
 else tell(e.message)
}
function guarded(fn){
 return async function(...args){
  if(busy)return
  busy=true
  try{await fn.apply(this,args)}catch(e){reportError(e)}finally{busy=false}
 }
}
async function storeBook(op,id,json){
 if(desktop)return desktop.books(op,id,json)
 return new Promise((resolve,reject)=>{
  const open=indexedDB.open('wlu-books',1)
  open.onupgradeneeded=()=>open.result.createObjectStore('books')
  open.onerror=()=>reject(open.error)
  open.onsuccess=()=>{
   const db=open.result,tx=db.transaction('books',op==='list'?'readonly':'readwrite'),s=tx.objectStore('books')
   const keys=op==='list'?s.getAllKeys():null
   let req
   if(op==='move'){
    s.put(json.target,json.to)
    s.put(json.remaining,id)
   }else req=op==='list'?s.getAll():op==='put'?s.put(json,id):s.delete(id)
   tx.oncomplete=()=>{db.close();resolve(keys?keys.result.map((key,i)=>[key,req.result[i]]):null)}
   tx.onabort=()=>{db.close();reject(tx.error)}
  }
 })
}
function refreshLists(a=$('bookA').value,b=$('bookB').value){
 const captureId=$('editing').value
 $('bookA').replaceChildren(new Option('当前采集图片',''))
 $('editing').replaceChildren()
 for(const [id,book] of books){
  for(const key of ['bookA','editing'])$(key).add(new Option(book.name+' · '+book.glyphs.length,id))
 }
 if(books.has(captureId))$('editing').value=captureId
 if(!books.size)$('editing').add(new Option('尚无字体库',''))
 $('appendBook').disabled=!books.size
 $('bookA').value=books.has(a)?a:''
 a=$('bookA').value
 $('bookB').replaceChildren(new Option('不混排',''))
 for(const [id,book] of books)if(id!==a)$('bookB').add(new Option(book.name,id))
 $('bookB').value=a&&a!==b&&books.has(b)?b:''
 $('mix').hidden=!a
 $('mixSettings').hidden=!a||!$('bookB').value
 $('autoFill').hidden=!!a||mobile
 $('mixStats').textContent=''
 drawShelf()
 updateCurve()
}
function drawShelf(){
 $('shelves').replaceChildren()
 $('noBooks').hidden=books.size!==0
 $('libraryCount').textContent=books.size+' 套本地字体'
 for(const [id,book] of books){
  const tile=document.createElement('button')
  tile.className='book'
  tile.innerHTML='<div class="sampleLine"></div><div class="row"><div><strong></strong><small></small></div><span>›</span></div>'
  const seen=new Set(),preview=tile.firstChild
  for(const glyph of book.glyphs){
   if(!seen.has(glyph.char)&&seen.size<4)preview.append(FontKit.paint(glyph,true))
   seen.add(glyph.char)
  }
  if(!seen.size)preview.textContent='暂无字形'
  tile.querySelector('strong').textContent=book.name
  tile.querySelector('small').textContent=seen.size+' 字 · '+book.glyphs.length+' 份写法'
  tile.onclick=()=>{edit(id);go('detailPage')}
  $('shelves').append(tile)
 }
}
async function initBooks(){
 const records=await storeBook('list')
 books.clear()
 let bad=0
 for(const [id,text] of records){
  try{books.set(id,FontKit.cleanBook(JSON.parse(text)))}catch{bad++}
 }
 editing=''
 refreshLists('','')
 if(bad)tell(bad+' 个字体库文件损坏，已跳过。',true)
}
const booksReady=initBooks().catch(reportError)
function mixOptions(){
 const curve=$('curve').value
 const start=$('start').valueAsNumber/100
 return {curve,start,end:curve==='constant'?start:$('end').valueAsNumber/100,seed:$('seed').value,vary:$('vary').checked}
}
function updateCurve(){
 const opts=mixOptions()
 $('endLabel').hidden=opts.curve==='constant'
 $('endLabel').firstChild.nodeValue=opts.curve==='wave'?'峰值 ':'终点 '
 const points=[]
 try{for(let j=0;j<=100;j++)points.push([2*j,42-40*FontKit.ratio(opts,j/100)])}
 catch{$('curveLine').removeAttribute('points');return}
 $('curveLine').setAttribute('points',points.join(' '))
}
for(const id of ['bookA','bookB','start','end','curve'])$(id).oninput=()=>{
 if(id==='bookA'||id==='bookB')refreshLists()
 else updateCurve()
 dirty()
}
function renderBooks(data){
 const list=[$('bookA').value,$('bookB').value].filter(Boolean).map(k=>books.get(k))
 if(!list.length)return null
 if(list.some(b=>!b.glyphs.length))throw Error('选中的字体库为空，请加入字样')
 const options=mixOptions()
 if(list.length>1)FontKit.ratio(options,0)
 const plan=FontKit.plan(list,data.get('body'),options)
 data.set('mode','off')
 data.set('library',new Blob([JSON.stringify(list.flatMap(b=>b.glyphs))]),'glyphs.json')
 data.set('sequence',JSON.stringify(Object.fromEntries(plan.sequence)))
 return plan
}
function summaryMix(plan){
 if(!plan)return
 const [a,b]=plan.used
 $('mixStats').textContent='主字体 '+a+' 字'+($('bookB').value?' · 第二字体 '+b+' 字（'+(100*b/Math.max(1,a+b)).toFixed(1)+'%） · 仅一库可用 '+plan.fallback+' 字':'')
}
function renderThumb(g,chosen,onClick){
 const el=document.createElement('button')
 el.append(FontKit.paint(g),document.createTextNode(g.char+(g.kind==='accepted'?' · 生成':'')))
 el.setAttribute('aria-pressed',chosen)
 el.onclick=()=>{chosen=!chosen;el.setAttribute('aria-pressed',chosen);onClick(chosen)}
 return el
}
function current(){return books.get(editing)}
function updateSelection(){
 const count=selected.size
 $('selectedCount').textContent='已选 '+count+' 份'
 $('selection').hidden=$('clearSelection').hidden=!count
 $('remap').disabled=count!==1
 $('remap').title=count===1?'修改这一份的对应文字':'请只选一份写法'
}
function drawGrid(){
 const book=current()
 if(!book)return
 const all=book.glyphs,filter=$('searchGlyph').value
 const ids=all.flatMap((g,i)=>!filter||filter.includes(g.char)?[i]:[])
 const pages=Math.max(1,Math.ceil(ids.length/perPage))
 glyphPage=Math.min(pages-1,Math.max(0,glyphPage))
 $('priorGlyphs').disabled=glyphPage===0
 $('moreGlyphs').disabled=glyphPage+1>=pages
 $('pageTools').hidden=pages<2
 $('glyphPage').textContent=(glyphPage+1)+' / '+pages
 $('bookTitle').textContent=book.name
 $('bookInfo').textContent=new Set(all.map(g=>g.char)).size+' 字 · '+all.length+' 份写法 · '+all.filter(g=>g.kind==='accepted').length+' 份生成'
 const slice=ids.slice(glyphPage*perPage,(glyphPage+1)*perPage)
 $('samplesGrid').replaceChildren(...slice.map(i=>renderThumb(all[i],selected.has(i),yes=>{
  if(yes)selected.add(i);else selected.delete(i)
  updateSelection()
 })))
 $('noGlyphs').hidden=!!ids.length
 $('emptyText').textContent=all.length?'没有匹配的字形':'还没有收录字样'
 $('addHere').hidden=!!all.length
 $('selectPage').disabled=!slice.length
 $('selectPage').onclick=()=>{for(const i of slice)selected.add(i);drawGrid()}
 updateSelection()
}
function discard(){
 candidates=[];approved.clear()
 $('suggestions').replaceChildren()
 $('accept').disabled=true
}
function edit(id,reset=true){
 editing=id||''
 if(reset){glyphPage=0;$('searchGlyph').value=''}
 selected.clear()
 discard();drawGrid()
}
function uniqueName(book,id){
 if([...books].some(([k,b])=>k!==id&&b.name===book.name))throw Error('已有同名字体库，请换一个名称')
}
function changed(...ids){
 const active=ids.some(id=>id=== $('bookA').value||id===$('bookB').value)
 refreshLists()
 if(active)dirty()
}
async function commit(book,id=crypto.randomUUID(),reset=true){
 const clean=FontKit.cleanBook(book)
 uniqueName(clean,id)
 await storeBook('put',id,JSON.stringify(clean))
 books.set(id,clean)
 changed(id);edit(id,reset)
 return id
}
let nameAction,pendingImport
function emptyBook(name){return {format:'WriteLikeU',version:1,name,glyphs:[]}}
function askName(action,book){
 nameAction=action
 pendingImport=action==='import'?book:null
 $('nameHeading').textContent=({create:'新建字体库',capture:'新建字体库',rename:'重命名字体库',import:'导入字体库'})[action]
 $('nameHint').textContent=action==='import'?'导入 '+book.glyphs.length+' 份写法，重名时请改名。':'请输入 1 至 48 个字符。'
 $('newName').value=book?.name||''
 openDialog('nameDialog');$('newName').select()
}
$('newBook').onclick=()=>askName('create')
$('newCapture').onclick=()=>askName('capture')
$('renameBook').onclick=()=>{closeDialogs();askName('rename',current())}
$('createBook').onclick=guarded(async()=>{
 const name=$('newName').value
 const rename=nameAction==='rename'
 const book=rename?current():pendingImport||emptyBook(name)
 const id=await commit({...book,name},rename?editing:undefined,!rename)
 $('editing').value=id
 closeDialogs()
 if(nameAction!=='capture')go('detailPage')
 tell(rename?'库名已更新':pendingImport?'已导入字体库':'已创建字体库')
 pendingImport=null
})
$('newName').onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing)$('createBook').click()}
$('appendBook').onclick=guarded(async()=>{
 const id=$('editing').value
 if(!$('cards').children.length)throw Error('请先添加采集图片')
 tell('正在分格提取笔迹…')
 const samples=await FontKit.capture($('cards').children)
 if(id!==$('editing').value||!samples.length||$('capture').hidden)throw Error('未添加样本，请检查所选库和图片')
 const book=books.get(id)
 if(!confirm('向「'+book.name+'」加入 '+samples.length+' 个字格？重复写法全部保留。'))return
 await commit({...book,glyphs:[...book.glyphs,...samples]},id)
 go('detailPage')
 tell('已加入 '+samples.length+' 份字形，原图没有写入字体库。')
})
$('deleteBook').onclick=guarded(async()=>{
 if(!confirm('永久删除「'+current().name+'」及其中 '+current().glyphs.length+' 份写法？'))return
 const id=editing
 await storeBook('delete',id)
 books.delete(id)
 changed(id);edit('');closeDialogs();go('library');tell('已删除字体库')
})
$('removeGlyphs').onclick=guarded(async()=>{
 if(!selected.size||!confirm('从「'+current().name+'」删除选中的 '+selected.size+' 份写法？未选中的同字写法会保留。'))return
 await commit({...current(),glyphs:current().glyphs.filter((_,i)=>!selected.has(i))},editing,false)
 tell('已删除所选写法')
})
$('remap').onclick=()=>{
 if(selected.size!==1)return
 const glyph=current().glyphs[[...selected][0]]
 $('mappingPreview').replaceChildren(FontKit.paint(glyph))
 $('oldChar').textContent=$('mapChar').value=glyph.char
 openDialog('mappingDialog');$('mapChar').select()
}
$('mapChar').onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing)$('confirmMap').click()}
$('confirmMap').onclick=guarded(async()=>{
 if(selected.size!==1)return
 const char=$('mapChar').value.trim(),old=$('oldChar').textContent
 if(!/^[^\s\x00-\x1f\ud800-\udfff□]$/.test(char))throw Error('请输入一个有效的单字')
 if(old!==char){
  const glyphs=current().glyphs.map((g,i)=>selected.has(i)?{...g,char}:g)
  const filtered=!!$('searchGlyph').value
  await commit({...current(),glyphs},editing,false)
  if(filtered){$('searchGlyph').value=char;glyphPage=0;drawGrid()}
  tell('已将「'+old+'」改为「'+char+'」')
 }
 closeDialogs()
})
let moveSelection=false
function chooseDestination(move){
 moveSelection=move
 $('transferTitle').textContent=move?'剪切到其他库':'复制到其他库'
 $('transferInfo').textContent='已选 '+selected.size+' 份写法。'+(move?'成功写入目标库后从当前库移除。':'保留当前库中的原件。')+'同字写法将追加。'
 $('destination').replaceChildren()
 for(const [id,b] of books)if(id!==editing)$('destination').add(new Option(b.name,id))
 $('destination').add(new Option('＋ 新建目标库',''))
 $('destinationName').value=''
 $('destination').onchange=()=>{$('destinationName').hidden=!!$('destination').value}
 $('destination').onchange()
 $('confirmTransfer').textContent=move?'确认剪切':'确认复制'
 openDialog('transferDialog')
}
$('copyGlyphs').onclick=()=>chooseDestination(false)
$('moveGlyphs').onclick=()=>chooseDestination(true)
$('confirmTransfer').onclick=guarded(async()=>{
 const id=$('destination').value||crypto.randomUUID()
 const dest=books.get(id)||emptyBook($('destinationName').value)
 const {target,remaining}=FontKit.transfer(current(),dest,selected,moveSelection)
 uniqueName(target,id)
 const count=selected.size
 if(moveSelection){
  await storeBook('move',editing,{to:id,target:JSON.stringify(target),remaining:JSON.stringify(remaining)})
  books.set(editing,remaining)
 }else await storeBook('put',id,JSON.stringify(target))
 books.set(id,target)
 changed(id,...(moveSelection?[editing]:[]))
 edit(editing,false);closeDialogs()
 tell('已'+(moveSelection?'剪切':'复制')+count+' 份写法到「'+target.name+'」')
})
$('priorGlyphs').onclick=()=>{glyphPage--;drawGrid();window.scrollTo(0,0)}
$('moreGlyphs').onclick=()=>{glyphPage++;drawGrid();window.scrollTo(0,0)}
$('searchGlyph').oninput=()=>{glyphPage=0;selected.clear();drawGrid()}
$('clearSelection').onclick=()=>{selected.clear();drawGrid()}
$('toGenerate').onclick=()=>{
 discard()
 const refs=Array.from(selected,i=>current().glyphs[i])
 $('referenceLabel').textContent=current().name+' · '+refs.length+' 份参考写法'
 $('references').replaceChildren(...refs.slice(0,128).map(g=>FontKit.paint(g)))
 go('generate')
}
$('suggest').onclick=guarded(()=>{
 discard()
 const targets=Array.from($('targets').value.replace(/[^\u4e00-\u9fff]/g,''))
 if(!targets.length||targets.length>48)throw Error('请输入 1 至 48 个目标汉字')
 const examples=[...selected].map(i=>current().glyphs[i]).filter(g=>/^[\u4e00-\u9fff]$/.test(g.char))
 if(!examples.length||examples.length>128)throw Error('请在上方勾选 1 至 128 份汉字作为参考')
 const predict=Learner.train(examples)
 candidates=targets.map(predict)
 $('suggestions').replaceChildren(...candidates.map((g,i)=>renderThumb(g,false,yes=>{
  if(yes)approved.add(i);else approved.delete(i)
  $('accept').disabled=!approved.size
 })))
 tell('已参考 '+examples.length+' 份字迹。点击满意的候选，再点「采纳勾选项」。')
})
$('accept').onclick=guarded(async()=>{
 if(!approved.size)return
 const add=candidates.filter((_,i)=>approved.has(i))
 await commit({...current(),glyphs:[...current().glyphs,...add]},editing)
 go('detailPage');tell('已采纳 '+add.length+' 份字形。其余候选已丢弃。')
})
$('discard').onclick=()=>{discard();tell('候选已丢弃。')}
function downloadBlob(name,blob){
 if(mobile)return androidSave(name,blob)
 const a=document.createElement('a')
 a.download=name;a.href=URL.createObjectURL(blob);a.click()
 setTimeout(()=>URL.revokeObjectURL(a.href),60000)
}
$('shareBook').onclick=guarded(async()=>{
 const b=FontKit.cleanBook(current())
 if(!confirm('导出「'+b.name+'」和全部 '+b.glyphs.length+' 份字形？收到文件的人可以使用这些笔迹。'))return
 const file=new File([JSON.stringify(b)],b.name+'.wlu',{type:'application/octet-stream'})
 if(!desktop&&!mobile&&navigator.canShare?.({files:[file]}))await navigator.share({files:[file]})
 else await downloadBlob(file.name,file)
})
$('importButton').onclick=()=>$('importFile').click()
$('importFile').onchange=guarded(async e=>{
 const file=e.target.files[0];e.target.value=''
 if(!file)return
 if(file.size>30*1024*1024)throw Error('文件超过 30 MB')
 let raw
 try{raw=JSON.parse(await file.text())}catch{throw Error('无法读取字体库，请选择有效的 .wlu 文件')}
 const book=FontKit.cleanBook(raw)
 askName('import',book)
})
if(desktop){
 $('paths').hidden=false
 const showPaths=async key=>{
  const {libraries,exports,config}=await desktop.paths(key)
  $('storageText').textContent='字体库目录\n'+libraries+'\n\n导出目录\n'+exports+'\n\n配置文件\n'+config
  if(key==='libraries'){await initBooks();dirty();go('library')}
 }
 $('paths').onclick=guarded(async()=>{await showPaths();$('storageDialog').showModal()})
 $('pickLibrary').onclick=guarded(()=>showPaths('libraries'))
 $('pickExport').onclick=guarded(()=>showPaths('exports'))
 $('closePaths').onclick=()=>$('storageDialog').close()
}
