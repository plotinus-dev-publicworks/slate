const {app,BrowserWindow,Menu,ipcMain,dialog,shell,screen}=require('electron');
const path=require('node:path');
const fs=require('node:fs');
const {randomUUID}=require('node:crypto');
const {UpdateController}=require('../core/update-controller.cjs');
const {CloseCoordinator}=require('../core/close-coordinator.cjs');
const {showClipboardMenu}=require('./clipboard.cjs');
const closeCoordinator=new CloseCoordinator();
let win,store,model,attachments,shortcutAction,updates,allowClose=false,lastBackupSeq=-1,lastBackupError=null,updateCheckStarted=false;
app.setName('Slate');
// Preserve the existing library location and single-instance identity across the rename.
app.setPath('userData',process.env.MARGIN_DATA_DIR||path.join(app.getPath('appData'),'Margin'));
const lock=app.requestSingleInstanceLock();
if(!lock)app.quit();
else {
  app.on('second-instance',()=>{if(win){if(win.isMinimized())win.restore();win.show();win.focus();}});
  app.whenReady().then(start).catch(e=>{dialog.showErrorBox('Slate could not open your library',e.message+'\nYour library is at '+app.getPath('userData'));app.quit();});
}
function emit(action){if(process.env.MARGIN_TRACE)console.error('[margin-action]',action);win?.webContents.send('action',action);}
function menu(){
  const item=(label,action,accelerator)=>({label,accelerator,click:()=>emit(action)});
  const template=[
    ...(process.platform==='darwin'?[{label:'Slate',submenu:[item('About Slate','about'),{type:'separator'},{role:'services'},{role:'hide'},{role:'hideOthers'},{type:'separator'},{role:'quit'}]}]:[]),
    {label:'File',submenu:[item('New Note','new','CmdOrCtrl+N'),item('Daily Scratchpad','daily','CmdOrCtrl+Shift+D'),item('Import Text Files…','import','CmdOrCtrl+O'),{type:'separator'},item('Save Now','flush','CmdOrCtrl+S'),item('Export Note…','export','CmdOrCtrl+Shift+S'),item('Export All Notes…','exportAll'),item('Back Up Library','backup'),{type:'separator'},item('Close Tab','close','CmdOrCtrl+W'),{role:'quit'}]},
    {label:'Edit',submenu:[item('Undo','undo','CmdOrCtrl+Z'),item('Redo','redo','CmdOrCtrl+Shift+Z'),{type:'separator'},{role:'cut'},{role:'copy'},{role:'paste'},{role:'selectAll'},{type:'separator'},item('Find / Replace','find','CmdOrCtrl+F'),item('Search All Notes','search','CmdOrCtrl+Shift+F')]},
    {label:'View',submenu:[item('Toggle Sidebar','sidebar','CmdOrCtrl+\\'),item('Distraction-free Mode','focus','CmdOrCtrl+Shift+Enter'),item('Markdown Preview','preview','CmdOrCtrl+Shift+P'),item('Word Wrap','wrap'),item('Line Numbers','lines'),{type:'separator'},item('Larger Text','larger','CmdOrCtrl+='),item('Smaller Text','smaller','CmdOrCtrl+-'),item('Appearance…','settings','CmdOrCtrl+,'),{type:'separator'},{role:'togglefullscreen'}]},
    {label:'Note',submenu:[item('New Subnote','newSubnote'),item('Move Under Note…','reparent'),{type:'separator'},item('Rename…','rename'),item('Pin / Unpin','pin'),item('Move to Group…','move'),item('Insert Note Link…','link'),item('Version History','history'),{type:'separator'},item('Archive Note','archive'),item('Move to Trash','trash')]},
    {label:'Window',submenu:[{role:'minimize'},{role:'zoom'},...(process.platform==='darwin'?[{role:'front'}]:[])]},
    {label:'Help',submenu:[item('Welcome & Shortcuts','help'),item('Check for Updates…','updates'),item('About Slate','about'),item('Open Library Folder','showData')]}
  ];Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}
