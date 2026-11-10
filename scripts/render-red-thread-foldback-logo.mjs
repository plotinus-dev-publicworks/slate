import {chromium} from '@playwright/test';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {createServer} from 'node:http';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {root,INTRO,LOOP,FPS,pose,scribbles} from './build-red-thread-foldback-logo.mjs';

const frames=join(root,'frames');mkdirSync(frames,{recursive:true});
const rest=pose(INTRO);
for(const t of [INTRO,INTRO+1,INTRO+LOOP,INTRO+LOOP*10,1e6])assert.deepEqual(pose(t),rest,'The cover and body must never restart or move after opening.');
assert.equal(rest.angle,360);assert.equal(rest.foreground,0);assert.equal(rest.background,1);assert.equal(rest.loose,1);
const server=createServer((req,res)=>{
  const file=req.url==='/'?'index.html':req.url==='/logo.svg'?'slate-red-thread-foldback.svg':null;
  if(!file){res.writeHead(404);res.end();return;}
  res.writeHead(200,{'Content-Type':file.endsWith('.html')?'text/html; charset=utf-8':'image/svg+xml'});res.end(readFileSync(join(root,file)));
});await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
let browser;const errors=[];let completedInk;
try{
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',headless:true,args:['--no-sandbox','--disable-dev-shm-usage'],env:{...process.env,XDG_CACHE_HOME:process.env.XDG_CACHE_HOME||'/workspace/.cache'}});
  const page=await browser.newPage({viewport:{width:820,height:1000},deviceScaleFactor:1,reducedMotion:'no-preference'});page.on('pageerror',e=>errors.push(e.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/`);await page.locator('#hero>svg').waitFor();
  const seek=async t=>page.evaluate(t=>{window.setLogoTime(t);return new Promise(requestAnimationFrame);},t);
  const opacity=part=>page.locator(`#hero .animated [data-part="${part}"]`).evaluate(el=>Number(getComputedStyle(el).opacity));
  const inkCount=()=>page.locator('#hero .animated .scribble').evaluateAll(els=>els.filter(el=>Number(getComputedStyle(el).opacity)>.5).length);
  assert.equal(await page.locator('#hero .animated [data-part="writing-surface"]').count(),1);
  assert.equal(await page.locator('#hero .animated .scribble').count(),4);
  assert.equal(await page.locator('#hero .animated [data-part="writing"] text').count(),0);
  assert.deepEqual(await page.locator('#hero .animated animateMotion').evaluateAll(els=>els.map(el=>el.getAttribute('path'))),scribbles.map(line=>line.d));
  assert.equal(await page.locator('#hero .intro-motion').evaluateAll(els=>els.every(el=>el.getAttribute('repeatCount')==='1'&&el.getAttribute('fill')==='freeze')),true);
  assert.equal(await page.locator('#hero [repeatCount="indefinite"]').evaluateAll(els=>els.every(el=>el.classList.contains('writing-motion')&&Boolean(el.closest('[data-part="writing"]')))),true);
  await seek(0);assert.equal(await opacity('cover-foreground'),1);await page.locator('#capture').screenshot({path:join(root,'01-closed.png')});
  await seek(1.65);await page.locator('#capture').screenshot({path:join(root,'02-folding-behind.png')});
  await page.getByRole('button',{name:'Open',exact:true}).click();assert.equal(await opacity('cover-foreground'),0);assert.equal(await opacity('cover-behind'),1);assert.equal(await inkCount(),0);
  const blank=await page.locator('#hero').screenshot();await page.locator('#capture').screenshot({path:join(root,'03-single-slate.png')});
  await seek(INTRO+2.3);const partial=await inkCount();assert.ok(partial>0);
  await page.getByRole('button',{name:'Finished',exact:true}).click();assert.equal(await page.locator('#hero .animated .scribble').evaluateAll(els=>els.every(el=>parseFloat(getComputedStyle(el).strokeDashoffset)<.001)),true);completedInk=await inkCount();assert.ok(completedInk>partial);assert.equal(completedInk,await page.locator('#hero .animated .scribble').count());await page.locator('#capture').screenshot({path:join(root,'04-writing-finished.png')});
  for(const cycle of [1,2,4]){
    await seek(INTRO+LOOP*cycle);assert.equal(await opacity('cover-foreground'),0);assert.equal(await inkCount(),0);
    assert.ok(blank.equals(await page.locator('#hero').screenshot()),'The open tablet must look identical at every writing-loop restart.');
  }
  await page.getByRole('button',{name:'Play writing loop',exact:true}).click();assert.equal(await page.locator('#hero>svg').evaluate(el=>el.animationsPaused()),false);await page.getByRole('button',{name:/Pause/}).click();
  await page.getByLabel('Preview background').selectOption('paper');await seek(INTRO+3.5);await page.locator('#capture').screenshot({path:join(root,'05-paper.png')});await page.getByLabel('Preview background').selectOption('');
  const introCount=await page.locator('#hero .intro-motion').count();
  for(let f=0;f<168;f++){
    await seek(f/FPS);await page.locator('#capture').screenshot({path:join(frames,String(f).padStart(3,'0')+'.png')});
  }
  await page.emulateMedia({reducedMotion:'reduce'});await page.reload();assert.equal(await page.locator('#hero .animated').evaluate(el=>getComputedStyle(el).display),'none');assert.notEqual(await page.locator('#hero .still').evaluate(el=>getComputedStyle(el).display),'none');
  assert.deepEqual(errors,[]);
  writeFileSync(join(root,'preview-checks.json'),JSON.stringify({introSeconds:INTRO,writingLoopSeconds:LOOP,coverFoldDegrees:360,singleWritingSurface:true,introRunsOnceAndFreezes:true,introAnimationCount:introCount,onlyWritingRepeats:true,geometryUnchangedAfterIntro:true,identicalRestartsChecked:4,completedScribbleLines:completedInk,reducedMotionStill:true,rendererErrors:errors},null,2));
}finally{if(browser)await browser.close();server.close();}
const palette='[0:v]split[a][b];[a]palettegen=max_colors=256:stats_mode=full[p];[b][p]paletteuse=dither=none';
// GIF cannot loop only a suffix. The full demonstration therefore plays once;
// a second GIF loops only the open-tablet writing, matching the steady state.
execFileSync('ffmpeg',['-y','-loglevel','error','-framerate',String(FPS),'-i',join(frames,'%03d.png'),'-filter_complex',palette,'-loop','-1',join(root,'slate-red-thread-foldback-once.gif')],{stdio:'inherit'});
execFileSync('ffmpeg',['-y','-loglevel','error','-framerate',String(FPS),'-start_number','36','-i',join(frames,'%03d.png'),'-frames:v','78','-filter_complex',palette,'-loop','0',join(root,'slate-red-thread-writing-only.gif')],{stdio:'inherit'});
assert.equal(readFileSync(join(root,'slate-red-thread-foldback-once.gif')).includes(Buffer.from('NETSCAPE2.0')),false,'The opening demonstration must not repeat.');
console.log('Verified one-time 360° fold behind, one writing surface, fixed open geometry, four cursive lines, repeating writing only, and reduced motion. Exported previews.');
