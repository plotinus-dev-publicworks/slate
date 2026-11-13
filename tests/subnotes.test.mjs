import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';import {Store} from '../core/store.mjs';
import {emptyState,transition,revision,assertInvariants,activeNoteId,subnoteTabs,sidebarSections,sidebarTree,effectiveStatus,effectiveGroupId,notePath,descendantIds,searchNotes,migrateState} from '../core/model.mjs';
const command=(type,payload={})=>({id:crypto.randomUUID(),at:'2026-11-13T12:00:00Z',type,payload});
const apply=(s,type,payload)=>{const next=transition(s,command(type,payload));assertInvariants(next);return next;};
const add=(s,id,parentId=null,text=id)=>apply(s,'NEW',{noteId:id,parentId,text});
const edit=(s,id,text)=>apply(s,'EDIT',{id,base:s.notes[id].head,text,after:{anchor:text.length,head:text.length}});

test('nested notes own text, undo, cursor and remembered root/child navigation independently',()=>{
 let s=add(emptyState(),'root');s=add(s,'child','root');s=edit(s,'child','child changed');s=add(s,'grandchild','child');s=apply(s,'VIEW',{id:'grandchild',view:{head:3,anchor:3,scroll:2}});
 assert.equal(activeNoteId(s),'grandchild');assert.deepEqual(s.workspace.tabs,['root']);assert.deepEqual(notePath(s,'grandchild').map(n=>n.id),['root','child','grandchild']);
 s=add(s,'other');s=apply(s,'FOCUS_TAB',{id:'root'});assert.equal(activeNoteId(s),'grandchild');assert.equal(s.workspace.views.grandchild.head,3);
 s=apply(s,'OPEN',{id:'child'});assert.equal(activeNoteId(s),'child');assert.deepEqual(subnoteTabs(s,'child'),{tabs:['grandchild'],active:null});
 s=apply(s,'UNDO',{id:'child'});assert.equal(revision(s,'child').text,'child');assert.equal(revision(s,'root').text,'root');assert.equal(revision(s,'grandchild').text,'grandchild');
 s=apply(s,'REDO',{id:'child'});assert.equal(revision(s,'child').text,'child changed');s=apply(s,'OPEN',{id:'root'});assert.equal(activeNoteId(s),'root');assert.equal(subnoteTabs(s,'root').active,null);
});
test('subtab closure hides written notes, removes only blank leaf drafts, and protects blank parents',()=>{
 let s=add(emptyState(),'root',null,'');s=add(s,'written','root','Keep this');s=add(s,'blank','root','');s=apply(s,'CLOSE',{id:'blank'});assert.equal(s.notes.blank,undefined);assert.equal(activeNoteId(s),'written');
 s=apply(s,'CLOSE',{id:'written'});assert.ok(s.notes.written);assert.equal(activeNoteId(s),'root');assert.equal(s.workspace.subtabs.root,undefined);
 s=apply(s,'CLOSE',{id:'root'});assert.ok(s.notes.root&&s.notes.written);s=apply(s,'OPEN',{id:'written'});assert.equal(activeNoteId(s),'written');
 s=edit(s,'written','');s=apply(s,'CLOSE',{id:'written'});assert.ok(s.notes.written,'recoverable text history protects an emptied note');
 s=add(s,'second','root');s=add(s,'third','root');s=apply(s,'REORDER',{id:'third',index:0});assert.deepEqual(subnoteTabs(s,'root').tabs,['third','second']);assert.deepEqual(s.workspace.tabs,['root']);
});
test('sidebar hierarchy, expansion, family recency, group and pin derive from parent links',()=>{
 let s=apply(emptyState(),'GROUP_NEW',{id:'g',name:'Work'});s=add(s,'a');s=add(s,'b','a');s=add(s,'c','b');s=add(s,'other');s=edit(s,'c','recent child');
 assert.deepEqual(sidebarSections(s).recent.map(n=>n.id),['a','other']);assert.deepEqual(sidebarTree(s,[s.notes.a]).map(row=>[row.id,row.depth]),[['a',0],['b',1],['c',2]]);
 s=apply(s,'TREE_EXPAND',{id:'a',expanded:false});assert.deepEqual(sidebarTree(s,[s.notes.a]).map(row=>row.id),['a']);assert.equal(activeNoteId(s),'other');
 s=apply(s,'MOVE',{id:'c',groupId:'g'});s=apply(s,'PIN',{id:'c',value:true});assert.equal(effectiveGroupId(s,'c'),'g');assert.equal(s.notes.c.groupId,null);assert.equal(s.notes.c.pinned,false);assert.deepEqual(sidebarSections(s).pinned.map(n=>n.id),['a']);
 s=apply(s,'SIDEBAR',{scope:'group:g'});assert.ok(searchNotes(s,'recent','group:g').some(n=>n.id==='c'));s=apply(s,'OPEN',{id:'c'});assert.ok(s.workspace.expandedNotes.includes('a'));
});
test('moving branches and promoting children repairs tab ownership while preserving the selected body',()=>{
 let s=apply(emptyState(),'GROUP_NEW',{id:'g',name:'Work'});s=add(s,'a');s=apply(s,'MOVE',{id:'a',groupId:'g'});s=add(s,'b','a');s=add(s,'c','b');s=add(s,'dest');s=apply(s,'OPEN',{id:'c'});
 const before=JSON.stringify(s);assert.throws(()=>transition(s,command('REPARENT',{id:'a',parentId:'c'})),/itself/);assert.equal(JSON.stringify(s),before);
 s=apply(s,'REPARENT',{id:'b',parentId:'dest'});assert.equal(activeNoteId(s),'c');assert.equal(s.workspace.active,'dest');assert.deepEqual(subnoteTabs(s,'dest').tabs,['b']);assert.equal(subnoteTabs(s,'a').tabs.length,0);assert.equal(effectiveGroupId(s,'c'),null);
 s=apply(s,'REPARENT',{id:'b',parentId:null});assert.equal(activeNoteId(s),'c');assert.equal(s.workspace.active,'b');assert.ok(s.workspace.tabs.includes('b'));assert.equal(s.notes.b.pinned,false);
 s=apply(s,'REPARENT',{id:'a',parentId:'dest'});assert.equal(s.notes.a.groupId,null);assert.equal(s.notes.a.pinned,false);assert.equal(activeNoteId(s),'c');
 s=apply(s,'MOVE',{id:'a',groupId:'g'});s=apply(s,'REPARENT',{id:'a',parentId:null});assert.equal(s.notes.a.groupId,'g');assert.equal(s.notes.dest.groupId,'g');
 assert.equal(apply(s,'REPARENT',{id:'a',parentId:null}),s);
});
test('inherited lifecycle closes hidden tabs, preserves independent child choices, and purges the full subtree',()=>{
 let s=add(emptyState(),'a');s=add(s,'b','a');s=add(s,'c','b');s=add(s,'d','a');s=apply(s,'STATUS',{id:'b',status:'archived'});s=apply(s,'STATUS',{id:'a',status:'trashed'});
 assert.equal(s.workspace.active,null);assert.equal(effectiveStatus(s,'c'),'trashed');assert.equal(searchNotes(s,'c').length,0);assert.equal(searchNotes(s,'','trash').length,4);
 for(const type of ['OPEN','UNDO','REDO'])assert.throws(()=>transition(s,command(type,{id:'c'})),/Restore/);assert.throws(()=>edit(s,'c','bad'),/read-only/);assert.throws(()=>add(s,'bad','c'),/Restore/);
 s=apply(s,'STATUS',{id:'a',status:'active'});assert.equal(effectiveStatus(s,'c'),'archived');assert.equal(s.notes.b.status,'archived');assert.equal(effectiveStatus(s,'d'),'active');
 s=apply(s,'STATUS',{id:'a',status:'trashed'});s=apply(s,'STATUS',{id:'c',status:'active'});assert.equal(effectiveStatus(s,'c'),'active');assert.equal(s.notes.a.status,'active');assert.equal(s.notes.b.status,'active');
 s=apply(s,'STATUS',{id:'b',status:'trashed'});s=apply(s,'PURGE',{id:'b'});assert.deepEqual(Object.keys(s.notes).sort(),['a','d']);assert.ok(!Object.values(s.revisions).some(r=>['b','c'].includes(r.noteId)));assert.ok(!s.workspace.expandedNotes.includes('b'));
 s=apply(s,'STATUS',{id:'a',status:'trashed'});s=apply(s,'PURGE',{id:'a'});assert.deepEqual(s.notes,{});assert.deepEqual(s.workspace.subtabs,{});assert.deepEqual(s.workspace.views,{});
});
test('absolute expansion setters and disjoint branch metadata commute and leave previous snapshots untouched',()=>{
 let s=add(emptyState(),'a');s=add(s,'b','a');s=add(s,'x');const before=JSON.stringify(s),a=command('TREE_EXPAND',{id:'a',expanded:false}),b=command('PIN',{id:'x',value:true});
 assert.deepEqual(transition(transition(s,a),b),transition(transition(s,b),a));const next=transition(s,a);assert.equal(transition(next,a),next);assert.equal(JSON.stringify(s),before);
});
test('hierarchy and subtab invariants reject cycles, dangling parents, duplicate and foreign child tabs',()=>{
 let s=add(emptyState(),'a');s=add(s,'b','a');s=add(s,'x');
 for(const corrupt of [x=>x.notes.a.parentId='b',x=>x.notes.b.parentId='missing',x=>x.workspace.subtabs.a.tabs.push('b'),x=>x.workspace.subtabs.a.tabs.push('x'),x=>x.workspace.subtabs.a.active='x',x=>x.notes.b.groupId='missing']){const x=structuredClone(s);corrupt(x);assert.throws(()=>assertInvariants(x));}
});
test('mixed hierarchy operations preserve invariants through repeated moves, close, restore and purge',()=>{
 let s=emptyState(),seed=31;const rand=n=>{seed=(seed*1664525+1013904223)>>>0;return seed%n;};
 for(let i=0;i<500;i++){const ids=Object.keys(s.notes),id=ids[rand(ids.length)]||null,target=ids[rand(ids.length)]||null,op=rand(9);try{if(op===0||!id)s=add(s,`n${i}`,target&&effectiveStatus(s,target)==='active'&&rand(2)?target:null);else if(op===1)s=apply(s,'REPARENT',{id,parentId:rand(2)?target:null});else if(op===2)s=apply(s,'OPEN',{id});else if(op===3)s=apply(s,'CLOSE',{id});else if(op===4)s=apply(s,'STATUS',{id,status:['active','archived','trashed'][rand(3)]});else if(op===5)s=apply(s,'TREE_EXPAND',{id,expanded:Boolean(rand(2))});else if(op===6)s=edit(s,id,`text ${i}`);else if(op===7)s=apply(s,'PURGE',{id});else s=apply(s,'PIN',{id,value:Boolean(rand(2))});}catch(error){assert.match(error.message,/Restore|restored|itself|read-only|Only notes/);}assertInvariants(s);}
});
test('SQLite restart and duplicate command retries preserve the entire hierarchy and tab state',()=>{
 const dir=mkdtempSync(join(tmpdir(),'slate-subnotes-')),file=join(dir,'library.sqlite');let store=new Store(file);
 try{for(const payload of [{noteId:'root',text:'main'},{noteId:'child',parentId:'root',text:'child body'},{noteId:'grand',parentId:'child',text:'nested body'}])store.dispatch(command('NEW',payload));const move=command('REPARENT',{id:'grand',parentId:'root'});const locked=new DatabaseSync(file);locked.exec('BEGIN IMMEDIATE');const prior=JSON.stringify(store.state);assert.throws(()=>store.dispatch(move),/locked/);assert.equal(JSON.stringify(store.state),prior);locked.exec('ROLLBACK');locked.close();store.dispatch(move);assert.ok(store.dispatch(move).duplicate);store.dispatch(command('TREE_EXPAND',{id:'root',expanded:false}));const before=structuredClone(store.state);store.close();store=new Store(file);assert.deepEqual(store.state,before);assertInvariants(store.state);assert.equal(activeNoteId(store.state),'grand');assert.equal(revision(store.state,'grand').text,'nested body');assert.ok(store.dispatch(move).duplicate);
 }finally{store.close();rmSync(dir,{recursive:true,force:true});}
});
test('schema 3 migration backs up original flat records and preserves text, history, views, custom appearance and widths',()=>{
 const dir=mkdtempSync(join(tmpdir(),'slate-flat-')),file=join(dir,'library.sqlite');let store=new Store(file);
 try{store.dispatch(command('NEW',{noteId:'old',text:'Original text'}));store.dispatch(command('EDIT',{id:'old',base:store.state.notes.old.head,text:'Changed text',after:{head:3,anchor:3}}));store.dispatch(command('PREF',{theme:'forest',fontSize:21}));const state=structuredClone(store.state),revisions=state.revisions;store.close();store=null;delete state.revisions;state.schemaVersion=3;delete state.notes.old.parentId;delete state.workspace.subtabs;delete state.workspace.expandedNotes;state.workspace.sidebarWidth=248;
 const db=new DatabaseSync(file);db.prepare('UPDATE library SET payload=? WHERE id=1').run(JSON.stringify(state));db.close();store=new Store(file);assert.equal(store.state.schemaVersion,4);assert.equal(store.state.notes.old.parentId,null);assert.deepEqual(store.state.revisions,revisions);assert.equal(store.state.workspace.sidebarWidth,320);assert.deepEqual(store.state.workspace.views,state.workspace.views);assert.deepEqual(store.state.prefs,state.prefs);assert.deepEqual(store.state.workspace.tabs,state.workspace.tabs);
 const backup=new DatabaseSync(store.backups()[0].path,{readOnly:true});assert.deepEqual(JSON.parse(backup.prepare('SELECT payload FROM library WHERE id=1').get().payload),state);backup.close();assert.equal(migrateState({...state,workspace:{...state.workspace,sidebarWidth:377}}).workspace.sidebarWidth,377);const seq=store.state.seq;store.close();store=new Store(file);assert.equal(store.state.seq,seq);assert.equal(store.backups().length,1);
 }finally{store?.close();rmSync(dir,{recursive:true,force:true});}
});
