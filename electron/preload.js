const {contextBridge,ipcRenderer}=require('electron')
ipcRenderer.on('wlu:saved',(_,file)=>{
  const el=document.getElementById(document.getElementById('libraryDialog')?.open?'libraryMessage':'status')
  if(el)el.textContent='已保存到 '+file
})
contextBridge.exposeInMainWorld('wluDesktop',{
  books:(op,id,json)=>ipcRenderer.invoke('wlu:books',op,id,json),
  paths:key=>ipcRenderer.invoke('wlu:paths',key)
})
