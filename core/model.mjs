import {imageText} from './attachments.mjs';
import {position,selection,validSelection,freezeSelection} from './selection.mjs';
// Semantic state and transitions. No clocks, I/O, random IDs, or editor-owned history.
import {TextCache} from './text-cache.mjs';
import {hasOpenPath, reopen, traverse, updateNavigation, validNavigation} from './navigation.mjs';
export {recentTabIds} from './navigation.mjs';
import {hierarchy,clearHierarchyCache,inheritCreation,rootNoteId,effectiveStatus,effectiveGroupId,notePath,descendantIds,subnoteTabs,activeNoteId} from './hierarchy.mjs';
export {hierarchy,rootNoteId,effectiveStatus,effectiveGroupId,notePath,descendantIds,subnoteTabs,activeNoteId,childrenOf,sidebarTree} from './hierarchy.mjs';
export const SCHEMA = 4;
export const emptyState = () => ({
  schemaVersion: SCHEMA, seq: 0, notes: {}, revisions: {}, groups: {},
  workspace: {tabs: [], active: null, views: {}, scope: 'recent', query: '', collection:null, groupsOpen: true, sidebarWidth: 320, subtabs:{}, expandedNotes:[]},
  prefs: {theme: 'paper', font: 'mono', fontSize: 18, wrap: true, lineNumbers: false, sidebar: true, focus: false},
  find: {query: '', replace: '', caseSensitive: false, wholeWord: false},
  window: {width: 1280, height: 840, maximized: false}
});

// The selected tab path always owns focus. Only the other pane needs an ID.
export function paneNoteIds(s) {
  const focused = activeNoteId(s), {split} = s.workspace;
  if (!split) return focused === null ? [] : [focused];
  return split.side === 'left' ? [focused, split.other] : [split.other, focused];
}

function validSplit(s) {
  const {split} = s.workspace;
  if (split === undefined) return true;
  const focused = activeNoteId(s);
  return split && ['left', 'right'].includes(split.side)
    && Number.isInteger(split.ratio) && split.ratio >= 25 && split.ratio <= 75
    && split.other !== focused && hasOpenPath(s, focused) && hasOpenPath(s, split.other);
}

