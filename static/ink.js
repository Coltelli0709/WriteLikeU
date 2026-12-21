// All distances are in the 144 dpi source page, before perspective projection.
function inkMask(paper, seed, flow, skips) {
 const {width:w,height:h,data}=paper
 const mask=new Uint8ClampedArray(w*h)
 for(let i=0;i<mask.length;i++)mask[i]=data[4*i]
 if(!flow&&!skips)return mask

 function noise(x,y,salt){
  let n=Math.imul(x,1597334677)^Math.imul(y,3812015801)^seed^salt
  n=Math.imul(n^(n>>>16),0x7feb352d)
  n=Math.imul(n^(n>>>15),0x846ca68b)
  return ((n^(n>>>16))>>>0)/4294967296
 }
 function field(x,y){
  const a=Math.floor(x),b=Math.floor(y),u=x-a,v=y-b
  return (noise(a,b,1)*(1-u)+noise(a+1,b,1)*u)*(1-v)
       + (noise(a,b+1,1)*(1-u)+noise(a+1,b+1,1)*u)*v
 }
 // Remove coverage, never paint white onto the photograph.
 for(let k=0;k<mask.length;k++){
  const coverage=255-data[k*4]
  if(!coverage)continue
  const x=k%w,y=Math.floor(k/w)
  const dry=field(x/13,y/10)
  if(flow){
   const loss=flow*(.58*dry*dry+.23*field(x/3,y/3)+.12*noise(x,y,2))
   mask[k]+=(255-mask[k])*loss
  }
  if(coverage<120||noise(x,y,3)>=skips*(.004+.038*dry*dry))continue
  // A soft, slightly elongated void spanning a few pixels of the stroke.
  const angle=noise(x,y,4)*Math.PI,cs=Math.cos(angle),sn=Math.sin(angle)
  const radius=1.1+noise(x,y,5)*1.3,depth=.66+.34*noise(x,y,6)
  for(let j=-2;j<=2;j++)for(let i=-2;i<=2;i++){
   if(x+i<0||x+i>=w||y+j<0||y+j>=h)continue
   const r2=((i*cs+j*sn)/radius)**2+((j*cs-i*sn)/.98)**2
   if(r2>=1)continue
   const p=k+j*w+i
   mask[p]+=(255-mask[p])*depth*(1-r2)
  }
 }
 return mask
}
if(typeof module!=='undefined')module.exports=inkMask
