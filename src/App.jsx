import React,{useEffect,useLayoutEffect,useRef,useState,useMemo} from 'react';
import {Plus,Search,PanelLeft,Settings,ChevronDown,ChevronRight,ChevronLeft,Folder,FolderPlus,FileText,X,Pin,Archive,Trash2,MoreHorizontal,Check,Loader2,ShieldCheck,ArrowUpRight,ArrowLeft,Minus,Square,Maximize2,History,Link2,Eye,PenLine,Copy,Type,Sun,Moon,Leaf,Monitor,ArrowDown,ArrowUp,RotateCcw,CheckCheck,ExternalLink,HardDrive,CalendarDays,BookOpen,Download,CornerDownLeft,AlertCircle,Focus} from 'lucide-react';
import {marked} from 'marked';
import DOMPurify from 'dompurify';
import {useLibrary} from './state.js';
import {Editor} from './Editor.jsx';
import {mountNoteImage} from './NoteImages.js';
import {validImageId} from '../core/attachments.mjs';
import {Collection} from './Collection.jsx';
import {Subnotes} from './Subnotes.jsx';
import {usePageTurn} from './usePageTurn.jsx';
import {SearchDialog} from './SearchDialog.jsx';
import {VirtualList} from './VirtualList.jsx';
import {useUpdates,UpdatesPanel,SidebarUpdate,UpdateActionButton} from './Updates.jsx';
import {shortcutAction} from '../core/shortcuts.mjs';
import slateLogo from './assets/slate-red-thread.svg';
import {title,noteSummary,revision,resolveRevision,groups,searchNotes,sidebarSections,backlinks,activeNoteId,rootNoteId,effectiveStatus,effectiveGroupId,notePath,descendantIds,childrenOf,sidebarTree} from '../core/model.mjs';

const recentRowHeight=34;
const shortcut=window.margin?.platform==='darwin'?'⌘':'Ctrl';
const iconSize=16;
function IconButton({label,children,className='',...props}){return <button aria-label={label} title={label} className={`icon-button ${className}`} {...props}>{children}</button>;}
function Logo({small=false,size}){return <img src={slateLogo} className={`slate-logo ${small?'small':''}`} style={size?{width:size,height:size*112/144}:undefined} draggable={false} alt="" aria-hidden="true"/>;}
function NewNoteButton({onClick,sidebar=false}){
  return <button type="button" className={`create-note-button${sidebar?' new-note':''}`} aria-label={sidebar?'New note':undefined} onClick={onClick}>
    <span className="create-note-tablet" aria-hidden="true">
      <span className="create-note-ink"/><span className="create-note-ink"/><span className="create-note-ink"/>
    </span>
    <span>New note</span><kbd>{shortcut} N</kbd>
  </button>;
}
const dateText=at=>new Date(at).toLocaleDateString(undefined,{month:'short',day:'numeric'});
const dayKey=()=>{const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;};

