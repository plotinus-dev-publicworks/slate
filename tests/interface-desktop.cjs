const {_electron:electron,expect}=require('@playwright/test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.join(__dirname,'..');
fs.mkdirSync(path.join(root,'.test-data'),{recursive:true});fs.mkdirSync(path.join(root,'test-results'),{recursive:true});
let app,page;
async function launch(data,fixture=false){app=await electron.launch({args:['--no-sandbox',root],env:{...process.env,MARGIN_DATA_DIR:data,...(fixture?{MARGIN_TEST_UPDATER:'1',MARGIN_TEST_UPDATE_SLOW:'1'}:{})},timeout:30000});page=await app.firstWindow();page.setDefaultTimeout(15000);await page.getByTestId('note-editor').waitFor();}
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
    const quickAppearance=()=>page.getByRole('group',{name:'Quick appearance',exact:true});
    const paper=quickAppearance().getByRole('button',{name:'Paper theme',exact:true});
    const midnight=quickAppearance().getByRole('button',{name:'Midnight theme',exact:true});
    const archive=page.locator('.sidebar-bottom').getByRole('button',{name:'Archive',exact:true});
    assert.ok((await quickAppearance().boundingBox()).y<(await archive.boundingBox()).y);
    await expect(paper).toHaveAttribute('aria-pressed','true');
    await midnight.press('Enter');
    await expect(page.locator('.app')).toHaveClass(/theme-dark/);
    await expect(midnight).toHaveAttribute('aria-pressed','true');
    await expect(paper).toHaveAttribute('aria-pressed','false');
    await page.getByRole('button',{name:'Settings',exact:true}).click();
    await expect(page.getByRole('button',{name:'Midnight',exact:true})).toHaveAttribute('aria-pressed','true');
    await page.getByRole('button',{name:'Forest',exact:true}).click();
    await page.getByRole('button',{name:'Close dialog',exact:true}).click();
    await expect(quickAppearance().locator('[aria-pressed="true"]')).toHaveCount(0);
    await paper.click();
    await expect(page.locator('.app')).toHaveClass(/theme-paper/);
    assert.match(await page.getByTestId('note-editor').innerText(),/An active note/);
    await midnight.click();await saved();
    await page.getByRole('button',{name:'New note',exact:true}).click();await page.getByTestId('note-editor').fill('Will restore\n\nDeleted note content.');await saved();await menu('Note','Move to Trash');await saved();
    await page.locator('.sidebar-bottom').getByRole('button',{name:/^Trash/}).click();await page.locator('.collection-header h1').filter({hasText:'Trash'}).waitFor();
    assert.equal(await page.locator('.notes-section .section-toggle span').innerText(),'Recent notes');assert.ok(await page.locator('.sidebar .note-row-title').filter({hasText:'Visible editor text'}).count());assert.equal(await page.locator('.sidebar .note-row-title').filter({hasText:'Will restore'}).count(),0);
    await page.getByRole('textbox',{name:'Search trash',exact:true}).fill('restore');await saved();await page.screenshot({path:path.join(root,'test-results','slate-1.3-trash.png')});
    const before=(await page.evaluate(()=>window.margin.load())).state;await quit();
    app=await electron.launch({args:['--no-sandbox',root],env:{...process.env,MARGIN_DATA_DIR:data},timeout:30000});page=await app.firstWindow();page.setDefaultTimeout(15000);
    await page.getByRole('textbox',{name:'Search trash',exact:true}).waitFor();assert.equal(await page.getByRole('textbox',{name:'Search trash',exact:true}).inputValue(),'restore');assert.equal(await page.locator('.notes-section .section-toggle span').innerText(),'Recent notes');
    await expect(quickAppearance().getByRole('button',{name:'Midnight theme',exact:true})).toHaveAttribute('aria-pressed','true');
    await expect(page.locator('.app')).toHaveClass(/theme-dark/);
    console.log('PASS quick Paper and Midnight switches stay in sync with Settings and persist across restart');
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
      await page.getByRole('button',{name:'Settings',exact:true}).click();await page.getByRole('button',{name:theme,exact:true}).click();await page.getByRole('button',{name:'Close dialog',exact:true}).click();
      const colors=await page.locator('.cm-line').first().evaluate(el=>({foreground:getComputedStyle(el).color,background:getComputedStyle(document.querySelector('.workspace')).backgroundColor}));const a=luminance(colors.foreground),b=luminance(colors.background);assert.ok((Math.max(a,b)+.05)/(Math.min(a,b)+.05)>=7,`${theme} editor contrast`);
    }
    while(await page.getByRole('tablist',{name:'Open notes',exact:true}).getByRole('tab').count()){const count=await page.getByRole('tablist',{name:'Open notes',exact:true}).getByRole('tab').count();await page.getByRole('button',{name:/^Close tab /}).first().click();await page.waitForFunction(previous=>document.querySelectorAll('.tabstrip [role=tab]').length<previous,count);}await page.getByRole('heading',{name:'No note open',exact:true}).waitFor();
    assert.equal(await page.getByText(/A passing thought|A place for related thoughts|Your space to think/i).count(),0);assert.equal(await page.locator('.titlebar-label').count(),0);await quit();console.log('PASS theme contrast and functional empty states');
    const updateData=fs.mkdtempSync(path.join(root,'.test-data','user-update-'));
    const {Store}=await import('../core/store.mjs'),{revision}=await import('../core/model.mjs');const seeded=new Store(path.join(updateData,'library.sqlite'));seeded.dispatch({id:crypto.randomUUID(),at:new Date().toISOString(),type:'NEW',payload:{noteId:'update-note',text:'Before user-controlled update'}});seeded.close();
    await launch(updateData,true);
    const download=page.locator('.sidebar-update').getByRole('button',{name:'Download update',exact:true});await download.waitFor();
    await new Promise(resolve=>setTimeout(resolve,200));assert.equal((await page.evaluate(()=>window.margin.updates('get'))).phase,'available');assert.equal(fs.existsSync(path.join(updateData,'update-download-started.json')),false);assert.equal(await page.locator('.sidebar-update progress').count(),0);
    const buttonBox=await download.boundingBox(),footerBox=await page.locator('.sidebar-footer').boundingBox();assert.ok(buttonBox.y<footerBox.y);
    await page.getByTestId('note-editor').fill('Writing while an update waits. ✓');await saved();await page.screenshot({path:path.join(root,'test-results','slate-1.6-download.png')});
    await download.click();const bar=page.locator('.sidebar-update progress');await bar.waitFor();assert.ok(await page.locator('.sidebar-update').getByRole('button',{name:'Downloading update…',exact:true}).isDisabled());
    await page.getByTestId('note-editor').fill('Edited during the chosen download. ✓');await saved();
    const restart=page.locator('.sidebar-update').getByRole('button',{name:'Restart to update',exact:true});await restart.waitFor();await restart.dispatchEvent('click',{detail:2});await new Promise(resolve=>setTimeout(resolve,200));assert.equal((await page.evaluate(()=>window.margin.updates('get'))).phase,'ready');assert.equal(fs.existsSync(path.join(updateData,'update-installed.json')),false);
    await page.getByTestId('note-editor').fill('Edited after downloading, before restarting. ✓');await saved();await page.screenshot({path:path.join(root,'test-results','slate-1.6-ready.png')});await quit();assert.equal(fs.existsSync(path.join(updateData,'update-installed.json')),false);console.log('PASS startup availability waits for Download; verified completion waits for Restart; normal quit does not install');
    await launch(updateData,true);await page.locator('.sidebar-update').getByRole('button',{name:'Download update',exact:true}).waitFor();assert.equal(JSON.parse(fs.readFileSync(path.join(updateData,'update-download-started.json'))).count,1);
    await page.getByRole('button',{name:'Hide sidebar',exact:true}).click();await page.locator('.statusbar').getByRole('button',{name:'Download update',exact:true}).click();await page.getByRole('button',{name:'Show sidebar',exact:true}).click();
    await page.locator('.sidebar-update').getByRole('button',{name:'Restart to update',exact:true}).waitFor();
    await page.getByTestId('note-editor').fill('The final thought before the chosen update. ✓');await saved();const beforeUpdate=(await page.evaluate(()=>window.margin.load())).state;const closed=app.waitForEvent('close');await page.locator('.sidebar-update').getByRole('button',{name:'Restart to update',exact:true}).click();await closed;app=null;
    const marker=JSON.parse(fs.readFileSync(path.join(updateData,'update-installed.json')));assert.deepEqual(marker.args,[true,true]);const restored=new Store(path.join(updateData,'library.sqlite'));assert.equal(revision(restored.state,'update-note').text,'The final thought before the chosen update. ✓');assert.deepEqual(restored.state.workspace.tabs,beforeUpdate.workspace.tabs);assert.ok(restored.backups().length);restored.close();
    console.log('PASS compact status Download and sidebar Restart perform only their current action; installation follows durable save and backup');
  }catch(error){console.error(error);process.exitCode=1;if(page&&!page.isClosed())await page.screenshot({path:path.join(root,'test-results','interface-failure.png')}).catch(()=>{});if(app)await app.close().catch(()=>{});}
})();
