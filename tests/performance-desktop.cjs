const {_electron:electron}=require('@playwright/test');
const assert=require('node:assert/strict');const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..'),appRoot=process.env.SLATE_BENCH_APP_ROOT||root,baseline=process.env.SLATE_BENCH_BASELINE==='1',runName=process.env.SLATE_BENCH_NAME||(baseline?'before':'after');
fs.mkdirSync(path.join(root,'.test-data'),{recursive:true});fs.mkdirSync(path.join(root,'test-results'),{recursive:true});
const data=fs.mkdtempSync(path.join(root,'.test-data',`performance-${runName}-`));let app,page;
(async()=>{
 try{
  const {seedBenchmark}=await import('./benchmark-fixture.mjs');seedBenchmark(path.join(data,'library.sqlite'),{legacySchema:baseline});
  app=await electron.launch({args:['--no-sandbox','--enable-precise-memory-info',appRoot],env:{...process.env,MARGIN_DATA_DIR:data,MARGIN_TRACE:'1'},timeout:45000});let trace='';app.process().stderr.on('data',chunk=>trace+=chunk.toString());page=await app.firstWindow();page.setDefaultTimeout(25000);await page.getByTestId('note-editor').waitFor();await page.getByTestId('save-status').filter({hasText:'Saved locally'}).waitFor();
  const cdp=await page.context().newCDPSession(page);
  async function sample(){await cdp.send('HeapProfiler.collectGarbage');await app.evaluate(()=>{process.getBuiltinModule('node:v8').setFlagsFromString('--expose-gc');process.getBuiltinModule('node:vm').runInNewContext('gc')();});const renderer=await cdp.send('Runtime.getHeapUsage'),main=await app.evaluate(()=>process.memoryUsage().heapUsed);const memory=await app.evaluate(({app})=>{const fs=process.getBuiltinModule('node:fs'),all=new Set(app.getAppMetrics().map(item=>item.pid));const visit=id=>{all.add(id);try{for(const child of fs.readFileSync(`/proc/${id}/task/${id}/children`,'utf8').trim().split(/\s+/).filter(Boolean).map(Number))if(!all.has(child))visit(child);}catch{}};visit(process.pid);let pssKiB=0,privateKiB=0,readable=0;const errors=[];for(const id of all)try{const text=fs.readFileSync(`/proc/${id}/smaps_rollup`,'utf8');readable++;pssKiB+=Number(text.match(/^Pss:\s+(\d+)/m)?.[1]||0);for(const match of text.matchAll(/^Private_(?:Clean|Dirty|Hugetlb):\s+(\d+)/gm))privateKiB+=Number(match[1]);}catch(error){errors.push({pid:id,code:error.code});}return {processes:all.size,readable,pssKiB,privateKiB,errors};});return {...memory,mainHeapBytes:main,rendererHeapBytes:renderer.usedSize,sidebarRows:await page.locator('.sidebar .note-row').count(),domNodes:await page.locator('*').count()};}
  const idle=await sample();
  // Real editor input exercises compact IPC, saving, and selection updates.
  await page.getByTestId('note-editor').press('Control+End');for(let i=0;i<20;i++)await page.keyboard.insertText('x');await page.getByTestId('save-status').filter({hasText:'Saved locally'}).waitFor();const typed=await sample();
  if(!baseline){const edits=trace.split('\n').filter(line=>line.startsWith('[margin-command] EDIT'));assert.ok(edits.length>=20);assert.ok(edits.every(line=>line.includes('"compact":true')));for(const line of edits){const stats=JSON.parse(line.slice(line.indexOf('{')));assert.ok(stats.bytes<600,'a one-character edit must not transfer the long note');}assert.ok(idle.sidebarRows<60);}
  await page.getByRole('button',{name:'Search notes',exact:true}).click();const query=page.getByRole('combobox',{name:'Search notes',exact:true});await query.fill('needle');await page.getByRole('option').first().waitFor();const searched=await sample(),mountedResults=await page.getByRole('option').count();
  if(!baseline){assert.ok(mountedResults<30);for(let i=0;i<100;i++)await query.press('ArrowDown');const picked=await page.getByRole('option',{selected:true}).locator('strong').innerText();const activeId=await query.getAttribute('aria-activedescendant');assert.ok(await page.locator('[id]').evaluateAll((elements,id)=>elements.some(element=>element.id===id),activeId));await query.press('Enter');await page.getByRole('dialog',{name:'Search notes',exact:true}).waitFor({state:'detached'});await page.getByRole('heading',{name:picked,exact:true}).waitFor();}
  else await page.getByRole('button',{name:'Close search',exact:true}).click();
  const result={runName,platform:process.platform,appRoot,fixture:{notes:1224,largeNotes:24,largeChars:262144,versions:16,typedEdits:20},idle,typed,search:{...searched,mountedResults}};
  if (!baseline) {
    await page.keyboard.press('Control+p');
    const picker = page.getByRole('combobox', {name:'Go to Anything'});
    await picker.waitFor();
    const rows = page.getByRole('option');
    const count = Number(await rows.first().getAttribute('aria-setsize'));
    assert.equal(count, result.fixture.notes);
    const mounted = await rows.count();
    assert.ok(mounted > 0 && mounted < 30);
    // Wrap to the last item in one keystroke, well beyond the mounted rows.
    await picker.press('ArrowUp');
    const last = page.getByRole('option', {selected:true});
    assert.equal(Number(await last.getAttribute('aria-posinset')), count);
    assert.equal(await last.getAttribute('id'), await picker.getAttribute('aria-activedescendant'));
    result.quickOpen = {count, mounted};
    await picker.press('Escape');
    await picker.waitFor({state:'detached'});
  }
  fs.writeFileSync(path.join(root,'test-results',`memory-${runName}.json`),JSON.stringify(result,null,2));await page.screenshot({path:path.join(root,'test-results',`performance-${runName}.png`)});
  const closed=app.waitForEvent('close');await page.getByRole('button',{name:'Close window',exact:true}).click();await closed;app=null;console.log(JSON.stringify(result));console.log('PASS performance workload, compact edits, long-list navigation and durable close');
 }catch(error){console.error(error);process.exitCode=1;if(page&&!page.isClosed())await page.screenshot({path:path.join(root,'test-results',`performance-${runName}-failure.png`)}).catch(()=>{});if(app)await app.close().catch(()=>{});}
})();
