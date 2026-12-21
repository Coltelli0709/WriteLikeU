// Run with an Electron runtime. Real settings and libraries aren't read.
const {app,BrowserWindow,ipcMain}=require('electron')
const path=require('node:path'),fs=require('node:fs')
fs.mkdirSync(path.join(__dirname,'config'),{recursive:true})
const dir=fs.mkdtempSync(path.join(__dirname,'config','ui-test-'))
app.setPath('userData',dir)
app.setPath('sessionData',dir)
const store=require('./electron/store')(dir,dir,path.join(dir,'program'))
const python=require('node:child_process').spawn('python.exe',['-u','-c',
 'import app; app.PORT=28766; from werkzeug.serving import make_server; s=make_server("127.0.0.1",app.PORT,app.app); print("READY"); s.serve_forever()'],{cwd:__dirname,windowsHide:true})
const log=path.join(dir,'result.txt')
function done(error){
 fs.appendFileSync(log,error?String(error.stack||error):'PASS')
 python.kill();app.exit(error?1:0)
}
async function scenario(){
 const check=(ok,msg)=>{if(!ok)throw Error(msg+': '+$('libraryMessage').textContent+' '+$('status').textContent)}
 await booksReady
 while($('run').disabled)await new Promise(r=>setTimeout(r,50))
 check(!!desktop&&!!result,'initial load')
 const glyph=ch=>({char:ch,kind:'sample',bits:FontKit.pack(LearnerTest(ch))})
 function LearnerTest(ch){
  const g=FontKit.canvas().getContext('2d')
  g.fillStyle='white';g.fillRect(0,0,128,128)
  g.fillStyle='black';g.font='100px KaiTi';g.fillText(ch,12,101)
  return FontKit.bitmap(g,155)
 }
 const one={format:'WriteLikeU',version:1,name:'Test A',glyphs:['字','本','木','天'].map(glyph)}
 one.glyphs[1].char='木'
 $('manage').click()
 await $('importFile').onchange({target:{files:[new File([JSON.stringify(one)],'test.wlu')]}})
 await $('createBook').onclick()
 const a=editing
 $('manage').click()
 check(!$('library').hidden&&$('work').hidden&&$('capture').hidden,'library navigation')
 $('shelves').firstChild.click()
 check(!$('detailPage').hidden&&$('selection').hidden,'book grid')
 $('selectPage').click();$('toGenerate').click();$('targets').value='山水';await $('suggest').onclick()
 check(candidates.length===2&&current().glyphs.length===4,'unaccepted persisted')
 $('suggestions').firstChild.click()
 await $('accept').onclick()
 check(current().glyphs.length===5&&current().glyphs[4].char==='山','adoption')
 const second={...one,name:'Test B',glyphs:one.glyphs.map(g=>({...g,bits:FontKit.pack(FontKit.unpack(g.bits).reverse())}))}
 await commit(second)
 const b=editing
 go('library')
 $('shelves').firstChild.click()
 $('bookMenu').click();$('renameBook').click()
 $('newName').value='工整';await $('createBook').onclick()
 check(current().name==='工整','rename')
 const original=current().glyphs[1].bits
 $('samplesGrid').children[1].click();$('remap').click()
 $('mapChar').value='本';await $('confirmMap').onclick()
 check(current().glyphs[1].char==='本'&&current().glyphs[1].bits===original&&current().glyphs[2].char==='木','remap')
 $('samplesGrid').children[1].click();$('copyGlyphs').click()
 $('destination').value=b;await $('confirmTransfer').onclick()
 check(books.get(b).glyphs[4].char==='本'&&current().glyphs.length===5,'copy')
 $('samplesGrid').children[2].click();$('moveGlyphs').click()
 $('destination').value=b;await $('confirmTransfer').onclick()
 check(books.get(b).glyphs.length===6&&current().glyphs.length===4,'move')
 edit(b)
 $('samplesGrid').children[5].click()
 const confirmOriginal=window.confirm
 window.confirm=()=>false
 await $('removeGlyphs').onclick()
 check(current().glyphs.length===6,'cancel delete')
 window.confirm=()=>true
 await $('removeGlyphs').onclick()
 window.confirm=confirmOriginal
 check(current().glyphs.length===5&&current().glyphs[2].char==='木','delete only selection')
 edit(a)
 $('useBook').click()
 check(!$('work').hidden&&$('bookA').value===a,'choose book')
 await initBooks()
 check(books.size===2&&books.get(a).glyphs.length===4&&books.get(a).name==='工整'&&books.get(b).glyphs.length===5,'persistence')
 refreshLists(a,b)
 $('body').value='字'.repeat(10)+'山'
 await $('run').onclick()
 check($('mixStats').textContent.includes('第二字体 5 字')&&!$('pdf').disabled,'mixed output')
 await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
 return $('mixStats').textContent
}
setTimeout(()=>done(Error('timeout')),55000)
python.stderr.on('data',d=>fs.appendFileSync(log,d))
python.stdout.once('data',async()=>{
 try{
  await app.whenReady()
  ipcMain.handle('wlu:books',(_, ...args)=>store.books(...args))
  const win=new BrowserWindow({show:false,width:1360,height:900,webPreferences:{preload:path.join(__dirname,'electron/preload.js'),sandbox:true,contextIsolation:true}})
  win.webContents.on('console-message',(_,level,msg)=>fs.appendFileSync(log,msg+'\n'))
  await win.loadURL('http://127.0.0.1:28766/')
  const message=await win.webContents.executeJavaScript('('+scenario.toString()+')()')
  fs.writeFileSync(path.join(dir,'studio.png'),(await win.webContents.capturePage()).toPNG())
  fs.appendFileSync(log,message+'\n')
  done()
 }catch(error){done(error)}
})