export default function App(){
  const {state:s,live,issue,flush,retry,status,error,backupError,dataPath,recovery}=useLibrary();
  const updates=useUpdates();
  const [modal,setModal]=useState(null),[menu,setMenu]=useState(null),[findOpen,setFindOpen]=useState(false),[notice,setNotice]=useState(null),[closing,setClosing]=useState(false),[systemDark,setSystemDark]=useState(matchMedia('(prefers-color-scheme: dark)').matches);
  const editor=useRef(null),rootTabList=useRef(null),actions=useRef(null),noticeTimer=useRef(null),closingRef=useRef(false),frozen=useRef(false);
  const notify=message=>{setNotice(message);clearTimeout(noticeTimer.current);noticeTimer.current=setTimeout(()=>setNotice(null),5500);};
  const command=(type,payload)=>{if(frozen.current)return;try{return issue(type,payload);}catch(e){notify(e.message);}};
  const editorCommand=(type,payload,attachments)=>{
    if(frozen.current)return;
    if(attachments?.length)return issue(type,payload,attachments);
    return command(type,payload);
  };
  const open=id=>{if(effectiveStatus(live.current,id)==='trashed'){setModal({type:'trashPreview',id});return;}command('OPEN',{id});};
  const scope=value=>command('SIDEBAR',{scope:value});
  const runUpdate=kind=>window.margin.updates(kind).catch(error=>notify(error.message));
  const closeTabs=async ids=>{if(ids.some(id=>descendantIds(live.current,id).includes(activeNoteId(live.current)))){editor.current?.blur();await new Promise(resolve=>setTimeout(resolve,0));}command('CLOSE',{ids});};
  const action=async(name,target)=>{
    if(frozen.current)return;
    if(typeof name==='object'){if(name.error)notify(name.error);return;}
    const state=live.current;if(!state)return;const id=target||(state.workspace.collection?null:activeNoteId(state)),n=state.notes[id],r=revision(state,id);
    try{
      if(['undo','redo'].includes(name)&&['INPUT','TEXTAREA'].includes(document.activeElement?.tagName)){await window.margin.edit(name);return;}
      if((state.workspace.collection||modal?.type==='search')&&!target&&['undo','redo','rename','pin','move','link','history','archive','trash','restore','confirmPurge','preview','export','newSubnote','reparent'].includes(name)){notify(modal?.type==='search'?'Close search to use this action.':'Open a note to use this action.');return;}
      switch(name){
        case 'new':setModal(null);command('NEW');setTimeout(()=>editor.current?.focus(),0);break;
        case 'newSubnote':if(n){command('NEW',{parentId:id});setTimeout(()=>editor.current?.focus(),0);}break;
        case 'reparent':if(n)setModal({type:'reparent',id});break;
        case 'daily': {const old=Object.values(state.notes).find(x=>x.dailyKey===dayKey());if(old&&effectiveStatus(state,old.id)==='trashed')setModal({type:'trashPreview',id:old.id});else command('DAILY',{date:dayKey()});break;}
        case 'close':if(modal?.type==='search')setModal(null);else if(state.workspace.collection)command('COLLECTION',{kind:null});else if(id)await closeTabs([id]);break;
        case 'undo':if(n)command('UNDO',{id});break;
        case 'redo':if(n)command('REDO',{id});break;
        case 'rename':if(n)setModal({type:'rename',id});break;
        case 'pin':if(n)command('PIN',{id,value:!state.notes[rootNoteId(state,id)].pinned});break;
        case 'move':if(n)setModal({type:'move',id:rootNoteId(state,id)});break;
        case 'link':if(n)setModal({type:'link',id});break;
        case 'history':if(n)setModal({type:'history',id});break;
        case 'archive':if(n){command('STATUS',{id,status:effectiveStatus(state,id)==='archived'?'active':'archived'});notify(effectiveStatus(state,id)==='archived'?'Note restored.':'Note archived. You can find it in Archive.');}break;
        case 'trash':if(n){command('STATUS',{id,status:'trashed'});notify('Moved to Trash. Your note can be restored.');}break;
        case 'restore':if(n)command('STATUS',{id,status:'active'});break;
        case 'confirmPurge':if(n)setModal({type:'purge',id});break;
        case 'cut':case 'copy':case 'paste':case 'selectAll':if(!modal&&!['INPUT','TEXTAREA'].includes(document.activeElement?.tagName))editor.current?.focus();await window.margin.edit(name);break;
        case 'preview':if(n)command('VIEW',{id,view:{mode:state.workspace.views[id]?.mode==='preview'?'edit':'preview'}});break;
        case 'find':if(modal?.type==='search')document.querySelector('.search-dialog input')?.focus();else if(state.workspace.collection)document.querySelector('.collection-search input')?.focus();else{setFindOpen(true);setTimeout(()=>document.querySelector('[aria-label="Find in note"]')?.focus(),0);}break;
        case 'search':setModal({type:'search'});break;
        case 'sidebar':command('PREF',{sidebar:!(state.prefs.sidebar&&!state.prefs.focus),focus:false});break;
        case 'focus':command('PREF',{focus:!state.prefs.focus});break;
        case 'wrap':command('PREF',{wrap:!state.prefs.wrap});break;
        case 'lines':command('PREF',{lineNumbers:!state.prefs.lineNumbers});break;
        case 'larger':command('PREF',{fontSize:state.prefs.fontSize+1});break;
        case 'smaller':command('PREF',{fontSize:state.prefs.fontSize-1});break;
        case 'settings':setModal({type:'settings'});break;
        case 'help':setModal({type:'help'});break;
        case 'about':setModal({type:'about'});break;
        case 'updates':setModal({type:'updates'});await window.margin.updates('check');break;
        case 'groupNew':setModal({type:'groupNew'});break;
        case 'import': {const files=await window.margin.importFiles();for(const file of files)command('NEW',file);if(files.length)notify(`Imported ${files.length} ${files.length===1?'note':'notes'}.`);break;}
        case 'export':if(r){const file=await window.margin.exportNote({title:title(state,id),text:r.text});if(file)notify('Note exported.');}break;
        case 'exportAll':await flush();if(await window.margin.exportAll())notify('Your notes have been exported.');break;
        case 'backup':await flush();await window.margin.backup();notify('A complete library backup is ready.');break;
        case 'flush':await flush();notify('Everything is saved locally.');break;
        case 'showData':{const failure=await window.margin.showData();if(failure)throw new Error(failure);break;}
        case 'quit':window.margin.window('close');break;
      }
    }catch(e){notify(e.message);}
  };actions.current=action;
  useEffect(()=>{
    const media=matchMedia('(prefers-color-scheme: dark)'),update=e=>setSystemDark(e.matches);media.addEventListener('change',update);
    const off=window.margin?.onAction(value=>actions.current(value));
    const closeOff=window.margin?.onClose(async intent=>{
      if(closingRef.current)return;closingRef.current=intent.id;
      editor.current?.blur();await new Promise(resolve=>setTimeout(resolve,0));if(closingRef.current!==intent.id)return;frozen.current=true;setClosing(intent.kind);
      try{const bounds=await window.margin.window('bounds');if(closingRef.current!==intent.id)return;issue('WINDOW',bounds);await flush();if(closingRef.current===intent.id)window.margin.finishClose(intent.id);}
      catch(e){if(closingRef.current!==intent.id)return;window.margin.cancelClose(intent.id,e.message);closingRef.current=false;frozen.current=false;setClosing(false);notify(intent.kind==='library'?'Slate could not switch folders because your latest changes could not be saved.':'Slate stayed open because your latest changes could not be saved. Retry saving before closing.');}
    });
    const cancelOff=window.margin?.onCloseCancelled(({id,message})=>{if(closingRef.current!==id)return;closingRef.current=false;frozen.current=false;setClosing(false);notify(message);});
    return()=>{media.removeEventListener('change',update);off?.();closeOff?.();cancelOff?.();};
  },[flush,issue]);
  useEffect(()=>{
    const key=e=>{
      if(e.defaultPrevented)return;
      if(e.key==='Escape'){setModal(null);setMenu(null);setFindOpen(false);return;}
      if(!(e.ctrlKey||e.metaKey)||e.altKey)return;
      const a=shortcutAction(e.key,e.shiftKey);
      if(a){e.preventDefault();actions.current(a);}
    };window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key);
  },[]);
  useEffect(()=>{if(!menu)return;const close=()=>setMenu(null);const onKey=e=>{if(e.key==='Escape')close();};window.addEventListener('click',close);window.addEventListener('keydown',onKey);return()=>{window.removeEventListener('click',close);window.removeEventListener('keydown',onKey);};},[menu]);
  const activeId=s?activeNoteId(s):null,activeHead=s?.notes[activeId]?.head;
  useLayoutEffect(()=>{rootTabList.current?.querySelector('.tab.active')?.scrollIntoView({block:'nearest',inline:'nearest'});},[s?.workspace.active,s?.workspace.collection]);
  const pageBody=usePageTurn(s,systemDark);
  const libraryView=useMemo(()=>{if(!s)return null;const counts={archive:0,trash:0},groupCounts={};for(const note of Object.values(s.notes)){if(effectiveStatus(s,note.id)==='archived')counts.archive++;if(effectiveStatus(s,note.id)==='trashed')counts.trash++;if(note.parentId===null&&effectiveStatus(s,note.id)==='active'&&note.groupId)groupCounts[note.groupId]=(groupCounts[note.groupId]||0)+1;}const sections=sidebarSections(s);return {pinned:sidebarTree(s,sections.pinned),recent:sidebarTree(s,sections.recent),rootCounts:{pinned:sections.pinned.length,recent:sections.recent.length},allGroups:groups(s),counts,groupCounts};},[s?.notes,s?.groups,s?.workspace.scope,s?.workspace.expandedNotes]);
  const documentView=useMemo(()=>{if(!s||!activeId)return {r:null,words:0};const r=revision(s,activeId);let words=0;const word=/\S+/gu;while(word.exec(r.text))words++;return {r,words};},[activeId,activeHead]);
  const refs=useMemo(()=>s&&activeId?backlinks(s,activeId):[],[s?.notes,activeId]);
  if(!s)return <div className="loading-screen"><Logo/><h1>Slate</h1>{error?<><p role="alert">{error}</p><p>Launch the desktop app with <code>npm start</code>.</p></>:<p>Opening your workspace…</p>}</div>;
  const collection=s.workspace.collection;
  const active=activeId,n=s.notes[active],root=s.notes[s.workspace.active],r=documentView.r,v=s.workspace.views[active],group=effectiveGroupId(s,active)?s.groups[effectiveGroupId(s,active)]:null;
  const subnoteCount=root&&!collection?childrenOf(s,root.id).length:0;
  const currentScope=s.workspace.scope,groupScope=currentScope.startsWith('group:')?s.groups[currentScope.slice(6)]:null;
  const {pinned,recent,rootCounts,allGroups,counts,groupCounts}=libraryView,sidebarVisible=s.prefs.sidebar&&!s.prefs.focus;
  const theme=s.prefs.theme==='system'?(systemDark?'dark':'paper'):s.prefs.theme;
  const words=documentView.words;
  const pos=v?.head||0;let line=1,lastBreak=-1;if(r)for(let at=r.text.indexOf('\n');at>=0&&at<pos;at=r.text.indexOf('\n',at+1)){line++;lastBreak=at;}const column=pos-lastBreak;

  const popup=(e,kind,id)=>{e.preventDefault();e.stopPropagation();const rect=e.currentTarget.getBoundingClientRect();setMenu({kind,id,x:Math.min(e.clientX||rect.left,innerWidth-235),y:Math.min(['File','Edit','View','Note','Help'].includes(kind)?rect.bottom+7:e.clientY||rect.bottom+4,innerHeight-360)});};
  const showImageMenu=event=>{
    const image=event.target.closest('img[data-slate-attachment]');
    if(!image||!image.complete||!image.naturalWidth)return;
    event.preventDefault();
    event.stopPropagation();
    const point={x:event.clientX,y:event.clientY};
    setMenu({kind:'image',image,point,x:Math.max(0,Math.min(point.x,innerWidth-235)),y:Math.max(0,Math.min(point.y,innerHeight-90))});
  };
  const copyImage=async ({image,point})=>{
    await new Promise(resolve=>requestAnimationFrame(resolve));
    if(document.elementFromPoint(point.x,point.y)!==image)return;
    try{await window.margin.copyImageAt(point);}catch(error){notify(error.message);}
  };
  const pasteBelowImage=async image=>{
    if(closingRef.current)return;
    try{
      if(editor.current?.pasteBelowImage(image))await window.margin.edit('paste');
    }catch(error){notify(error.message);}
  };
  const imageMenu=menu?.kind==='image' ? [
    ['Copy image',()=>copyImage(menu),Copy],
    ...(v?.mode==='preview'?[]:[['Paste below',()=>pasteBelowImage(menu.image),CornerDownLeft]]),
  ] : null;
  const contextItems=imageMenu ?? (menu?.kind==='note'?[['New subnote',()=>action('newSubnote',menu.id),Plus],['Move under note…',()=>action('reparent',menu.id),FolderPlus],['Rename…',()=>action('rename',menu.id),PenLine],[s.notes[menu.id]?.parentId?'Move parent to group…':'Move to group…',()=>action('move',menu.id),Folder],[s.notes[menu.id]?.parentId?'Pin / unpin parent':'Pin / unpin',()=>action('pin',menu.id),Pin],['Version history',()=>action('history',menu.id),History],['Archive / restore',()=>action('archive',menu.id),Archive],['Move to Trash',()=>action('trash',menu.id),Trash2]]:menu?.kind==='group'?[
    ['New note in group',()=>command('NEW',{groupId:menu.id}),Plus],['Rename group…',()=>setModal({type:'groupRename',id:menu.id}),PenLine],['Delete group…',()=>setModal({type:'groupDelete',id:menu.id}),Trash2]
  ]:menuDefinitions(menu?.kind,action));
  const noteRow=(entry,compact=false)=>{
    const note=entry.note,children=childrenOf(s,note.id,{activeOnly:true}),expanded=s.workspace.expandedNotes.includes(note.id);
    return <div key={note.id} className={`note-row tree-note ${active===note.id&&!collection?'selected':''} ${entry.depth?'subnote-item':''}`} style={{'--note-depth':Math.min(entry.depth,8)}} onContextMenu={event=>popup(event,'note',note.id)} draggable={note.parentId===null} onDragStart={event=>{if(note.parentId===null)event.dataTransfer.setData('application/margin-note',note.id);}}>
      {children.length?<button className="note-tree-toggle" aria-label={`${expanded?'Collapse':'Expand'} subnotes for ${title(s,note.id)}`} aria-expanded={expanded} onClick={()=>command('TREE_EXPAND',{id:note.id,expanded:!expanded})}>{expanded?<ChevronDown size={16}/>:<ChevronRight size={16}/>}</button>:<span className="note-tree-spacer"/>}
      <button className="note-row-main" onClick={()=>open(note.id)} title={title(s,note.id)}><span className="note-row-title">{note.pinned?<Pin size={13}/>:<FileText size={14}/>}<span>{title(s,note.id)}</span>{children.length>0&&<small className="subnote-count">{children.length}</small>}</span>{!compact&&<span className="note-row-summary">{noteSummary(s,note.id)}</span>}</button>
      <IconButton label={`Options for ${title(s,note.id)}`} className="row-options" onClick={event=>popup(event,'note',note.id)}><MoreHorizontal size={16}/></IconButton>
    </div>;
  };
  return <div className={`app theme-${theme} ${closing?'is-closing':''}`} style={{'--editor-size':`${s.prefs.fontSize}px`,'--editor-font':s.prefs.font==='mono'?'Consolas, Menlo, Monaco, "Liberation Mono", monospace':s.prefs.font==='serif'?'Georgia, serif':'Inter, "Segoe UI", system-ui, sans-serif'}}>
    <header className="titlebar"><IconButton className="sidebar-toggle" label={sidebarVisible?'Hide sidebar':'Show sidebar'} aria-expanded={sidebarVisible} aria-controls="note-sidebar" onClick={()=>action('sidebar')}>{sidebarVisible?<ChevronLeft size={21}/>:<ChevronRight size={21}/>}</IconButton><div className="brand"><Logo small/><span>slate<span className="brand-dot">.</span></span></div><nav className="menubar" aria-label="Application menu">{['File','Edit','View','Note','Help'].map(label=><button key={label} className={menu?.kind===label?'open':''} onClick={e=>popup(e,label)}>{label}</button>)}</nav><div className="window-controls"><IconButton label="Minimize window" onClick={()=>window.margin.window('minimize')}><Minus size={14}/></IconButton><IconButton label="Maximize window" onClick={()=>window.margin.window('maximize')}><Square size={12}/></IconButton><IconButton label="Close window" className="window-close" onClick={()=>window.margin.window('close')}><X size={16}/></IconButton></div></header>
    <div className="app-body">
      {s.prefs.sidebar&&!s.prefs.focus&&<aside id="note-sidebar" className="sidebar" style={{width:s.workspace.sidebarWidth}} aria-label="Note library">
        <div className="sidebar-top"><NewNoteButton sidebar onClick={()=>action('new')}/><button className="library-search" aria-label="Search notes" onClick={()=>action('search')}><Search size={17}/><span>Search notes</span><kbd>{shortcut} ⇧ F</kbd></button></div>
        <div className="sidebar-scroll"><div className="section-heading"><button className="section-toggle" onClick={()=>command('SIDEBAR',{groupsOpen:!s.workspace.groupsOpen})}>{s.workspace.groupsOpen?<ChevronDown size={12}/>:<ChevronRight size={12}/>}<span>Groups</span></button><IconButton label="New group" onClick={()=>action('groupNew')}><Plus size={14}/></IconButton></div>
          {s.workspace.groupsOpen&&<div className="groups-list">{allGroups.map(g=><div className={`group-row ${currentScope===`group:${g.id}`?'active':''}`} key={g.id} onDragOver={e=>{e.preventDefault();e.currentTarget.classList.add('drop-target');}} onDragLeave={e=>e.currentTarget.classList.remove('drop-target')} onDrop={e=>{e.preventDefault();e.currentTarget.classList.remove('drop-target');const id=e.dataTransfer.getData('application/margin-note');if(id)command('MOVE',{id,groupId:g.id});}} onContextMenu={e=>popup(e,'group',g.id)}><button onClick={()=>scope(`group:${g.id}`)}><Folder size={15}/><span>{g.name}</span><span className="count">{groupCounts[g.id]||0}</span></button><IconButton label={`Options for group ${g.name}`} className="group-options" onClick={e=>popup(e,'group',g.id)}><MoreHorizontal size={14}/></IconButton></div>)}{!allGroups.length&&<button className="empty-groups" onClick={()=>action('groupNew')}><FolderPlus size={15}/>Add group</button>}</div>}
          {groupScope&&<div className="sidebar-scope"><button onClick={()=>scope('recent')} aria-label="Show all recent notes"><ArrowLeft size={16}/><span>{groupScope.name}</span><X size={14}/></button></div>}
          {pinned.length>0&&<section className="pinned-section" aria-label="Pinned notes"><div className="section-heading"><span className="section-label"><Pin size={15}/>Pinned notes</span><span className="section-count">{rootCounts.pinned}</span></div><VirtualList className="note-list" items={pinned} renderItem={entry=>noteRow(entry)} external/></section>}
          <section className="notes-section" aria-label="Recent notes"><div className="section-heading"><button className="section-toggle" onClick={()=>scope('recent')}><ChevronDown size={15}/><span>Recent notes</span></button><span className="section-count">{rootCounts.recent}</span></div>
          <VirtualList className="note-list compact-note-list" items={recent} rowHeight={recentRowHeight} style={{'--recent-row-height':`${recentRowHeight}px`}} renderItem={entry=>noteRow(entry,true)} external/>{!recent.length&&<div className="empty-list"><p>{groupScope?'No unpinned notes in this group.':'No recent notes.'}</p>{groupScope&&<button className="text-button" onClick={()=>command('NEW',{groupId:groupScope.id})}>New note in group <Plus size={15}/></button>}</div>}</section>
        </div>
        <div className="sidebar-bottom"><button className={collection?.kind==='archive'?'active':''} onClick={()=>command('COLLECTION',{kind:'archive'})}><Archive size={14}/><span>Archive</span>{counts.archive>0&&<span className="count">{counts.archive}</span>}</button><button className={collection?.kind==='trash'?'active':''} onClick={()=>command('COLLECTION',{kind:'trash'})}><Trash2 size={14}/><span>Trash</span>{counts.trash>0&&<span className="count">{counts.trash}</span>}</button><SidebarUpdate updates={updates} run={runUpdate}/><div className="sidebar-footer"><span><HardDrive size={12}/>On this device</span><IconButton label="Appearance and settings" onClick={()=>action('settings')}><Settings size={16}/></IconButton></div></div>
        <div className="sidebar-resizer" role="separator" aria-label="Resize sidebar" aria-orientation="vertical" onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);}} onPointerMove={e=>{if(e.currentTarget.hasPointerCapture(e.pointerId))command('SIDEBAR',{sidebarWidth:e.clientX});}}/>
      </aside>}
      <main className="workspace">
        <div className={`tabstrip${subnoteCount?' has-subnotes':''}`} role="tablist" aria-label="Open notes"><div className="tabs" ref={rootTabList}>{s.workspace.tabs.map((id,index)=><div role="tab" aria-selected={s.workspace.active===id&&!collection} tabIndex={0} className={`tab ${s.workspace.active===id&&!collection?'active':''}`} key={id} draggable onDragStart={e=>{e.dataTransfer.setData('application/margin-tab',id);e.dataTransfer.setData('application/margin-note',id);}} onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();const moved=e.dataTransfer.getData('application/margin-tab');if(moved)command('REORDER',{id:moved,index});}} onClick={()=>command('FOCUS_TAB',{id})} onKeyDown={e=>{if(e.target===e.currentTarget&&(e.key==='Enter'||e.key===' ')){e.preventDefault();command('FOCUS_TAB',{id});}}} onAuxClick={e=>{if(e.button===1)closeTabs([id]);}} onContextMenu={e=>popup(e,'note',id)}><FileText size={13}/><span>{title(s,id)}</span>{s.notes[id].pinned&&<Pin className="tab-pin" size={11}/>}<button aria-label={`Close tab ${title(s,id)}`} className="tab-close" onClick={e=>{e.stopPropagation();closeTabs([id]);}}><X size={13}/></button></div>)}</div>{collection&&<div id="collection-tab" role="tab" aria-selected="true" aria-controls="collection-panel" tabIndex={0} className="tab collection-tab active">{collection.kind==='trash'?<Trash2 size={14}/>:<Archive size={14}/>}<span>{collection.kind==='trash'?'Trash':'Archive'}</span><button className="tab-close" aria-label="Close collection view" onClick={()=>command('COLLECTION',{kind:null})}><X size={13}/></button></div>}<IconButton label="New tab" onClick={()=>action('new')}><Plus size={16}/></IconButton><div className="tabstrip-end"><IconButton label="Search all notes" onClick={()=>action('search')}><Search size={15}/></IconButton></div></div>
        {subnoteCount>0&&<Subnotes key={root.id} state={s} rootId={root.id} count={subnoteCount} command={command} open={open} closeTabs={closeTabs} newSubnote={id=>action('newSubnote',id)} popup={popup}/>}
        {backupError&&<div className="storage-error" role="alert"><ShieldCheck size={16}/><span>Automatic backup failed: {backupError}</span><button onClick={()=>action('backup')}>Retry backup</button></div>}
        {error&&<div className="storage-error" role="alert"><AlertCircle size={16}/><span>Your latest changes have not been saved: {error}</span><button onClick={retry}>Retry</button><button onClick={()=>action('export')}>Export note</button></div>}
        {collection?<Collection state={s} command={command} open={open} action={action}/>:n?<>
          <div className="document-toolbar">{(group||effectiveStatus(s,active)==='archived')&&<div className="breadcrumb">{group&&<><button onClick={()=>scope('recent')}>Notes</button>{notePath(s,active).slice(0,-1).map(parent=><React.Fragment key={parent.id}><ChevronRight size={11}/><button title={title(s,parent.id)} onClick={()=>open(parent.id)}>{title(s,parent.id)}</button></React.Fragment>)}<ChevronRight size={11}/><button onClick={()=>scope(`group:${group.id}`)}><Folder size={12}/>{group.name}</button></>}{effectiveStatus(s,active)==='archived'&&<span className="archive-badge"><Archive size={11}/>Archived</span>}</div>}<div className="document-actions"><button className="new-subnote-button" disabled={effectiveStatus(s,active)!=='active'} onClick={()=>action('newSubnote')}><Plus size={15}/>New subnote</button><IconButton label={n.parentId?(root?.pinned?'Unpin parent note':'Pin parent note'):(root?.pinned?'Unpin note':'Pin note')} className={root?.pinned?'accent':''} onClick={()=>action('pin')}><Pin size={15}/></IconButton><IconButton label="Version history" onClick={()=>action('history')}><History size={16}/></IconButton><IconButton label={v?.mode==='preview'?'Edit note':'Preview Markdown'} className={v?.mode==='preview'?'accent':''} onClick={()=>action('preview')}>{v?.mode==='preview'?<PenLine size={16}/>:<BookOpen size={16}/>}</IconButton><span className="action-divider"/><IconButton label="Note options" onClick={e=>popup(e,'note',active)}><MoreHorizontal size={19}/></IconButton></div></div>
          {findOpen&&<div className="find-bar"><div className="find-fields"><label><Search size={14}/><input aria-label="Find in note" placeholder="Find in note" value={s.find.query} onChange={e=>command('FIND',{query:e.target.value})} onKeyDown={e=>{if(e.key==='Enter')editor.current?.find(e.shiftKey);}}/><button className={s.find.caseSensitive?'on':''} title="Match case" onClick={()=>command('FIND',{caseSensitive:!s.find.caseSensitive})}>Aa</button><button className={s.find.wholeWord?'on':''} title="Whole word" onClick={()=>command('FIND',{wholeWord:!s.find.wholeWord})}>W</button></label><label><PenLine size={14}/><input aria-label="Replace with" placeholder="Replace with" value={s.find.replace} onChange={e=>command('FIND',{replace:e.target.value})}/><button onClick={()=>editor.current?.replace()}>Replace</button><button onClick={()=>editor.current?.replace(true)}>All</button></label></div><IconButton label="Previous match" onClick={()=>editor.current?.find(true)}><ArrowUp size={14}/></IconButton><IconButton label="Next match" onClick={()=>editor.current?.find()}><ArrowDown size={14}/></IconButton><IconButton label="Close find" onClick={()=>setFindOpen(false)}><X size={15}/></IconButton></div>}
          <div className="document-heading">{n.dailyKey&&<div className="eyebrow">Daily note · {n.dailyKey}</div>}<h1 title="Double-click to rename" onDoubleClick={()=>action('rename')}>{title(s,active)}</h1><div className="document-meta"><span>Edited {dateText(n.lastEditAt)}</span><span className="meta-dot">·</span><span>{words} {words===1?'word':'words'}</span>{refs.length>0&&<><span className="meta-dot">·</span><button onClick={()=>setModal({type:'backlinks',id:active})}><Link2 size={12}/>{refs.length} linked {refs.length===1?'note':'notes'}</button></>}</div></div>
          <div className="document-divider" role="separator" aria-label="Start of note"/>
          <div ref={pageBody} onContextMenu={showImageMenu} className={`document-body ${v?.mode==='preview'?'previewing':''}`}><div className={v?.mode==='preview'?'editor-hidden':'editor-visible'}><Editor key={active} ref={editor} state={s} id={active} issue={editorCommand} live={live} canEdit={()=>!closingRef.current} notify={notify}/></div>{v?.mode==='preview'&&<Markdown text={r.text} onNote={open} notify={notify}/>}</div>
        </>:<div className="empty-workspace"><div className="empty-mark"><Logo/></div><h1>No note open</h1><NewNoteButton onClick={()=>action('new')}/><button className="text-button" onClick={()=>action('daily')}><CalendarDays size={14}/>Open today’s note</button></div>}
        <footer className="statusbar"><span className={`save-status ${status==='error'?'error':''}`} role="status" data-testid="save-status">{status==='saving'?<Loader2 size={12} className="spin"/>:status==='error'?<AlertCircle size={12}/>:<Check size={12}/>}<span>{status==='saving'?'Saving…':status==='error'?'Not saved':'Saved locally'}</span></span>{(!s.prefs.sidebar||s.prefs.focus)&&updates&&['available','downloading','ready','preparing','installing','error'].includes(updates.phase)&&<UpdateActionButton className="update-status" updates={updates} run={runUpdate}/>}{n&&!collection&&<div className="status-right"><span>Ln {line}, Col {column}</span><button onClick={()=>action('preview')}>{v?.mode==='preview'?'Preview':'Markdown'}</button><span>UTF-8</span><IconButton label="Distraction-free mode" onClick={()=>action('focus')}><Focus size={13}/></IconButton></div>}</footer>
      </main>
    </div>
    {menu&&<div className="popup-menu" role="menu" style={{left:menu.x,top:menu.y}} onClick={e=>e.stopPropagation()}>{contextItems.map(([label,fn,Icon=FileText],i)=>label==='-'?<div className="menu-separator" key={i}/>:<button role="menuitem" key={label} onClick={()=>{setMenu(null);fn();}}><Icon size={14}/><span>{label}</span></button>)}</div>}
    {modal?.type==='search'?<SearchDialog state={s} command={command} close={()=>setModal(null)} choose={id=>{open(id);setModal(null);setTimeout(()=>editor.current?.focus(),0);}}/>:modal&&<Dialog modal={modal} state={s} dataPath={dataPath} recovery={recovery} command={command} close={()=>setModal(null)} action={action} editor={editor} open={open} notify={notify} updates={updates}/>}
    {notice&&<div className="toast" role="status"><Check size={15}/><span>{notice}</span><IconButton label="Dismiss notification" onClick={()=>setNotice(null)}><X size={13}/></IconButton></div>}
    {closing&&<div className="closing-overlay"><Loader2 size={22} className="spin"/>{closing==='update'?'Saving and backing up before installing…':closing==='library'?'Saving and opening your library…':'Saving your workspace…'}</div>}
  </div>;
}

