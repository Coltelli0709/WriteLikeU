const assert=require('node:assert/strict')
const inkMask=require('./static/ink.js')
const width=512,height=256,data=new Uint8ClampedArray(width*height*4).fill(255)
for(let y=10;y<height-5;y+=10) for(let x=3;x<width-3;x++){
 for(let j=0;j<4;j++)data[4*((y+j)*width+x)]=j===3?130:0
}
const paper={width,height,data},snapshot=data.slice()
const off=inkMask(paper,8,0,0),a=inkMask(paper,8,.27,.18),b=inkMask(paper,8,0,.18)
assert.deepEqual(a,inkMask(paper,8,.27,.18))
assert.notDeepEqual(a,inkMask(paper,9,.27,.18))
assert.deepEqual(snapshot,data)
let changed=0,holes=0,background=0
for(let k=0;k<a.length;k++){
 assert.equal(off[k],data[4*k])
 assert(a[k]>=off[k] && b[k]>=off[k])
 if(off[k]===255){
  const photo=(k*17)%256
  const composite=v=>Math.round(photo*(1-.85*(1-v/255)))
  assert.equal(composite(a[k]),photo)
  background++
 }else{
  if(a[k]>off[k])changed++
  if(b[k]>off[k])holes++
 }
}
assert(holes>0&&holes<changed/10)
console.log({background,changed,holes})