async function start(){
  ({shortcutAction}=await import('../core/shortcuts.mjs'));
  model=await import('../core/model.mjs');attachments=await import('../core/attachments.mjs');const {Store}=await import('../core/store.mjs');
  store=new Store(path.join(app.getPath('userData'),'library.sqlite'));
  if(!Object.keys(store.state.notes).length&&store.state.seq===0){
    store.dispatch({id:randomUUID(),at:new Date().toISOString(),type:'NEW',payload:{}});
  }
  createUpdates();registerIPC();menu();createWindow();
  try{backupNow();}catch{}
  const timer=setInterval(()=>{if(store.state.seq!==lastBackupSeq){try{backupNow();}catch{}}},5*60*1000);timer.unref();
}
function backupNow(){try{const result=store.backup();lastBackupSeq=store.state.seq;lastBackupError=null;emit({backupError:null});return result;}catch(e){lastBackupError=e.message;emit({backupError:e.message});throw e;}}
function requestClose(kind){
  const intent=closeCoordinator.request(kind);if(intent.fresh)win?.webContents.send('closing',{id:intent.id,kind:intent.kind});return intent;
}
function cancelClose(id,message){
  const intent=closeCoordinator.cancel(id);if(!intent)return;
  allowClose=false;updates?.preparationFailed(new Error(message));
  win?.webContents.send('close-cancelled',{id,message});
}
function createUpdates(){
  const fixture=!app.isPackaged&&process.env.MARGIN_TEST_UPDATER==='1';
  const unsupported=fixture?null:!app.isPackaged?'Install Slate using the Windows installer or Linux AppImage to enable in-app updates.':process.platform==='win32'&&!process.env.PORTABLE_EXECUTABLE_FILE&&fs.existsSync(path.join(path.dirname(process.execPath),'Uninstall Slate.exe'))?null:process.platform==='linux'&&process.env.APPIMAGE?null:'This package cannot install updates. Use the Windows installer or Linux AppImage from the downloads page.';
  updates=new UpdateController({version:app.getVersion(),unsupported,createUpdater:()=>{
    if(fixture)return require('../tests/update-fixture.cjs').createUpdater({app,dataPath:app.getPath('userData')});
    const {NsisUpdater,AppImageUpdater}=require('electron-updater');
    return process.platform==='win32'?new NsisUpdater():new AppImageUpdater();
  },prepareInstall:()=>requestClose('update'),installFailed:error=>{if(closeCoordinator.pending)cancelClose(closeCoordinator.pending.id,error.message);}});
  updates.on('change',snapshot=>win?.webContents.send('update-state',snapshot));
}
function createWindow(){
  const saved=store.state.window, displays=screen.getAllDisplays();
  const visible=Number.isFinite(saved.x)&&Number.isFinite(saved.y)&&displays.some(d=>saved.x<d.workArea.x+d.workArea.width-100&&saved.x+saved.width>d.workArea.x+100&&saved.y<d.workArea.y+d.workArea.height-80&&saved.y+saved.height>d.workArea.y+80);
  win=new BrowserWindow({width:saved.width,height:saved.height,...(visible?{x:saved.x,y:saved.y}:{}),minWidth:820,minHeight:540,frame:false,title:'Slate',backgroundColor:'#191b1c',show:false,icon:path.join(__dirname,'../build/icon.png'),webPreferences:{preload:path.join(__dirname,'preload.cjs'),contextIsolation:true,nodeIntegration:false,sandbox:true,spellcheck:true}});
  win.once('ready-to-show',()=>{if(saved.maximized)win.maximize();win.show();});
  if(process.env.MARGIN_DEV_URL)win.loadURL(process.env.MARGIN_DEV_URL);else win.loadFile(path.join(__dirname,'../dist/index.html'));
  win.webContents.setWindowOpenHandler(()=>({action:'deny'}));
  win.webContents.on('context-menu',(_event,context)=>{
    if(!closeCoordinator.pending)showClipboardMenu(win,context);
  });
  win.webContents.on('before-input-event',(event,input)=>{
    if(input.type!=='keyDown'||input.isComposing||input.alt||!(process.platform==='darwin'?input.meta:input.control))return;
    const action=shortcutAction(input.key,input.shift);
    if(process.env.MARGIN_TRACE)console.error('[margin-key]',input.key,input.shift,action);
    if(action){event.preventDefault();emit(action);}
  });
  win.webContents.on('will-navigate',(e,url)=>{if(url!==win.webContents.getURL())e.preventDefault();});
  win.webContents.on('did-start-loading',()=>{if(closeCoordinator.pending)cancelClose(closeCoordinator.pending.id,'The workspace reopened before closing completed.');});
  win.webContents.on('render-process-gone',()=>{
    if(closeCoordinator.pending)cancelClose(closeCoordinator.pending.id,'The editor stopped while preparing to close.');
    const result=dialog.showMessageBoxSync(win,{type:'error',buttons:['Reopen workspace','Quit'],message:'The editor stopped unexpectedly.',detail:'Your committed notes are safe. Reopen the workspace to recover them.'});
    if(result===0)win.reload();else{allowClose=true;app.quit();}
  });
  win.on('close',event=>{if(!allowClose){event.preventDefault();requestClose('quit');}});
}
function own(event){if(event.sender!==win?.webContents)throw new Error('Unknown window.');}
function registerIPC(){
  ipcMain.handle('load',e=>{own(e);if(!updateCheckStarted){updateCheckStarted=true;setImmediate(()=>updates.check());}return {state:store.state,dataPath:app.getPath('userData'),backupError:lastBackupError};});
  ipcMain.handle('updates',(e,action)=>{own(e);if(action==='get')return updates.snapshot();if(action==='check')return updates.check();if(action==='download')return updates.download();if(action==='install')return updates.requestInstall();throw new Error('Unknown update action.');});
  ipcMain.handle('dispatch',(e,c,images)=>{own(e);if(closeCoordinator.pending?.finished)throw new Error('The workspace is closing.');if(process.env.MARGIN_TRACE)console.error('[margin-command]',c.type,store.state.seq,JSON.stringify({bytes:Buffer.byteLength(JSON.stringify(c)),compact:c.type==='EDIT'&&Array.isArray(c.payload?.changes)}));return store.dispatch(c,images);});
  ipcMain.handle('read-image',(e,id)=>{own(e);return store.readImage(id);});
  ipcMain.handle('import',async e=>{own(e);const result=await dialog.showOpenDialog(win,{title:'Import notes',properties:['openFile','multiSelections'],filters:[{name:'Text & Markdown',extensions:['txt','md','markdown','text']},{name:'All Files',extensions:['*']}]});if(result.canceled)return [];return result.filePaths.map(file=>{const size=fs.statSync(file).size;if(size>10*1024*1024)throw new Error('Notes must be smaller than 10 MB.');return {text:fs.readFileSync(file,'utf8'),title:path.basename(file,path.extname(file))};});});
  ipcMain.handle('export',async(e,p)=>{own(e);const result=await dialog.showSaveDialog(win,{title:'Export note',defaultPath:safeName(p.title)+'.md',filters:[{name:'Markdown',extensions:['md']},{name:'Plain Text',extensions:['txt']}]});if(result.canceled)return null;writeNote(result.filePath,String(p.text));return result.filePath;});
  ipcMain.handle('export-all',async e=>{own(e);const snapshot=structuredClone(store.state);const result=await dialog.showOpenDialog(win,{title:'Choose a folder for your notes',properties:['openDirectory','createDirectory']});if(result.canceled)return null;const root=path.join(result.filePaths[0],`Slate export ${new Date().toISOString().replace(/[:.]/g,'-')}`);fs.mkdirSync(root,{recursive:true});for(const n of Object.values(snapshot.notes)){const status=model.effectiveStatus(snapshot,n.id);if(status==='trashed')continue;const groupId=model.effectiveGroupId(snapshot,n.id),group=groupId?snapshot.groups[groupId].name:'Ungrouped';const ancestors=model.notePath(snapshot,n.id).slice(0,-1).map(parent=>`${safeName(model.title(snapshot,parent.id))}-${safeName(parent.id)}`);const dir=path.join(root,status==='archived'?'Archive':'Notes',`${safeName(group)}${groupId?' '+safeName(groupId):''}`,...ancestors);fs.mkdirSync(dir,{recursive:true});writeNote(path.join(dir,`${safeName(model.title(snapshot,n.id))}-${safeName(n.id)}.md`),model.revision(snapshot,n.id).text);}return root;});
  ipcMain.handle('backup',e=>{own(e);return backupNow();});
  ipcMain.handle('backups',e=>{own(e);return store.backups();});
  ipcMain.handle('show-data',e=>{own(e);return shell.openPath(app.getPath('userData'));});
  ipcMain.handle('external',(e,url)=>{own(e);if(typeof url==='string'&&/^https?:\/\//i.test(url))return shell.openExternal(url);throw new Error('Only web links can open in the browser.');});
  ipcMain.handle('window',(e,action)=>{own(e);if(action==='minimize')win.minimize();else if(action==='maximize'){win.isMaximized()?win.unmaximize():win.maximize();}else if(action==='close')win.close();else if(action==='bounds')return {...win.getNormalBounds(),maximized:win.isMaximized()};});
  ipcMain.handle('copy-image-at',(event,point)=>{
    own(event);
    const {x,y}=point||{};
    const [width,height]=win.getContentSize();
    if(!Number.isInteger(x)||!Number.isInteger(y)||x<0||y<0||x>=width||y>=height)return;
    win.webContents.copyImageAt(x,y);
  });
  ipcMain.handle('edit',(e,action)=>{own(e);if(['cut','copy','paste','selectAll','undo','redo'].includes(action))win.webContents[action]();});
  ipcMain.on('cancel-close',(e,{id,message})=>{own(e);cancelClose(id,String(message||'Your latest changes could not be saved.'));});
  ipcMain.on('finish-close',(e,id)=>{
    own(e);const intent=closeCoordinator.finish(id);if(!intent)return;
    try{
      if(intent.kind==='update'){
        if(updates.snapshot().phase!=='preparing')throw new Error('The update is no longer ready to install.');
        backupNow();allowClose=true;updates.installPrepared();
      }else{allowClose=true;app.quit();}
    }catch(error){cancelClose(id,error.message);}
  });
}
function safeName(value){return String(value).replace(/[<>:"/\\|?*\u0000-\u001f]/g,'-').replace(/[. ]+$/,'').slice(0,100)||'Untitled';}
function writeNote(file,text){
  const dir=path.join(path.dirname(file),'slate-images');
  const names=new Map();
  const body=text.replace(attachments.imageReference,(original,alt,id)=>{
    if(!names.has(id)){
      const image=store.readImage(id);
      if(!image)return original;
      const name=`${id}.${attachments.imageTypes[image.mime]}`;
      fs.mkdirSync(dir,{recursive:true});
      atomicWrite(path.join(dir,name),image.bytes);
      names.set(id,name);
    }
    return `![${alt}](slate-images/${names.get(id)})`;
  });
  atomicWrite(file,body);
}
function atomicWrite(file,text){const temp=file+'.'+randomUUID()+'.tmp';let fd;try{fd=fs.openSync(temp,'wx');fs.writeFileSync(fd,text,'utf8');fs.fsyncSync(fd);fs.closeSync(fd);fd=undefined;fs.renameSync(temp,file);}catch(e){if(fd!==undefined)fs.closeSync(fd);try{fs.unlinkSync(temp);}catch{}throw e;}}
app.on('window-all-closed',()=>app.quit());
app.on('before-quit',event=>{if(win&&!win.isDestroyed()&&!allowClose){event.preventDefault();win.close();}});
app.on('will-quit',()=>store?.close());
