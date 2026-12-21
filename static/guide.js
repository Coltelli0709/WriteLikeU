const guideNames={common:'常用字',classic:'千字文',custom:'文章'}
const guideTexts={}
let activeSheet='',sheetIndex=0
const readyGuides=Promise.all(['common','classic'].map(async key=>{
 const r=await fetch('/static/'+key+'.txt')
 if(!r.ok)throw Error('底稿加载失败')
 guideTexts[key]=(await r.text()).replace(/\s/g,'')
})).catch(()=>{$('guideMsg').textContent='底稿加载失败，请刷新页面。'})
function refreshPlan(){
 const type=$('source').value
 $('customBlock').hidden=type!=='custom'
 $('guideMsg').textContent=''
 activeSheet=type==='custom'?$('passage').value.replace(/[^\u4e00-\u9fff]/g,''):guideTexts[type]||''
 const size=activeSheet.length,valid=size>0&&size<=3000
 $('guideStats').textContent=valid?size+' 格 · '+new Set(activeSheet).size+' 个不同汉字 · 重复字按原顺序保留':size?'超过 3,000 格，请分段采集。':'请输入要抄写的汉字。'
 $('sheetPage').replaceChildren()
 if(valid)for(let j=0;j<size;j+=100)$('sheetPage').add(new Option('第 '+(j/100+1)+' 页 · '+activeSheet.slice(j,j+4),j/100))
 $('sheetPage').disabled=$('downloadGuide').disabled=$('guidedFiles').disabled=!valid
 showSheet(0)
}
function showSheet(index){
 sheetIndex=index
 const pages=$('sheetPage').length
 $('sheetPage').selectedIndex=index
 $('backSheet').disabled=!index
 $('nextSheet').disabled=index+1>=pages
 $('fromPage').textContent=pages?'＋ 从第 '+(index+1)+' 页开始上传':'请先选择底稿'
 const grid=$('guideGrid')
 grid.replaceChildren()
 if(!pages)return
 for(const ch of activeSheet.slice(index*100,index*100+100).padEnd(100,'　')){
  const cell=document.createElement('span');cell.textContent=ch;grid.append(cell)
 }
}
$('openGuide').onclick=async()=>{await readyGuides;refreshPlan();$('guide').showModal()}
$('closeGuide').onclick=()=>$('guide').close()
$('source').onchange=$('passage').oninput=refreshPlan
$('useBody').onclick=()=>{$('passage').value=$('body').value;refreshPlan()}
$('sheetPage').onchange=()=>showSheet($('sheetPage').selectedIndex)
$('backSheet').onclick=()=>showSheet(sheetIndex-1)
$('nextSheet').onclick=()=>showSheet(sheetIndex+1)
$('downloadGuide').onclick=async()=>{
 const type=$('source').value
 const a=document.createElement('a')
 a.download=guideNames[type]+'采集表.pdf'
 if(mobile){
  try{
   const pdf=type==='custom'?mobileSheets(activeSheet):await (await fetch('/static/'+(type==='common'?'sheets':'classic')+'.pdf')).blob()
   await androidSave(a.download,pdf)
  }catch(e){$('guideMsg').textContent=e.message}
  return
 }
 if(type==='custom'){
  try{
   const response=await fetch('/sheets',{method:'POST',headers:{'X-Studio':'1'},body:new URLSearchParams({chars:activeSheet})})
   if(!response.ok)throw Error()
   a.href=URL.createObjectURL(await response.blob())
   setTimeout(()=>URL.revokeObjectURL(a.href),60000)
  }catch{$('guideMsg').textContent='生成失败，请检查本地服务和选段长度。';return}
 }else a.href='/static/'+(type==='common'?'sheets':'classic')+'.pdf'
 a.click()
}
$('guidedFiles').onchange=async e=>{
 const files=Array.from(e.target.files).sort((a,b)=>a.name.localeCompare(b.name,'zh',{numeric:true}))
 e.target.value=''
 if(!files.length)return
 if(sheetIndex+files.length>$('sheetPage').length){
  $('guideMsg').textContent='照片数量超过剩余页数，请调整起始页或分批上传。';return
 }
 const plan={type:$('source').value,text:activeSheet}
 const items=files.map((file,i)=>({file,plan,index:sheetIndex+i}))
 $('guide').close()
 await addCards(items)
}
