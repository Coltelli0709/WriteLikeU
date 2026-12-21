// The only fields allowed to cross devices are rebuilt in cleanBook.
const FontKit=(()=>{
 const N=128,MAX=10000
 function pack(mask){
  const bytes=new Uint8Array(N*N/8)
  for(let i=0;i<mask.length;i++)if(mask[i])bytes[i>>3]|=128>>(i%8)
  return btoa(String.fromCharCode(...bytes))
 }
 function unpack(bits){
  const bytes=atob(bits),out=new Uint8Array(N*N)
  for(let i=0;i<out.length;i++)out[i]=(bytes.charCodeAt(i>>3)>>(7-i%8))&1
  return out
 }
 function cleanBook(input){
  if(input?.format!=='WriteLikeU'||input.version!==1||!Array.isArray(input.glyphs)||input.glyphs.length>MAX)
   throw Error('字体库格式不兼容，或超过一万份字样')
  if(typeof input.name!=='string'||!input.name.trim()||input.name.length>48||/[\x00-\x1f\\/:*?"<>|]/.test(input.name))
   throw Error('请输入 1 至 48 字的库名，不含文件名特殊符号')
  const glyphs=input.glyphs.map(({char,kind,bits})=>{
   if(typeof char!=='string'||!/^[^\s\x00-\x1f\ud800-\udfff□]$/.test(char)||
     !['sample','accepted'].includes(kind)||typeof bits!=='string'||bits.length!==2732||
     !/^[a-zA-Z0-9+/]{2731}=$/.test(bits)||btoa(atob(bits))!==bits)throw Error('字形数据损坏')
   return {char,kind,bits}
  })
  return {format:'WriteLikeU',version:1,name:input.name.trim(),glyphs}
 }
 function canvas(w=N,h=N){
  const c=document.createElement('canvas');c.width=w;c.height=h;return c
 }
 function paint({bits},transparent=false){
  const c=canvas(),g=c.getContext('2d'),im=g.createImageData(N,N),mask=unpack(bits)
  for(let i=0;i<mask.length;i++){
   const k=i*4
   im.data[k]=im.data[k+1]=im.data[k+2]=mask[i]?0:255
   im.data[k+3]=transparent&&!mask[i]?0:255
  }
  g.putImageData(im,0,0);return c
 }
 function bitmap(g,cut){
  const d=g.getImageData(0,0,N,N).data,mask=new Uint8Array(N*N)
  let ink=0
  for(let j=0;j<mask.length;j++){
   const k=j*4
   if(.299*d[k]+.587*d[k+1]+.114*d[k+2]<cut){mask[j]=1;ink++}
  }
  if(ink<5||ink>N*N*.93)throw Error('字格为空或过暗，请调整阈值或点格子跳过')
  return mask
 }
 async function capture(cards){
  const glyphs=[],g=canvas().getContext('2d',{willReadFrequently:true})
  for(const [i,card] of Array.from(cards).entries()){
   const [text,cols,rows,t,m]=Array.from(card.querySelectorAll('input'),e=>e.value)
   const chars=Array.from(text.replace(/\s/g,''))
   if(!chars.length||cols*rows<chars.length||cols*rows>500||cols<1||rows<1||[...card.querySelectorAll('input')].some(e=>!e.value||!e.checkValidity()))throw Error('请先核对图片 '+(i+1)+' 的字样和行列')
   const img=await readImage(card.file),w=img.width/cols,h=img.height/rows
   for(const [j,char] of chars.entries()){
    if(char==='□')continue
    const x=j%cols,y=Math.floor(j/cols)
    g.fillStyle='white';g.fillRect(0,0,N,N)
    g.drawImage(img,(x+m/100)*w,(y+m/100)*h,w*(1-m/50),h*(1-m/50),0,0,N,N)
    try{glyphs.push({char,kind:'sample',bits:pack(bitmap(g,+t))})}
    catch(e){throw Error('图片 '+(i+1)+' 第 '+(y+1)+' 行 '+(x+1)+' 列「'+char+'」'+e.message)}
   }
  }
  return glyphs
 }

 // Each preset is bounded and evaluated only at normalized text positions.
 const curves=Object.freeze({
  constant:x=>0,linear:x=>x,smooth:x=>x*x*(3-2*x),wave:x=>(1-Math.cos(2*Math.PI*x))/2,
  step:x=>x<.5?0:1
 })
 function ratio({curve,start,end},x){
  if(!Object.hasOwn(curves,curve)||![x,start,end].every(n=>Number.isFinite(n)&&n>=0&&n<=1))throw Error('混排参数无效')
  return start+(end-start)*curves[curve](x)
 }
 function random(seed){
  let v=Number(seed)>>>0
  return ()=>{v=(Math.imul(v,1664525)+1013904223)>>>0;return v/4294967296}
 }
 function parts(body){return body.split(/(\$\$[\s\S]*?\$\$|\$[^$\n]*?\$)/)}
 function plan(books,body,options){
  const pools=new Map(),variants=new Map(),sequence=new Map(),used=[0,0]
  books.forEach(({glyphs},bank)=>glyphs.forEach(g=>{
   if(!variants.has(g.char))variants.set(g.char,[])
   const list=variants.get(g.char);list.push({g,bank})
  }))
  for(const [ch,list] of variants)pools.set(ch,[0,1].map(bank=>({
   all:list.flatMap((item,n)=>item.bank===bank?[n]:[]),bag:[],last:-1
  })))
  const chars=parts(body).filter((_,i)=>i%2===0).join('').split('').filter(c=>pools.has(c))
  const rng=random(options.seed),shuffle=random(options.seed^0xac12)
  let carry=rng(),pos=0,fallback=0
  for(const ch of chars){
   const group=pools.get(ch)
   const p=books.length===2?ratio(options,pos/Math.max(1,chars.length-1)):0
   pos++
   let bank=0
   if(!group[0].all.length||!group[1].all.length){
    bank=group[0].all.length?0:1
    if(books.length===2)fallback++
   }else{
    carry+=p
    if(carry>=1){bank=1;carry-=1}
   }
   used[bank]++
   const pool=group[bank]
   if(!pool.bag.length){
    pool.bag=pool.all.slice()
    if(options.vary){
     for(let i=pool.bag.length-1;i>0;i--){
      const k=Math.floor(shuffle()*(i+1));[pool.bag[i],pool.bag[k]]=[pool.bag[k],pool.bag[i]]
     }
     const n=pool.bag.length-1
     if(pool.bag[n]===pool.last)[pool.bag[0],pool.bag[n]]=[pool.bag[n],pool.bag[0]]
    }else pool.bag=[pool.all[0]]
   }
   pool.last=pool.bag.pop()
   if(!sequence.has(ch))sequence.set(ch,[])
   sequence.get(ch).push(pool.last)
  }
  return {variants,sequence,used,fallback}
 }
 function transfer(source,destination,selection,move){
  if(source===destination||!selection.size)throw Error('请选择写法和另一个目标库')
  const add=source.glyphs.filter((_,i)=>selection.has(i))
  if(add.length!==selection.size)throw Error('原字库已变化，请重新选择')
  const target=cleanBook({...destination,glyphs:destination.glyphs.concat(add)})
  const remaining=move?cleanBook({...source,glyphs:source.glyphs.filter((_,i)=>!selection.has(i))}):source
  return {target,remaining}
 }
 return {N,pack,unpack,cleanBook,canvas,paint,bitmap,capture,ratio,parts,plan,random,transfer}
})()
if(typeof module!=='undefined')module.exports=FontKit
