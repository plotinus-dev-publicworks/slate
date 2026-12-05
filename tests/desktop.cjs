const {_electron:electron}=require('@playwright/test');
const assert=require('node:assert/strict');
const {mkdirSync,mkdtempSync,writeFileSync}=require('node:fs');
const {join}=require('node:path');
const {DatabaseSync}=require('node:sqlite');
const {execFileSync}=require('node:child_process');
const version=require('../package.json').version;
const root=join(__dirname,'..');
mkdirSync(join(root,'.test-data'),{recursive:true});mkdirSync(join(root,'test-results'),{recursive:true});
const data=mkdtempSync(join(root,'.test-data','session-'));
let app,page,readRevision;const errors=[];
async function launch(){
  console.log("Launching Electron");
  const executable=process.env.MARGIN_TEST_EXECUTABLE;
  app=await electron.launch({...(executable?{executablePath:executable}:{}),args:['--no-sandbox',...(executable?[]:[root])],env:{...process.env,DISPLAY:process.env.DISPLAY||':0',MARGIN_DATA_DIR:data,MARGIN_TRACE:'1'},timeout:30000});
  app.process().stderr.on('data',data=>{const trace=data.toString().split('\n').filter(l=>l.startsWith('[margin-'));if(trace.length)console.log(trace.join('\n'));});
  console.log("Electron connected");page=await app.firstWindow({timeout:15000});page.setDefaultTimeout(15000);console.log("Window connected",await page.title());page.on('pageerror',e=>errors.push(e.message));
  await page.getByTestId('note-editor').waitFor();console.log('Editor ready');
}
async function saved(){await page.getByTestId('save-status').filter({hasText:'Saved locally'}).waitFor();}
async function getState(){await saved();return (await page.evaluate(()=>window.margin.load())).state;}
async function topMenu(name,item){await page.getByRole('navigation',{name:'Application menu'}).getByRole('button',{name,exact:true}).click();await page.getByRole('menuitem',{name:item,exact:true}).click();}
async function quit(){const done=app.waitForEvent('close');await page.getByRole('button',{name:'Close window',exact:true}).click();await done;app=null;}
(async()=>{
  try{
    ({revision:readRevision}=await import('../core/model.mjs'));
    await launch();
    await page.emulateMedia({reducedMotion:'no-preference'});
    const brandLogo=page.locator('.brand .slate-logo');
    await brandLogo.waitFor();
    assert.equal(await page.title(),'Slate');
    assert.equal(await page.locator('.brand').innerText(),'slate.');
    assert.equal(await brandLogo.evaluate(el=>el.complete&&el.naturalWidth>0),true);
    const logoSource=await brandLogo.getAttribute('src');
    const placement=await brandLogo.boundingBox();assert.ok(placement.x<65&&placement.y<45&&placement.width>=30);
    const headerFrames=join(root,'test-results','slate-header-frames');mkdirSync(headerFrames,{recursive:true});
    await new Promise(resolve=>setTimeout(resolve,2800));
    const start=Date.now(),logoShots=[];
    for(let frame=0;frame<26;frame++){
      await new Promise(resolve=>setTimeout(resolve,Math.max(0,start+frame*200-Date.now())));
      await page.screenshot({path:join(headerFrames,String(frame).padStart(3,'0')+'.png'),clip:{x:0,y:0,width:480,height:43}});
      if(frame%4===0)logoShots.push((await brandLogo.screenshot()).toString('base64'));
    }
    assert.ok(new Set(logoShots).size>1,'The actual header image must visibly animate inside Electron.');
    execFileSync('ffmpeg',['-y','-loglevel','error','-framerate','5','-i',join(headerFrames,'%03d.png'),'-filter_complex','[0:v]scale=960:86:flags=neighbor,split[a][b];[a]palettegen[p];[b][p]paletteuse=dither=none','-loop','0',join(root,'test-results','slate-app-header.gif')]);
    await topMenu('Help','About Slate');
    const about=page.getByRole('dialog');assert.equal(await about.locator('.slate-logo').getAttribute('src'),logoSource);await about.getByText(`Slate ${version}`,{exact:true}).waitFor();await about.getByRole('button',{name:'Close dialog',exact:true}).click();
    console.log('PASS animated logo beside Slate in the real header and About screen');
    await page.getByRole('button',{name:'New note',exact:true}).click();
    await page.getByTestId('note-editor').fill('# Garden ideas\n\nA few things for a greener corner of the world.\n\n## This weekend\n\n- Plant rosemary by the kitchen window\n- Find a sunny place for the olive tree\n- Make room for something unexpected\n\n## A thought to keep\n\nStart small. Pay attention. Let things grow.\n');
    await page.getByRole('heading',{name:'Garden ideas',exact:true}).waitFor();
    await page.getByRole('button',{name:'New group',exact:true}).click();
    await page.getByRole('textbox',{name:'Group name'}).fill('Personal');await page.getByRole('button',{name:'Create group',exact:true}).click();
    await topMenu('Note','Move to group…');await page.getByRole('dialog').getByRole('button',{name:'Personal',exact:true}).click();
    await page.getByRole('button',{name:'Pin note',exact:true}).click();
    let state=await getState(),gardenId=state.workspace.active;
    assert.equal(state.groups[state.notes[gardenId].groupId].name,'Personal');assert.equal(state.notes[gardenId].pinned,true);
    console.log('PASS dual note navigation, groups and pinning');
    const count=Object.keys(state.notes).length;
    await page.keyboard.press('Control+n');await page.getByTestId('note-editor').fill('Small things, worth keeping\n\nA book recommendation from a friend.\nThe name of that little café.\nA phrase that made me stop and think.\n\nNot everything needs a plan. Some things just need a place.');
    await saved();state=await getState();assert.equal(Object.keys(state.notes).length,count+1,'shortcut must create exactly one note');
    const secondId=state.workspace.active;
    await page.getByTestId('note-editor').press('Control+End');await page.keyboard.insertText('\nOne more thing.');await saved();
    await page.keyboard.press('Control+z');await saved();state=await getState();assert.ok(!readRevision(state,secondId).text.endsWith('One more thing.'));
    await page.keyboard.press('Control+Shift+z');await saved();state=await getState();assert.ok(readRevision(state,secondId).text.endsWith('One more thing.'));
    console.log('PASS native keyboard commands, canonical undo and redo');
    await page.getByRole('button',{name:'Search notes',exact:true}).click();
    await page.getByRole('combobox',{name:'Search notes',exact:true}).fill('rosemary');
    assert.equal(await page.getByRole('dialog',{name:'Search notes',exact:true}).getByRole('option').count(),1);
    await page.getByRole('option').filter({hasText:'Garden ideas'}).click();await page.getByRole('heading',{name:'Garden ideas',exact:true}).waitFor();
    assert.ok(await page.locator('.sidebar .note-row').count()>1);assert.ok(await page.locator('.pinned-section .note-row-title').filter({hasText:'Garden ideas'}).count());
    console.log('PASS full-text search across note contents');
    await page.getByRole('button',{name:'Preview Markdown',exact:true}).click();await page.locator('.markdown-preview h2').filter({hasText:'This weekend'}).waitFor();
    await page.getByRole('button',{name:'Edit note',exact:true}).click();
    await page.keyboard.press('Control+f');await page.getByRole('textbox',{name:'Find in note',exact:true}).fill('rosemary');await page.getByRole('textbox',{name:'Replace with',exact:true}).fill('basil');await page.getByRole('button',{name:'All',exact:true}).click();await saved();
    state=await getState();assert.ok(readRevision(state,gardenId).text.includes('basil'));await page.getByRole('button',{name:'Close find',exact:true}).click();
    console.log('PASS Markdown rendering and transactional find/replace');
    await page.getByRole('button',{name:'Settings',exact:true}).click();await page.getByRole('button',{name:'Paper',exact:true}).click();
    await page.getByRole('tab',{name:'Editor',exact:true}).click();await page.getByLabel('Writing font').selectOption('mono');await page.getByRole('button',{name:'Close dialog',exact:true}).click();await saved();
    assert.ok(await page.locator('.app.theme-paper').count());
    // Hold a separate SQLite write lock to exercise optimistic state, error visibility and retry.
    const lock=new DatabaseSync(join(data,'library.sqlite'));lock.exec('BEGIN IMMEDIATE');
    await page.getByTestId('note-editor').press('Control+End');await page.keyboard.insertText('\nA thought that survives a storage retry.');
    await page.getByTestId('save-status').filter({hasText:'Not saved'}).waitFor();
    assert.ok(await page.getByRole('alert').count());lock.exec('ROLLBACK');lock.close();
    await page.getByRole('button',{name:'Retry',exact:true}).click();await saved();state=await getState();
    assert.ok(readRevision(state,gardenId).text.includes('survives a storage retry'));
    console.log('PASS visible storage failure and ordered retry without lost text');
    const textFile=join(data,'Imported thought.md');writeFileSync(textFile,'# A note from outside\n\nImported content stays in your library.');
    await app.evaluate(({dialog},file)=>{dialog.showOpenDialog=async()=>({canceled:false,filePaths:[file]});},textFile);
    await topMenu('File','Import text files…');await page.getByRole('heading',{name:'Imported thought',exact:true}).waitFor();await saved();
    const exportFile=join(data,'exported.md');await app.evaluate(({dialog},file)=>{dialog.showSaveDialog=async()=>({canceled:false,filePath:file});},exportFile);
    await topMenu('File','Export note…');await page.getByRole('status').filter({hasText:'Note exported.'}).waitFor();assert.equal(require('node:fs').readFileSync(exportFile,'utf8'),'# A note from outside\n\nImported content stays in your library.');
    console.log('PASS native file import/export with exact text');
    // Archive and restore stay recoverable; trash removes the open tab.
    await topMenu('Note','Archive / restore');await saved();state=await getState();const imported=state.workspace.active;assert.equal(state.notes[imported].status,'archived');
    await topMenu('Note','Archive / restore');await topMenu('Note','Move to Trash');await saved();state=await getState();assert.equal(state.notes[imported].status,'trashed');assert.ok(!state.workspace.tabs.includes(imported));
    await page.locator('.sidebar-bottom').getByRole('button',{name:/^Trash/}).click();await page.locator('.note-row-main').filter({hasText:'Imported thought'}).click();await page.getByRole('button',{name:'Restore note',exact:true}).click();await saved();
    console.log('PASS archive/trash/restore and tab-reference repair');
    // Reorder using actual drag events and retain the result on restart.
    const tabs=page.getByRole('tablist',{name:'Open notes',exact:true}).getByRole('tab');await tabs.last().dragTo(tabs.first());await saved();
    await page.getByRole('tablist',{name:'Open notes',exact:true}).getByRole('tab').filter({hasText:'Garden ideas'}).click();
    await page.getByTestId('note-editor').press('Control+End');await page.keyboard.press('ArrowLeft');await saved();
    const before=await getState(),beforeText=readRevision(before,gardenId).text;
    await quit();await launch();state=await getState();assert.equal(state.workspace.active,gardenId);assert.deepEqual(state.workspace.tabs,before.workspace.tabs);assert.equal(state.prefs.theme,'paper');assert.equal(state.prefs.font,'mono');assert.equal(state.workspace.views[gardenId].head,before.workspace.views[gardenId].head);assert.equal(readRevision(state,gardenId).text,beforeText);
    console.log('PASS normal close/reopen restores text, tab order, cursor, folders and theme');
    await page.keyboard.press('Control+z');await saved();state=await getState();assert.ok(!readRevision(state,gardenId).text.includes('survives a storage retry'));
    await page.keyboard.press('Control+Shift+z');await saved();console.log('PASS persistent undo/redo after process restart');
    await page.getByRole('button',{name:'Settings',exact:true}).click();await page.getByRole('button',{name:'Midnight',exact:true}).click();await page.getByRole('tab',{name:'Editor',exact:true}).click();await page.getByLabel('Writing font').selectOption('sans');await page.getByRole('button',{name:'Close dialog',exact:true}).click();
    await page.getByTestId('note-editor').press('Control+Home');await saved();await page.getByRole('button',{name:'Search all notes',exact:true}).click();await page.getByRole('button',{name:'Close search',exact:true}).click();await page.getByTestId('note-editor').click();
    await page.screenshot({path:join(root,'test-results','slate-desktop.png')});
    assert.deepEqual(errors,[]);console.log('PASS no renderer errors; screenshot saved');
    const durable=await getState(),durableText=readRevision(durable,gardenId).text;
    const killed=app.waitForEvent('close');app.process().kill('SIGKILL');await killed;app=null;await launch();
    state=await getState();assert.equal(readRevision(state,gardenId).text,durableText);assert.deepEqual(state.workspace.tabs,durable.workspace.tabs);
    console.log('PASS forced termination recovers acknowledged text and tab order');
    await page.evaluate(()=>window.margin.window('minimize'));const minimizedClose=app.waitForEvent('close');await page.evaluate(()=>window.margin.window('close'));await minimizedClose;app=null;console.log('PASS minimized window flushes and exits');console.log('ALL DESKTOP TESTS PASSED');console.log('DATA='+data);
  }catch(e){console.error(e);if(page&&!page.isClosed())await page.screenshot({path:join(root,'test-results','failure.png')}).catch(()=>{});process.exitCode=1;if(app)await app.close().catch(()=>{});}
})();
