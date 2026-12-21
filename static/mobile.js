// Offline Android renderer. PDF images are JPEGs of the exact pre-lighting pages.
async function androidSave(name,blob){
 const bridge=window.WluAndroid
 if(!bridge.begin())throw Error('请先完成上一次保存')
 for(let i=0;i<blob.size;i+=98304){
  const b=new Uint8Array(await blob.slice(i,i+98304).arrayBuffer())
  let s=''
  for(let j=0;j<b.length;j+=8192)s+=String.fromCharCode(...b.subarray(j,j+8192))
  if(!bridge.add(btoa(s)))throw Error('文件超过 48 MB，请分批导出')
 }
 bridge.save(name)
}
function pagePDF(pages){
 const parts=[],offsets=[0]
 let offset=0
 function put(text){
  const bytes=typeof text==='string'?new TextEncoder().encode(text):text
  parts.push(bytes);offset+=bytes.byteLength
 }
 function obj(n,text){offsets[n]=offset;put(n+' 0 obj\n'+text)}
 put('%PDF-1.4\n')
 obj(1,'<< /Type /Catalog /Pages 2 0 R >>\nendobj\n')
 obj(2,'<< /Type /Pages /Count '+pages.length+' /Kids ['+pages.map((_,i)=>(3*i+3)+' 0 R').join(' ')+'] >>\nendobj\n')
 pages.forEach((page,i)=>{
  const k=i*3+3,bytes=Uint8Array.from(atob(page.split(',')[1]),c=>c.charCodeAt(0))
  obj(k,'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /XObject << /PageImage '+(k+1)+' 0 R >> >> /Contents '+(k+2)+' 0 R >>\nendobj\n')
  obj(k+1,'<< /Type /XObject /Subtype /Image /Width 1190 /Height 1684 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length '+bytes.length+' >>\nstream\n')
  put(bytes);put('\nendstream\nendobj\n')
  const op='q 595 0 0 842 0 0 cm /PageImage Do Q\n'
  obj(k+2,'<< /Length '+op.length+' >>\nstream\n'+op+'endstream\nendobj\n')
 })
 const xref=offset
 put('xref\n0 '+offsets.length+'\n0000000000 65535 f \n')
 for(const pos of offsets.slice(1))put(String(pos).padStart(10,'0')+' 00000 n \n')
 put('trailer\n<< /Size '+offsets.length+' /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF')
 return new Blob(parts,{type:'application/pdf'})
}
function mobileSheets(chars){
 const pages=[],c=FontKit.canvas(1190,1684),g=c.getContext('2d')
 for(let i=0;i<chars.length;i+=100){
  g.fillStyle='white';g.fillRect(0,0,c.width,c.height)
  g.fillStyle='black';g.font='32px serif';g.fillText('WriteLikeU    文章选段    '+(1+i/100)+' / '+Math.ceil(chars.length/100),95,130)
  g.font='25px serif';g.fillText('按行抄写，漏字留空。拍照后裁齐十行十列，保留全部网格。',95,210)
  const s=chars.slice(i,i+100)
  for(let j=0;j<100;j++){
   const x=95+100*(j%10),y=280+100*Math.floor(j/10)
   g.strokeStyle='#999';g.strokeRect(x,y,100,100);g.font='16px serif';g.fillStyle='#ccc'
   if(s[j])g.fillText(s[j],x+4,y+17)
  }
  g.fillStyle='black';g.font='28px serif'
  for(let j=0;j<10;j++)g.fillText(s.slice(10*j,10*j+10),95+500*Math.floor(j/5),1360+j%5*44)
  pages.push(c.toDataURL('image/jpeg',.94))
 }
 return pagePDF(pages)
}
let mathReady
async function mobileEquation(tex,display,size){
 if(!mathReady)mathReady=new Promise((resolve,reject)=>{
  window.MathJax={startup:{typeset:false},svg:{fontCache:'none'},tex:{packages:['base','ams','newcommand','noundefined']}}
  const s=document.createElement('script');s.src='/static/mathjax.js'
  s.onload=()=>resolve(window.MathJax.startup.promise)
  s.onerror=()=>reject(Error('无法加载本地公式组件'))
  document.head.append(s)
 })
 await mathReady
 const node=await MathJax.tex2svgPromise(tex,{display})
 if(node.querySelector('[data-mjx-error]'))throw Error('请检查公式 '+tex.slice(0,32))
 const svg=node.querySelector('svg')
 const box=svg.viewBox.baseVal
 const scale=Math.min(size/1000,980/box.width,1250/box.height)
 const w=Math.max(1,Math.ceil(box.width*scale)),h=Math.max(1,Math.ceil(box.height*scale))
 svg.setAttribute('width',w);svg.setAttribute('height',h)
 const image=await readImage('data:image/svg+xml;charset=utf-8,'+encodeURIComponent(new XMLSerializer().serializeToString(svg)))
 return {image,w,h}
}
async function renderMobile(data,plan){
 status('正在本机排版…')
 const text=data.get('body').trim()
 if(text.length>12000)throw Error('正文最多 12000 字')
 if(!plan)plan=FontKit.plan([{glyphs:await FontKit.capture($('cards').children)}],text,mixOptions())
 const pages=[],c=FontKit.canvas(1190,1684),g=c.getContext('2d')
 const size=2*Number(data.get('size')),lead=Number(data.get('leading'))*size
 const missing=new Set(),rng=FontKit.random(data.get('seed')),jitter=Number(data.get('jitter'))/100
 const thumbs=new Map(),parts=FontKit.parts(text)
 let line=[],width=0,y=0
 function fresh(){
  g.fillStyle='white';g.fillRect(0,0,c.width,c.height);g.fillStyle='black'
  g.font=size+'px serif';g.textBaseline='middle';y=130
 }
 function end(){
  if(pages.length>=12)throw Error('最多排版 12 页')
  pages.push(c.toDataURL('image/jpeg',.98))
 }
 function flush(center=false){
  if(!line.length)return
  const height=Math.max(lead,...line.map(t=>t.h+8))
  if(y+height>1554){end();fresh()}
  let x=center?(1190-width)/2:135
  for(const item of line){
   g.save()
   g.translate(x+item.w/2,y+height/2)
   if(item.pen){
    g.rotate((rng()-.5)*jitter*.14)
    g.translate(0,(rng()-.5)*jitter*.13*size)
    const scale=1+(rng()-.5)*.14*jitter
    g.scale(scale,scale)
   }
   if(item.image)g.drawImage(item.image,-item.w/2,-item.h/2,item.w,item.h)
   else g.fillText(item.ch,-item.w/2,0)
   g.restore();x+=item.w
  }
  y+=height;line=[];width=0
 }
 function add(item){
  if(width+item.w>920)flush()
  line.push(item);width+=item.w
 }
 fresh()
 for(const [i,part] of parts.entries()){
  if(i%2){
   const display=part.length>=4&&part.startsWith('$$'),n=display?2:1
   if(display)flush()
   add(await mobileEquation(part.slice(n,-n),display,size))
   if(display)flush(true)
   continue
  }
  if(part.includes('$'))throw Error('请检查公式两端的 $ 是否配对')
  for(const ch of part){
   if(ch==='\n'){flush();continue}
   const index=plan.sequence.get(ch)?.shift()
   if(index!==undefined){
    const glyph=plan.variants.get(ch)[index].g
    if(!thumbs.has(glyph)){
     if(thumbs.size>=192)thumbs.clear()
     thumbs.set(glyph,FontKit.paint(glyph,true))
    }
    add({image:thumbs.get(glyph),w:size,h:size,pen:true})
   }else{
    if(/[\u4e00-\u9fffa-zA-Z0-9]/.test(ch))missing.add(ch)
    add({ch,w:g.measureText(ch).width,h:size})
   }
  }
 }
 flush();end()
 return {pages,pdf:pagePDF(pages),count:plan.variants.size,generated:0,estimated:'',warnings:[],
  variants:Object.fromEntries([...plan.variants].filter(([,v])=>v.length>1).map(([k,v])=>[k,v.length])),missing:[...missing].join('')}
}
if(mobile){
 for(const id of ['zip','font','autoFill'])$(id).hidden=true
 $('run').textContent='生成预览'
 $('report').textContent='安卓版生成图片型 PDF，可将字体库带到桌面版继续排版。'
 document.querySelector('header small').textContent='安卓离线版'
}
