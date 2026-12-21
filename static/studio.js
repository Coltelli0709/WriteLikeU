const $=id=>document.getElementById(id), view=$('view'),ctx=view.getContext('2d')
let result, page=0, photo, paper, corners, queued=false, revision=0
function slider(group,key,title,min,max,val,step=1){
 const box=document.createElement('div')
 box.innerHTML='<div class="row">'+title+'<output>'+val+'</output></div><input type="range" aria-label="'+title+'" id="'+key+'" min="'+min+'" max="'+max+'" value="'+val+'" step="'+step+'">'
 $(group).append(box)
 $(key).oninput=()=>{box.querySelector('output').value=$(key).value; ['light','texture'].includes(group)?schedule():dirty()}
}
slider('layout','size','字号 · pt',10,32,17)
slider('layout','leading','行距倍数',1.2,3,1.9,.1)
slider('variation','jitter','大小、角度与高低变化 %',0,100,25)
for(const id of ['mode','vary','seed'])$(id).oninput=dirty
$('shuffle').onclick=()=>{$('seed').value=crypto.getRandomValues(new Uint32Array(1))[0];dirty();$('run').click()}
slider('texture','density','墨水浓度',10,100,92)
slider('texture','flow','出墨不均 %',0,100,27)
slider('texture','skips','微小断墨 %',0,100,18)
let inkVersion=0,cache
$('reroll').onclick=()=>{inkVersion++;schedule()}
slider('light','brightness','亮度',50,130,100)
slider('light','warm','冷暖',-50,50,9)
slider('light','shade','阴影强度',0,75,12)
slider('light','angle','光照方向 · °',0,360,42)
$('defaults').onclick=()=>{
 $('ink').value='#1d3152'
 inkVersion=0
 for(const el of document.querySelectorAll('#light input,#texture input')){el.value=el.defaultValue;el.oninput()}
}
$('ink').oninput=schedule
function status(msg,bad=false){$('status').textContent=msg;$('status').className=bad?'bad':''}
const exportsList=['pdf','font','zip','png']
function dirty(){
 revision++
 $('peek').disabled=true
 for(const key of exportsList) $(key).disabled=true
 status('内容已修改，请重新排版。')
}
$('body').oninput=dirty
async function readImage(src){
 const img=new Image(), local=typeof src!=='string'
 img.src=local?URL.createObjectURL(src):src
 try{await img.decode();return img}finally{if(local) URL.revokeObjectURL(img.src)}
}
$('samples').onchange=async e=>{
 const files=[...e.target.files];e.target.value=''
 await addCards(files.map(file=>({file})))
}
async function addCards(items){
 await readyGuides
 for(const {file,values,plan,index} of items){
  let img
  try{img=await readImage(file)}catch{tell('无法读取字样图片');continue}
  const card=document.createElement('div')
  card.className='sample';card.file=file
  card.innerHTML='<div class="row"><small>按格填写对应文字</small><button>移除</button></div><canvas></canvas><input name="chars" placeholder="例如 天地玄黄"><div class="row">'+
  [['cols','列',1,1,500],['rows','行',1,1,500],['threshold','阈值',155,1,255],['margin','裁边%',4,0,25]].map(([k,t,v,min,max])=>'<label>'+t+'<input type="number" name="'+k+'" min="'+min+'" max="'+max+'" value="'+v+'"></label>').join('')+'</div>'
  const pick=document.createElement('select')
  pick.add(new Option('自定义网格',''))
  const plans={...guideTexts}
  if(plan)plans[plan.type]=plan.text
  for(const [type,text] of Object.entries(plans)){
   for(let j=0;j<text.length;j+=100)pick.add(new Option(guideNames[type]+' '+(j/100+1)+' · '+text.slice(j,j+4),type+':'+j/100))
  }
  card.querySelector('small').replaceWith(pick)
  const fields=[...card.querySelectorAll('input')]
  function assignPage(){
   if(!pick.value){card.plan=null;return}
   const [type,num]=pick.value.split(':')
   card.plan={type,text:plans[type]}
   card.index=Number(num)
   fields[0].value=plans[type].slice(card.index*100,card.index*100+100)
   fields[1].value=fields[2].value=10
  }
  pick.onchange=()=>{assignPage();card.oninput()}
  if(plan){pick.value=plan.type+':'+index;assignPage()}
  if(values)fields.forEach((el,i)=>el.value=values[i])
  const wrap=document.createElement('details'),title=document.createElement('summary')
  title.textContent=file.name;wrap.open=!values
  const canvas=card.querySelector('canvas')
  wrap.append(title,canvas,...Array.from(card.children).slice(1))
  const hint=document.createElement('p')
  hint.textContent='点预览中的格子跳过漏写或错字，再点恢复。'
  wrap.append(hint)
  card.append(wrap)
  $('cards').append(card)
  card.querySelector('button').onclick=()=>{card.remove();dirty()}
  const cv=card.querySelector('canvas'), c=cv.getContext('2d')
  cv.width=640;cv.height=Math.min(2000,640*img.height/img.width)
  cv.style.maxHeight='none';cv.style.cursor='crosshair'
  const skipped=new Map()
  cv.onclick=e=>{
   const rect=cv.getBoundingClientRect()
   const col=Math.floor((e.clientX-rect.left)/rect.width*fields[1].value)
   const row=Math.floor((e.clientY-rect.top)/rect.height*fields[2].value)
   const n=row*fields[1].value+col,chars=Array.from(fields[0].value.replace(/\s/g,''))
   if(!chars[n])return
   if(chars[n]==='□'){
    const old=skipped.get(n)||card.plan?.text[card.index*100+n]
    if(!old)return
    chars[n]=old
   }else{skipped.set(n,chars[n]);chars[n]='□'}
   fields[0].value=chars.join('');card.oninput()
  }
  pick.addEventListener('change',()=>skipped.clear())
  card.oninput=()=>{
   dirty()
   title.textContent=file.name+' · '+fields[0].value.replace(/\s/g,'').length+' 格'
   const [chars,cols,rows,t,m]=[...card.querySelectorAll('input')].map(el=>el.value)
   c.fillStyle='white';c.fillRect(0,0,cv.width,cv.height);c.drawImage(img,0,0,cv.width,cv.height)
   const data=c.getImageData(0,0,cv.width,cv.height),d=data.data
   for(let i=0;i<d.length;i+=4)d[i]=d[i+1]=d[i+2]=(.299*d[i]+.587*d[i+1]+.114*d[i+2]<t)?30:255
   c.putImageData(data,0,0)
   if(cols*rows>500||cols<1||rows<1)return
   const w=cv.width/cols,h=cv.height/rows
   c.strokeStyle='#20a97d';c.lineWidth=2
   const labels=chars.replace(/\s/g,'')
   for(let j=0;j<cols*rows;j++){
    const x=j%cols*w,y=Math.floor(j/cols)*h
    if(labels[j]==='□'){c.fillStyle='#d2574977';c.fillRect(x,y,w,h)}
    c.strokeRect(x+w*m/100,y+h*m/100,w*(1-m/50),h*(1-m/50))
   }
  };card.oninput()
 }
}
function library(action,items){
 return new Promise((resolve,reject)=>{
  const open=indexedDB.open('WriteLikeU',1)
  open.onupgradeneeded=()=>open.result.createObjectStore('library')
  open.onerror=()=>reject(open.error)
  open.onsuccess=()=>{
   const db=open.result,tx=db.transaction('library','readwrite'),store=tx.objectStore('library')
   const req=action==='put'?store.put(items,'cards'):store[action]('cards')
   tx.oncomplete=()=>{db.close();resolve(req.result)}
   tx.onabort=()=>{db.close();reject(tx.error)}
  }
 })
}
$('save').onclick=async()=>{
 const items=[...$('cards').children].map(card=>({file:card.file,plan:card.plan,index:card.index,values:[...card.querySelectorAll('input')].map(el=>el.value)}))
 if(!items.length)return alert('请先添加字样')
 try{
  if(await library('get')&&!confirm('用当前字样替换已保存的原图草稿？'))return
  await library('put',items);alert('已保存 '+items.length+' 张字样')
 }catch{alert('保存失败，请检查浏览器本地存储空间')}
}
$('load').onclick=async()=>{
 try{
  const items=await library('get')
  if(!items)return alert('尚无已保存字样')
  if($('cards').children.length&&!confirm('将已保存的字样追加到当前列表？'))return
  await addCards(items)
 }catch{alert('无法读取原图草稿')}
}
$('forget').onclick=async e=>{
 e.preventDefault()
 if(confirm('删除保存的原图草稿？当前页面上的字样和具名字体库会保留。'))await library('delete')
}
$('run').onclick=async event=>{
 const showPreview=!!event&&$('work').hidden===false
 const id=revision,data=new FormData()
 for(const k of ['body','size','leading','mode','seed','jitter'])data.append(k,$(k).value)
 data.append('vary',$('vary').checked?'1':'0')
 if(!$('body').value.trim())return status('请输入正文',true)
 let plan
 try{plan=renderBooks(data)}catch(e){return status(e.message,true)}
 if(!plan)for(const card of $('cards').children){
  data.append('sample',card.file)
  for(const el of card.querySelectorAll('input')){
   if(!el.value.trim()||!el.checkValidity())return status('请填写字样文字并检查行列、阈值和裁边',true)
   data.append(el.name,el.value)
  }
 }
 $('shuffle').disabled=$('run').disabled=true;status('正在提取字样、生成字体并排版。批量补字请稍候…')
 try{
  let r
  if(mobile) r=await renderMobile(data,plan)
  else {
   const response=await fetch('/render',{method:'POST',body:data,headers:{'X-Studio':'1'}})
   if(response.status===413)throw Error('素材合计请控制在 96 MB 以内')
   if(!response.headers.get('Content-Type')?.includes('json'))throw Error('排版服务异常，请检查启动窗口')
   r=await response.json()
  }
  if(id!==revision)return
  if(r.error)throw Error(r.error)
  result=r
  await show(0)
  if(id!==revision)return
  summaryMix(plan)
  $('count').textContent='可用字 '+r.count+' · 临时补字 '+r.generated
  $('report').textContent='多种写法　'+(Object.entries(r.variants).map(([k,v])=>k+'×'+v).join('、')||'无')+'。正文补字　'+(r.estimated||'无')
  $('missing').textContent=r.missing||'正文中的字母、汉字和数字已覆盖'
  status('排版完成 · '+r.missing.length+' 个不同字符使用默认字体。\n'+r.warnings.join('\n'),!!r.warnings.length)
  for(const k of exportsList)$(k).disabled=k==='font'&&!r.font
  $('peek').disabled=false
  if(showPreview&&isPhone()&&!$('work').hidden&& !$('layoutDialog').open)go('preview')
 }catch(e){status(e.message,true)}finally{$('shuffle').disabled=$('run').disabled=false}
}
async function show(n){
 page=n
 $('prev').disabled=n===0;$('next').disabled=n===result.pages.length-1
 $('page').textContent=(n+1)+' / '+result.pages.length
 const img=await readImage(mobile?result.pages[n]:'data:image/png;base64,'+result.pages[n])
 if(page!==n)return
 const tmp=document.createElement('canvas');tmp.width=img.width;tmp.height=img.height
 const g=tmp.getContext('2d');g.drawImage(img,0,0)
 paper=g.getImageData(0,0,tmp.width,tmp.height)
 paper.seed=(Number($('seed').value)|0)^Math.imul(n+1,0x9e3779b1)
 schedule()
}
$('prev').onclick=()=>show(page-1);$('next').onclick=()=>show(page+1)
for(const k of exportsList)$(k).onclick=()=>{
 if(k==='png'&&queued)draw()
 const name=k==='font'?'Hand.ttf':'WriteLikeU'+(k==='png'?'-'+(page+1):'')+'.'+k
 if(k==='png')view.toBlob(blob=>downloadBlob(name,blob))
 else downloadBlob(name,mobile?result.pdf:new Blob([Uint8Array.from(atob(result[k]),v=>v.charCodeAt(0))]))
}
function fit(){
 const rect=$('frame').parentNode.getBoundingClientRect()
 $('frame').style.width=Math.min(rect.width,rect.height*view.width/view.height)+'px'
}
new ResizeObserver(fit).observe($('frame').parentNode)
function reset(){
 corners=photo?[[.18,.09],[.82,.09],[.82,.91],[.18,.91]]:[[0,0],[1,0],[1,1],[0,1]]
 document.querySelectorAll('.pin').forEach(p=>p.remove())
 if(photo)corners.forEach((pt,i)=>{
  const pin=document.createElement('div');pin.className='pin';$('frame').append(pin)
  function position(){pin.style.left=100*corners[i][0]+'%';pin.style.top=100*corners[i][1]+'%'}
  position()
  pin.onpointerdown=e=>pin.setPointerCapture(e.pointerId)
  pin.onpointermove=e=>{
   if(!pin.hasPointerCapture(e.pointerId))return
   const r=view.getBoundingClientRect(),clamp=x=>Math.min(1,Math.max(0,x)),next=corners.slice()
   next[i]=[clamp((e.clientX-r.left)/r.width),clamp((e.clientY-r.top)/r.height)]
   if(next.every(([x,y],j)=>{
    const [a,b]=next[(j+1)%4],[c,d]=next[(j+2)%4]
    return (a-x)*(d-y)-(b-y)*(c-x)>.001
   })){corners=next;position();schedule()}
  }
 })
 schedule()
}
$('reset').onclick=reset
$('desk').onchange=async e=>{
 try{photo=await readImage(e.target.files[0]);reset()}catch{status('无法读取背景照片',true)}
 e.target.value=''
}
$('clear').onclick=()=>{photo=null;reset()}
function schedule(){if(!queued){queued=true;requestAnimationFrame(draw)}}
// Invert the unit square to quadrilateral homography using its adjugate.
function inverse([[x,y],[a,b],[c,d],[e,f]]){
 const u=a-c,v=e-c,w=x-a+c-e,r=b-d,s=f-d,t=y-b+d-f
 const g=(w*s-v*t)/(u*s-v*r),h=(u*t-w*r)/(u*s-v*r)
 const A=a-x+g*a,B=e-x+h*e,D=b-y+g*b,E=f-y+h*f
 return [E-y*h,x*h-B,B*y-x*E,y*g-D,A-x*g,x*D-A*y,D*h-E*g,B*g-A*h,A*E-B*D]
}
function getMask(){
 const seed=paper.seed^Math.imul(inkVersion,0x85ebca6b)
 const flow=$('flow').value/100,skips=$('skips').value/100
 if(cache?.paper!==paper||cache.seed!==seed||cache.flow!==flow||cache.skips!==skips){
  const mask=inkMask(paper,seed,flow,skips)
  cache={paper,seed,flow,skips,mask}
 }
 return cache.mask
}
function showDetail(mask,color,density){
 const w=paper.width,first=Math.max(0,paper.data.findIndex((v,i)=>i%4===0&&v<210)/4)
 const top=Math.floor(first/w)
 let left=first%w
 for(let row=top;row<Math.min(top+34,paper.height);row++){
  for(let col=0;col<left;col++)if(paper.data[(row*w+col)*4]<210){left=col;break}
 }
 const x=Math.max(0,Math.min(w-180,left-6)),y=Math.max(0,Math.min(paper.height-52,top-9))
 const g=$('detail').getContext('2d'),pixels=g.createImageData(540,156)
 for(let j=0,p=0;j<156;j++)for(let i=0;i<540;i++){
  const ink=density*(1-mask[(y+Math.floor(j/3))*w+x+Math.floor(i/3)]/255)
  for(let c=0;c<3;c++)pixels.data[p++]=255*(1-ink*color[c])
  pixels.data[p++]=255
 }
 g.putImageData(pixels,0,0)
}
function draw(){
 queued=false
 if(!paper)return
 const src=photo||paper,scale=photo?Math.min(1,2200/Math.max(src.width,src.height)):1
 const W=view.width=Math.round(src.width*scale),H=view.height=Math.round(src.height*scale)
 fit()
 if(photo)ctx.drawImage(photo,0,0,W,H)
 else{ctx.fillStyle='#fffefa';ctx.fillRect(0,0,W,H)}
 const pixels=ctx.getImageData(0,0,W,H),buf=pixels.data
 const [a,b,c,d,e,f,g,h,i]=inverse(corners)
 const color=$('ink').value.match(/\w\w/g).map(x=>(255-parseInt(x,16))/255)
 const density=$('density').value/100,bright=$('brightness').value/100,warm=$('warm').value*.48,shade=$('shade').value/100
 const angle=$('angle').value*Math.PI/180,dx=Math.cos(angle),dy=Math.sin(angle)
 const pw=paper.width,ph=paper.height,mask=getMask()
 showDetail(mask,color,density)
 for(let row=0,k=0;row<H;row++)for(let col=0;col<W;col++,k+=4){
  const x=(col+.5)/W,y=(row+.5)/H,z=g*x+h*y+i
  const U=(a*x+b*y+c)/z*pw-.5,V=(d*x+e*y+f)/z*ph-.5
  let ink=0
  if(U>=0&&V>=0&&U<pw-1&&V<ph-1){
   const l=U|0,m=V|0,p=m*pw+l,q=p+pw,tx=U-l,ty=V-m
   ink=density*(1-((mask[p]*(1-tx)+mask[p+1]*tx)*(1-ty)+(mask[q]*(1-tx)+mask[q+1]*tx)*ty)/255)
  }
  const light=bright*(1-shade*(.5+.7*((x-.5)*dx+(y-.5)*dy)))
  buf[k]=(buf[k]+warm*.35)*light*(1-ink*color[0])
  buf[k+1]*=light*(1-ink*color[1])
  buf[k+2]=(buf[k+2]-warm)*light*(1-ink*color[2])
 }
 ctx.putImageData(pixels,0,0)
}
window.addEventListener('DOMContentLoaded',()=>{reset();$('run').onclick()})
