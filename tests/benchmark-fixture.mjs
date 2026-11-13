import {DatabaseSync} from 'node:sqlite';
import {mkdirSync} from 'node:fs';import {dirname} from 'node:path';
import {emptyState} from '../core/model.mjs';
// Direct fixture insertion avoids timing thousands of seed transactions.
export function seedBenchmark(file,{notes=1200,largeNotes=24,largeChars=262144,versions=16,legacySchema=false}={}){
 mkdirSync(dirname(file),{recursive:true});const db=new DatabaseSync(file);db.exec('CREATE TABLE library(id INTEGER PRIMARY KEY CHECK(id=1),payload TEXT NOT NULL);CREATE TABLE revisions(id TEXT PRIMARY KEY,note_id TEXT NOT NULL,payload TEXT NOT NULL);CREATE TABLE operations(id TEXT PRIMARY KEY,seq INTEGER NOT NULL)');
 const state=emptyState(),insert=db.prepare('INSERT INTO revisions VALUES(?,?,?)');let seq=0;
 db.exec('BEGIN');
 for(let index=0;index<notes+largeNotes;index++){
  const id=`bench-note-${index}`,big=index>=notes;const text=`Note ${index}\n\nneedle ${big?'writing '.repeat(Math.ceil(largeChars/8)).slice(0,largeChars):'ordinary notes '.repeat(25)}`;
  let rid=id+'-root',length=text.length;insert.run(rid,id,JSON.stringify({id:rid,noteId:id,parent:null,text,title:null,seq:++seq,at:'2026-11-10T12:00:00Z',before:{anchor:0,head:0},after:{anchor:0,head:0}}));
  if(big)for(let edit=0;edit<versions;edit++){const next=`${id}-edit-${edit}`;insert.run(next,id,JSON.stringify({id:next,noteId:id,parent:rid,patch:{from:length,to:length,insert:'!'},title:null,seq:++seq,at:'2026-11-10T12:00:00Z',before:{anchor:length,head:length},after:{anchor:length+1,head:length+1}}));rid=next;length++;}
  state.notes[id]={id,parentId:null,groupId:null,status:'active',pinned:index<2,head:rid,redo:[],lastEditSeq:seq,lastEditAt:'2026-11-10T12:00:00Z',dailyKey:null};
 }
 const active=`bench-note-${notes+largeNotes-1}`;state.workspace.tabs=[active];state.workspace.active=active;state.workspace.views[active]={anchor:0,head:0,scroll:0,scrollOffset:0,mode:'edit'};state.seq=seq;
 if(legacySchema){state.schemaVersion=3;for(const n of Object.values(state.notes))delete n.parentId;delete state.workspace.subtabs;delete state.workspace.expandedNotes;state.workspace.sidebarWidth=248;}
 delete state.revisions;db.prepare('INSERT INTO library VALUES(1,?)').run(JSON.stringify(state));db.exec('COMMIT');db.close();return {active,count:notes+largeNotes};
}