export function migrateState(previous){
  if(previous.schemaVersion===SCHEMA){
    // Earlier schema 4 clients may close tabs or shorten notes without updating
    // newer layout data. Reconcile only views that have secondary selections.
    const splitOK=validSplit(previous), navigationOK=validNavigation(previous);
    let views = previous.workspace.views;
    for (const [id, view] of Object.entries(views)) {
      if (!view.extra || !previous.notes[id]) continue;
      const next = selection(revision(previous, id).text, view);
      if (JSON.stringify(next.extra) === JSON.stringify(view.extra)) continue;
      if (views === previous.workspace.views) views = {...views};
      views[id] = {...view, ...next};
      if (!next.extra) delete views[id].extra;
    }
    if(splitOK && navigationOK && views === previous.workspace.views)return previous;
    const workspace={...previous.workspace,views};
    if(!splitOK)delete workspace.split;
    if(!navigationOK)delete workspace.navigation;
    return {...previous,workspace};
  }
  if(![1,2,3].includes(previous.schemaVersion))throw new Error('This library needs a different version of Slate. Your notes have not been changed.');
  const old=previous.schemaVersion===1,legacy=old&&previous.prefs.theme==='dark'&&previous.prefs.font==='sans'&&previous.prefs.fontSize===16;
  const collection=old?(['trash','archive'].includes(previous.workspace.scope)?{kind:previous.workspace.scope,query:previous.workspace.query}:null):previous.workspace.collection;
  const baseScope=old&&collection?'recent':previous.workspace.scope;
  return {...previous,schemaVersion:SCHEMA,seq:previous.seq+1,notes:Object.fromEntries(Object.entries(previous.notes).map(([id,n])=>[id,{...n,parentId:null}])),
    workspace:{...previous.workspace,scope:['all','pinned'].includes(baseScope)?'recent':baseScope,query:old&&collection?'':previous.workspace.query,collection,subtabs:{},expandedNotes:[],sidebarWidth:previous.workspace.sidebarWidth===248?320:Math.min(520,Math.max(240,previous.workspace.sidebarWidth))},
    prefs:old?{...previous.prefs,theme:legacy?'paper':previous.prefs.theme,font:previous.prefs.font==='sans'?'mono':previous.prefs.font,fontSize:previous.prefs.fontSize===16?18:previous.prefs.fontSize}:previous.prefs};
}
// Bounded, disposable materialization cache. Immutable revisions store lossless text
// deltas so typing does not retain a full copy of a growing note per keystroke.
const textCache=new TextCache();
export const textCacheStats=()=>textCache.stats();
export function freezeRevision(r){if(r.patch)Object.freeze(r.patch);freezeSelection(r.before);freezeSelection(r.after);return Object.freeze(r);}
export function resolveRevision(s,id){
  const r=s.revisions[id];if(!r)return undefined;
  const path=[];let item=r,text;
  while(item){
    const hit=textCache.get(item.id,item);
    if(hit!==undefined){text=hit;break;}
    if(typeof item.text==='string'){text=item.text;break;}
    path.push(item);item=s.revisions[item.parent];
  }
  if(text===undefined)throw new Error('Missing revision text.');
  for(let i=path.length-1;i>=0;i--){const p=path[i].patch;if(!p||p.from<0||p.to<p.from||p.to>text.length)throw new Error('Invalid revision delta.');text=text.slice(0,p.from)+p.insert+text.slice(p.to);}
  textCache.set(id,r,text);
  return {...r,text};
}
export const revision = (s, id) => resolveRevision(s,s.notes[id]?.head);
export function isEmptyDraft(s,id){
  if(effectiveStatus(s,id)!=='active'||(hierarchy(s).children.get(id)||[]).length)return false;
  const current=revision(s,id);if(current.text.trim()||current.title?.trim())return false;
  return Object.values(s.revisions).filter(r=>r.noteId===id).every(r=>!r.title?.trim()&&!resolveRevision(s,r.id).text.trim());
}
export function textDelta(before,after){
  let from=0,endBefore=before.length,endAfter=after.length;
  while(from<endBefore&&from<endAfter&&before[from]===after[from])from++;
  while(endBefore>from&&endAfter>from&&before[endBefore-1]===after[endAfter-1]){endBefore--;endAfter--;}
  return {from,to:endBefore,insert:after.slice(from,endAfter)};
}
export function applyTextChanges(before,changes){
  must(Array.isArray(changes),'Invalid text replacements.');
  let cursor=0;const parts=[];
  for(const change of changes){must(change&&Number.isInteger(change.from)&&Number.isInteger(change.to)&&change.from>=cursor&&change.to>=change.from&&change.to<=before.length&&typeof change.insert==='string','Invalid text replacement range.');parts.push(before.slice(cursor,change.from),change.insert.replace(/\r\n?/g,'\n'));cursor=change.to;}
  parts.push(before.slice(cursor));
  if(!changes.length)return {text:before,patch:{from:0,to:0,insert:''}};
  const from=changes[0].from,to=changes.at(-1).to,insert=parts.slice(1,-1).join('');
  const local=textDelta(before.slice(from,to),insert);
  return {text:parts.join(''),patch:{from:from+local.from,to:from+local.to,insert:local.insert}};
}
const metadataCache=new WeakMap(),orderCache=new WeakMap(),groupCache=new WeakMap(),sectionCache=new WeakMap();
const detached=text=>JSON.parse(JSON.stringify(text));
const metadata=n=>{let value=metadataCache.get(n);if(!value){value={};metadataCache.set(n,value);}return value;};
export const title = (s,id) => {
  const n=s.notes[id];if(!n)return 'Untitled';const cached=metadata(n);if(cached.title!==undefined)return cached.title;
  const r=revision(s,id);let first='';if(!r.title){let start=0;while(start<=r.text.length){const end=r.text.indexOf('\n',start),line=r.text.slice(start,end<0?undefined:end);if(line.trim()){first=line.replace(/^#{1,6}\s+/,'').trim();break;}if(end<0)break;start=end+1;}}
  const result=r.title||imageText(first)||(n.dailyKey?`Daily note · ${n.dailyKey}`:'Untitled');if(result.length<=1024)cached.title=detached(result);return result;
};
export function noteSummary(s,id){
  const n=s.notes[id];if(!n)return '';const cached=metadata(n);if(cached.summary!==undefined)return cached.summary;
  const text=revision(s,id).text;let result='',start=0;
  while(start<=text.length){const end=text.indexOf('\n',start),line=text.slice(start,end<0?undefined:end);if(line.trim()&&!line.trim().startsWith('#')){result=line.replace(/^[-•]\s*/,'');break;}if(end<0)break;start=end+1;}
  result=imageText(result);return cached.summary=detached(result.length>240?result.slice(0,240)+'…':result);
}
export const sortedNotes=(s,filter=()=>true)=>{
  let ordered=orderCache.get(s.notes);if(!ordered){ordered=Object.values(s.notes).sort((a,b)=>b.lastEditSeq-a.lastEditSeq||a.id.localeCompare(b.id));orderCache.set(s.notes,ordered);}return ordered.filter(filter);
};
export const groups=s=>{let result=groupCache.get(s.groups);if(!result){result=Object.freeze(Object.values(s.groups).sort((a,b)=>a.name.localeCompare(b.name,undefined,{sensitivity:'base'})||a.id.localeCompare(b.id)));groupCache.set(s.groups,result);}return result;};
export const normalizeName = x => x.normalize('NFC').trim().toLowerCase();
const must = (condition, message) => { if (!condition) throw new Error(message); };
const clamp = (x,min,max) => Math.min(max,Math.max(min,Number.isFinite(x)?x:min));
const defaultView = () => ({anchor:0,head:0,scroll:0,scrollOffset:0,mode:'edit'});
export function transition(previous, c) {
  must(c && typeof c.id==='string' && c.id.length<200 && typeof c.type==='string', 'Invalid command');
  const s={...previous,
    workspace:{...previous.workspace},
    prefs:{...previous.prefs},find:{...previous.find},window:{...previous.window}};
  const p=c.payload||{}, w=s.workspace, seq=previous.seq+1;
  let changed=true;
  const get = id => {must(s.notes[id], 'This note no longer exists.'); return s.notes[id];};
  const ownNotes=()=>{if(s.notes===previous.notes)s.notes={...s.notes};};
  const ownRevisions=()=>{if(s.revisions===previous.revisions)s.revisions={...s.revisions};};
  const ownGroups=()=>{if(s.groups===previous.groups)s.groups={...s.groups};};
  const ownViews=()=>{if(w.views===previous.workspace.views)w.views={...w.views};};
  const ownSubtabs=()=>{if(w.subtabs===previous.workspace.subtabs)w.subtabs={...w.subtabs};};
  const invalidate=()=>{clearHierarchyCache(s.notes);orderCache.delete(s.notes);sectionCache.delete(s.notes);};
  const setSubtabs=(id,next)=>{const old=w.subtabs[id];if(JSON.stringify(old)===JSON.stringify(next))return;ownSubtabs();if(!next.tabs.length&&next.active===null)delete w.subtabs[id];else w.subtabs[id]=next;};
  const expand=ids=>{w.expandedNotes=[...new Set([...w.expandedNotes,...ids])].sort();};
  const addSubtab=(parent,id,select=false)=>{const old=subnoteTabs(s,parent);setSubtabs(parent,{tabs:old.tabs.includes(id)?old.tabs:[...old.tabs,id],active:select?id:old.active});};
  const closeSubtabs = (parent, ids) => {
    const old = subnoteTabs(s, parent), tabs = old.tabs.filter(id => !ids.includes(id));
    if (tabs.length === old.tabs.length) return;
    // A null selection means the main page. Only replace a closed selection.
    let active = old.active;
    if (active !== null && !tabs.includes(active)) {
      const index = old.tabs.indexOf(active);
      active = old.tabs.slice(index + 1).find(id => tabs.includes(id)) ?? tabs.at(-1) ?? null;
    }
    setSubtabs(parent, {tabs, active});
  };
  const changeNote = (id,fields) => {const old=get(id);if(Object.entries(fields).every(([key,value])=>old[key]===value))return;ownNotes();const next={...old,...fields};inheritCreation(old,next);s.notes[id]=next;invalidate();};
  const setView = (id, fields) => {
    const text=revision(s,id).text, v={...defaultView(),...w.views[id],...fields};
    if ('anchor' in fields || 'head' in fields) v.extra = fields.extra;
    const selected = selection(text,v);
    delete v.extra;
    const next={...v,...selected,scroll:position(text,v.scroll),scrollOffset:clamp(v.scrollOffset,-1000,1000)};
    if(JSON.stringify(next)!==JSON.stringify(w.views[id])){ownViews();w.views[id]=next;}
  };
  const open = (id, keepCollection = false) => {
    must(effectiveStatus(s,id)!=='trashed','Restore this note from Trash first.');get(id);const path=notePath(s,id),root=path[0].id;
    if(!w.tabs.includes(root))w.tabs=[...w.tabs,root];w.active=root;if(!keepCollection)w.collection=null;
    for(let index=1;index<path.length;index++)addSubtab(path[index-1].id,path[index].id,true);
    const own=subnoteTabs(s,id);if(own.active!==null)setSubtabs(id,{...own,active:null});expand(path.slice(0,-1).map(n=>n.id));setView(id,{});
  };
  const focusOpposite = () => ({
    other: activeNoteId(previous),
    side: w.split?.side === 'right' ? 'left' : 'right',
    ratio: w.split?.ratio ?? 50
  });
  const reorder = (id, index) => {
    const parent = get(id).parentId, old = parent === null ? w.tabs : subnoteTabs(s, parent).tabs;
    must(old.includes(id), 'Tab not open.');
    const tabs = old.filter(tab => tab !== id);
    tabs.splice(clamp(index, 0, tabs.length), 0, id);
    if (parent === null) w.tabs = tabs;
    else setSubtabs(parent, {tabs, active: subnoteTabs(s, parent).active});
  };
  const close = ids => {
    const old=[...w.tabs], i=old.indexOf(w.active);
    w.tabs=old.filter(id=>!ids.includes(id));
    if(!w.tabs.includes(w.active))w.active=old.slice(i+1).find(id=>w.tabs.includes(id)) || old.slice(0,i).reverse().find(id=>w.tabs.includes(id)) || null;
  };
  const remove = id => {ownNotes();ownViews();ownRevisions();delete s.notes[id];delete w.views[id];ownSubtabs();delete w.subtabs[id];w.expandedNotes=w.expandedNotes.filter(value=>value!==id);for(const [rid,r]of Object.entries(s.revisions))if(r.noteId===id)delete s.revisions[rid];invalidate();};
  const groupValid = id => must(id===null || Boolean(s.groups[id]),'This group no longer exists.');
  const makeNote = (id,text='',customTitle=null,groupId=null,dailyKey=null,parentId=null) => {
    if(parentId!==null){get(parentId);must(effectiveStatus(s,parentId)==='active','Restore the parent note before adding a subnote.');groupId=null;}
    groupValid(groupId); must(!s.notes[id],'Note already exists.');
    must(!dailyKey||!Object.values(s.notes).some(n=>n.dailyKey===dailyKey),'A daily note already exists for this date.');
    const rid=`${c.id}:r`, clean=String(text).replace(/\r\n?/g,'\n');ownNotes();ownRevisions();
    s.revisions[rid]=freezeRevision({id:rid,noteId:id,parent:null,text:clean,title:customTitle,at:c.at,seq,before:{anchor:0,head:0},after:{anchor:0,head:0}});
    s.notes[id]={id,parentId,groupId,status:'active',pinned:false,head:rid,redo:[],lastEditSeq:seq,lastEditAt:c.at,dailyKey};invalidate();
    open(id);
  };
  const edit = (id,text,customTitle,before,after,force=false,patch=null) => {
    const n=get(id), r=revision(s,id); must(effectiveStatus(s,id)!=='trashed','Trashed notes are read-only.');
    const clean=String(text).replace(/\r\n?/g,'\n');
    if(!force&&r.text===clean && r.title===customTitle){if(after)setView(id,after);return;}
    const rid=`${c.id}:r`;ownRevisions();
    s.revisions[rid]=freezeRevision({id:rid,noteId:id,parent:n.head,patch:patch||textDelta(r.text,clean),title:customTitle,at:c.at,seq,before:selection(r.text,before||w.views[id]),after:selection(clean,after||w.views[id])});
    changeNote(id,{head:rid,redo:[],lastEditSeq:seq,lastEditAt:c.at});
    setView(id,selection(clean,after||w.views[id]));
  };
  switch(c.type){
    case 'NEW': makeNote(p.noteId||`${c.id}:n`,p.text||'',p.title||null,p.groupId||null,p.dailyKey||null,p.parentId||null);if(!p.parentId)w.scope=p.groupId?`group:${p.groupId}`:'recent';break;
    case 'DAILY': {
      must(/^\d{4}-\d{2}-\d{2}$/.test(p.date),'Invalid daily date.');
      const n=Object.values(s.notes).find(n=>n.dailyKey===p.date);
      if(n)open(n.id);else makeNote(`${c.id}:n`,'',null,null,p.date);break;
    }
    case 'OPEN':open(p.id);break;
    case 'SWITCH_TAB':
      must(hasOpenPath(s, p.id), 'Tab not open.');
      open(p.id);
      break;
    case 'JUMP':
      must(typeof p.id === 'string' && Object.hasOwn(s.notes, p.id), 'This note no longer exists.');
      must(Number.isInteger(p.position), 'Invalid jump position.');
      open(p.id);
      setView(p.id, {anchor: p.position, head: p.position, scroll: p.position, scrollOffset: 0, mode: 'edit'});
      break;
    case 'BACK': case 'FORWARD':
      traverse(s, c.type === 'BACK' ? 'back' : 'forward', open, setView);
      break;
    case 'REOPEN': reopen(s, open, reorder); break;
    case 'FOCUS_TAB':{must(w.tabs.includes(p.id)&&get(p.id).parentId===null,'Tab not open.');w.active=p.id;w.collection=null;expand(notePath(s,activeNoteId(s)).slice(0,-1).map(n=>n.id));break;}
    case 'SPLIT': {
      const next = focusOpposite();
      must(next.other && !w.collection, 'Open a note before splitting the editor.');
      if (p.create === true) {
        must(p.id === undefined, 'Choose an existing note or create a new one.');
        makeNote(`${c.id}:n`);
        w.scope = 'recent';
      } else {
        must(typeof p.id === 'string' && p.id !== next.other, 'Choose a different note to open beside this one.');
        must(Object.hasOwn(s.notes, p.id), 'This note no longer exists.');
        open(p.id);
      }
      w.split = next;
      break;
    }
    case 'RESIZE_SPLIT': {
      must(w.split && Number.isFinite(p.ratio), 'Invalid split position.');
      w.split = {...w.split, ratio: clamp(Math.round(p.ratio), 25, 75)};
      break;
    }
    case 'UNSPLIT': {
      if (!w.split) break;
      if (p.id !== undefined && p.id !== activeNoteId(s)) {
        must(p.id === w.split.other, 'Choose a visible note.');
        open(p.id, true);
      }
      delete w.split;
      break;
    }
    case 'TREE_EXPAND':get(p.id);must(typeof p.expanded==='boolean','Invalid expansion.');w.expandedNotes=(p.expanded?[...new Set([...w.expandedNotes,p.id])]:w.expandedNotes.filter(id=>id!==p.id)).sort();break;
    case 'CLOSE':{const ids=[...new Set(p.ids||[p.id])].filter(id=>s.notes[id]&&(s.notes[id].parentId===null?w.tabs.includes(id):subnoteTabs(s,s.notes[id].parentId).tabs.includes(id)));for(const id of ids){const parent=get(id).parentId;if(parent!==null)closeSubtabs(parent,[id]);}close(ids);for(const id of ids)if(isEmptyDraft(s,id))remove(id);break;}
    case 'REORDER': reorder(p.id, p.index); break;
    case 'EDIT': {const r=revision(s,p.id);get(p.id);must(r.id===p.base,'The note changed before this edit could be applied.');must(!(p.changes!==undefined&&p.text!==undefined),'Ambiguous edit payload.');const result=p.changes===undefined?null:applyTextChanges(r.text,p.changes);edit(p.id,result?result.text:p.text,r.title,p.before,p.after,false,result?.patch);break;}
    case 'RENAME': {const r=revision(s,p.id);get(p.id);edit(p.id,r.text,String(p.title).trim()||null);break;}
    case 'UNDO': {const n=get(p.id), r=revision(s,p.id);must(effectiveStatus(s,p.id)!=='trashed','Restore this note first.');if(!r.parent){changed=false;break;}changeNote(p.id,{head:r.parent,redo:[r.id,...n.redo],lastEditSeq:seq,lastEditAt:c.at});setView(p.id,r.before);break;}
    case 'REDO': {const n=get(p.id);must(effectiveStatus(s,p.id)!=='trashed','Restore this note first.');if(!n.redo.length){changed=false;break;}const r=s.revisions[n.redo[0]];must(r.parent===n.head,'Invalid redo branch.');changeNote(p.id,{head:r.id,redo:n.redo.slice(1),lastEditSeq:seq,lastEditAt:c.at});setView(p.id,r.after);break;}
    case 'RESTORE_VERSION': {const r=resolveRevision(s,p.revisionId);must(r?.noteId===p.id,'Version does not belong to this note.');edit(p.id,r.text,r.title,undefined,undefined,true);break;}
    case 'VIEW':get(p.id);setView(p.id,p.view);break;
    case 'PIN':get(p.id);changeNote(rootNoteId(s,p.id),{pinned:Boolean(p.value)});break;
    case 'MOVE':get(p.id);groupValid(p.groupId);changeNote(rootNoteId(s,p.id),{groupId:p.groupId});break;
    case 'REPARENT': {
      const n=get(p.id),parent=p.parentId??null;must(effectiveStatus(s,p.id)==='active','Restore this note before moving it.');if(parent!==null){get(parent);must(effectiveStatus(s,parent)==='active','Restore the destination note first.');must(!descendantIds(s,p.id).includes(parent),'A note cannot be moved into itself or its subnotes.');}
      if(n.parentId===parent)break;const active=activeNoteId(s),branch=descendantIds(s,p.id),focused=branch.includes(active),wasOpen=n.parentId===null?w.tabs.includes(n.id):subnoteTabs(s,n.parentId).tabs.includes(n.id),groupId=effectiveGroupId(s,n.id);
      if(n.parentId===null)close([n.id]);else closeSubtabs(n.parentId,[n.id]);
      changeNote(n.id,{parentId:parent,groupId:parent===null?groupId:null,pinned:false});
      if(wasOpen){const path=notePath(s,n.id),root=path[0].id;if(!w.tabs.includes(root))w.tabs=[...w.tabs,root];for(let index=1;index<path.length;index++)addSubtab(path[index-1].id,path[index].id);expand(path.slice(0,-1).map(note=>note.id));}
      if(focused)open(active);break;
    }
    case 'STATUS': {
      must(['active','archived','trashed'].includes(p.status),'Invalid lifecycle.');get(p.id);changeNote(p.id,{status:p.status});
      if(p.status!=='trashed')for(const ancestor of notePath(s,p.id).slice(0,-1))if(p.status==='active'||ancestor.status==='trashed')changeNote(ancestor.id,{status:'active'});
      const hidden=Object.keys(s.notes).filter(id=>effectiveStatus(s,id)==='trashed');close(hidden);for(const parent of Object.keys(w.subtabs))closeSubtabs(parent,hidden);break;
    }
    case 'PURGE': {
      if(!s.notes[p.id]){changed=false;break;}must(effectiveStatus(s,p.id)==='trashed','Only notes still in Trash can be deleted permanently.');const ids=descendantIds(s,p.id);close(ids);for(const parent of Object.keys(w.subtabs))closeSubtabs(parent,ids);for(const id of ids)remove(id);break;
    }
    case 'GROUP_NEW': case 'GROUP_RENAME': {
      const name=String(p.name).normalize('NFC').trim(),id=c.type==='GROUP_NEW'?(p.id||`${c.id}:g`):p.id;
      must(name.length>0&&name.length<=100,'Use a group name between 1 and 100 characters.');
      if(c.type==='GROUP_RENAME')must(s.groups[id],'Group no longer exists.');else must(!s.groups[id],'Group already exists.');
      must(!Object.values(s.groups).some(g=>g.id!==id&&normalizeName(g.name)===normalizeName(name)),'A group with this name already exists.');
      if(s.groups[id]?.name!==name){ownGroups();s.groups[id]={id,name};}w.groupsOpen=true;break;
    }
    case 'GROUP_DELETE': {
      if(s.groups[p.id]){ownGroups();delete s.groups[p.id];}for(const n of Object.values(s.notes))if(n.groupId===p.id)changeNote(n.id,{groupId:null});
      if(w.scope===`group:${p.id}`)w.scope='recent';break;
    }
    case 'SIDEBAR': {
      for(const key of ['scope','query','groupsOpen','sidebarWidth'])if(key in p)w[key]=p[key];
      must(w.scope==='recent'||w.scope.startsWith('group:')&&s.groups[w.scope.slice(6)],'Invalid library scope.');
      if('scope'in p)w.collection=null;
      w.sidebarWidth=clamp(w.sidebarWidth,240,520);must(typeof w.query==='string'&&w.query.length<=10000,'Invalid search.');break;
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
  if (w.split && ['OPEN', 'FOCUS_TAB', 'DAILY', 'SWITCH_TAB', 'JUMP', 'BACK', 'FORWARD', 'REOPEN'].includes(c.type) && activeNoteId(s) === w.split.other) {
    w.split = focusOpposite();
  }
  if (w.split && ['CLOSE', 'STATUS', 'PURGE', 'REPARENT'].includes(c.type)) {
    // Tab fallback may select a third note. Prefer either surviving visible path.
    const focused = activeNoteId(previous), {other} = w.split;
    const keepFocus = hasOpenPath(s, focused), keepOther = hasOpenPath(s, other);
    if (!keepFocus || !keepOther) delete w.split;
    const survivor = keepFocus ? focused : keepOther ? other : null;
    if (survivor && survivor !== activeNoteId(s)) open(survivor, true);
  }
  updateNavigation(previous, s, c);
  // Setters are logical no-ops when their value is unchanged.
  if(w.tabs!==previous.workspace.tabs&&w.tabs.length===previous.workspace.tabs.length&&w.tabs.every((id,index)=>id===previous.workspace.tabs[index]))w.tabs=previous.workspace.tabs;
  const mapsChanged=s.notes!==previous.notes||s.revisions!==previous.revisions||s.groups!==previous.groups||w.views!==previous.workspace.views||w.tabs!==previous.workspace.tabs;
  const small=state=>({...state,notes:undefined,revisions:undefined,groups:undefined,seq:0,workspace:{...state.workspace,views:undefined,tabs:undefined,navigation:w.navigation===previous.workspace.navigation?undefined:state.workspace.navigation}});
  if(!mapsChanged&&JSON.stringify(small(s))===JSON.stringify(small(previous)))return previous;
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
    if(r.before?.extra)must(validSelection(r.before,lengths[r.parent]??lengths[r.id]),'Invalid selection before edit.');
    if(r.after?.extra)must(validSelection(r.after,lengths[r.id]),'Invalid selection after edit.');
  }
  const w=s.workspace;must(new Set(w.tabs).size===w.tabs.length,'Duplicate tabs.');
  must(w.scope==='recent'||w.scope.startsWith('group:')&&s.groups[w.scope.slice(6)],'Invalid sidebar scope.');
  must(w.collection===null||w.collection&&['trash','archive'].includes(w.collection.kind)&&typeof w.collection.query==='string'&&w.collection.query.length<=10000,'Invalid collection.');
  hierarchy(s);must(Object.keys(w.views).every(id=>s.notes[id]),'Orphan view.');must(w.tabs.every(id=>s.notes[id]?.parentId===null&&effectiveStatus(s,id)!=='trashed'),'Invalid open tab.');
  must(w.subtabs&&Array.isArray(w.expandedNotes)&&new Set(w.expandedNotes).size===w.expandedNotes.length&&w.expandedNotes.every((id,index)=>typeof id==='string'&&s.notes[id]&&(!index||w.expandedNotes[index-1]<id)),'Invalid expanded notes.');
  for(const [parent,view]of Object.entries(w.subtabs)){must(s.notes[parent]&&Array.isArray(view.tabs)&&view.tabs.length&&new Set(view.tabs).size===view.tabs.length,'Invalid subnote tabs.');must(view.tabs.every(id=>s.notes[id]?.parentId===parent&&effectiveStatus(s,id)!=='trashed'),'Invalid open subnote.');must(view.active===null||view.tabs.includes(view.active),'Invalid selected subnote.');}
  const edited=activeNoteId(s);must(edited===null||s.notes[edited]&&rootNoteId(s,edited)===w.active&&effectiveStatus(s,edited)!=='trashed','Invalid active document.');
  must(w.tabs.length?w.tabs.includes(w.active):w.active===null,'Invalid active tab.');
  must(validSplit(s),'Invalid split view.');
  must(validNavigation(s),'Invalid navigation history.');
  const names=new Set(),days=new Set();
  for(const g of Object.values(s.groups)){const key=normalizeName(g.name);must(key&&!names.has(key),'Duplicate group name.');names.add(key);}
  for(const n of Object.values(s.notes)){
    const r=s.revisions[n.head];must(r?.noteId===n.id,'Invalid current revision.');must(!n.groupId||s.groups[n.groupId],'Dangling group.');must(n.parentId===null||n.groupId===null&&n.pinned===false,'Subnotes inherit their parent group and pin.');
    must(['active','archived','trashed'].includes(n.status),'Invalid note status.');
    if(n.dailyKey){must(!days.has(n.dailyKey),'Duplicate daily note.');days.add(n.dailyKey);}
    let parent=n.head;for(const id of n.redo){const next=s.revisions[id];must(next?.noteId===n.id&&next.parent===parent,'Invalid redo path.');parent=id;}
    const v=w.views[n.id];if(v)must(validSelection(v,lengths[r.id])&&Number.isInteger(v.scroll)&&v.scroll>=0&&v.scroll<=lengths[r.id],'Invalid view position.');
  }
  return true;
}
export function searchNotes(s,query,scope='all'){
  const q=query.toLocaleLowerCase(),groupId=scope.startsWith('group:')?scope.slice(6):null;
  return sortedNotes(s,n=>{
    const status=effectiveStatus(s,n.id);if(scope==='trash'?status!=='trashed':scope==='archive'?status!=='archived':scope==='all'?status==='trashed':status!=='active')return false;
    if(scope==='pinned'&&!n.pinned || groupId&&effectiveGroupId(s,n.id)!==groupId)return false;
    return !q || `${title(s,n.id)}\n${imageText(revision(s,n.id).text)}`.toLocaleLowerCase().includes(q);
  });
}
export function sidebarSections(s){
  let cache=sectionCache.get(s.notes);if(!cache){cache=new Map();sectionCache.set(s.notes,cache);}const scope=s.workspace.scope;if(cache.has(scope))return cache.get(scope);
  const index=hierarchy(s),notes=searchNotes(s,'',scope).filter(n=>n.parentId===null).sort((a,b)=>(index.familyEdit.get(b.id)||0)-(index.familyEdit.get(a.id)||0)||a.id.localeCompare(b.id)),result=Object.freeze({pinned:Object.freeze(notes.filter(n=>n.pinned)),recent:Object.freeze(notes.filter(n=>!n.pinned))});cache.set(scope,result);if(cache.size>8)cache.delete(cache.keys().next().value);return result;
}
export function links(s,id){
  const n=s.notes[id];if(!n)return [];const cached=metadata(n);if(cached.links)return cached.links;const text=revision(s,id)?.text||'';
  const result=[...new Set([...text.matchAll(/\]\(note:([^\s)]+)\)/g)].map(m=>m[1]))];
  if(result.length<=128&&result.reduce((total,value)=>total+value.length,0)<=4096)cached.links=Object.freeze(result.map(detached));return cached.links||result;
}
export function backlinks(s,id){return sortedNotes(s,n=>effectiveStatus(s,n.id)!=='trashed'&&links(s,n.id).includes(id));}
