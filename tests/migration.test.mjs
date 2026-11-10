import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readdirSync,writeFileSync,mkdirSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {Store} from '../core/store.mjs';
import {emptyState,transition,revision,assertInvariants,migrateState} from '../core/model.mjs';
const c=(type,payload)=>({id:crypto.randomUUID(),at:new Date().toISOString(),type,payload});
test('collections preserve sidebar navigation and tabs, restore membership, and close when a note opens',()=>{
  let s=transition(emptyState(),c('GROUP_NEW',{id:'work',name:'Work'}));s=transition(s,c('NEW',{noteId:'a',text:'A note',groupId:'work'}));s=transition(s,c('NEW',{noteId:'b',text:'B note'}));s=transition(s,c('STATUS',{id:'b',status:'trashed'}));s=transition(s,c('SIDEBAR',{scope:'group:work',query:'A'}));
  const before=structuredClone(s.workspace);s=transition(s,c('COLLECTION',{kind:'trash'}));assert.equal(s.workspace.scope,before.scope);assert.equal(s.workspace.query,before.query);assert.deepEqual(s.workspace.tabs,before.tabs);
  s=transition(s,c('COLLECTION',{query:'B'}));assert.equal(s.workspace.query,'A');assert.equal(s.workspace.collection.query,'B');s=transition(s,c('STATUS',{id:'b',status:'active'}));assert.equal(s.workspace.collection.kind,'trash');
  s=transition(s,c('OPEN',{id:'a'}));assert.equal(s.workspace.collection,null);assertInvariants(s);assert.throws(()=>transition(s,c('SIDEBAR',{scope:'trash'})),/Invalid library scope/);
});
function legacy(path){
  const store=new Store(path);store.dispatch(c('NEW',{noteId:'n',text:'Keep this exact text and history.'}));store.dispatch(c('STATUS',{id:'n',status:'trashed'}));const state=structuredClone(store.state);store.close();
  delete state.revisions;state.schemaVersion=1;state.workspace.scope='trash';state.workspace.query='exact';delete state.workspace.collection;state.prefs={...state.prefs,theme:'dark',font:'sans',fontSize:16};
  const db=new DatabaseSync(path);db.prepare('UPDATE library SET payload=? WHERE id=1').run(JSON.stringify(state));db.close();return state;
}
test('schema migration backs up before an atomic snapshot change and runs only once',()=>{
  const dir=mkdtempSync(join(tmpdir(),'slate-migration-')),path=join(dir,'library.sqlite');
  try{const before=legacy(path),store=new Store(path);assert.equal(store.state.schemaVersion,2);assert.equal(store.state.seq,before.seq+1);assert.deepEqual(store.state.workspace.collection,{kind:'trash',query:'exact'});assert.equal(store.state.workspace.scope,'recent');assert.deepEqual([store.state.prefs.theme,store.state.prefs.font,store.state.prefs.fontSize],['paper','mono',18]);assert.equal(revision(store.state,'n').text,'Keep this exact text and history.');const seq=store.state.seq;store.close();
    const files=readdirSync(join(dir,'backups'));assert.equal(files.length,1);const backup=new DatabaseSync(join(dir,'backups',files[0]),{readOnly:true});const old=JSON.parse(backup.prepare('SELECT payload FROM library WHERE id=1').get().payload);backup.close();assert.deepEqual(old,before);
    const again=new Store(path);assert.equal(again.state.seq,seq);again.close();assert.equal(readdirSync(join(dir,'backups')).length,1);
    const custom={...before,prefs:{...before.prefs,theme:'forest',font:'serif',fontSize:22}};assert.deepEqual(migrateState(custom).prefs,custom.prefs);
  }finally{rmSync(dir,{recursive:true,force:true});}
});
test('a failed pre-migration backup leaves the schema-1 snapshot unchanged',()=>{
  const dir=mkdtempSync(join(tmpdir(),'slate-migration-fail-')),path=join(dir,'library.sqlite');
  try{const before=legacy(path);writeFileSync(join(dir,'backups'),'blocked');assert.throws(()=>new Store(path));const db=new DatabaseSync(path);assert.deepEqual(JSON.parse(db.prepare('SELECT payload FROM library WHERE id=1').get().payload),before);db.close();}
  finally{rmSync(dir,{recursive:true,force:true});}
});
