import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {emptyState,transition,revision,resolveRevision,title,assertInvariants,searchNotes,backlinks} from '../core/model.mjs';
import {Store} from '../core/store.mjs';
const cmd=(type,payload={})=>({id:randomUUID(),at:'2026-11-09T12:00:00.000Z',type,payload});
const apply=(s,type,payload)=>{const next=transition(s,cmd(type,payload));assertInvariants(next);return next;};
const edit=(s,id,text)=>apply(s,'EDIT',{id,base:s.notes[id].head,text,after:{anchor:text.length,head:text.length}});
const temp=()=>mkdtempSync(join(tmpdir(),'margin-test-'));

test('closing every tab preserves library and cursor; reopen focuses one tab',()=>{
  let s=apply(emptyState(),'NEW',{noteId:'a',text:'A thought'});s=apply(s,'VIEW',{id:'a',view:{anchor:3,head:7,scroll:2}});s=apply(s,'CLOSE',{id:'a'});
  assert.equal(s.workspace.active,null);assert.equal(revision(s,'a').text,'A thought');
  s=apply(s,'OPEN',{id:'a'});s=apply(s,'OPEN',{id:'a'});assert.deepEqual(s.workspace.tabs,['a']);assert.equal(s.workspace.views.a.head,7);
});
test('editing an undone branch retains old versions and clears only redo',()=>{
  let s=apply(emptyState(),'NEW',{noteId:'a',text:'A'});s=edit(s,'a','AB');const abandoned=s.notes.a.head;
  s=apply(s,'UNDO',{id:'a'});assert.equal(revision(s,'a').text,'A');s=edit(s,'a','AC');
  assert.equal(revision(s,'a').text,'AC');assert.deepEqual(s.notes.a.redo,[]);assert.equal(resolveRevision(s,abandoned).text,'AB');
  s=apply(s,'RESTORE_VERSION',{id:'a',revisionId:abandoned});assert.equal(revision(s,'a').text,'AB');
  s=apply(s,'UNDO',{id:'a'});assert.equal(revision(s,'a').text,'AC');
});
test('renames share text history; restoring identical historical content creates a revision',()=>{
  let s=apply(emptyState(),'NEW',{noteId:'a',text:'First line'});const initial=s.notes.a.head;
  s=apply(s,'RENAME',{id:'a',title:'Custom'});assert.equal(title(s,'a'),'Custom');s=apply(s,'UNDO',{id:'a'});assert.equal(title(s,'a'),'First line');
  const count=Object.keys(s.revisions).length;s=apply(s,'RESTORE_VERSION',{id:'a',revisionId:initial});assert.equal(Object.keys(s.revisions).length,count+1);
});
test('deleting a group preserves active, archived, and trashed notes',()=>{
  let s=apply(emptyState(),'GROUP_NEW',{id:'g',name:'Ideas'});
  for(const id of ['a','b','c'])s=apply(s,'NEW',{noteId:id,groupId:'g',text:id});
  s=apply(s,'STATUS',{id:'b',status:'archived'});s=apply(s,'STATUS',{id:'c',status:'trashed'});s=apply(s,'GROUP_DELETE',{id:'g'});
  assert.equal(Object.keys(s.notes).length,3);for(const n of Object.values(s.notes))assert.equal(n.groupId,null);
  assert.equal(s.notes.b.status,'archived');assert.equal(s.notes.c.status,'trashed');
});
test('stale edits, duplicate groups and nontrashed purge are rejected atomically',()=>{
  let s=apply(emptyState(),'NEW',{noteId:'a',text:'hello'});const base=s.notes.a.head;s=edit(s,'a','hello!');
  assert.throws(()=>transition(s,cmd('EDIT',{id:'a',base,text:'stale'})),/changed/);
  s=apply(s,'GROUP_NEW',{id:'g',name:'  Ideas  '});assert.throws(()=>transition(s,cmd('GROUP_NEW',{name:'IDEAS'})),/already exists/);
  assert.throws(()=>transition(s,cmd('PURGE',{id:'a'})),/still in Trash/);assert.equal(revision(s,'a').text,'hello!');
});
test('daily identity survives rename, archive and trash, and cannot duplicate',()=>{
  let s=apply(emptyState(),'DAILY',{date:'2026-11-09'});const id=s.workspace.active;s=apply(s,'RENAME',{id,title:'Monday'});
  s=apply(s,'DAILY',{date:'2026-11-09'});assert.equal(Object.keys(s.notes).length,1);
  s=apply(s,'STATUS',{id,status:'trashed'});assert.throws(()=>transition(s,cmd('DAILY',{date:'2026-11-09'})),/Restore/);
  assert.throws(()=>transition(s,cmd('NEW',{dailyKey:'2026-11-09'})),/already exists/);
});
test('recency follows command order when wall clock runs backward',()=>{
  let s=apply(emptyState(),'NEW',{noteId:'a'});s=apply(s,'NEW',{noteId:'b'});
  s=transition(s,{...cmd('EDIT',{id:'a',base:s.notes.a.head,text:'later edit'}),at:'2020-01-01T00:00:00Z'});
  assert.equal(searchNotes(s,'','recent')[0].id,'a');
});
test('links use immutable IDs and remain observable after rename and trash',()=>{
  let s=apply(emptyState(),'NEW',{noteId:'a',text:'Target'});s=apply(s,'NEW',{noteId:'b',text:'See [Target](note:a)'});
  assert.deepEqual(backlinks(s,'a').map(n=>n.id),['b']);s=apply(s,'RENAME',{id:'a',title:'Renamed'});assert.equal(backlinks(s,'a').length,1);
  s=apply(s,'STATUS',{id:'a',status:'trashed'});assert.equal(revision(s,'b').text,'See [Target](note:a)');
});
test('selections clamp after shorter versions and do not split surrogate pairs',()=>{
  let s=apply(emptyState(),'NEW',{noteId:'a',text:'a😀b'});s=apply(s,'VIEW',{id:'a',view:{anchor:2,head:999,scroll:999}});
  assert.equal(s.workspace.views.a.anchor,1);assert.equal(s.workspace.views.a.head,4);s=edit(s,'a','x');assert.equal(s.workspace.views.a.scroll,1);
});
test('independent closures and pin setters commute in observable state',()=>{
  let s=emptyState();for(const id of ['a','b','c','d'])s=apply(s,'NEW',{noteId:id});s=apply(s,'OPEN',{id:'b'});
  const close=(s,a,b)=>apply(apply(s,'CLOSE',{id:a}),'CLOSE',{id:b});
  assert.deepEqual(close(s,'b','c'),close(s,'c','b'));
  const pin=(s,a,b)=>apply(apply(s,'PIN',{id:a,value:true}),'PIN',{id:b,value:true});
  assert.deepEqual(pin(s,'a','d'),pin(s,'d','a'));
});
test('durable restart preserves text, tabs, positions, preferences and undo branches',()=>{
  const dir=temp(),file=join(dir,'library.sqlite');let store=new Store(file);
  const create=cmd('NEW',{noteId:'a',text:'A'});store.dispatch(create);store.dispatch(cmd('EDIT',{id:'a',base:store.state.notes.a.head,text:'AB'}));store.dispatch(cmd('UNDO',{id:'a'}));
  store.dispatch(cmd('PREF',{theme:'forest',font:'mono'}));store.dispatch(cmd('VIEW',{id:'a',view:{anchor:1,head:1,scroll:0}}));
  const expected=structuredClone(store.state);store.close();store=new Store(file);assert.deepEqual(store.state,expected);
  store.dispatch(cmd('REDO',{id:'a'}));assert.equal(revision(store.state,'a').text,'AB');
  const seq=store.state.seq;assert.equal(store.dispatch(create).duplicate,true);assert.equal(store.state.seq,seq);assert.equal(Object.keys(store.state.notes).length,1);
  store.close();rmSync(dir,{recursive:true});
});
test('a locked database does not apply a command; retry commits exactly once',()=>{
  const dir=temp(),file=join(dir,'library.sqlite'),store=new Store(file),other=new DatabaseSync(file),c=cmd('NEW',{noteId:'a',text:'recover me'});
  other.exec('BEGIN IMMEDIATE');assert.throws(()=>store.dispatch(c),/locked/);assert.equal(store.state.notes.a,undefined);other.exec('ROLLBACK');other.close();
  store.dispatch(c);store.dispatch(c);assert.equal(Object.keys(store.state.notes).length,1);store.close();rmSync(dir,{recursive:true});
});
test('backup is an independently readable, consistent snapshot',()=>{
  const dir=temp(),store=new Store(join(dir,'library.sqlite'));store.dispatch(cmd('NEW',{noteId:'a',text:'snapshot'}));const {path}=store.backup();
  store.dispatch(cmd('EDIT',{id:'a',base:store.state.notes.a.head,text:'later'}));const copy=new Store(path);assert.equal(revision(copy.state,'a').text,'snapshot');assertInvariants(copy.state);copy.close();store.close();rmSync(dir,{recursive:true});
});
test('seeded mixed transition sequences maintain invariants',()=>{
  let s=emptyState(),seed=1942;const random=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/2**32;};
  for(let i=0;i<500;i++){
    const ids=Object.keys(s.notes),id=ids[Math.floor(random()*ids.length)],n=s.notes[id],which=Math.floor(random()*10);
    if(!id||which===0)s=apply(s,'NEW',{noteId:`n${i}`,text:`Note ${i}`});
    else if(which===1&&n.status!=='trashed')s=edit(s,id,revision(s,id).text+'\nmore');
    else if(which===2)s=apply(s,'PIN',{id,value:random()>.5});
    else if(which===3)s=apply(s,'STATUS',{id,status:['active','archived','trashed'][Math.floor(random()*3)]});
    else if(which===4)s=apply(s,'CLOSE',{id});
    else if(which===5&&n.status!=='trashed')s=apply(s,'OPEN',{id});
    else if(which===6&&n.status!=='trashed')s=apply(s,'UNDO',{id});
    else if(which===7&&n.status!=='trashed')s=apply(s,'REDO',{id});
    else if(which===8)s=apply(s,'VIEW',{id,view:{anchor:999,head:999,scroll:999}});
    else if(which===9&&n.status==='trashed')s=apply(s,'PURGE',{id});
    assertInvariants(s);
  }
});
test('lossless deltas preserve every version without full-note copies per keystroke',()=>{
  const original='A longer note. '.repeat(4000);let s=apply(emptyState(),'NEW',{noteId:'a',text:original}),expected=original;
  const versions=[];
  for(let i=0;i<200;i++){expected+=i%2?'🌱':'x';s=edit(s,'a',expected);versions.push([s.notes.a.head,expected]);}
  for(const [id,text] of versions)assert.equal(resolveRevision(s,id).text,text);
  assert.ok(JSON.stringify(s.revisions).length<300000,'history should store small edits, not 200 full snapshots');
  assert.throws(()=>{s.revisions[s.notes.a.head].patch.insert='mutation';},TypeError);
});
