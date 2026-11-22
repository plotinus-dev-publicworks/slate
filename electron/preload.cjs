const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('margin',{
  load:()=>ipcRenderer.invoke('load'),
  dispatch:(c,attachments)=>ipcRenderer.invoke('dispatch',c,attachments),
  readImage:id=>ipcRenderer.invoke('read-image',id),
  importFiles:()=>ipcRenderer.invoke('import'),
  exportNote:p=>ipcRenderer.invoke('export',p),
  exportAll:()=>ipcRenderer.invoke('export-all'),
  backup:()=>ipcRenderer.invoke('backup'),
  backups:()=>ipcRenderer.invoke('backups'),
  showData:()=>ipcRenderer.invoke('show-data'),
  external:url=>ipcRenderer.invoke('external',url),
  window:action=>ipcRenderer.invoke('window',action),
  edit:action=>ipcRenderer.invoke('edit',action),
  copyImageAt:point=>ipcRenderer.invoke('copy-image-at',point),
  updates:action=>ipcRenderer.invoke('updates',action),
  onUpdate:callback=>{const handler=(_,snapshot)=>callback(snapshot);ipcRenderer.on('update-state',handler);return()=>ipcRenderer.removeListener('update-state',handler);},
  platform:process.platform,
  onAction:callback=>{const handler=(_,action)=>callback(action);ipcRenderer.on('action',handler);return()=>ipcRenderer.removeListener('action',handler);},
  onClose:callback=>{const handler=(_,intent)=>callback(intent);ipcRenderer.on('closing',handler);return()=>ipcRenderer.removeListener('closing',handler);},
  onCloseCancelled:callback=>{const handler=(_,intent)=>callback(intent);ipcRenderer.on('close-cancelled',handler);return()=>ipcRenderer.removeListener('close-cancelled',handler);},
  cancelClose:(id,message)=>ipcRenderer.send('cancel-close',{id,message}),
  finishClose:id=>ipcRenderer.send('finish-close',id)
});
