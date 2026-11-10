import {chromium} from '@playwright/test';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {join,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createServer} from 'node:http';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {pose,phase,logoSvg,DURATION} from './build-red-thread-logo.mjs';

const root=join(dirname(fileURLToPath(import.meta.url)),'..','design','slate-logos','red-thread-v2');
const frames=join(root,'frames');mkdirSync(frames,{recursive:true});
for(let i=0;i<=960;i++){
  const p=pose(i/120);assert.ok(p.showFront+p.showBack<=1,'Only one cover face may be visible.');
  if(p.open>0)assert.equal(p.loose,1,'Ribbon must be untied before opening.');
}
assert.deepEqual(pose(0),pose(8));
assert.equal(logoSvg({animated:false,time:0}),logoSvg({animated:false,time:8}));
assert.equal(pose(2.32).open,1);assert.equal(pose(4.64).open,1);
const server=createServer((req,res)=>{
  if(req.url==='/'||req.url==='/index.html'){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});res.end(readFileSync(join(root,'index.html')));}
  else if(req.url==='/logo.svg'){res.writeHead(200,{'Content-Type':'image/svg+xml'});res.end(readFileSync(join(root,'slate-red-thread-open-write.svg')));}
  else if(req.url==='/icon.svg'){res.writeHead(200,{'Content-Type':'image/svg+xml'});res.end(readFileSync(join(root,'..','..','..','build','icon.svg')));}
  else {res.writeHead(404);res.end();}
});await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
let browser;
const errors=[];let finalInk;
try{
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',headless:true,args:['--no-sandbox','--disable-dev-shm-usage'],env:{...process.env,XDG_CACHE_HOME:process.env.XDG_CACHE_HOME||'/workspace/.cache'}});
  const page=await browser.newPage({viewport:{width:820,height:1000},deviceScaleFactor:1,reducedMotion:'no-preference'});page.on('pageerror',e=>errors.push(e.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/`);await page.locator('#hero>svg').waitFor();
  assert.equal(await page.locator('#hero .animated svg').first().evaluate(el=>getComputedStyle(el).overflow),'hidden','Sprite viewports must clip the unused artwork layers.');
  const seek=async t=>{await page.evaluate(t=>{window.setLogoTime(t);return new Promise(requestAnimationFrame);},t);};
  const inkCount=()=>page.locator('#hero .animated .letter').evaluateAll(els=>els.filter(el=>Number(getComputedStyle(el).opacity)>.5).length);
  const opacity=part=>page.locator(`#hero .animated [data-part="${part}"]`).evaluate(el=>Number(getComputedStyle(el).opacity));
  await seek(0);assert.equal(await opacity('front-face'),1);assert.equal(await opacity('inside-left'),0);
  await page.locator('#capture').screenshot({path:join(root,'01-closed.png')});
  await page.getByRole('button',{name:'Open',exact:true}).click();assert.equal(await opacity('front-face'),0);assert.equal(await opacity('inside-left'),1);assert.equal(await inkCount(),0);
  await page.locator('#capture').screenshot({path:join(root,'02-open.png')});
  await page.getByRole('button',{name:'Writing',exact:true}).click();const partial=await inkCount();assert.ok(partial>0);
  await page.locator('#capture').screenshot({path:join(root,'03-writing.png')});
  await page.getByRole('button',{name:'Finished',exact:true}).click();finalInk=await inkCount();assert.ok(finalInk>partial);assert.equal(finalInk,await page.locator('#hero .animated .letter').count());
  await page.locator('#capture').screenshot({path:join(root,'04-finished.png')});
  await page.getByRole('button',{name:/Play/}).click();assert.equal(await page.locator('#hero>svg').evaluate(el=>el.animationsPaused()),false);
  await page.getByRole('button',{name:/Pause/}).click();assert.equal(await page.locator('#hero>svg').evaluate(el=>el.animationsPaused()),true);
  await page.getByLabel('Preview background').selectOption('paper');await seek(5.2);await page.locator('#capture').screenshot({path:join(root,'05-paper.png')});await page.getByLabel('Preview background').selectOption('');
  // Use the exported SVG as an image, as it will be used in the desktop header.
  const imagePage=await browser.newPage({viewport:{width:400,height:340},reducedMotion:'no-preference'});
  await imagePage.goto(`http://127.0.0.1:${server.address().port}/logo.svg`);await imagePage.screenshot({path:join(root,'svg-standalone-check.png'),omitBackground:true});await imagePage.close();
  const iconPage=await browser.newPage({viewport:{width:512,height:512}});await iconPage.goto(`http://127.0.0.1:${server.address().port}/icon.svg`);await iconPage.locator('svg').first().screenshot({path:join(root,'slate-icon.png'),omitBackground:true});writeFileSync(join(root,'..','..','..','build','icon.png'),readFileSync(join(root,'slate-icon.png')));await iconPage.close();
  for(let frame=0;frame<96;frame++){
    await seek(frame/12);
    await page.locator('#capture').screenshot({path:join(frames,String(frame).padStart(3,'0')+'.png')});
  }
  await page.emulateMedia({reducedMotion:'reduce'});await page.reload();assert.equal(await page.locator('#hero .animated').evaluate(el=>getComputedStyle(el).display),'none');assert.notEqual(await page.locator('#hero .still').evaluate(el=>getComputedStyle(el).display),'none');
  assert.deepEqual(errors,[]);
}finally{if(browser)await browser.close();server.close();}
execFileSync('ffmpeg',['-y','-loglevel','error','-framerate','12','-i',join(frames,'%03d.png'),'-filter_complex','[0:v]split[a][b];[a]palettegen=max_colors=256:stats_mode=full[p];[b][p]paletteuse=dither=none','-loop','0',join(root,'slate-red-thread-open-write.gif')],{stdio:'inherit'});
writeFileSync(join(root,'preview-checks.json'),JSON.stringify({loopSeconds:DURATION,frames:96,fps:12,completedInkPixels:finalInk,closedAndOpenFacesChecked:true,textAppearsProgressively:true,ribbonOffBeforeOpening:true,seamlessEndpoint:true,reducedMotionStill:true,pauseResumeAndSeek:true,rendererErrors:errors},null,2));
console.log('Verified cover opening, progressive writing, seamless loop, native SVG, reduced motion and controls. Rendered 8-second GIF.');