function menuDefinitions(kind,action){
  const entry=(label,a,icon)=>[label,()=>action(a),icon];
  if(kind==='File')return [entry('New note','new',Plus),entry('Daily scratchpad','daily',CalendarDays),entry('Import text files…','import',Folder),['-'],entry('Save now','flush',CheckCheck),entry('Export note…','export',Download),entry('Export all notes…','exportAll',Download),entry('Back up library','backup',ShieldCheck),['-'],entry('Close tab','close',X),entry('Quit Slate','quit',ArrowUpRight)];
  if(kind==='Edit')return [entry('Undo','undo',RotateCcw),entry('Redo','redo',History),['-'],entry('Cut','cut',Type),entry('Copy','copy',Copy),entry('Paste','paste',FileText),entry('Select all','selectAll',Type),['-'],entry('Find / replace','find',Search),entry('Search all notes','search',Search)];
  if(kind==='View')return [entry('Toggle sidebar','sidebar',PanelLeft),entry('Distraction-free mode','focus',Focus),entry('Markdown preview','preview',BookOpen),['-'],entry('Word wrap','wrap',Type),entry('Line numbers','lines',Type),entry('Larger text','larger',Plus),entry('Smaller text','smaller',Minus),['-'],entry('Appearance…','settings',Settings)];
  if(kind==='Note')return [entry('New subnote','newSubnote',Plus),entry('Move under note…','reparent',FolderPlus),['-'],entry('Rename…','rename',PenLine),entry('Pin / unpin','pin',Pin),entry('Move to group…','move',Folder),entry('Insert note link…','link',Link2),entry('Version history','history',History),['-'],entry('Archive / restore','archive',Archive),entry('Move to Trash','trash',Trash2)];
  return [entry('Welcome & shortcuts','help',BookOpen),entry('Check for updates…','updates',Download),entry('About Slate','about',Logo),entry('Open library folder','showData',HardDrive)];
}

