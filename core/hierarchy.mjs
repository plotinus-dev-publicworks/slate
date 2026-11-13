// Disposable projections of parent links, never an independent membership list.
const cache=new WeakMap(),creation=new WeakMap();
export const clearHierarchyCache=notes=>cache.delete(notes);
export function inheritCreation(before,after){if(creation.has(before))creation.set(after,creation.get(before));}
export function creationSequence(s,n){
  if(creation.has(n))return creation.get(n);let r=s.revisions[n.head];const seen=new Set();
  while(r?.parent){if(seen.has(r.id))throw new Error('Invalid revision ancestry.');seen.add(r.id);r=s.revisions[r.parent];}
  if(!r)throw new Error('Missing note history.');creation.set(n,r.seq);return r.seq;
}
export function hierarchy(s){
  let value=cache.get(s.notes);if(value)return value;
  const children=new Map(),roots=[],info=new Map(),familyEdit=new Map(),all=Object.values(s.notes);
  for(const n of all){if(n.parentId===null)roots.push(n);else{if(typeof n.parentId!=='string'||!s.notes[n.parentId])throw new Error('Invalid parent note.');const list=children.get(n.parentId)||[];list.push(n);children.set(n.parentId,list);}}
  for(const list of children.values())list.sort((a,b)=>creationSequence(s,a)-creationSequence(s,b)||a.id.localeCompare(b.id));
  const queue=roots.map(n=>({n,root:n.id,status:n.status,depth:0}));
  for(let index=0;index<queue.length;index++){
    const {n,root,status,depth}=queue[index];if(info.has(n.id))throw new Error('A note cannot be its own ancestor.');info.set(n.id,{root,status,depth});
    if(status!=='trashed')familyEdit.set(root,Math.max(familyEdit.get(root)||0,n.lastEditSeq));
    for(const child of children.get(n.id)||[]){const effective=status==='trashed'||child.status==='trashed'?'trashed':status==='archived'||child.status==='archived'?'archived':'active';queue.push({n:child,root,status:effective,depth:depth+1});}
  }
  if(info.size!==all.length)throw new Error('A note cannot be its own ancestor.');
  value={children,roots,info,familyEdit};cache.set(s.notes,value);return value;
}
export const rootNoteId=(s,id)=>hierarchy(s).info.get(id)?.root;
export const effectiveStatus=(s,id)=>hierarchy(s).info.get(id)?.status;
export const effectiveGroupId=(s,id)=>s.notes[rootNoteId(s,id)]?.groupId||null;
export const childrenOf=(s,id,{activeOnly=false,includeTrashed=false}={})=>(hierarchy(s).children.get(id)||[]).filter(n=>activeOnly?effectiveStatus(s,n.id)==='active':includeTrashed||effectiveStatus(s,n.id)!=='trashed');
export function notePath(s,id){const path=[],seen=new Set();for(let n=s.notes[id];n;n=s.notes[n.parentId]){if(seen.has(n.id))throw new Error('A note cannot be its own ancestor.');seen.add(n.id);path.push(n);}return path.reverse();}
export function descendantIds(s,id){const index=hierarchy(s),ids=[],queue=[id];for(let at=0;at<queue.length;at++){const next=queue[at];if(!s.notes[next])continue;ids.push(next);for(const child of index.children.get(next)||[])queue.push(child.id);}return ids;}
const emptyTabs=Object.freeze({tabs:Object.freeze([]),active:null});
export const subnoteTabs=(s,id)=>s.workspace.subtabs[id]||emptyTabs;
export function activeNoteId(s){let id=s.workspace.active;const seen=new Set();while(id&&subnoteTabs(s,id).active){if(seen.has(id))throw new Error('Invalid selected subnote path.');seen.add(id);id=subnoteTabs(s,id).active;}return id;}
export function sidebarTree(s,roots){const expanded=new Set(s.workspace.expandedNotes),rows=[],stack=[...roots].reverse().map(note=>({note,depth:0}));while(stack.length){const entry=stack.pop();rows.push({id:entry.note.id,...entry});if(expanded.has(entry.note.id)){const children=childrenOf(s,entry.note.id,{activeOnly:true});for(let index=children.length-1;index>=0;index--)stack.push({note:children[index],depth:entry.depth+1});}}return rows;}
