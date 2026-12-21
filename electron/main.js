const { app, BrowserWindow, dialog, session, ipcMain } = require('electron')
const { spawn } = require('node:child_process')
const { createInterface } = require('node:readline')
const path = require('node:path')
const fs = require('node:fs')
const origin = 'http://127.0.0.1:18765'
const smoke = process.argv.includes('--smoke-test')
const configDir=smoke?fs.mkdtempSync(path.join(app.getPath('temp'),'wlu-check-')):
  path.join(app.getPath('appData'),'WriteLikeU','config')
const profile=path.join(configDir,'profile')
fs.mkdirSync(profile,{recursive:true})
app.setPath('userData',profile)
app.setPath('sessionData',profile)
let backend, win, quitting = false
function finish(code, message) {
  if (quitting) return
  quitting = true
  if (smoke) console.log(message)
  else if (code) dialog.showErrorBox('WriteLikeU', message)
  app.exit(code)
}
if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance', () => { win?.restore(); win?.focus() })
  app.on('before-quit', () => { quitting=true })
  app.on('quit', () => backend?.stdin.end())
  app.on('window-all-closed', () => app.quit())
  app.whenReady().then(() => {
    session.defaultSession.setPermissionRequestHandler((_,__,cb)=>cb(false))
    const store=require('./store')(configDir,app.getPath('downloads'),path.dirname(process.execPath))
    function trusted(e){
      if(!win||e.sender!==win.webContents||e.senderFrame.url.split('#')[0]!==origin+'/')throw Error('不允许的请求')
    }
    ipcMain.handle('wlu:books',(e,...args)=>{trusted(e);return store.books(...args)})
    ipcMain.handle('wlu:paths',async(e,key)=>{
      trusted(e)
      if(key){
        const result=await dialog.showOpenDialog(win,{properties:['openDirectory','createDirectory']})
        if(!result.canceled)store.set(key,result.filePaths[0])
      }
      return store.get()
    })
    session.defaultSession.on('will-download',(event,item,contents)=>{
      if(contents!==win?.webContents){event.preventDefault();return}
      try{item.setSavePath(store.output(item.getFilename()))}
      catch(e){event.preventDefault();dialog.showErrorBox('请检查导出目录',e.message);return}
      item.once('done',(_,state)=>{
        if(state==='completed')win?.webContents.send('wlu:saved',item.getSavePath())
        else if(state==='interrupted')dialog.showErrorBox('导出失败','请检查导出目录是否可写。')
      })
    })
    const timer=setTimeout(()=>finish(1,'本地服务启动超时，请检查 Python 环境。'),45000)
    let error=''
    backend=spawn(process.env.WRITELIKEU_PYTHON || 'python.exe',['-u','server.py'],{
      cwd:__dirname,windowsHide:true,env:{...process.env,PYTHONUTF8:'1',PYTHONDONTWRITEBYTECODE:'1'}
    })
    backend.stderr.on('data',data=>{error=(error+data.toString()).slice(-1600)})
    backend.once('error',e=>finish(1,'无法启动 Python。\n'+e.message))
    backend.once('exit',()=>finish(1,'本地服务已退出。\n'+error))
    createInterface({input:backend.stdout}).on('line',async line=>{
      if(line!=='READY'||win)return
      clearTimeout(timer)
      win=new BrowserWindow({width:1440,height:950,minWidth:980,minHeight:680,
        icon:path.join(__dirname,'static','icon.ico'),
        show:!smoke,autoHideMenuBar:true,webPreferences:{preload:path.join(__dirname,'preload.js'),sandbox:true,contextIsolation:true,nodeIntegration:false}})
      win.webContents.setWindowOpenHandler(()=>({action:'deny'}))
      win.webContents.on('will-navigate',(event,url)=>{if(new URL(url).origin!==origin)event.preventDefault()})
      try {
        await win.loadURL(origin+'/')
        if(smoke){
          const result=await win.webContents.executeJavaScript(
            "new Promise(resolve=>{let n=0;const t=setInterval(()=>{const s=document.getElementById('status').textContent;if(!document.getElementById('pdf').disabled||++n>240){clearInterval(t);resolve(s)}},250)})")
          finish(result.includes('排版完成')?0:1,result)
        }
      } catch(e){finish(1,e.message)}
    })
  }).catch(e=>finish(1,e.message))
}
