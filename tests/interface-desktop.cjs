const {_electron:electron}=require('@playwright/test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.join(__dirname,'..');
fs.mkdirSync(path.join(root,'.test-data'),{recursive:true});fs.mkdirSync(path.join(root,'test-results'),{recursive:true});
let app,page;
async function launch(data,automatic=false){app=await electron.launch({args:['--no-sandbox',root],env:{...process.env,MARGIN_DATA_DIR:data,...(automatic?{MARGIN_TEST_UPDATER:'1',MARGIN_TEST_UPDATE_AUTO:'1'}:{})},timeout:30000});page=await app.firstWindow();page.setDefaultTimeout(15000);await page.getByTestId('note-editor').waitFor();}
async function menu(name,item){await page.getByRole('navigation',{name:'Application menu'}).getByRole('button',{name,exact:true}).click();await page.getByRole('menuitem',{name:item,exact:true}).click();}
async function saved(){await page.getByTestId('save-status').filter({hasText:'Saved locally'}).waitFor();}
async function quit(){const closed=app.waitForEvent('close');await page.getByRole('button',{name:'Close window',exact:true}).click();await closed;app=null;}
function luminance(rgb){const values=rgb.match(/\d+/g).slice(0,3).map(Number).map(n=>{const v=n/255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4;});return values[0]*.2126+values[1]*.7152+values[2]*.0722;}
(async()=>{
  try{
    const data=fs.mkdtempSync(path.join(root,'.test-data','interface-'));await launch(data);
    assert.ok(await page.locator('.app.theme-paper').count());
    await page.getByTestId('note-editor').fill('Visible editor text\n\nAn active note.');await saved();
    const appearance=await page.locator('.cm-line').first().evaluate(el=>({color:getComputedStyle(el).color,size:getComputedStyle(el).fontSize,font:getComputedStyle(el.closest('.cm-scroller')).fontFamily}));
    assert.equal(appearance.color,'rgb(0, 0, 0)');assert.equal(appearance.size,'18px');assert.match(appearance.font,/Consolas/);assert.equal(await page.locator('.cm-placeholder').count(),0);
    await page.screenshot({path:path.join(root,'test-results','slate-1.3-editor.png')});console.log('PASS default paper editor uses black 18px monospace text');
    await page.getByRole('button',{name:'New note',exact:true}).click();await page.getByTestId('note-editor').fill('Will restore\n\nDeleted note content.');await saved();await menu('Note','Move to Trash');await saved();
    await page.locator('.sidebar-bottom').getByRole('button',{name:/^Trash/}).click();await page.locator('.collection-header h1').filter({hasText:'Trash'}).waitFor();
    assert.equal(await page.locator('.notes-section .section-toggle span').innerText(),'Recent notes');assert.ok(await page.locator('.sidebar .note-row-title').filter({hasText:'Visible editor text'}).count());assert.equal(await page.locator('.sidebar .note-row-title').filter({hasText:'Will restore'}).count(),0);
    await page.getByRole('textbox',{name:'Search trash',exact:true}).fill('restore');await saved();await page.screenshot({path:path.join(root,'test-results','slate-1.3-trash.png')});
    const before=(await page.evaluate(()=>window.margin.load())).state;await quit();
    app=await electron.launch({args:['--no-sandbox',root],env:{...process.env,MARGIN_DATA_DIR:data},timeout:30000});page=await app.firstWindow();page.setDefaultTimeout(15000);
    await page.getByRole('textbox',{name:'Search trash',exact:true}).waitFor();assert.equal(await page.getByRole('textbox',{name:'Search trash',exact:true}).inputValue(),'restore');assert.equal(await page.locator('.notes-section .section-toggle span').innerText(),'Recent notes');
    assert.deepEqual((await page.evaluate(()=>window.margin.load())).state.workspace.tabs,before.workspace.tabs);
    const hiddenNotes=(await page.evaluate(()=>window.margin.load())).state.notes;
    await menu('Note','Move to Trash');await page.getByText('Open a note to use this action.',{exact:true}).waitFor();assert.deepEqual((await page.evaluate(()=>window.margin.load())).state.notes,hiddenNotes);
    await page.locator('.collection-header h1').click();await page.keyboard.press('Control+z');assert.deepEqual((await page.evaluate(()=>window.margin.load())).state.notes,hiddenNotes);
    await page.keyboard.press('Control+f');assert.equal(await page.getByRole('textbox',{name:'Search trash',exact:true}).evaluate(el=>document.activeElement===el),true);
    console.log('PASS collection menus and shortcuts do not mutate hidden note tabs; Find focuses collection search');
    await page.getByRole('button',{name:'Restore Will restore',exact:true}).click();await page.getByText('No matching notes.',{exact:true}).waitFor();await page.getByRole('button',{name:'Clear collection search',exact:true}).click();await page.getByText('Trash is empty.',{exact:true}).waitFor();assert.ok(await page.locator('.sidebar .note-row-title').filter({hasText:'Will restore'}).count());
    await page.getByRole('button',{name:'Close collection view',exact:true}).click();await page.getByTestId('note-editor').waitFor();assert.match(await page.getByTestId('note-editor').innerText(),/Visible editor text/);console.log('PASS Trash is a persistent workspace view; Recent notes and tabs survive restore and reopen');
    await page.locator('.sidebar .note-row-main').filter({hasText:'Will restore'}).click();await menu('Note','Archive / restore');await page.locator('.sidebar-bottom').getByRole('button',{name:/^Archive/}).click();await page.locator('.collection-header h1').filter({hasText:'Archive'}).waitFor();await page.getByRole('button',{name:'Restore Will restore',exact:true}).click();
    const tabs=(await page.evaluate(()=>window.margin.load())).state.workspace.tabs;await page.keyboard.press('Control+w');await page.getByTestId('note-editor').waitFor();assert.deepEqual((await page.evaluate(()=>window.margin.load())).state.workspace.tabs,tabs);console.log('PASS Archive uses the same collection view and Ctrl W closes the view, preserving note tabs');
    for(const theme of ['Midnight','Forest','Paper']){
      await page.getByRole('button',{name:'Appearance and settings',exact:true}).click();await page.getByRole('button',{name:theme,exact:true}).click();await page.getByRole('button',{name:'Close dialog',exact:true}).click();
      const colors=await page.locator('.cm-line').first().evaluate(el=>({foreground:getComputedStyle(el).color,background:getComputedStyle(document.querySelector('.workspace')).backgroundColor}));const a=luminance(colors.foreground),b=luminance(colors.background);assert.ok((Math.max(a,b)+.05)/(Math.min(a,b)+.05)>=7,`${theme} editor contrast`);
    }
    while(await page.getByRole('tab').count()){const count=await page.getByRole('tab').count();await page.getByRole('button',{name:/^Close tab /}).first().click();await page.waitForFunction(previous=>document.querySelectorAll('[role=tab]').length<previous,count);}await page.getByRole('heading',{name:'No note open',exact:true}).waitFor();
    assert.equal(await page.getByText(/A passing thought|A place for related thoughts|Your space to think/i).count(),0);assert.equal(await page.locator('.titlebar-label').count(),0);await quit();console.log('PASS theme contrast and functional empty states');
    const automaticData=fs.mkdtempSync(path.join(root,'.test-data','automatic-'));
    const {Store}=await import('../core/store.mjs'),{revision}=await import('../core/model.mjs');const seeded=new Store(path.join(automaticData,'library.sqlite'));seeded.dispatch({id:crypto.randomUUID(),at:new Date().toISOString(),type:'NEW',payload:{noteId:'automatic-note',text:'Before background update'}});seeded.close();
    await launch(automaticData,true);const closed=app.waitForEvent('close');
    const button=page.locator('.sidebar-update').getByRole('button',{name:'Update available',exact:true});await button.waitFor();const bar=page.locator('.sidebar-update progress');await bar.waitFor();
    const buttonBox=await button.boundingBox(),barBox=await bar.boundingBox(),footerBox=await page.locator('.sidebar-footer').boundingBox();assert.ok(barBox.y>buttonBox.y&&barBox.y<footerBox.y);
    await page.getByTestId('note-editor').fill('Edited during background update. ✓');await saved();await page.screenshot({path:path.join(root,'test-results','slate-1.3-background-update.png')});await closed;app=null;
    const marker=JSON.parse(fs.readFileSync(path.join(automaticData,'update-installed.json')));assert.deepEqual(marker.args,[true,true]);const restored=new Store(path.join(automaticData,'library.sqlite'));assert.equal(revision(restored.state,'automatic-note').text,'Edited during background update. ✓');assert.ok(restored.backups().length);restored.close();
    console.log('PASS startup check downloads in the sidebar and automatically saves, backs up, installs silently and restarts');
  }catch(error){console.error(error);process.exitCode=1;if(page&&!page.isClosed())await page.screenshot({path:path.join(root,'test-results','interface-failure.png')}).catch(()=>{});if(app)await app.close().catch(()=>{});}
})();
