import {test} from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {UpdateController}=require('../core/update-controller.cjs');
const {CloseCoordinator}=require('../core/close-coordinator.cjs');
const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};};
class Updater extends EventEmitter{
  constructor(){super();this.check=deferred();this.download=deferred();this.checks=0;this.downloads=0;this.installs=0;}
  checkForUpdates(){this.checks++;return this.check.promise;}
  downloadUpdate(){this.downloads++;return this.download.promise;}
  quitAndInstall(){this.installs++;if(this.installError)throw this.installError;}
}
function setup(options={}){
  const clients=[];let preparations=0,failures=0;
  const controller=new UpdateController({version:'1.2.0',createUpdater:()=>{const client=new Updater();clients.push(client);return client;},prepareInstall:()=>preparations++,installFailed:()=>failures++,...options});
  return {controller,clients,get preparations(){return preparations;},get failures(){return failures;}};
}
async function available(s){const check=s.controller.check();s.clients.at(-1).check.resolve({updateInfo:{version:'1.3.0',releaseNotes:'A useful improvement.'}});await check;return s.clients.at(-1);}
async function ready(s){const client=await available(s),download=s.controller.download();client.emit('update-downloaded',{version:'1.3.0'});client.download.resolve(['verified-installer']);await download;return client;}

test('update requests coalesce; download stays manual and integrity confirmation is required',async()=>{
  const s=setup(),first=s.controller.check(),second=s.controller.check(),client=s.clients[0];assert.equal(first,second);assert.equal(client.checks,1);
  client.check.resolve({updateInfo:{version:'1.3.0'}});await first;assert.equal(s.controller.snapshot().phase,'available');assert.equal(client.autoDownload,false);assert.equal(client.autoInstallOnAppQuit,false);assert.equal(client.downloads,0);
  const download=s.controller.download();assert.equal(download,s.controller.download());assert.equal(client.downloads,1);
  client.emit('download-progress',{total:100,transferred:140});assert.deepEqual(s.controller.snapshot().progress,{total:100,transferred:100});
  client.download.resolve(['unconfirmed-file']);await download;assert.equal(s.controller.snapshot().phase,'error');assert.match(s.controller.snapshot().error.message,/verified/);s.controller.requestInstall();assert.equal(client.installs,0);
});
test('a failed generation cannot replace a retry or leak late events into its download',async()=>{
  const s=setup(),old=s.controller.check(),a=s.clients[0];a.emit('error',new Error('Offline'));
  const retry=s.controller.check(),b=s.clients[1];a.emit('download-progress',{total:10,transferred:10});a.emit('error',new Error('Late failure'));a.check.resolve({updateInfo:{version:'99.0.0'}});await old;assert.equal(s.controller.snapshot().phase,'checking');
  b.check.resolve({updateInfo:{version:'1.3.0'}});await retry;const download=s.controller.download();a.emit('update-downloaded',{version:'1.3.0'});b.download.resolve([]);await download;assert.equal(s.controller.snapshot().phase,'error');assert.equal(s.controller.snapshot().candidate,null);
});
test('restart requires a verified package and a separate successful preflight',async()=>{
  const s=setup();s.controller.requestInstall();assert.equal(s.preparations,0);
  const client=await ready(s);assert.equal(s.controller.snapshot().phase,'ready');assert.equal(client.installs,0);
  await s.controller.check();assert.equal(s.clients.length,1,'A downloaded package must survive a repeated Check action');
  s.controller.requestInstall();s.controller.requestInstall();assert.equal(s.preparations,1);assert.equal(client.installs,0);
  s.controller.preparationFailed(new Error('Database is locked'));assert.equal(s.controller.snapshot().phase,'ready');assert.match(s.controller.snapshot().error.message,/locked/);
  s.controller.requestInstall();s.controller.installPrepared();assert.equal(client.installs,1);assert.equal(s.controller.snapshot().phase,'installing');
});
test('installer errors retain the verified package and restore a retryable ready phase',async()=>{
  const s=setup(),client=await ready(s);client.installError=new Error('Installer could not start');s.controller.requestInstall();s.controller.installPrepared();assert.equal(s.failures,1);assert.equal(s.controller.snapshot().phase,'ready');assert.match(s.controller.snapshot().error.message,/Installer/);
});
test('stable updates reject equal, older and prerelease versions; unsupported builds do no network work',async()=>{
  for(const version of ['1.2.0','1.1.0','2.0.0-beta.1']){
    const s=setup(),check=s.controller.check();s.clients[0].check.resolve({updateInfo:{version}});await check;assert.equal(s.controller.snapshot().phase,'current');assert.equal(s.controller.snapshot().candidate,null);
  }
  const s=setup({unsupported:'Use the installer'});await s.controller.check();await s.controller.download();s.controller.requestInstall();assert.equal(s.clients.length,0);assert.equal(s.controller.snapshot().phase,'unsupported');
});
test('close intents consume exact acknowledgments once and invalidate canceled IDs',()=>{
  const close=new CloseCoordinator(),first=close.request('update');assert.equal(close.request('quit').id,first.id);assert.equal(close.request('update').fresh,false);assert.equal(close.finish('stale'),null);
  close.cancel(first.id);const second=close.request('update');assert.notEqual(first.id,second.id);assert.equal(close.finish(first.id),null);assert.equal(close.cancel(first.id),null);assert.equal(close.pending.id,second.id);
  assert.equal(close.finish(second.id).kind,'update');assert.equal(close.finish(second.id),null);close.cancel(second.id);close.request('quit');assert.throws(()=>close.request('update'),/already closing/);
});
test('startup check and verified download each wait indefinitely for the next explicit action',async()=>{
  const s=setup(),client=await available(s);await new Promise(resolve=>setImmediate(resolve));
  assert.equal(client.downloads,0);assert.equal(s.preparations,0);assert.equal(s.controller.snapshot().phase,'available');
  const download=s.controller.download();assert.equal(download,s.controller.download());assert.equal(client.downloads,1);
  client.emit('update-downloaded',{version:'1.3.0'});client.download.resolve(['verified-installer']);await download;await new Promise(resolve=>setImmediate(resolve));
  assert.equal(s.controller.snapshot().phase,'ready');assert.equal(s.preparations,0);assert.equal(client.installs,0);assert.equal(client.autoInstallOnAppQuit,false);
  await s.controller.check();assert.equal(s.preparations,0);assert.equal(s.controller.snapshot().phase,'ready');
  s.controller.requestInstall();assert.equal(s.preparations,1);s.controller.preparationFailed(new Error('Save failed'));await new Promise(resolve=>setImmediate(resolve));assert.equal(s.controller.snapshot().phase,'ready');assert.equal(s.preparations,1);
  s.controller.requestInstall();s.controller.installPrepared();assert.equal(client.installs,1);
});
