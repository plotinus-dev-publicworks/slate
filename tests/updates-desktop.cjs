const {_electron:electron}=require('@playwright/test');
const assert=require('node:assert/strict');
const {mkdirSync,mkdtempSync,existsSync,renameSync,writeFileSync,unlinkSync,readdirSync}=require('node:fs');
const {join}=require('node:path');
const {DatabaseSync}=require('node:sqlite');
const root=join(__dirname,'..');mkdirSync(join(root,'.test-data'),{recursive:true});mkdirSync(join(root,'test-results'),{recursive:true});
const data=mkdtempSync(join(root,'.test-data','updates-'));
let app,page,lock;
(async()=>{
  try{
    app=await electron.launch({args:['--no-sandbox',root],env:{...process.env,MARGIN_DATA_DIR:data,MARGIN_TEST_UPDATER:'1'},timeout:30000});
    page=await app.firstWindow();page.setDefaultTimeout(15000);
    const errors=[];page.on('pageerror',error=>errors.push(error.message));
    await page.getByTestId('note-editor').waitFor();
    const editor=page.getByTestId('note-editor');await editor.fill('A note that will survive an update.');
    const saved=()=>page.getByTestId('save-status').filter({hasText:'Saved locally'}).waitFor();await saved();
    async function updates(){await page.getByRole('navigation',{name:'Application menu'}).getByRole('button',{name:'Help',exact:true}).click();await page.getByRole('menuitem',{name:'Check for updates…',exact:true}).click();}
    await updates();await page.getByRole('dialog').getByRole('button',{name:'Download update',exact:true}).click();await page.getByRole('dialog').getByRole('button',{name:'Restart to update',exact:true}).waitFor();
    await page.screenshot({path:join(root,'test-results','slate-update-ready.png')});
    await page.getByRole('button',{name:'Close dialog',exact:true}).click();
    lock=new DatabaseSync(join(data,'library.sqlite'));lock.exec('BEGIN IMMEDIATE');
    await editor.press('Control+End');await page.keyboard.insertText('\nThe final unsaved thought.');await page.getByTestId('save-status').filter({hasText:'Not saved'}).waitFor();
    await updates();await page.getByRole('dialog').getByRole('button',{name:'Restart to update',exact:true}).click();
    await page.getByRole('dialog').getByRole('alert').filter({hasText:/locked/}).waitFor();
    assert.equal(existsSync(join(data,'update-installed.json')),false);assert.ok(!page.isClosed());
    assert.match(await editor.innerText(),/final unsaved thought/);console.log('PASS storage failure blocks install and retains pending text');
    lock.exec('ROLLBACK');lock.close();lock=null;
    await page.getByRole('button',{name:'Close dialog',exact:true}).click();await page.getByRole('button',{name:'Retry',exact:true}).click();await saved();
    const backups=join(data,'backups'),parked=join(data,'backups-parked');renameSync(backups,parked);writeFileSync(backups,'deliberate backup failure');
    await updates();await page.getByRole('dialog').getByRole('button',{name:'Restart to update',exact:true}).click();
    await page.getByRole('dialog').getByRole('alert').filter({hasText:/EEXIST|not a directory|file already exists/}).waitFor();await page.locator('.closing-overlay').waitFor({state:'hidden'});assert.equal(existsSync(join(data,'update-installed.json')),false);assert.ok(!page.isClosed());
    console.log('PASS backup failure blocks install and restores interaction');
    unlinkSync(backups);renameSync(parked,backups);
    const before=(await page.evaluate(()=>window.margin.load())).state;
    const closed=app.waitForEvent('close');await page.getByRole('dialog').getByRole('button',{name:'Restart to update',exact:true}).click();await closed;app=null;
    assert.equal(existsSync(join(data,'update-installed.json')),true);
    const {Store}=await import('../core/store.mjs'),{revision}=await import('../core/model.mjs');
    const store=new Store(join(data,'library.sqlite'));assert.equal(revision(store.state,before.workspace.active).text,'A note that will survive an update.\nThe final unsaved thought.');assert.deepEqual(store.state.workspace.tabs,before.workspace.tabs);
    const backupPaths=readdirSync(backups).filter(x=>x.endsWith('.sqlite'));assert.ok(backupPaths.some(name=>{const backup=new Store(join(backups,name));const match=backup.state.seq===store.state.seq;backup.close();return match;}));store.close();assert.deepEqual(errors,[]);
    console.log('PASS verified update installs only after durable flush and a consistent backup');
  }catch(error){console.error(error);process.exitCode=1;if(page&&!page.isClosed())await page.screenshot({path:join(root,'test-results','updates-failure.png')}).catch(()=>{});}
  finally{if(lock){lock.exec('ROLLBACK');lock.close();}if(app)await app.close().catch(()=>{});}
})();