function Markdown({text,onNote,notify}){
  const preview=useRef(null);
  const renderer=useMemo(()=>{
    const markdownRenderer=new marked.Renderer();
    markdownRenderer.image=({href,text:alt})=>{
      const id=href.startsWith('slate-image:')?href.slice('slate-image:'.length):null;
      if(!validImageId(id))return '';
      const safeAlt=alt.replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
      return `<span class="note-image" data-slate-image="${id}" data-image-alt="${safeAlt}">Image</span>`;
    };
    return markdownRenderer;
  },[]);
  const html=useMemo(()=>DOMPurify.sanitize(marked.parse(text,{breaks:true,renderer}),{FORBID_TAGS:['img','iframe','object','style','input'],ALLOWED_URI_REGEXP:/^(?:(?:https?|mailto|note):|[#/])/i}),[text,renderer]);
  useEffect(()=>{
    const dispose=[];
    for(const element of preview.current.querySelectorAll('[data-slate-image]')){
      const id=element.dataset.slateImage;
      if(validImageId(id))dispose.push(mountNoteImage(element,id,element.dataset.imageAlt));
    }
    return ()=>dispose.forEach(cleanup=>cleanup());
  },[html]);
  return <article ref={preview} className="markdown-preview" onClick={e=>{const a=e.target.closest('a');if(!a)return;e.preventDefault();const href=a.getAttribute('href')||'';if(href.startsWith('note:'))onNote(href.slice(5));else if(/^https?:/.test(href))window.margin.external(href).catch(e=>notify(e.message));}} dangerouslySetInnerHTML={{__html:html}}/>;
}

function LibrarySettings({dataPath,recovery,action}){
  const [backups,setBackups]=useState([]),[choosing,setChoosing]=useState(false),[error,setError]=useState('');
  const refreshBackups=()=>window.margin.backups().then(setBackups).catch(e=>setError(e.message));
  useEffect(()=>{refreshBackups();},[]);

  async function choose(mode){
    setChoosing(true);setError('');
    try{await window.margin.changeLibrary(mode);}catch(error){setError(error.message);}
    finally{setChoosing(false);}
  }

  return <section className="library-settings" aria-label="Library storage">
    <h3>Library storage</h3>
    <code data-testid="current-library-folder">{dataPath}</code>
    <div className="settings-buttons library-folder-actions">
      <button type="button" className="secondary-button" disabled={choosing} onClick={()=>choose('choose')}><Folder size={14}/>Choose folder…</button>
      <button type="button" className="secondary-button" disabled={choosing} onClick={()=>choose('migrate')}><FolderPlus size={14}/>Migrate existing notes…</button>
    </div>
    <p className="fine-print">Choosing a new folder copies your library there. Choosing a folder with a Slate library opens that library. To replace an empty Slate library with this one, use Migrate existing notes.</p>
    {recovery&&<div className="library-recovery">
      <button type="button" className="text-button" disabled={choosing} onClick={()=>choose('recover')}><RotateCcw size={14}/>{recovery.kind==='default'?'Open default library':'Open previous library'}</button>
      <span title={recovery.directory}>{recovery.directory}</span>
    </div>}
    {error&&<p className="inline-error" role="alert">{error}</p>}
    <div className="backup-info">{backups.length?`Latest backup: ${backups[0].name.replace(/^margin-/,'').slice(0,16).replace('T',' ')}`:'Your first backup will appear here.'}</div>
    <div className="settings-buttons">
      <button type="button" className="secondary-button" onClick={async()=>{await action('backup');await refreshBackups();}}><ShieldCheck size={14}/>Back up now</button>
      <button type="button" className="text-button" onClick={()=>action('showData')}>Open library folder<ArrowUpRight size={13}/></button>
    </div>
  </section>;
}

function Dialog({modal:m,state:s,dataPath,recovery,command,close,action,editor,open,notify,updates}){
  const n=s.notes[m.id],r=revision(s,m.id);
  const [value,setValue]=useState(m.type==='rename'?r?.title||title(s,m.id):s.groups[m.id]?.name||''),[filter,setFilter]=useState(''),[selected,setSelected]=useState(n?.head),[localError,setLocalError]=useState('');
  const panel=useRef(null),previousFocus=useRef(document.activeElement);
  useEffect(()=>{panel.current?.querySelector('input,button,select')?.focus();return()=>previousFocus.current?.isConnected&&previousFocus.current.focus();},[]);
  const submit=(type,payload)=>{try{command(type,payload);close();}catch(e){setLocalError(e.message);}};
  const groupSubmit=e=>{e.preventDefault();const name=value.trim();if(!name){setLocalError('Give your group a name.');return;}if(groups(s).some(g=>g.id!==m.id&&g.name.toLowerCase()===name.toLowerCase())){setLocalError('A group with this name already exists.');return;}submit(m.type==='groupNew'?'GROUP_NEW':'GROUP_RENAME',{id:m.id,name});};
  const headings={rename:'Rename note',groupNew:'New group',groupRename:'Rename group',groupDelete:'Delete this group?',move:'Move to group',link:'Link to a note',history:'Version history',trashPreview:'Note in Trash',purge:'Delete this note permanently?',settings:'Appearance and settings',about:'About Slate',updates:'Slate updates',help:'Welcome to Slate',backlinks:'Backlinks',reparent:'Move under note'};
  let content;
  if(['rename','groupNew','groupRename'].includes(m.type))content=<form onSubmit={m.type==='rename'?e=>{e.preventDefault();submit('RENAME',{id:m.id,title:value});}:groupSubmit}><p className="dialog-description">{m.type==='rename'?'An empty title follows the first line of your note.':'Enter a group name.'}</p><label className="field-label">{m.type==='rename'?'NOTE TITLE':'GROUP NAME'}<input autoFocus aria-label={m.type==='rename'?'Note title':'Group name'} value={value} onChange={e=>setValue(e.target.value)} maxLength={m.type==='rename'?300:100} placeholder={m.type==='rename'?'Follow the first line':'e.g. Personal, Work, Someday'}/></label>{localError&&<p className="inline-error" role="alert">{localError}</p>}<div className="dialog-footer"><button className="secondary-button" type="button" onClick={close}>Cancel</button><button className="primary-button" type="submit">{m.type==='groupNew'?'Create group':'Save'}</button></div></form>;
  else if(m.type==='groupDelete')content=<><p className="dialog-description">Notes in <strong>{s.groups[m.id]?.name}</strong> will become ungrouped. All their text and history stay in your library.</p><div className="dialog-footer"><button className="secondary-button" onClick={close}>Keep group</button><button className="danger-button" onClick={()=>submit('GROUP_DELETE',{id:m.id})}>Delete group</button></div></>;
  else if(m.type==='move')content=<><p className="dialog-description">Choose a home for “{title(s,m.id)}”. A note belongs to one group at a time.</p><div className="choice-list">{[{id:null,name:'Ungrouped'},...groups(s)].map(g=><button key={g.id||'none'} onClick={()=>submit('MOVE',{id:m.id,groupId:g.id})}><Folder size={17}/><span>{g.name}</span>{n.groupId===g.id&&<Check size={15}/>}</button>)}</div></>;
  else if(m.type==='reparent'){const blocked=new Set(descendantIds(s,m.id)),candidates=searchNotes(s,filter,'all').filter(note=>!blocked.has(note.id)&&effectiveStatus(s,note.id)==='active');content=<><p className="dialog-description">Move “{title(s,m.id)}” and its subnotes. Subnotes follow their parent’s group.</p><input className="picker-search" aria-label="Find parent note" placeholder="Find a parent note" value={filter} onChange={event=>setFilter(event.target.value)}/><div className="choice-list parent-picker">{n.parentId&&<button onClick={()=>submit('REPARENT',{id:m.id,parentId:null})}><ArrowUpRight size={16}/><span>Make a top-level note</span></button>}<VirtualList className="parent-choice-list" items={candidates} rowHeight={56} renderItem={note=><button key={note.id} onClick={()=>submit('REPARENT',{id:m.id,parentId:note.id})}><FileText size={16}/><span>{notePath(s,note.id).map(part=>title(s,part.id)).join(' / ')}</span></button>}/>{!candidates.length&&<p className="dialog-description">No matching parent notes.</p>}</div></>;}
  else if(m.type==='link'||m.type==='backlinks'){const notes=m.type==='backlinks'?backlinks(s,m.id):searchNotes(s,filter,'all').filter(n=>n.id!==m.id);content=<>{m.type==='link'&&<input className="picker-search" aria-label="Find a note to link" placeholder="Find a note to link…" value={filter} onChange={e=>setFilter(e.target.value)}/>}<div className="choice-list">{notes.map(n=><button key={n.id} onClick={()=>{if(m.type==='link')editor.current?.insert(`[${title(s,n.id).replace(/[\[\]\\]/g,'') }](note:${n.id})`);else open(n.id);close();}}><FileText size={16}/><span>{title(s,n.id)}</span><ArrowUpRight size={13}/></button>)}{!notes.length&&<p className="dialog-description">{m.type==='link'?'Create another note to connect your ideas.':'No notes link here yet.'}</p>}</div></>;}
  else if(m.type==='history'){const versions=Object.values(s.revisions).filter(r=>r.noteId===m.id).sort((a,b)=>b.seq-a.seq),picked=resolveRevision(s,selected)||r;content=<><p className="dialog-description">Every edit is kept. Restoring a version creates a new edit and preserves the rest of your history.</p><div className="history-layout"><div className="version-list">{versions.map((r,i)=><button key={r.id} className={selected===r.id?'selected':''} onClick={()=>setSelected(r.id)}><History size={13}/><span>{r.id===n.head?'Current version':`Version ${versions.length-i}`}<small>{new Date(r.at).toLocaleString()}</small></span></button>)}</div><div className="version-preview"><h3>{picked.title||'Untitled'}</h3><pre>{picked.text||'(Empty note)'}</pre></div></div><div className="dialog-footer"><span className="muted">{versions.length} saved {versions.length===1?'version':'versions'}</span><button className="primary-button" disabled={selected===n.head} onClick={()=>submit('RESTORE_VERSION',{id:m.id,revisionId:selected})}><RotateCcw size={14}/>Restore this version</button></div></>;}
  else if(m.type==='trashPreview')content=<><p className="dialog-description">“{title(s,m.id)}” is in Trash. Restore it whenever you’re ready.</p><pre className="trash-preview">{r.text||'(Empty note)'}</pre><p className="fine-print">Deleting permanently removes this note and its version history from the live library. Older backups retain their copies until rotation.</p><div className="dialog-footer"><button className="danger-text" onClick={()=>{close();setTimeout(()=>action('confirmPurge',m.id),0);}}>Delete permanently…</button><button className="primary-button" onClick={()=>{command('STATUS',{id:m.id,status:'active'});open(m.id);close();}}>Restore note</button></div></>;
  else if(m.type==='purge')content=<><p className="dialog-description">This removes “{title(s,m.id)}”, its {descendantIds(s,m.id).length-1} subnotes, and their version history from your live library. This action cannot be undone. Copies in older backups remain until backup rotation.</p><div className="dialog-footer"><button className="secondary-button" onClick={close}>Keep in Trash</button><button className="danger-button" onClick={()=>submit('PURGE',{id:m.id})}>Delete permanently</button></div></>;
  else if(m.type==='settings')content=<><p className="dialog-description">Change the editor appearance.</p><label className="field-label">COLOR THEME</label><div className="theme-options">{[['dark','Midnight',Moon],['paper','Paper',Sun],['forest','Forest',Leaf],['system','System',Monitor]].map(([theme,label,Icon])=><button key={theme} aria-pressed={s.prefs.theme===theme} className={`theme-option ${s.prefs.theme===theme?'selected':''}`} onClick={()=>command('PREF',{theme})}><div className={`theme-swatch swatch-${theme}`}><div/><span/><span/></div><span><Icon size={13}/>{label}{s.prefs.theme===theme&&<Check size={13}/>}</span></button>)}</div><div className="settings-divider"/><div className="settings-row"><label htmlFor="font">Writing font</label><select id="font" value={s.prefs.font} onChange={e=>command('PREF',{font:e.target.value})}><option value="sans">Modern sans</option><option value="mono">Monospace</option><option value="serif">Classic serif</option></select></div><div className="settings-row"><label htmlFor="font-size">Text size</label><div className="size-input"><button aria-label="Decrease font size" onClick={()=>command('PREF',{fontSize:s.prefs.fontSize-1})}><Minus size={13}/></button><span>{s.prefs.fontSize} px</span><button aria-label="Increase font size" onClick={()=>command('PREF',{fontSize:s.prefs.fontSize+1})}><Plus size={13}/></button></div></div>{[['wrap','Wrap long lines'],['lineNumbers','Show line numbers']].map(([key,label])=><div className="settings-row" key={key}><span>{label}</span><button role="switch" aria-checked={s.prefs[key]} aria-label={label} className={`toggle ${s.prefs[key]?'on':''}`} onClick={()=>command('PREF',{[key]:!s.prefs[key]})}><span/></button></div>)}<div className="settings-divider"/><LibrarySettings dataPath={dataPath} recovery={recovery} action={action}/></>;
  else if(m.type==='help')content=<><p className="dialog-description">Menus and keyboard shortcuts.</p><div className="shortcut-list">{[['New note','N'],['Close tab (keep note)','W'],['Find / replace','F'],['Search all notes','Shift F'],['Export note','Shift S'],['Appearance',','],['Markdown preview','Shift P'],['Daily scratchpad','Shift D'],['Distraction-free mode','Shift Enter']].map(([label,key])=><div key={label}><span>{label}</span><kbd>{shortcut} {key}</kbd></div>)}</div><p className="fine-print">Drag tabs to reorder them. Drag a note onto a group to move it. Right-click notes and groups for more options. Double-click a note’s heading to rename it.</p></>;
  else if(m.type==='updates')content=<UpdatesPanel updates={updates} run={kind=>window.margin.updates(kind).catch(error=>notify(error.message))}/>;
  else content=<div className="about-content"><Logo/><p>Notes saved on this device.</p><span>Slate {updates?.currentVersion||__APP_VERSION__}</span><button className="secondary-button" onClick={()=>action('updates')}><Download size={14}/>Check for updates</button><p className="fine-print">Your notes live on your device. No account required.</p></div>;
  return <div className="modal-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)close();}}><section ref={panel} role="dialog" aria-modal="true" aria-label={headings[m.type]||'Slate'} className={`dialog dialog-${m.type}`} onKeyDown={e=>{if(e.key==='Tab'){const els=[...panel.current.querySelectorAll('button:not(:disabled),input,select,[tabindex="0"]')];if(e.shiftKey&&document.activeElement===els[0]){e.preventDefault();els.at(-1)?.focus();}else if(!e.shiftKey&&document.activeElement===els.at(-1)){e.preventDefault();els[0]?.focus();}}}}><header><h2>{headings[m.type]||'Slate'}</h2><IconButton label="Close dialog" onClick={close}><X size={18}/></IconButton></header>{content}</section></div>;
}
