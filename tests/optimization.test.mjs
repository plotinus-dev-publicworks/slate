import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,rmSync} from 'node:fs';import {join} from 'node:path';import {tmpdir} from 'node:os';import {createHash} from 'node:crypto';
import {emptyState,transition,revision,applyTextChanges,textDelta,title,noteSummary,links,sidebarSections,assertInvariants,textCacheStats} from '../core/model.mjs';
import {TextCache} from '../core/text-cache.mjs';import {Store} from '../core/store.mjs';
const c=(type,payload={})=>({id:crypto.randomUUID(),at:'2026-11-10T12:00:00Z',type,payload});
const stable=value=>Array.isArray(value)?value.map(stable):value&&typeof value==='object'?Object.fromEntries(Object.keys(value).sort().map(key=>[key,stable(value[key])])):value;
test('optimized transitions preserve every recorded 1.4 state, history graph and no-op sequence',()=>{
 const fixture=JSON.parse(readFileSync(new URL('./fixtures/model-1.4-observations.json',import.meta.url)));let s=emptyState();
 for(const command of fixture.commands){s=transition(s,command);assertInvariants(s);const legacy=structuredClone(s);legacy.schemaVersion=3;for(const n of Object.values(legacy.notes)){assert.equal(n.parentId,null);delete n.parentId;}delete legacy.workspace.subtabs;delete legacy.workspace.expandedNotes;delete legacy.workspace.navigation;assert.equal(legacy.workspace.sidebarWidth,320);legacy.workspace.sidebarWidth=248;const digest=createHash('sha256').update(JSON.stringify(stable(legacy))).digest('hex');assert.equal(digest,fixture.checkpoints[command.id],command.id+' '+command.type);}
});
test('compact replacements match full-text edits including canonical patches, Unicode, line endings and selections',()=>{
 let a=transition(emptyState(),c('NEW',{noteId:'a',text:'alpha😀\nbeta'})),b=a;
 for(let i=0;i<120;i++){
  const before=revision(a,'a').text,changes=i%2?[{from:0,to:Math.min(2,before.length),insert:'A\r\n'},{from:before.length,to:before.length,insert:'😀x'}]:[{from:before.length,to:before.length,insert:'more'}];
  let result=before;for(let j=changes.length-1;j>=0;j--){const x=changes[j];result=result.slice(0,x.from)+x.insert.replace(/\r\n?/g,'\n')+result.slice(x.to);}
  const command=c('EDIT',{id:'a',base:a.notes.a.head,changes,after:{anchor:result.length,head:result.length}});a=transition(a,command);b=transition(b,{...command,payload:{...command.payload,changes:undefined,text:result}});assert.deepEqual(a,b);assert.deepEqual(applyTextChanges(before,changes).patch,textDelta(before,result));assertInvariants(a);
 }
 const unchanged=a;for(const changes of [[{from:-1,to:0,insert:''}],[{from:4,to:3,insert:''}],[{from:0,to:1,insert:'x'},{from:0,to:2,insert:'y'}],[{from:0,to:999999,insert:''}],[{from:0,to:0,insert:1}]])assert.throws(()=>transition(a,c('EDIT',{id:'a',base:a.notes.a.head,changes})),/Invalid text/);
 assert.equal(a,unchanged);assert.throws(()=>transition(a,c('EDIT',{id:'a',base:'stale',changes:[]})),/changed/);assert.throws(()=>transition(a,c('EDIT',{id:'a',base:a.notes.a.head,changes:[],text:''})),/Ambiguous/);
});
test('metadata changes share untouched maps without mutating prior states or changing no-op identity',()=>{
 let s=transition(emptyState(),c('NEW',{noteId:'a',text:'Text'}));const original=JSON.stringify(s);
 const view=transition(s,c('VIEW',{id:'a',view:{head:2}}));assert.equal(view.revisions,s.revisions);assert.equal(view.notes,s.notes);assert.notEqual(view.workspace.views,s.workspace.views);assert.equal(JSON.stringify(s),original);
 const pin=transition(view,c('PIN',{id:'a',value:true}));assert.equal(pin.revisions,s.revisions);assert.notEqual(pin.notes,s.notes);assert.equal(s.notes.a.pinned,false);assert.equal(transition(pin,c('PIN',{id:'a',value:true})),pin);
 const pref=transition(pin,c('PREF',{theme:'forest'}));assert.equal(pref.notes,pin.notes);assert.equal(pref.revisions,pin.revisions);assert.equal(pref.workspace.views,pin.workspace.views);
});
test('text cache enforces byte and entry budgets, source identity, LRU eviction and oversize bypass',()=>{
 const cache=new TextCache({maxBytes:20,maxEntries:3}),source={};cache.set('a',source,'aaaa');cache.set('b',source,'bbbb');assert.equal(cache.get('a',source),'aaaa');cache.set('c',source,'cccc');assert.equal(cache.get('b',source),undefined);assert.equal(cache.stats().bytes,16);cache.set('huge',source,'x'.repeat(11));assert.equal(cache.get('huge',source),undefined);assert.ok(cache.stats().bytes<=20);assert.equal(cache.get('a',{}),undefined);assert.equal(cache.stats().bytes,8);
 let s=emptyState();for(let i=0;i<24;i++){s=transition(s,c('NEW',{noteId:String(i),text:'large'.repeat(60000)}));revision(s,String(i));}assert.ok(textCacheStats().bytes<=8*1024*1024);assert.ok(textCacheStats().entries<=32);assert.equal(revision(s,'0').text.length,300000);
});
test('derived metadata and sections invalidate correctly across edits, renames and lifecycle changes',()=>{
 let s=transition(emptyState(),c('NEW',{noteId:'a',text:'# Header\n\nA summary [link](note:other)'}));assert.equal(title(s,'a'),'Header');assert.match(noteSummary(s,'a'),/A summary/);assert.deepEqual(links(s,'a'),['other']);const old=s;
 s=transition(s,c('EDIT',{id:'a',base:s.notes.a.head,changes:[{from:0,to:revision(s,'a').text.length,insert:'New title\nNo links now'}]}));assert.equal(title(s,'a'),'New title');assert.deepEqual(links(s,'a'),[]);assert.equal(title(old,'a'),'Header');assert.equal(sidebarSections(s),sidebarSections(s));s=transition(s,c('PIN',{id:'a',value:true}));assert.equal(sidebarSections(s).pinned.length,1);s=transition(s,c('STATUS',{id:'a',status:'trashed'}));assert.equal(sidebarSections(s).pinned.length,0);
});
test('compact edits remain durable and operation retries preserve text exactly once',()=>{
 const dir=mkdtempSync(join(tmpdir(),'slate-compact-')),file=join(dir,'library.sqlite');let store=new Store(file);
 try{store.dispatch(c('NEW',{noteId:'a',text:'before'}));const command=c('EDIT',{id:'a',base:store.state.notes.a.head,changes:[{from:6,to:6,insert:' after'}]});store.dispatch(command);assert.ok(store.dispatch(command).duplicate);store.close();store=new Store(file);assert.equal(revision(store.state,'a').text,'before after');store.dispatch(c('UNDO',{id:'a'}));assert.equal(revision(store.state,'a').text,'before');store.dispatch(c('REDO',{id:'a'}));assert.equal(revision(store.state,'a').text,'before after');}finally{store.close();rmSync(dir,{recursive:true,force:true});}
});
