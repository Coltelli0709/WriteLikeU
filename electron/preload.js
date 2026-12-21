const {contextBridge,ipcRenderer}=require('electron')
ipcRenderer.on('wlu:saved',(_,file)=>{
  window.dispatchEvent(new CustomEvent('wlu:saved',{detail:file}))
})
contextBridge.exposeInMainWorld('wluDesktop',{
  books:(op,id,json)=>ipcRenderer.invoke('wlu:books',op,id,json),
  paths:key=>ipcRenderer.invoke('wlu:paths',key)
})
