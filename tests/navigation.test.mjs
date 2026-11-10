import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {emptyState,transition,revision,isEmptyDraft,sidebarSections,searchNotes,assertInvariants} from '../core/model.mjs';
import {Store} from '../core/store.mjs';
const command=(type,payload={})=>({id:crypto.randomUUID(),at:new Date().toISOString(),type,payload});
const apply=(s,type,payload)=>{const next=transition(s,command(type,payload));assertInvariants(next);return next;};
const edit=(s,id,text)=>apply(s,'EDIT',{id,base:s.notes[id].head,text});
test('closing blank drafts deletes their records and revisions atomically, retaining meaningful history',()=>{
  let s=apply(emptyState(),'NEW',{noteId:'kept',text:'Keep this'});
  s=apply(s,'NEW',{noteId:'blank',text:' \n\t'});s=edit(s,'blank','\n');assert.ok(isEmptyDraft(s,'blank'));
  s=apply(s,'CLOSE',{id:'blank'});assert.equal(s.notes.blank,undefined);assert.equal(s.workspace.views.blank,undefined);assert.ok(!Object.values(s.revisions).some(r=>r.noteId==='blank'));assert.equal(s.workspace.active,'kept');assert.equal(apply(s,'CLOSE',{id:'blank'}),s);
  s=apply(s,'NEW',{noteId:'history'});s=edit(s,'history','An idea worth recovering');s=apply(s,'UNDO',{id:'history'});assert.equal(revision(s,'history').text,'');assert.equal(isEmptyDraft(s,'history'),false);s=apply(s,'CLOSE',{id:'history'});assert.ok(s.notes.history);
  s=apply(s,'NEW',{noteId:'named',title:'A deliberate title'});s=apply(s,'CLOSE',{id:'named'});assert.ok(s.notes.named);
  s=apply(s,'NEW',{noteId:'archive'});s=apply(s,'STATUS',{id:'archive',status:'archived'});s=apply(s,'CLOSE',{id:'archive'});s=apply(s,'STATUS',{id:'archive',status:'active'});assert.ok(isEmptyDraft(s,'archive'));assert.equal(apply(s,'CLOSE',{id:'archive'}),s,'closed library records are not cleanup targets');
  s=apply(s,'NEW',{noteId:'typed'});s=edit(s,'typed','The last input before close');s=apply(s,'CLOSE',{id:'typed'});assert.equal(revision(s,'typed').text,'The last input before close');
});
test('pinned and recent are disjoint ordered projections, independent of global search',()=>{
  let s=apply(emptyState(),'GROUP_NEW',{id:'work',name:'Work'});
  for(const id of ['a','b','c','d'])s=apply(s,'NEW',{noteId:id,text:`needle ${id}`,groupId:id==='d'?null:'work'});
  s=apply(s,'PIN',{id:'b',value:true});s=apply(s,'PIN',{id:'d',value:true});s=apply(s,'STATUS',{id:'c',status:'archived'});
  assert.deepEqual(sidebarSections(s).pinned.map(n=>n.id),['d','b']);assert.deepEqual(sidebarSections(s).recent.map(n=>n.id),['a']);
  s=apply(s,'SIDEBAR',{query:'absent',scope:'group:work'});assert.deepEqual(sidebarSections(s).pinned.map(n=>n.id),['b']);assert.deepEqual(sidebarSections(s).recent.map(n=>n.id),['a']);
  assert.deepEqual(searchNotes(s,'needle','all').map(n=>n.id),['d','c','b','a']);s=apply(s,'STATUS',{id:'d',status:'trashed'});assert.ok(!searchNotes(s,'needle','all').some(n=>n.id==='d'));
  s=apply(s,'PIN',{id:'b',value:false});assert.deepEqual(sidebarSections(s).pinned,[]);assert.deepEqual(sidebarSections(s).recent.map(n=>n.id),['b','a']);
  s=apply(s,'SIDEBAR',{scope:'recent'});assert.equal(s.workspace.query,'absent');
});
test('blank close rollback, retry deduplication, and app-close persistence use the same store authority',()=>{
  const dir=mkdtempSync(join(tmpdir(),'slate-close-')),file=join(dir,'library.sqlite');let store=new Store(file);
  try{store.dispatch(command('NEW',{noteId:'blank'}));const pending=command('CLOSE',{id:'blank'}),other=new DatabaseSync(file);other.exec('BEGIN IMMEDIATE');assert.throws(()=>store.dispatch(pending),/locked/);assert.ok(store.state.notes.blank);other.exec('ROLLBACK');other.close();
    store.dispatch(pending);assert.equal(store.state.notes.blank,undefined);assert.equal(store.db.prepare('SELECT count(*) AS n FROM revisions').get().n,0);
    store.dispatch(command('NEW',{noteId:'blank'}));assert.ok(store.dispatch(pending).duplicate);assert.ok(store.state.notes.blank);const before=structuredClone(store.state);store.close();store=new Store(file);assert.deepEqual(store.state,before);
  }finally{store.close();rmSync(dir,{recursive:true,force:true});}
});
test('schema 2 navigation upgrades without changing deliberate appearance, note content, or search',()=>{
  const dir=mkdtempSync(join(tmpdir(),'slate-scope-')),file=join(dir,'library.sqlite');
  try{const initial=new Store(file);initial.dispatch(command('NEW',{noteId:'a',text:'Preserve this'}));const old=structuredClone(initial.state);initial.close();delete old.revisions;old.schemaVersion=2;old.workspace.scope='pinned';old.workspace.query='last search';old.prefs={...old.prefs,theme:'dark',font:'sans',fontSize:16};const db=new DatabaseSync(file);db.prepare('UPDATE library SET payload=? WHERE id=1').run(JSON.stringify(old));db.close();
    const upgraded=new Store(file);assert.equal(upgraded.state.schemaVersion,3);assert.equal(upgraded.state.seq,old.seq+1);assert.equal(upgraded.state.workspace.scope,'recent');assert.equal(upgraded.state.workspace.query,'last search');assert.deepEqual(upgraded.state.prefs,old.prefs);assert.equal(revision(upgraded.state,'a').text,'Preserve this');assert.equal(upgraded.backups().length,1);upgraded.close();
  }finally{rmSync(dir,{recursive:true,force:true});}
});
