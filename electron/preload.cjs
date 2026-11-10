const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('margin',{
  load:()=>ipcRenderer.invoke('load'),
  dispatch:c=>ipcRenderer.invoke('dispatch',c),
  importFiles:()=>ipcRenderer.invoke('import'),
  exportNote:p=>ipcRenderer.invoke('export',p),
  exportAll:()=>ipcRenderer.invoke('export-all'),
  backup:()=>ipcRenderer.invoke('backup'),
  backups:()=>ipcRenderer.invoke('backups'),
  showData:()=>ipcRenderer.invoke('show-data'),
  external:url=>ipcRenderer.invoke('external',url),
  window:action=>ipcRenderer.invoke('window',action),
  edit:action=>ipcRenderer.invoke('edit',action),
  platform:process.platform,
  onAction:callback=>{const handler=(_,action)=>callback(action);ipcRenderer.on('action',handler);return()=>ipcRenderer.removeListener('action',handler);},
  onClose:callback=>{const handler=()=>callback();ipcRenderer.on('closing',handler);return()=>ipcRenderer.removeListener('closing',handler);},
  finishClose:()=>ipcRenderer.send('finish-close')
});
