// Opt-in end-to-end check against the real public feed. Uses a disposable library.
const {_electron:electron}=require('@playwright/test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {createHash}=require('node:crypto');
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function cleanup(application){if(!application)return;await Promise.race([application.close().catch(()=>{}),pause(8000).then(()=>application.process().kill('SIGTERM'))]);}
const root=path.join(__dirname,'..');
const older=process.env.SLATE_OLD_APPIMAGE;
if(!older)throw new Error('Set SLATE_OLD_APPIMAGE to an older updater-enabled AppImage.');
const expected=JSON.parse(fs.readFileSync(process.env.SLATE_EXPECTED_MANIFEST||path.join(root,'test-results','expected-public-update.json')));
const asset=expected.assets.find(asset=>asset.name.endsWith('.AppImage'));
fs.mkdirSync(path.join(root,'.test-data'),{recursive:true});
const data=fs.mkdtempSync(path.join(root,'.test-data','real-update-')),library=path.join(data,'library');
const installed=path.join(data,path.basename(older));fs.copyFileSync(older,installed);fs.chmodSync(installed,0o755);
let app,page;
(async()=>{
  try{
    const proxy=process.env.HTTPS_PROXY||process.env.https_proxy;
    app=await electron.launch({executablePath:installed,args:['--no-sandbox',...(proxy?[`--proxy-server=${proxy}`]:[])],env:{...process.env,APPIMAGE_EXTRACT_AND_RUN:'1',MARGIN_DATA_DIR:library},timeout:60000});
    page=await app.firstWindow();page.setDefaultTimeout(30000);const errors=[];page.on('pageerror',error=>errors.push(error.message));
    await page.getByTestId('note-editor').waitFor();
    console.log('Launched installed version:',(await page.evaluate(()=>window.margin.updates('get'))).currentVersion);
    let lastPhase;await page.exposeFunction('reportUpdate',snapshot=>{if(snapshot.phase!==lastPhase){console.log('Update phase:',snapshot.phase,snapshot.error?.message||'');lastPhase=snapshot.phase;}});
    await page.evaluate(()=>window.margin.onUpdate(window.reportUpdate));
    await page.getByRole('button',{name:'New note',exact:true}).click();
    const editor=page.getByTestId('note-editor');const text='An idea across versions\n\nThe last thought before updating. ✓';await editor.fill(text);
    await page.getByTestId('save-status').filter({hasText:'Saved locally'}).waitFor();
    const before=(await page.evaluate(()=>window.margin.load())).state;
    await page.getByRole('navigation',{name:'Application menu'}).getByRole('button',{name:'Help',exact:true}).click();await page.getByRole('menuitem',{name:'Check for updates…',exact:true}).click();
    await page.getByRole('button',{name:'Download update',exact:true}).waitFor();await page.getByRole('button',{name:'Download update',exact:true}).click();
    await page.getByRole('button',{name:'Restart to install',exact:true}).waitFor({timeout:300000});
    await page.screenshot({path:path.join(root,'test-results','slate-real-update-ready.png')});
    const closed=page.waitForEvent('close',{timeout:60000});await page.getByRole('button',{name:'Restart to install',exact:true}).click();await closed;console.log('Installer handoff closed the old window.');await cleanup(app);app=null;
    const destination=path.join(data,asset.name);assert.equal(fs.existsSync(destination),true);assert.equal(fs.existsSync(installed),false);
    const digest=createHash('sha256').update(fs.readFileSync(destination)).digest('hex');assert.equal(`sha256:${digest}`,asset.digest);
    const {Store}=await import('../core/store.mjs'),{revision}=await import('../core/model.mjs');const store=new Store(path.join(library,'library.sqlite'));
    assert.equal(revision(store.state,before.workspace.active).text,text);assert.deepEqual(store.state.workspace.tabs,before.workspace.tabs);assert.deepEqual(store.state.prefs,before.prefs);
    const backups=fs.readdirSync(path.join(library,'backups')).filter(name=>name.endsWith('.sqlite'));
    assert.ok(backups.some(name=>{const backup=new Store(path.join(library,'backups',name));const match=revision(backup.state,before.workspace.active)?.text===text;backup.close();return match;}));store.close();assert.deepEqual(errors,[]);
    console.log('PASS real public-feed download, SHA-512 verification, installation and preservation of text, tabs, preferences and backup');
    console.log('DATA='+data);console.log('INSTALLED='+destination);
  }catch(error){console.error(error);process.exitCode=1;if(page&&!page.isClosed()){console.error('Updater state:',await page.evaluate(()=>window.margin.updates('get')).catch(()=>null));await page.screenshot({path:path.join(root,'test-results','real-update-failure.png')}).catch(()=>{});}await cleanup(app);}
})();
