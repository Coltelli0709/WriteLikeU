const assert=require('node:assert/strict')
const fs=require('node:fs'),os=require('node:os'),path=require('node:path')
const kit=require('./static/fontkit.js')
const storage=require('./electron/store.js')
const pixels=new Uint8Array(128*128)
pixels.fill(1,128,256)
const bits=kit.pack(pixels)
assert.deepEqual(kit.unpack(bits),pixels)
const a={format:'WriteLikeU',version:1,name:'工整',glyphs:[{char:'字',kind:'sample',bits}]}
const b={...a,name:'潦草',glyphs:[{char:'字',kind:'accepted',bits}, {char:'形',kind:'sample',bits}]}
assert.deepEqual(kit.cleanBook({...a,path:'PRIVATE',photo:'SECRET',glyphs:[{...a.glyphs[0],filename:'PRIVATE'}]}),a)
assert.throws(()=>kit.cleanBook({...a,version:2}))
assert.throws(()=>kit.cleanBook({...a,glyphs:[{...a.glyphs[0],bits:'broken'}]}))
assert.throws(()=>kit.ratio({curve:'constructor',start:0,end:1},0))
const text='字'.repeat(100)+'$x$形'
for(const curve of ['constant','linear','smooth','wave','step']){
 const opts={start:0,end:1,seed:23,curve,vary:true}
 const p=kit.plan([a,b],text,opts)
 const seq=p.sequence.get('字')
 assert.deepEqual(seq,kit.plan([a,b],text,opts).sequence.get('字'))
 assert.equal(p.fallback,1)
 assert.equal(p.used[0]+p.used[1],101)
 let desired=0,actual=0
 seq.forEach((index,i)=>{
  const weight=kit.ratio(opts,i/100)
  assert(weight>=0&&weight<=1)
  desired+=weight;actual+=index
  assert(Math.abs(desired-actual)<1.00001)
 })
}
const fixed=kit.plan([a,b],text,{start:.25,end:.25,curve:'constant',seed:1})
assert.deepEqual(fixed.used,[75,26])
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'wlu-test-'))
const config=path.join(temp,'config'),program=path.join(temp,'program')
const store=storage(config,temp,program)
fs.mkdirSync(program)
assert.throws(()=>store.set('exports',program))
const id=require('node:crypto').randomUUID()
store.set('libraries',temp)
store.books('put',id,JSON.stringify(a))
assert.deepEqual(storage(config,temp,program).books('list'),[[id,JSON.stringify(a)]])
assert.throws(()=>store.books('delete','../escape'))
store.books('delete',id)
assert.deepEqual(store.books('list'),[])
assert.throws(()=>store.output('payload.exe'))
fs.unlinkSync(path.join(config,'settings.json'))
fs.rmdirSync(path.join(temp,'WriteLikeU'))
fs.rmdirSync(config);fs.rmdirSync(program);fs.rmdirSync(temp)
console.log('WLU v1, preset curves, path isolation OK')
