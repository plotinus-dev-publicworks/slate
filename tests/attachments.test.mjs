import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {Store} from '../core/store.mjs';
import {revision} from '../core/model.mjs';
import {imageMarkdown} from '../core/attachments.mjs';

const command = (type,payload) => ({type,payload,id:crypto.randomUUID(),at:'2026-11-22T00:00:00Z'});
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jCioAAAAASUVORK5CYII=','base64');

test('image edits commit atomically and retained history protects shared images from purge',()=>{
  const dir=mkdtempSync(join(tmpdir(),'slate-images-')), file=join(dir,'library.sqlite');
  const store=new Store(file);
  try{
    store.dispatch(command('NEW',{noteId:'original',text:'An idea'}));
    const id=crypto.randomUUID(),ref=imageMarkdown(id),base=store.state.notes.original.head;
    const paste=command('EDIT',{id:'original',base,changes:[{from:7,to:7,insert:`\n${ref}\n`}]});
    assert.throws(()=>store.dispatch(paste,[{id,mime:'image/png',bytes:new Uint8Array([60,115,118,103])}]),/PNG/);
    assert.equal(revision(store.state,'original').text,'An idea');
    assert.equal(store.readImage(id),undefined);
    store.dispatch(paste,[{id,mime:'image/png',bytes:png}]);
    assert.equal(store.dispatch(paste,[{id,mime:'image/png',bytes:png}]).duplicate,true);
    store.dispatch(command('UNDO',{id:'original'}));
    assert.equal(revision(store.state,'original').text,'An idea');
    store.dispatch(command('REDO',{id:'original'}));
    assert.match(revision(store.state,'original').text,/slate-image:/);
    const backup=new Store(store.backup().path);
    try{assert.deepEqual(Buffer.from(backup.readImage(id).bytes),png);}finally{backup.close();}
    store.dispatch(command('NEW',{noteId:'copy',text:ref}));
    store.dispatch(command('EDIT',{id:'copy',base:store.state.notes.copy.head,text:'The image remains in history'}));
    store.dispatch(command('STATUS',{id:'original',status:'trashed'}));
    store.dispatch(command('PURGE',{id:'original'}));
    assert.deepEqual(Buffer.from(store.readImage(id).bytes),png);
    store.dispatch(command('STATUS',{id:'copy',status:'trashed'}));
    store.dispatch(command('PURGE',{id:'copy'}));
    assert.equal(store.readImage(id),undefined);
  }finally{
    store.close();
    rmSync(dir,{recursive:true,force:true});
  }
});
