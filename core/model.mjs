// Semantic state and transitions. No clocks, I/O, random IDs, or editor-owned history.
export const SCHEMA = 3;
export const emptyState = () => ({
  schemaVersion: SCHEMA, seq: 0, notes: {}, revisions: {}, groups: {},
  workspace: {tabs: [], active: null, views: {}, scope: 'recent', query: '', collection:null, groupsOpen: true, sidebarWidth: 248},
  prefs: {theme: 'paper', font: 'mono', fontSize: 18, wrap: true, lineNumbers: false, sidebar: true, focus: false},
  find: {query: '', replace: '', caseSensitive: false, wholeWord: false},
  window: {width: 1280, height: 840, maximized: false}
});
export function migrateState(previous){
  if(previous.schemaVersion===SCHEMA)return previous;
  if(![1,2].includes(previous.schemaVersion))throw new Error('This library needs a different version of Slate. Your notes have not been changed.');
  const old=previous.schemaVersion===1,legacy=old&&previous.prefs.theme==='dark'&&previous.prefs.font==='sans'&&previous.prefs.fontSize===16;
  const collection=old?(['trash','archive'].includes(previous.workspace.scope)?{kind:previous.workspace.scope,query:previous.workspace.query}:null):previous.workspace.collection;
  const baseScope=old&&collection?'recent':previous.workspace.scope;
  return {...previous,schemaVersion:SCHEMA,seq:previous.seq+1,
    workspace:{...previous.workspace,scope:['all','pinned'].includes(baseScope)?'recent':baseScope,query:old&&collection?'':previous.workspace.query,collection},
    prefs:old?{...previous.prefs,theme:legacy?'paper':previous.prefs.theme,font:previous.prefs.font==='sans'?'mono':previous.prefs.font,fontSize:previous.prefs.fontSize===16?18:previous.prefs.fontSize}:previous.prefs};
}
// Bounded, disposable materialization cache. Immutable revisions store lossless text
// deltas so typing does not retain a full copy of a growing note per keystroke.
const textCache=new Map();
export function freezeRevision(r){if(r.patch)Object.freeze(r.patch);Object.freeze(r.before);Object.freeze(r.after);return Object.freeze(r);}
export function resolveRevision(s,id){
  const r=s.revisions[id];if(!r)return undefined;
  const path=[];let item=r,text;
  while(item){
    const hit=textCache.get(item.id);
    if(hit?.source===item){text=hit.text;break;}
    if(typeof item.text==='string'){text=item.text;break;}
    path.push(item);item=s.revisions[item.parent];
  }
  if(text===undefined)throw new Error('Missing revision text.');
  for(let i=path.length-1;i>=0;i--){const p=path[i].patch;if(!p||p.from<0||p.to<p.from||p.to>text.length)throw new Error('Invalid revision delta.');text=text.slice(0,p.from)+p.insert+text.slice(p.to);}
  textCache.delete(id);textCache.set(id,{source:r,text});while(textCache.size>32)textCache.delete(textCache.keys().next().value);
  return {...r,text};
}
export const revision = (s, id) => resolveRevision(s,s.notes[id]?.head);
export function isEmptyDraft(s,id){
  if(s.notes[id]?.status!=='active')return false;
  const current=revision(s,id);if(current.text.trim()||current.title?.trim())return false;
  return Object.values(s.revisions).filter(r=>r.noteId===id).every(r=>!r.title?.trim()&&!resolveRevision(s,r.id).text.trim());
}
export function textDelta(before,after){
  let from=0,endBefore=before.length,endAfter=after.length;
  while(from<endBefore&&from<endAfter&&before[from]===after[from])from++;
  while(endBefore>from&&endAfter>from&&before[endBefore-1]===after[endAfter-1]){endBefore--;endAfter--;}
  return {from,to:endBefore,insert:after.slice(from,endAfter)};
}
export const title = (s, id) => {
  const n = s.notes[id], r = revision(s,id);
  return r?.title || r?.text.split('\n').find(x => x.trim())?.replace(/^#{1,6}\s+/, '').trim() || (n?.dailyKey ? `Daily note · ${n.dailyKey}` : 'Untitled');
};
export const sortedNotes = (s, filter = () => true) => Object.values(s.notes).filter(filter).sort((a,b) => b.lastEditSeq-a.lastEditSeq || a.id.localeCompare(b.id));
export const groups = s => Object.values(s.groups).sort((a,b) => a.name.localeCompare(b.name,undefined,{sensitivity:'base'}) || a.id.localeCompare(b.id));
export const normalizeName = x => x.normalize('NFC').trim().toLowerCase();
const must = (condition, message) => { if (!condition) throw new Error(message); };
const clamp = (x,min,max) => Math.min(max,Math.max(min,Number.isFinite(x)?x:min));
const position = (text, x) => {
  let p=clamp(x,0,text.length);
  if(p>0 && p<text.length && /[\uD800-\uDBFF]/.test(text[p-1]) && /[\uDC00-\uDFFF]/.test(text[p])) p--;
  return p;
};
const selection = (text, v={}) => ({anchor:position(text,v.anchor),head:position(text,v.head)});
const defaultView = () => ({anchor:0,head:0,scroll:0,scrollOffset:0,mode:'edit'});
export function transition(previous, c) {
  must(c && typeof c.id==='string' && c.id.length<200 && typeof c.type==='string', 'Invalid command');
  const s={...previous, notes:{...previous.notes},revisions:{...previous.revisions},groups:{...previous.groups},
    workspace:{...previous.workspace,tabs:[...previous.workspace.tabs],views:{...previous.workspace.views}},
    prefs:{...previous.prefs},find:{...previous.find},window:{...previous.window}};
  const p=c.payload||{}, w=s.workspace, seq=previous.seq+1;
  let changed=true;
  const get = id => {must(s.notes[id], 'This note no longer exists.'); return s.notes[id];};
  const changeNote = (id,fields) => {s.notes[id]={...get(id),...fields};};
  const setView = (id, fields) => {
    const text=revision(s,id).text, v={...defaultView(),...w.views[id],...fields};
    w.views[id]={...v,...selection(text,v),scroll:position(text,v.scroll),scrollOffset:clamp(v.scrollOffset,-1000,1000)};
  };
  const open = id => {must(get(id).status!=='trashed','Restore this note from Trash first.'); if(!w.tabs.includes(id))w.tabs.push(id); w.active=id; w.collection=null;setView(id,{});};
  const close = ids => {
    const old=[...w.tabs], i=old.indexOf(w.active);
    w.tabs=old.filter(id=>!ids.includes(id));
    if(!w.tabs.includes(w.active))w.active=old.slice(i+1).find(id=>w.tabs.includes(id)) || old.slice(0,i).reverse().find(id=>w.tabs.includes(id)) || null;
  };
  const remove = id => {delete s.notes[id];delete w.views[id];for(const [rid,r]of Object.entries(s.revisions))if(r.noteId===id)delete s.revisions[rid];};
  const groupValid = id => must(id===null || Boolean(s.groups[id]),'This group no longer exists.');
  const makeNote = (id,text='',customTitle=null,groupId=null,dailyKey=null) => {
    groupValid(groupId); must(!s.notes[id],'Note already exists.');
    must(!dailyKey||!Object.values(s.notes).some(n=>n.dailyKey===dailyKey),'A daily note already exists for this date.');
    const rid=`${c.id}:r`, clean=String(text).replace(/\r\n?/g,'\n');
    s.revisions[rid]=freezeRevision({id:rid,noteId:id,parent:null,text:clean,title:customTitle,at:c.at,seq,before:{anchor:0,head:0},after:{anchor:0,head:0}});
    s.notes[id]={id,groupId,status:'active',pinned:false,head:rid,redo:[],lastEditSeq:seq,lastEditAt:c.at,dailyKey};
    open(id);
  };
  const edit = (id,text,customTitle,before,after,force=false) => {
    const n=get(id), r=revision(s,id); must(n.status!=='trashed','Trashed notes are read-only.');
    const clean=String(text).replace(/\r\n?/g,'\n');
    if(!force&&r.text===clean && r.title===customTitle){if(after)setView(id,after);return;}
    const rid=`${c.id}:r`;
    s.revisions[rid]=freezeRevision({id:rid,noteId:id,parent:n.head,patch:textDelta(r.text,clean),title:customTitle,at:c.at,seq,before:selection(r.text,before||w.views[id]),after:selection(clean,after||w.views[id])});
    changeNote(id,{head:rid,redo:[],lastEditSeq:seq,lastEditAt:c.at});
    setView(id,selection(clean,after||w.views[id]));
  };
  switch(c.type){
    case 'NEW': makeNote(p.noteId||`${c.id}:n`,p.text||'',p.title||null,p.groupId||null,p.dailyKey||null); w.scope=p.groupId?`group:${p.groupId}`:'recent';break;
    case 'DAILY': {
      must(/^\d{4}-\d{2}-\d{2}$/.test(p.date),'Invalid daily date.');
      const n=Object.values(s.notes).find(n=>n.dailyKey===p.date);
      if(n)open(n.id);else makeNote(`${c.id}:n`,'',null,null,p.date);break;
    }
    case 'OPEN':open(p.id);break;
    case 'CLOSE':{const ids=w.tabs.filter(id=>(p.ids||[p.id]).includes(id));close(ids);for(const id of ids)if(isEmptyDraft(s,id))remove(id);break;}
    case 'REORDER': {must(w.tabs.includes(p.id),'Tab not open.');w.tabs=w.tabs.filter(id=>id!==p.id);w.tabs.splice(clamp(p.index,0,w.tabs.length),0,p.id);break;}
    case 'EDIT': {const r=revision(s,p.id);get(p.id);must(r.id===p.base,'The note changed before this edit could be applied.');edit(p.id,p.text,r.title,p.before,p.after);break;}
    case 'RENAME': {const r=revision(s,p.id);get(p.id);edit(p.id,r.text,String(p.title).trim()||null);break;}
    case 'UNDO': {const n=get(p.id), r=revision(s,p.id);must(n.status!=='trashed','Restore this note first.');if(!r.parent){changed=false;break;}changeNote(p.id,{head:r.parent,redo:[r.id,...n.redo],lastEditSeq:seq,lastEditAt:c.at});setView(p.id,r.before);break;}
    case 'REDO': {const n=get(p.id);must(n.status!=='trashed','Restore this note first.');if(!n.redo.length){changed=false;break;}const r=s.revisions[n.redo[0]];must(r.parent===n.head,'Invalid redo branch.');changeNote(p.id,{head:r.id,redo:n.redo.slice(1),lastEditSeq:seq,lastEditAt:c.at});setView(p.id,r.after);break;}
    case 'RESTORE_VERSION': {const r=resolveRevision(s,p.revisionId);must(r?.noteId===p.id,'Version does not belong to this note.');edit(p.id,r.text,r.title,undefined,undefined,true);break;}
    case 'VIEW':get(p.id);setView(p.id,p.view);break;
    case 'PIN':get(p.id);changeNote(p.id,{pinned:Boolean(p.value)});break;
    case 'MOVE':get(p.id);groupValid(p.groupId);changeNote(p.id,{groupId:p.groupId});break;
    case 'STATUS': {
      must(['active','archived','trashed'].includes(p.status),'Invalid lifecycle.');get(p.id);
      changeNote(p.id,{status:p.status});if(p.status==='trashed')close([p.id]);break;
    }
    case 'PURGE': {
      if(!s.notes[p.id]){changed=false;break;}must(get(p.id).status==='trashed','Only notes still in Trash can be deleted permanently.');
      close([p.id]);remove(p.id);break;
    }
    case 'GROUP_NEW': case 'GROUP_RENAME': {
      const name=String(p.name).normalize('NFC').trim(),id=c.type==='GROUP_NEW'?(p.id||`${c.id}:g`):p.id;
      must(name.length>0&&name.length<=100,'Use a group name between 1 and 100 characters.');
      if(c.type==='GROUP_RENAME')must(s.groups[id],'Group no longer exists.');else must(!s.groups[id],'Group already exists.');
      must(!Object.values(s.groups).some(g=>g.id!==id&&normalizeName(g.name)===normalizeName(name)),'A group with this name already exists.');
      s.groups[id]={id,name};w.groupsOpen=true;break;
    }
    case 'GROUP_DELETE': {
      delete s.groups[p.id];for(const n of Object.values(s.notes))if(n.groupId===p.id)changeNote(n.id,{groupId:null});
      if(w.scope===`group:${p.id}`)w.scope='recent';break;
    }
    case 'SIDEBAR': {
      for(const key of ['scope','query','groupsOpen','sidebarWidth'])if(key in p)w[key]=p[key];
      must(w.scope==='recent'||w.scope.startsWith('group:')&&s.groups[w.scope.slice(6)],'Invalid library scope.');
      if('scope'in p)w.collection=null;
      w.sidebarWidth=clamp(w.sidebarWidth,200,420);must(typeof w.query==='string'&&w.query.length<=10000,'Invalid search.');break;
    }
    case 'COLLECTION': {
      if('kind'in p){must(p.kind===null||['trash','archive'].includes(p.kind),'Invalid collection.');if(p.kind===null)w.collection=null;else if(w.collection?.kind!==p.kind)w.collection={kind:p.kind,query:''};}
      if('query'in p){must(w.collection&&typeof p.query==='string'&&p.query.length<=10000,'Invalid collection search.');w.collection={...w.collection,query:p.query};}break;
    }
    case 'PREF': {
      for(const key of Object.keys(s.prefs))if(key in p)s.prefs[key]=p[key];
      must(['dark','paper','forest','system'].includes(s.prefs.theme),'Invalid theme.');must(['sans','mono','serif'].includes(s.prefs.font),'Invalid font.');
      s.prefs.fontSize=clamp(s.prefs.fontSize,11,28);
      for(const k of ['wrap','lineNumbers','sidebar','focus'])must(typeof s.prefs[k]==='boolean','Invalid preference.');break;
    }
    case 'FIND':for(const k of Object.keys(s.find))if(k in p)s.find[k]=p[k];must(typeof s.find.query==='string'&&typeof s.find.replace==='string'&&typeof s.find.caseSensitive==='boolean'&&typeof s.find.wholeWord==='boolean','Invalid find options.');break;
    case 'WINDOW': {
      for(const k of ['x','y','width','height','maximized'])if(k in p)s.window[k]=p[k];
      s.window.width=clamp(s.window.width,820,10000);s.window.height=clamp(s.window.height,540,10000);break;
    }
    default: throw new Error(`Unknown command: ${c.type}`);
  }
  if(!changed)return previous;
  // Setters are logical no-ops when their value is unchanged.
  if(JSON.stringify({...s,revisions:undefined,seq:0})===JSON.stringify({...previous,revisions:undefined,seq:0}) && Object.keys(s.revisions).length===Object.keys(previous.revisions).length)return previous;
  s.seq=seq;return s;
}
export function assertInvariants(s){
  must(s.schemaVersion===SCHEMA,'Unsupported library version.');
  must(Number.isInteger(s.seq)&&s.seq>=0,'Invalid command sequence.');
  const lengths={};
  for(const r of Object.values(s.revisions).sort((a,b)=>a.seq-b.seq)){
    must(s.notes[r.noteId],'Orphan revision.');
    if(r.parent){const p=s.revisions[r.parent];must(p?.noteId===r.noteId&&p.seq<r.seq,'Invalid revision ancestry.');}
    if(typeof r.text==='string')lengths[r.id]=r.text.length;
    else{const p=r.patch,parentLength=lengths[r.parent];must(p&&Number.isInteger(p.from)&&Number.isInteger(p.to)&&typeof p.insert==='string'&&p.from>=0&&p.to>=p.from&&p.to<=parentLength,'Invalid revision delta.');lengths[r.id]=parentLength-p.to+p.from+p.insert.length;}
  }
  const w=s.workspace;must(new Set(w.tabs).size===w.tabs.length,'Duplicate tabs.');
  must(w.scope==='recent'||w.scope.startsWith('group:')&&s.groups[w.scope.slice(6)],'Invalid sidebar scope.');
  must(w.collection===null||w.collection&&['trash','archive'].includes(w.collection.kind)&&typeof w.collection.query==='string'&&w.collection.query.length<=10000,'Invalid collection.');
  must(w.tabs.every(id=>s.notes[id]&&s.notes[id].status!=='trashed'),'Invalid open tab.');
  must(w.tabs.length?w.tabs.includes(w.active):w.active===null,'Invalid active tab.');
  const names=new Set(),days=new Set();
  for(const g of Object.values(s.groups)){const key=normalizeName(g.name);must(key&&!names.has(key),'Duplicate group name.');names.add(key);}
  for(const n of Object.values(s.notes)){
    const r=s.revisions[n.head];must(r?.noteId===n.id,'Invalid current revision.');must(!n.groupId||s.groups[n.groupId],'Dangling group.');
    must(['active','archived','trashed'].includes(n.status),'Invalid note status.');
    if(n.dailyKey){must(!days.has(n.dailyKey),'Duplicate daily note.');days.add(n.dailyKey);}
    let parent=n.head;for(const id of n.redo){const next=s.revisions[id];must(next?.noteId===n.id&&next.parent===parent,'Invalid redo path.');parent=id;}
    const v=w.views[n.id];if(v)for(const k of ['anchor','head','scroll'])must(Number.isInteger(v[k])&&v[k]>=0&&v[k]<=lengths[r.id],'Invalid view position.');
  }
  return true;
}
export function searchNotes(s,query,scope='all'){
  const q=query.toLocaleLowerCase(),groupId=scope.startsWith('group:')?scope.slice(6):null;
  return sortedNotes(s,n=>{
    if(scope==='trash'?n.status!=='trashed':scope==='archive'?n.status!=='archived':scope==='all'?n.status==='trashed':n.status!=='active')return false;
    if(scope==='pinned'&&!n.pinned || groupId&&n.groupId!==groupId)return false;
    return !q || `${title(s,n.id)}\n${revision(s,n.id).text}`.toLocaleLowerCase().includes(q);
  });
}
export function sidebarSections(s){
  const notes=searchNotes(s,'',s.workspace.scope);
  return {pinned:notes.filter(n=>n.pinned),recent:notes.filter(n=>!n.pinned)};
}
export function links(s,id){
  const text=revision(s,id)?.text||'';
  return [...new Set([...text.matchAll(/\]\(note:([^\s)]+)\)/g)].map(m=>m[1]))];
}
export function backlinks(s,id){return sortedNotes(s,n=>n.status!=='trashed'&&links(s,n.id).includes(id));}
