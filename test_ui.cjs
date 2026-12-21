// Run with an Electron runtime. Real settings and libraries aren't read.
const {app,BrowserWindow,ipcMain}=require('electron')
const path=require('node:path'),fs=require('node:fs')
const dir=fs.mkdtempSync(path.join(__dirname,'version','ui-test-'))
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
 const one={format:'WriteLikeU',version:1,name:'Test A',glyphs:['字','雨','风','天'].map(glyph)}
 await commit(one)
 const a=editing
 await $('manage').onclick()
 $('selectPage').click();$('targets').value='山水';$('suggest').click()
 check(candidates.length===2&&current().glyphs.length===4,'unaccepted persisted')
 $('suggestions').firstChild.click()
 await $('accept').onclick()
 check(current().glyphs.length===5&&current().glyphs[4].char==='山','adoption')
 const second={...one,name:'Test B',glyphs:one.glyphs.map(g=>({...g,bits:FontKit.pack(FontKit.unpack(g.bits).reverse())}))}
 await commit(second)
 const b=editing
 $('dismiss').click()
 await initBooks()
 check(books.size===2&&books.get(a).glyphs.length===5,'persistence')
 refreshLists(a,b)
 $('body').value='字'.repeat(10)+'山'
 await $('run').onclick()
 check($('mixStats').textContent.includes('第二字体 5 字')&&!$('pdf').disabled,'mixed output')
 return $('mixStats').textContent
}
setTimeout(()=>done(Error('timeout')),55000)
python.stderr.on('data',d=>fs.appendFileSync(log,d))
python.stdout.once('data',async()=>{
 try{
  await app.whenReady()
  ipcMain.handle('wlu:books',(_, ...args)=>store.books(...args))
  const win=new BrowserWindow({show:false,webPreferences:{preload:path.join(__dirname,'electron/preload.js'),sandbox:true,contextIsolation:true}})
  win.webContents.on('console-message',(_,level,msg)=>fs.appendFileSync(log,msg+'\n'))
  await win.loadURL('http://127.0.0.1:28766/')
  const message=await win.webContents.executeJavaScript('('+scenario.toString()+')()')
  fs.appendFileSync(log,message+'\n')
  done()
 }catch(error){done(error)}
})
