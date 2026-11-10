import {DatabaseSync} from 'node:sqlite';
import {mkdirSync,readdirSync,statSync,unlinkSync} from 'node:fs';
import {join,dirname} from 'node:path';
import {randomUUID} from 'node:crypto';
import {emptyState,transition,assertInvariants,freezeRevision,migrateState,SCHEMA} from './model.mjs';
export class Store {
  constructor(path){
    this.path=path;mkdirSync(dirname(path),{recursive:true});
    this.db=new DatabaseSync(path);
    this.db.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA foreign_keys=ON; CREATE TABLE IF NOT EXISTS library (id INTEGER PRIMARY KEY CHECK(id=1), payload TEXT NOT NULL); CREATE TABLE IF NOT EXISTS revisions (id TEXT PRIMARY KEY, note_id TEXT NOT NULL, payload TEXT NOT NULL); CREATE TABLE IF NOT EXISTS operations (id TEXT PRIMARY KEY, seq INTEGER NOT NULL);');
    try{
      const row=this.db.prepare('SELECT payload FROM library WHERE id=1').get();
      if(row){
        const parsed=JSON.parse(row.payload),previous={...parsed,revisions:Object.fromEntries(this.db.prepare('SELECT id,payload FROM revisions').all().map(r=>[r.id,freezeRevision(JSON.parse(r.payload))]))};
        const next=migrateState(previous);assertInvariants(next);this.state=previous;
        if(parsed.schemaVersion!==SCHEMA){
          this.backup(join(dirname(this.path),'backups',`margin-${new Date().toISOString().replace(/[:.]/g,'-')}-pre-schema-${SCHEMA}-${randomUUID()}.sqlite`));
          this.db.exec('BEGIN IMMEDIATE');try{this.saveSnapshot(next);this.db.exec('COMMIT');}catch(error){this.db.exec('ROLLBACK');throw error;}
        }
        this.state=next;
      }else{this.state=emptyState();this.saveSnapshot(this.state);}
    }catch(error){this.db.close();throw error;}
  }
  saveSnapshot(s){const {revisions,...snapshot}=s;this.db.prepare('INSERT INTO library(id,payload) VALUES(1,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload').run(JSON.stringify(snapshot));}
  dispatch(c){
    const seen=this.db.prepare('SELECT seq FROM operations WHERE id=?').get(c.id);if(seen)return {seq:seen.seq,duplicate:true};
    const before=this.state,next=transition(before,c);
    this.db.exec('BEGIN IMMEDIATE');
    try{
      const r=next.revisions[`${c.id}:r`];if(r&&!before.revisions[r.id])this.db.prepare('INSERT INTO revisions(id,note_id,payload) VALUES(?,?,?)').run(r.id,r.noteId,JSON.stringify(r));
      for(const id of Object.keys(before.notes))if(!next.notes[id])this.db.prepare('DELETE FROM revisions WHERE note_id=?').run(id);
      this.saveSnapshot(next);this.db.prepare('INSERT INTO operations(id,seq) VALUES(?,?)').run(c.id,next.seq);
      this.db.exec('COMMIT');this.state=next;return {seq:next.seq};
    }catch(e){this.db.exec('ROLLBACK');throw e;}
  }
  backups(){const dir=join(dirname(this.path),'backups');mkdirSync(dir,{recursive:true});return readdirSync(dir).filter(x=>x.endsWith('.sqlite')).map(name=>({name,path:join(dir,name),size:statSync(join(dir,name)).size})).sort((a,b)=>b.name.localeCompare(a.name));}
  backup(target){
    const path=target||join(dirname(this.path),'backups',`margin-${new Date().toISOString().replace(/[:.]/g,'-')}-${this.state.seq}.sqlite`);
    mkdirSync(dirname(path),{recursive:true});
    this.db.prepare('VACUUM INTO ?').run(path);
    if(!target)for(const item of this.backups().slice(10))unlinkSync(item.path);
    return {path,seq:this.state.seq};
  }
  close(){this.db.close();}
}
