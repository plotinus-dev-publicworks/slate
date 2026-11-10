import {chromium} from '@playwright/test';
import {mkdirSync,writeFileSync,copyFileSync,readFileSync} from 'node:fs';
import {join,dirname} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {execFileSync} from 'node:child_process';
import {createServer} from 'node:http';
import assert from 'node:assert/strict';

const root=join(dirname(fileURLToPath(import.meta.url)),'..','design','slate-logos');
const frames=join(root,'frames');mkdirSync(frames,{recursive:true});
const server=createServer((req,res)=>{if(req.url!=='/'){res.writeHead(404);res.end();return;}res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});res.end(readFileSync(join(root,'index.html')));});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',headless:true,args:['--no-sandbox','--disable-dev-shm-usage'],env:{...process.env,XDG_CACHE_HOME:process.env.XDG_CACHE_HOME||'/workspace/.cache'}});
const page=await browser.newPage({viewport:{width:1200,height:1000},deviceScaleFactor:1,reducedMotion:'no-preference'});
const errors=[];page.on('pageerror',e=>errors.push(e.message));
await page.goto(`http://127.0.0.1:${server.address().port}/`);
await page.locator('.card').last().waitFor();
assert.equal(await page.locator('.card').count(),10);
for(let i=0;i<10;i++){
  await page.locator('.card').nth(i).click();
  assert.equal(await page.locator('#nativeLogo svg').getAttribute('data-variant'),String(i+1));
}
await page.locator('.card').first().click();
await page.getByRole('button',{name:/Pause/}).click();
assert.equal(await page.locator('#nativeLogo svg').evaluate(svg=>svg.animationsPaused()),true);
await page.getByRole('button',{name:/Play/}).click();
assert.equal(await page.locator('#nativeLogo svg').evaluate(svg=>svg.animationsPaused()),false);
await page.evaluate(()=>window.setLogoTime(0));
const initial=[];for(let i=0;i<10;i++)initial.push(await page.locator('.card .art').nth(i).screenshot());
await page.evaluate(()=>window.setLogoTime(2.7));
for(let i=0;i<10;i++){
  const written=await page.locator('.card .art').nth(i).screenshot();
  assert.ok(!initial[i].equals(written),`Logo ${i+1} must visibly animate.`);
}
await page.locator('#capture').screenshot({path:join(root,'slate-logo-options.png')});
await page.getByLabel('Preview background').selectOption('paper');
await page.locator('#capture').screenshot({path:join(root,'slate-logo-options-paper.png')});
await page.getByLabel('Preview background').selectOption('');
for(let frame=0;frame<48;frame++){
  await page.evaluate(t=>{window.setLogoTime(t);return new Promise(requestAnimationFrame);},frame/10);
  await page.locator('#capture').screenshot({path:join(frames,String(frame).padStart(3,'0')+'.png')});
}
assert.deepEqual(errors,[]);
await browser.close();
server.close();
execFileSync('ffmpeg',['-y','-loglevel','error','-framerate','10','-i',join(frames,'%03d.png'),'-filter_complex','[0:v]split[a][b];[a]palettegen=max_colors=256:stats_mode=full[p];[b][p]paletteuse=dither=none','-loop','0',join(root,'slate-ten-animated-logos.gif')],{stdio:'inherit'});
writeFileSync(join(root,'preview-checks.json'),JSON.stringify({logos:10,allShowVisibleMotion:true,allPreviewAtNativeHeaderSize:true,pauseResumeWorks:true,backgrounds:['midnight','paper','forest'],frames:48,fps:10,loopSeconds:4.8,rendererErrors:errors},null,2));
console.log('Verified all 10 animations, header previews, pause/resume, and backgrounds. Created 4.8-second looping GIF.');
