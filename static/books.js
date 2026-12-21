// Named libraries are separate from the existing, local-only raw photo draft.
const mobile=typeof window.WluAndroid!=='undefined'
const desktop=window.wluDesktop
const books=new Map()
let editing='',glyphPage=0,candidates=[],selected=new Set(),approved=new Set()
const perPage=16
function tell(msg){$('libraryMessage').textContent=msg}
function reportError(e){tell(e.message);if(!$('libraryDialog').open)status(e.message,true)}
function guarded(fn){
 return async function(...args){
  try{await fn.apply(this,args)}catch(e){reportError(e)}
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
   const req=op==='list'?s.getAll():op==='put'?s.put(json,id):s.delete(id)
   tx.oncomplete=()=>{db.close();resolve(keys?keys.result.map((key,i)=>[key,req.result[i]]):null)}
   tx.onabort=()=>{db.close();reject(tx.error)}
  }
 })
}
function refreshLists(a=$('bookA').value,b=$('bookB').value){
 $('bookA').replaceChildren(new Option('当前采集图片',''))
 $('editing').replaceChildren()
 for(const [id,book] of books){
  for(const key of ['bookA','editing'])$(key).add(new Option(book.name+' · '+book.glyphs.length,id))
 }
 $('bookA').value=books.has(a)?a:''
 $('bookB').replaceChildren(new Option('不混排',''))
 for(const [id,book] of books)if(id!==a)$('bookB').add(new Option(book.name,id))
 $('bookB').value=a&&a!==b&&books.has(b)?b:''
 $('mix').hidden=!a
 $('mixSettings').hidden=!a||!$('bookB').value
 $('autoFill').hidden=!!a||mobile
 $('editing').value=editing
 $('mixStats').textContent=''
 updateCurve()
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
 if(bad)status(bad+' 个字体库文件损坏，已跳过。',true)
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
function drawGrid(){
 const book=books.get(editing),all=book?.glyphs||[]
 const filter=$('searchGlyph').value
 const ids=all.flatMap((g,i)=>!filter||filter.includes(g.char)?[i]:[])
 const pages=Math.max(1,Math.ceil(ids.length/perPage))
 glyphPage=Math.min(pages-1,Math.max(0,glyphPage))
 $('priorGlyphs').disabled=glyphPage===0
 $('moreGlyphs').disabled=glyphPage+1>=pages
 $('glyphPage').textContent=(glyphPage+1)+' / '+pages
 $('bookInfo').textContent=book?new Set(all.map(g=>g.char)).size+' 个不同字符 · '+all.length+' 份写法 · 含 '+all.filter(g=>g.kind==='accepted').length+' 份已采纳生成字':'先新建字体库或导入 .wlu 文件。'
 const slice=ids.slice(glyphPage*perPage,(glyphPage+1)*perPage)
 const label=()=>{$('removeGlyphs').textContent='移除选中 ('+selected.size+')'}
 label()
 $('samplesGrid').replaceChildren(...slice.map(i=>renderThumb(all[i],selected.has(i),yes=>{
  if(yes)selected.add(i);else selected.delete(i)
  label()
 })))
 $('selectPage').onclick=()=>{for(const i of slice)if(all[i].kind==='sample')selected.add(i);drawGrid()}
 for(const k of ['appendBook','deleteBook','shareBook','suggest','removeGlyphs'])$(k).disabled=!book
}
function discard(){
 candidates=[];approved.clear()
 $('suggestions').replaceChildren()
 $('accept').disabled=true
}
function edit(id){
 editing=id||''
 $('editing').value=editing
 glyphPage=0;selected.clear();$('searchGlyph').value=''
 discard();drawGrid();tell('')
}
async function commit(book,id=crypto.randomUUID()){
 const clean=FontKit.cleanBook(book)
 if([...books].some(([k,b])=>k!==id&&b.name===clean.name))throw Error('已有同名字体库，请换一个名称')
 await storeBook('put',id,JSON.stringify(clean))
 books.set(id,clean)
 refreshLists(id,'');edit(id);dirty()
}
function current(){return books.get(editing)}
$('manage').onclick=guarded(async()=>{
 await booksReady
 edit($('bookA').value||books.keys().next().value)
 $('libraryDialog').showModal()
})
$('dismiss').onclick=()=>$('libraryDialog').close()
$('libraryDialog').onclose=discard
$('editing').onchange=()=>edit($('editing').value)
$('createBook').onclick=guarded(async()=>{
 await commit({format:'WriteLikeU',version:1,name:$('newName').value,glyphs:[]})
 $('newName').value='';tell('已建库。上传字样后，点击「加入当前采集图片」。')
})
$('appendBook').onclick=guarded(async()=>{
 const id=editing
 if(!$('cards').children.length)throw Error('请先关闭弹窗，添加采集图片，再回到这里加入。')
 tell('正在分格提取笔迹…')
 const samples=await FontKit.capture($('cards').children)
 if(id!==editing||!samples.length)throw Error('未添加样本，请检查所选库和图片')
 if(!confirm('向「'+current().name+'」加入 '+samples.length+' 个字格？重复写法全部保留。'))return
 await commit({...current(),glyphs:[...current().glyphs,...samples]},id)
 tell('已加入 '+samples.length+' 份字形，原图没有写入字体库。')
})
$('deleteBook').onclick=guarded(async()=>{
 if(!confirm('删除「'+current().name+'」及其中所有字形？'))return
 const id=editing
 await storeBook('delete',id)
 books.delete(id)
 refreshLists('','');edit(books.keys().next().value);dirty()
})
$('removeGlyphs').onclick=guarded(async()=>{
 if(!selected.size||!confirm('从库中删除选中的 '+selected.size+' 份写法？'))return
 await commit({...current(),glyphs:current().glyphs.filter((_,i)=>!selected.has(i))},editing)
})
$('priorGlyphs').onclick=()=>{glyphPage--;drawGrid()}
$('moreGlyphs').onclick=()=>{glyphPage++;drawGrid()}
$('searchGlyph').oninput=()=>{glyphPage=0;drawGrid()}
$('clearSelection').onclick=()=>{selected.clear();drawGrid()}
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
 tell('已采纳 '+add.length+' 份字形。其余候选已丢弃。')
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
 const book=FontKit.cleanBook(JSON.parse(await file.text()))
 const name=$('newName').value.trim()||book.name
 if(!confirm('导入「'+name+'」共 '+book.glyphs.length+' 份写法？如需改名，先填入新库名再导入。'))return
 await commit({...book,name})
 $('newName').value=''
 tell('已导入新库，未覆盖原有字体。')
})
if(desktop){
 $('paths').hidden=false
 const showPaths=async key=>{
  const {libraries,exports,config}=await desktop.paths(key)
  $('storageText').textContent='字体库目录\n'+libraries+'\n\n导出目录\n'+exports+'\n\n配置文件\n'+config
  if(key==='libraries'){await initBooks();dirty()}
 }
 $('paths').onclick=guarded(async()=>{await showPaths();$('storageDialog').showModal()})
 $('pickLibrary').onclick=guarded(()=>showPaths('libraries'))
 $('pickExport').onclick=guarded(()=>showPaths('exports'))
 $('closePaths').onclick=()=>$('storageDialog').close()
}
