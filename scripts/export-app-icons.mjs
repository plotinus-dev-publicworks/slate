import {chromium} from '@playwright/test';
import {createServer} from 'node:http';
import {readFileSync,writeFileSync} from 'node:fs';
import {join,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=join(dirname(fileURLToPath(import.meta.url)),'..');
const source=readFileSync(join(root,'build','icon.svg'));
const server=createServer((req,res)=>{res.writeHead(200,{'Content-Type':'image/svg+xml'});res.end(source);});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
let browser;
try{
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',headless:true,args:['--no-sandbox','--disable-dev-shm-usage'],env:{...process.env,XDG_CACHE_HOME:process.env.XDG_CACHE_HOME||'/workspace/.cache'}});
  const page=await browser.newPage({viewport:{width:512,height:512}});
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  const svg=page.locator('svg').first();
  await svg.screenshot({path:join(root,'build','icon.png'),omitBackground:true});
  await svg.evaluate(el=>{el.setAttribute('width','256');el.setAttribute('height','256');});
  const png=await svg.screenshot({omitBackground:true});
  const header=Buffer.alloc(22);
  header.writeUInt16LE(1,2);header.writeUInt16LE(1,4);header.writeUInt16LE(1,10);header.writeUInt16LE(32,12);header.writeUInt32LE(png.length,14);header.writeUInt32LE(22,18);
  writeFileSync(join(root,'build','icon.ico'),Buffer.concat([header,png]));
  console.log('Exported 512px desktop PNG and 256px Windows ICO from the closed tablet pose.');
}finally{if(browser)await browser.close();server.close();}
