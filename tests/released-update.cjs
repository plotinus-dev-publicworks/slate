// Opt-in end-to-end check against the real public feed. Uses a disposable library.
const {chromium}=require('@playwright/test');
const {spawn}=require('node:child_process');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {createHash}=require('node:crypto');
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function cleanup(){if(browser)await Promise.race([browser.close().catch(()=>{}),pause(2000)]);if(applicationProcess&&applicationProcess.exitCode===null)applicationProcess.kill('SIGTERM');}
const root=path.join(__dirname,'..');
const older=process.env.SLATE_OLD_APPIMAGE;
if(!older)throw new Error('Set SLATE_OLD_APPIMAGE to an older updater-enabled AppImage.');
const expected=JSON.parse(fs.readFileSync(process.env.SLATE_EXPECTED_MANIFEST||path.join(root,'test-results','expected-public-update.json')));
const asset=expected.assets.find(asset=>asset.name.endsWith('.AppImage'));
fs.mkdirSync(path.join(root,'.test-data'),{recursive:true});
const data=fs.mkdtempSync(path.join(root,'.test-data','real-update-')),library=path.join(data,'library');
const installed=path.join(data,path.basename(older));fs.copyFileSync(older,installed);fs.chmodSync(installed,0o755);
let applicationProcess,browser,page;
const deadline=setTimeout(()=>{console.error('Real update verification exceeded its deadline.');process.exit(1);},180000);
(async()=>{
  try{
    const proxy=process.env.HTTPS_PROXY||process.env.https_proxy;
    // Attach only to the renderer. A main-process Node inspector can hold an
    // otherwise successful packaged-app quit open while waiting to disconnect.
    let output='';
    const endpoint=await new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(new Error('No renderer debugging endpoint: '+output.slice(-2000))),60000);
      applicationProcess=spawn(installed,['--no-sandbox','--remote-debugging-port=0',...(proxy?[`--proxy-server=${proxy}`]:[])],{env:{...process.env,APPIMAGE_EXTRACT_AND_RUN:'1',MARGIN_DATA_DIR:library},stdio:['ignore','pipe','pipe']});
      applicationProcess.on('error',error=>{clearTimeout(timer);reject(error);});
      applicationProcess.on('exit',code=>{clearTimeout(timer);reject(new Error(`App exited before its renderer was ready (${code}): ${output.slice(-2000)}`));});
      applicationProcess.stdout.on('data',chunk=>{output=(output+chunk).slice(-10000);});
      applicationProcess.stderr.on('data',chunk=>{output=(output+chunk).slice(-10000);const match=output.match(/DevTools listening on (ws:\/\/[^\s]+)/);if(match){clearTimeout(timer);resolve(match[1]);}});
    });
    browser=await chromium.connectOverCDP(endpoint);const context=browser.contexts()[0];page=context.pages()[0]||await context.waitForEvent('page');page.setDefaultTimeout(30000);const errors=[];page.on('pageerror',error=>errors.push(error.message));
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
    const closed=page.waitForEvent('close',{timeout:60000});await page.getByRole('button',{name:'Restart to install',exact:true}).click();await closed;console.log('Installer handoff closed the old window.');await cleanup();browser=null;applicationProcess=null;
    const destination=path.join(data,asset.name);assert.equal(fs.existsSync(destination),true);assert.equal(fs.existsSync(installed),false);
    const digest=createHash('sha256').update(fs.readFileSync(destination)).digest('hex');assert.equal(`sha256:${digest}`,asset.digest);
    const {Store}=await import('../core/store.mjs'),{revision}=await import('../core/model.mjs');const store=new Store(path.join(library,'library.sqlite'));
    assert.equal(revision(store.state,before.workspace.active).text,text);assert.deepEqual(store.state.workspace.tabs,before.workspace.tabs);assert.deepEqual(store.state.prefs,before.prefs);
    const backups=fs.readdirSync(path.join(library,'backups')).filter(name=>name.endsWith('.sqlite'));
    assert.ok(backups.some(name=>{const backup=new Store(path.join(library,'backups',name));const match=revision(backup.state,before.workspace.active)?.text===text;backup.close();return match;}));store.close();assert.deepEqual(errors,[]);
    console.log('PASS real public-feed download, SHA-512 verification, installation and preservation of text, tabs, preferences and backup');
    console.log('DATA='+data);console.log('INSTALLED='+destination);clearTimeout(deadline);process.exit(0);
  }catch(error){console.error(error);process.exitCode=1;if(page&&!page.isClosed()){console.error('Updater state:',await Promise.race([page.evaluate(()=>window.margin.updates('get')).catch(()=>null),pause(1000).then(()=>null)]));await page.screenshot({path:path.join(root,'test-results','real-update-failure.png'),timeout:2000}).catch(()=>{});}await cleanup();clearTimeout(deadline);process.exit(1);}
})();
