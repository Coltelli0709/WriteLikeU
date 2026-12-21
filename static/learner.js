// Instance-based regression over paired reference and handwritten glyphs.
// Estimate inverse offsets on a sparse lattice, keeping the target's topology.
const Learner=(()=>{
 const {N,canvas,bitmap,pack,unpack}=FontKit
 const SIDE=5
 function reference(ch){
  const g=canvas().getContext('2d')
  g.fillStyle='white';g.fillRect(0,0,N,N);g.fillStyle='#000'
  g.font='118px KaiTi, STKaiti, "Noto Serif CJK SC", serif'
  const m=g.measureText(ch)
  g.fillText(ch,(N+m.actualBoundingBoxLeft-m.actualBoundingBoxRight)/2,(N+m.actualBoundingBoxAscent-m.actualBoundingBoxDescent)/2)
  return bitmap(g,160)
 }
 function describe(mask){
  const features=new Float64Array(36)
  const axes=[0,1].map(()=>Array.from({length:SIDE},()=>new Float64Array(N)))
  let ink=0,edges=0
  for(let k=0;k<mask.length;k++)if(mask[k]){
   const x=k%N,y=Math.floor(k/N)
   ink++
   edges+=(!x||!mask[k-1])+(!y||!mask[k-N])
   features[Math.floor(y*6/N)*6+Math.floor(x*6/N)]++
   for(let j=0;j<SIDE;j++){
    const center=32*j
    axes[0][j][x]+=.18+Math.max(0,1-Math.abs(y-center)/42)
    axes[1][j][y]+=.18+Math.max(0,1-Math.abs(x-center)/42)
   }
  }
  if(!ink)throw Error('参考字没有可用笔画')
  const quantiles=axes.map(bands=>bands.map(values=>{
   for(let j=1;j<N;j++)values[j]+=values[j-1]
   let i=0
   return [.03,.25,.50,.75,.97].map(q=>{while(i<N-1&&values[i]<values[N-1]*q)i++;return i})
  }))
  return {features:features.map(v=>Math.sqrt(v/ink)),quantiles,width:ink/Math.max(1,edges)}
 }
 function train(samples){
  if(!samples.length)throw Error('请先勾选参考字')
  const pairs=samples.map(({char,bits})=>{
   const ref=describe(reference(char)),user=describe(unpack(bits))
   const field=ref.quantiles.map((bands,a)=>bands.flatMap((row,j)=>row.map((v,i)=>
    Math.max(-11,Math.min(11,v-user.quantiles[a][j][i])))))
   return {features:ref.features,field,width:Math.max(-2,Math.min(2,user.width-ref.width))}
  })
  return char=>{
   const raw=reference(char),target=describe(raw)
   const neighbors=pairs.map(pair=>{
    const d=pair.features.reduce((sum,f,k)=>sum+(f-target.features[k])**2,0)
    return {pair,w:1/(.08+d)**2}
   }).sort((a,b)=>b.w-a.w).slice(0,8)
   const total=neighbors.reduce((s,n)=>s+n.w,0)
   const mean=f=>neighbors.reduce((s,n)=>s+f(n.pair)*n.w,0)/total
   const shifts=[0,1].map(a=>Array.from({length:25},(_,j)=>mean(p=>p.field[a][j])))
   const thickness=mean(p=>p.width)
   function offset(grid,u,v){
    const i=Math.floor(u/32),j=Math.floor(v/32),x=u/32-i,y=v/32-j,k=j*5+i
    return .83*((1-y)*((1-x)*grid[k]+x*grid[k+1])+y*((1-x)*grid[k+5]+x*grid[k+6]))
   }
   const mask=new Uint8Array(N*N)
   const get=(x,y)=>x<0||y<0||x>=N||y>=N?0:raw[y*N+x]
   for(let y=0;y<N;y++)for(let x=0;x<N;x++){
    const u=x+offset(shifts[0],x,y),v=y+offset(shifts[1],y,x)
    const i=Math.floor(u),j=Math.floor(v),a=u-i,b=v-j
    const coverage=(1-b)*((1-a)*get(i,j)+a*get(i+1,j))+b*((1-a)*get(i,j+1)+a*get(i+1,j+1))
    mask[y*N+x]=coverage>.5-thickness*.17?1:0
   }
   if(!mask.some(Boolean))throw Error('无法生成「'+char+'」')
   return {char,bits:pack(mask),kind:'accepted'}
  }
 }
 return {train}
})()
