const {_electron:electron}=require('@playwright/test');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..');fs.mkdirSync(path.join(root,'.test-data'),{recursive:true});fs.mkdirSync(path.join(root,'test-results'),{recursive:true});
const data=fs.mkdtempSync(path.join(root,'.test-data','subnotes-'));let app,page;const errors=[];
async function launch(){app=await electron.launch({args:['--no-sandbox',root],env:{...process.env,MARGIN_DATA_DIR:data},timeout:30000});page=await app.firstWindow();page.setDefaultTimeout(15000);page.on('pageerror',error=>errors.push(error.message));await page.getByTestId('note-editor').waitFor();assert.equal(await page.locator('.document-body').evaluate(el=>el.getAnimations().length),0,'startup must show the restored page immediately');await page.evaluate(()=>{window.pageTurns=[];window.holdPageTurns=false;const animate=Element.prototype.animate;Element.prototype.animate=function(frames,options){const animation=animate.call(this,frames,options);if(this.matches('.document-body')){window.pageTurns.push({frames,options,animation});if(window.holdPageTurns)animation.pause();}return animation;};});}
async function saved(){await page.getByTestId('save-status').filter({hasText:'Saved locally'}).waitFor();}
async function state(){await saved();return (await page.evaluate(()=>window.margin.load())).state;}
async function text(value){await page.getByTestId('note-editor').fill(value);await saved();}
async function menu(name,item){await page.getByRole('navigation',{name:'Application menu'}).getByRole('button',{name,exact:true}).click();await page.getByRole('menuitem',{name:item,exact:true}).click();}
async function quit(){const closed=app.waitForEvent('close');await page.getByRole('button',{name:'Close window',exact:true}).click();await closed;app=null;}
const heading=name=>page.getByRole('heading',{name,exact:true});
const rootTabs=()=>page.getByRole('tablist',{name:'Open notes',exact:true});
const subTabs=name=>page.getByRole('tablist',{name:`Subnotes of ${name}`,exact:true});
(async()=>{try{
 const {revision}=await import('../core/model.mjs');
 await launch();await text('Project notes\n\nThe overview stays here.');const parent=(await state()).workspace.active;
 assert.equal(await page.getByRole('region',{name:'Subnote navigation'}).count(),0,'roots without subnotes should not show a bar');
 await page.getByRole('button',{name:'New subnote',exact:true}).click();await text('Ideas\n\nA few ideas for the project.');let s=await state();const child=s.workspace.subtabs[parent].active;assert.equal(s.notes[child].parentId,parent);assert.equal(await rootTabs().getByRole('tab').count(),1);
 await page.getByRole('button',{name:'New subnote in Project notes',exact:true}).click();await text('Research\n\nSources and references.');s=await state();const research=s.workspace.subtabs[parent].active;
 assert.equal(await subTabs('Project notes').getByRole('tab').count(),3);
 const geometry=await page.evaluate(()=>{
   const root=document.querySelector('.tabstrip .tab.active'),row=document.querySelector('.subnote-stack');
   const connector=getComputedStyle(root,'::after');
   return {
     gap:row.getBoundingClientRect().top-root.getBoundingClientRect().bottom,
     rowBottom:row.getBoundingClientRect().bottom,
     toolbarTop:document.querySelector('.document-toolbar').getBoundingClientRect().top,
     border:getComputedStyle(row).borderTopWidth,
     connectorHeight:parseFloat(connector.height),connectorWidth:connector.width,
     connectorColor:connector.backgroundColor,edgeColor:getComputedStyle(row).borderTopColor,
     childRadius:getComputedStyle(document.querySelector('.subnote-tab.active')).borderRadius,
     rootRadius:getComputedStyle(root).borderRadius
   };
 });
 assert.equal(geometry.rowBottom,geometry.toolbarTop);assert.equal(geometry.gap,geometry.connectorHeight);
 assert.equal(geometry.border,'2px');assert.equal(geometry.connectorWidth,'3px');assert.equal(geometry.connectorColor,geometry.edgeColor);
 assert.notEqual(geometry.childRadius,geometry.rootRadius);
 const palette=[];
 for(const [choice,resolved,scheme] of [['Paper','paper','light'],['Midnight','dark','dark'],['Forest','forest','dark'],['System','dark','dark'],['System','paper','light']]){
  await page.emulateMedia({colorScheme:scheme,reducedMotion:'no-preference'});const turns=await page.evaluate(()=>pageTurns.length);await page.getByRole('button',{name:'Appearance and settings',exact:true}).click();await page.getByRole('button',{name:choice,exact:true}).click();await page.getByRole('button',{name:'Close dialog',exact:true}).click();await page.locator(`.app.theme-${resolved}`).waitFor();
  const colors=await page.evaluate(()=>{const rgb=color=>{const canvas=document.createElement('canvas');canvas.width=canvas.height=1;const ctx=canvas.getContext('2d');ctx.fillStyle=color;ctx.fillRect(0,0,1,1);return [...ctx.getImageData(0,0,1,1).data].slice(0,3);};const app=getComputedStyle(document.querySelector('.app')),active=getComputedStyle(document.querySelector('.subnote-tab.active')),inactive=getComputedStyle(document.querySelector('.subnote-tab:not(.active)')),row=getComputedStyle(document.querySelector('.subnote-stack'));return {background:rgb(app.getPropertyValue('--bg')),accent:rgb(app.getPropertyValue('--accent')),active:rgb(active.backgroundColor),ink:rgb(active.color),edge:rgb(active.borderTopColor),inactive:rgb(inactive.backgroundColor),inactiveInk:rgb(inactive.color),tray:rgb(row.backgroundColor),target:parseFloat(active.minHeight)};});
  const luminance=rgb=>rgb.map(value=>{const v=value/255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4;}).reduce((sum,value,index)=>sum+value*[.2126,.7152,.0722][index],0),contrast=(a,b)=>(Math.max(luminance(a),luminance(b))+.05)/(Math.min(luminance(a),luminance(b))+.05);
  assert.deepEqual(colors.active,colors.background,'selected page should share its document surface');assert.deepEqual(colors.edge,colors.accent,'page accent must follow the current theme');assert.ok(contrast(colors.ink,colors.active)>=7);assert.ok(contrast(colors.inactiveInk,colors.inactive)>=4.5);assert.ok(colors.target>=40);assert.equal(await page.evaluate(()=>pageTurns.length),turns,'appearance changes must not flip the page');palette.push({choice,resolved,...colors});await page.screenshot({path:path.join(root,'test-results',`slate-1.7.1-${choice.toLowerCase()}-${scheme}.png`)});
 }
 fs.writeFileSync(path.join(root,'test-results','page-palettes.json'),JSON.stringify(palette,null,2));
 await page.getByRole('button',{name:'Appearance and settings',exact:true}).click();await page.getByRole('button',{name:'Paper',exact:true}).click();await page.getByRole('button',{name:'Close dialog',exact:true}).click();
 await page.evaluate(()=>{pageTurns=[];holdPageTurns=true;});
 const main=subTabs('Project notes').getByRole('tab',{name:'Project notes — main note',exact:true}),ideasTab=subTabs('Project notes').getByRole('tab').filter({hasText:'Ideas'}),researchTab=subTabs('Project notes').getByRole('tab').filter({hasText:'Research'});
 await main.click();await ideasTab.click();await researchTab.click();await heading('Research').waitFor();
 let turns=await page.evaluate(()=>pageTurns.map(turn=>({state:turn.animation.playState,frames:turn.frames,duration:turn.options.duration})));assert.equal(turns.length,3);assert.ok(turns.slice(0,-1).every(turn=>turn.state==='idle'));assert.equal(turns.at(-1).state,'paused');assert.ok(turns.every(turn=>turn.duration<=180));assert.match(turns.at(-1).frames[0].transform,/rotateY/);
 await page.getByTestId('note-editor').press('Control+End');await page.keyboard.insertText('!');await saved();assert.equal((await page.evaluate(()=>pageTurns.at(-1).animation.playState)),'idle');await page.keyboard.press('Control+z');await saved();assert.equal(revision(await state(),research).text,'Research\n\nSources and references.');assert.equal(await page.evaluate(()=>pageTurns.length),3,'typing and undo must not start motion');
 await main.click();await page.emulateMedia({reducedMotion:'reduce'});await page.waitForFunction(()=>pageTurns.at(-1).animation.playState==='idle');assert.equal(await page.evaluate(()=>pageTurns.at(-1).animation.playState),'idle','enabling reduced motion stops a running turn');const count=await page.evaluate(()=>pageTurns.length);await ideasTab.click();await researchTab.click();assert.equal(await page.evaluate(()=>pageTurns.length),count);assert.equal(await page.locator('.subnote-tab.active').evaluate(el=>getComputedStyle(el).transitionDuration),'0s');
 await page.emulateMedia({reducedMotion:'no-preference'});await page.evaluate(()=>{holdPageTurns=false;});console.log('PASS all theme palettes, contrast and system appearance; page turns are cancellable, input-safe and reduced-motion aware');
 await subTabs('Project notes').getByRole('tab',{name:'Project notes — main note',exact:true}).click();await heading('Project notes').waitFor();assert.match(await page.getByTestId('note-editor').innerText(),/overview stays/);
 await subTabs('Project notes').getByRole('tab').filter({hasText:'Ideas'}).click();await heading('Ideas').waitFor();await page.getByRole('button',{name:'New subnote',exact:true}).click();await text('Sketches\n\nA nested detail.');s=await state();const grandchild=s.workspace.subtabs[child].active;assert.equal(s.notes[grandchild].parentId,child);
 assert.equal(await page.locator('.subnote-stack').count(),1);
 await subTabs('Project notes').getByRole('tab').filter({hasText:'Ideas'}).click();await heading('Ideas').waitFor();
 const branch=page.getByRole('button',{name:'Show subnotes of Ideas',exact:true});
 await branch.click();
 const peek=subTabs('Ideas').getByRole('tab').filter({hasText:'Sketches'});await peek.waitFor();
 const anchorBox=await branch.boundingBox(),popupBox=await page.locator('.subnote-branch:popover-open').boundingBox();
 assert.ok(popupBox.y>=anchorBox.y+anchorBox.height,'nested popup should open below its trigger');
 assert.ok(popupBox.x+popupBox.width<=await page.evaluate(()=>innerWidth),'nested popup should fit the window');
 await page.keyboard.press('Escape');await peek.waitFor({state:'hidden'});
 await branch.click();await peek.click();await heading('Sketches').waitFor();
 await peek.waitFor({state:'hidden'});
 await page.getByRole('button',{name:'New subnote',exact:true}).click();await heading('Untitled').waitFor();
 const deepDraft=(await state()).workspace.subtabs[grandchild].active;
 await branch.click();await page.getByRole('button',{name:'Show subnotes of Sketches',exact:true}).click();
 await subTabs('Sketches').getByRole('button',{name:'Close subnote Untitled',exact:true}).click();
 await subTabs('Sketches').getByRole('button',{name:'Close subnote Untitled',exact:true}).waitFor({state:'detached'});
 assert.equal((await state()).notes[deepDraft],undefined);
 await page.getByRole('button',{name:'Back to Ideas',exact:true}).click();await peek.waitFor();
 await page.keyboard.press('Escape');await peek.waitFor({state:'hidden'});
 await heading('Sketches').waitFor();
 await page.getByRole('button',{name:'New note',exact:true}).click();await text('Loose thought\n\nThis can be organized later.');const loose=(await state()).workspace.active;assert.equal(await page.locator('.subnote-stack').count(),0);
 const beforeRootSwitch=await page.evaluate(()=>pageTurns.length);await rootTabs().getByRole('tab').filter({hasText:'Project notes'}).click();await heading('Sketches').waitFor();assert.equal(await page.evaluate(()=>pageTurns.length),beforeRootSwitch,'unrelated root tabs should switch immediately');assert.match(await page.locator('.breadcrumb').innerText(),/Project notes.*Ideas/s);
 await page.getByRole('button',{name:'Collapse subnotes for Project notes',exact:true}).click();assert.equal(await page.locator('.sidebar .subnote-item').count(),0);assert.equal(await heading('Sketches').count(),1);
 await page.getByRole('button',{name:'Expand subnotes for Project notes',exact:true}).click();assert.equal(await page.locator('.sidebar .subnote-item').count(),3);
 await page.screenshot({path:path.join(root,'test-results','slate-1.7-subnotes.png')});
 await page.getByTestId('note-editor').press('Control+End');await page.keyboard.insertText(' Edited.');await saved();await page.keyboard.press('Control+z');await saved();assert.equal(revision(await state(),grandchild).text,'Sketches\n\nA nested detail.');assert.equal(revision(await state(),parent).text,'Project notes\n\nThe overview stays here.');
 const before=await state();await quit();await launch();await heading('Sketches').waitFor();s=await state();assert.deepEqual(s.workspace.subtabs,before.workspace.subtabs);assert.deepEqual(s.workspace.expandedNotes,before.workspace.expandedNotes);assert.deepEqual(s.workspace.tabs,before.workspace.tabs);assert.equal(await page.locator('.sidebar .subnote-item').count(),3);console.log('PASS theme-matched page subtabs, nested sidebar, independent documents and persistent child selection/expansion');
 await page.locator('.sidebar .note-row-main').filter({hasText:'Research'}).click();await heading('Research').waitFor();await page.getByRole('button',{name:'Close subnote Research',exact:true}).click();await page.getByRole('button',{name:'Close subnote Research',exact:true}).waitFor({state:'detached'});assert.equal((await state()).notes[research].parentId,parent);assert.equal(await subTabs('Project notes').getByRole('tab').filter({hasText:'Research'}).count(),0);
 await page.getByRole('button',{name:'Show all subnotes of Project notes',exact:true}).click();
 await page.locator('.subnote-branch:popover-open').getByRole('tab').filter({hasText:'Research'}).click();
 await heading('Research').waitFor();await page.getByRole('button',{name:'Close subnote Research',exact:true}).click();
 await page.getByRole('button',{name:'Close subnote Research',exact:true}).waitFor({state:'detached'});
 await page.locator('.sidebar .note-row-main').filter({hasText:'Research'}).click();await heading('Research').waitFor();assert.equal(await subTabs('Project notes').getByRole('tab').filter({hasText:'Research'}).count(),1);
 await page.getByRole('button',{name:'New subnote in Project notes',exact:true}).click();await heading('Untitled').waitFor();s=await state();const blank=s.workspace.subtabs[parent].active;await page.getByRole('button',{name:'Close subnote Untitled',exact:true}).click();await page.getByRole('button',{name:'Close subnote Untitled',exact:true}).waitFor({state:'detached'});assert.equal((await state()).notes[blank],undefined);
 await rootTabs().getByRole('tab').filter({hasText:'Loose thought'}).click();await menu('Note','Move under note…');await page.getByRole('textbox',{name:'Find parent note',exact:true}).fill('Project notes');await page.getByRole('dialog',{name:'Move under note',exact:true}).getByRole('button',{name:'Project notes',exact:true}).click();await heading('Loose thought').waitFor();s=await state();assert.equal(s.notes[loose].parentId,parent);assert.equal(s.workspace.tabs.includes(loose),false);assert.equal(s.workspace.active,parent);
 await menu('Note','Move under note…');await page.getByRole('button',{name:'Make a top-level note',exact:true}).click();s=await state();assert.equal(s.notes[loose].parentId,null);assert.equal(s.workspace.active,loose);
 await page.locator('.sidebar .note-row-main').filter({hasText:'Project notes'}).click();await menu('Note','Move under note…');const picker=page.getByRole('dialog',{name:'Move under note',exact:true});assert.equal(await picker.getByRole('button',{name:/Sketches|Research|Ideas/}).count(),0);await picker.getByRole('button',{name:'Close dialog',exact:true}).click();console.log('PASS child close/reopen and blank cleanup; branch moves, promotion and cycle exclusion');
 await subTabs('Project notes').getByRole('tab').filter({hasText:'Ideas'}).click();await heading('Ideas').waitFor();await menu('Note','Archive / restore');await page.locator('.sidebar .note-row-main').filter({hasText:'Project notes'}).click();await menu('Note','Move to Trash');s=await state();assert.equal(s.notes[child].status,'archived');
 await page.getByRole('button',{name:'Search notes',exact:true}).click();await page.getByRole('combobox',{name:'Search notes',exact:true}).fill('Sources and references');assert.equal(await page.getByRole('option').count(),0);await page.getByRole('button',{name:'Close search',exact:true}).click();
 await page.locator('.sidebar-bottom').getByRole('button',{name:/^Trash/}).click();await page.getByRole('button',{name:'Restore Project notes',exact:true}).click();s=await state();assert.equal(s.notes[child].status,'archived');assert.equal(s.notes[parent].status,'active');await page.getByRole('button',{name:'Back to notes',exact:true}).click();await page.locator('.sidebar .note-row-main').filter({hasText:'Project notes'}).click();await heading('Project notes').waitFor();
 await page.getByRole('button',{name:'New note',exact:true}).click();const emptyParent=(await state()).workspace.active;await page.getByRole('button',{name:'New subnote',exact:true}).click();await text('Protected child\n\nKeep my blank parent too.');const protectedChild=(await state()).workspace.subtabs[emptyParent].active;await rootTabs().getByRole('button',{name:'Close tab Untitled',exact:true}).click();await rootTabs().getByRole('button',{name:'Close tab Untitled',exact:true}).waitFor({state:'detached'});s=await state();assert.ok(s.notes[emptyParent]&&s.notes[protectedChild]);
 const exportParent=path.join(data,'export');fs.mkdirSync(exportParent);await app.evaluate(({dialog},folder)=>{dialog.showOpenDialog=async()=>({canceled:false,filePaths:[folder]});},exportParent);await menu('File','Export all notes…');await page.getByRole('status').filter({hasText:'Your notes have been exported.'}).waitFor();const exportRoot=path.join(exportParent,fs.readdirSync(exportParent)[0]),files=fs.readdirSync(exportRoot,{recursive:true}).filter(name=>name.endsWith('.md'));assert.ok(files.some(name=>name.includes(`Project notes-${parent.replaceAll(':','-')}`)&&name.endsWith(`Research-${research.replaceAll(':','-')}.md`)));assert.ok(files.some(name=>name.startsWith('Archive')&&name.endsWith(`Sketches-${grandchild.replaceAll(':','-')}.md`)));console.log('PASS export-all preserves ancestor folders and inherited Archive status');
 assert.deepEqual(errors,[]);await quit();console.log('PASS inherited Trash/search behavior, independent archived children and empty parent protection');
}catch(error){console.error(error);process.exitCode=1;if(page&&!page.isClosed())await page.screenshot({path:path.join(root,'test-results','subnotes-failure.png')}).catch(()=>{});if(app)await app.close().catch(()=>{});}})();
