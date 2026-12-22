import {imageText} from '../core/attachments.mjs';
import React,{useEffect,useLayoutEffect,useId,useRef,useState,useMemo} from 'react';
import {Search,X,FileText,Archive,Pin,Plus} from 'lucide-react';
import {searchNotes,title,revision,effectiveStatus,effectiveGroupId,notePath} from '../core/model.mjs';
import {VirtualList} from './VirtualList.jsx';

function Highlight({text,query}){
  const at=query?text.toLocaleLowerCase().indexOf(query.toLocaleLowerCase()):-1;
  return at<0?text:<>{text.slice(0,at)}<mark>{text.slice(at,at+query.length)}</mark>{text.slice(at+query.length)}</>;
}
function snippet(text,query){
  const clean=text.replace(/\n/g,' ').trim(),at=query?clean.toLocaleLowerCase().indexOf(query.toLocaleLowerCase()):-1;
  const start=Math.max(0,at-65),end=Math.min(clean.length,start+185);
  return JSON.parse(JSON.stringify(`${start?'…':''}${clean.slice(start,end)}${end<clean.length?'…':''}`));
}
export function SearchDialog({state,command,close,choose,splitFrom}){
  const [filter,setFilter]=useState('');
  const query=splitFrom?filter:state.workspace.query;
  const setQuery=value=>splitFrom?setFilter(value):command('SIDEBAR',{query:value});
  const rows=useMemo(()=>{
    const results=searchNotes(state,query,'all');
    return splitFrom?results.filter(note=>note.id!==splitFrom):results;
  },[state.notes,query,splitFrom]);
  const excerpts=useMemo(()=>new Map(),[state.notes,query]);
  const bodySnippet=note=>{if(excerpts.has(note.id))return excerpts.get(note.id);const text=snippet(imageText(revision(state,note.id).text),query);excerpts.set(note.id,text);if(excerpts.size>64)excerpts.delete(excerpts.keys().next().value);return text;};
  const [selected,setSelected]=useState(null),panel=useRef(null),input=useRef(null),list=useRef(null),previousFocus=useRef(document.activeElement),prefix=useId();
  const active=rows.find(note=>note.id===selected)?.id||rows[0]?.id||null,listId=`${prefix}-results`;
  useEffect(()=>{input.current?.focus();input.current?.select();return()=>{if(previousFocus.current?.isConnected)previousFocus.current.focus();};},[]);
  useLayoutEffect(()=>{list.current?.scrollToIndex(rows.findIndex(note=>note.id===active));},[active,query,rows]);
  const select=id=>{
    if(rows.some(note=>note.id===id)||splitFrom&&id===null){
      previousFocus.current=null;
      choose(id);
    }
  };
  const key=event=>{
    if(event.key==='Escape'){event.preventDefault();event.stopPropagation();close();}
    else if(['ArrowDown','ArrowUp'].includes(event.key)){event.preventDefault();if(rows.length){const index=rows.findIndex(note=>note.id===active);setSelected(rows[(index+(event.key==='ArrowDown'?1:-1)+rows.length)%rows.length].id);}}
    else if(event.key==='Enter'&&event.target===input.current){event.preventDefault();if(active)select(active);}
    else if(event.key==='Tab'){
      const controls=[...panel.current.querySelectorAll('button:not([tabindex="-1"]),input')];
      if(event.shiftKey&&document.activeElement===controls[0]){event.preventDefault();controls.at(-1)?.focus();}
      else if(!event.shiftKey&&document.activeElement===controls.at(-1)){event.preventDefault();controls[0]?.focus();}
    }
  };
  return <div className="modal-backdrop" onMouseDown={event=>{if(event.target===event.currentTarget)close();}}>
    <section ref={panel} role="dialog" aria-modal="true" aria-labelledby={`${prefix}-heading`} className="dialog search-dialog" onKeyDown={key}>
      <header><h2 id={`${prefix}-heading`}>{splitFrom?'Open side by side':'Search notes'}</h2><button className="icon-button" aria-label="Close search" onClick={close}><X size={19}/></button></header>
      <div className="search-dialog-input"><Search size={20}/><input ref={input} aria-label="Search notes" role="combobox" aria-autocomplete="list" aria-expanded="true" aria-controls={listId} aria-activedescendant={active?`${prefix}-${active}`:undefined} placeholder="Search titles and note contents" value={query} onChange={event=>setQuery(event.target.value)}/>{query&&<button className="icon-button" aria-label="Clear search" onClick={()=>{setQuery('');input.current?.focus();}}><X size={17}/></button>}</div>
      <div className="search-result-summary" role="status">{rows.length} {rows.length===1?'note':'notes'}{query?' found':' · Active and archived notes'}</div>
      <VirtualList className="search-results virtual-search-list" ref={list} items={rows} rowHeight={148} role="listbox" id={listId} aria-label="Matching notes" renderItem={note=><button key={note.id} id={`${prefix}-${note.id}`} type="button" role="option" aria-selected={note.id===active} tabIndex={-1} className="search-result" onClick={()=>select(note.id)}>
          <FileText size={19}/><span className="search-result-content"><strong><Highlight text={title(state,note.id)} query={query}/></strong><small><Highlight text={bodySnippet(note)||'Empty note'} query={query}/></small><span className="search-result-meta">{effectiveGroupId(state,note.id)&&<span>{state.groups[effectiveGroupId(state,note.id)].name}</span>}{note.parentId&&<span>{notePath(state,note.id).slice(0,-1).map(parent=>title(state,parent.id)).join(' / ')}</span>}{note.pinned&&<span><Pin size={12}/>Pinned</span>}{effectiveStatus(state,note.id)==='archived'&&<span><Archive size={12}/>Archived</span>}</span></span>
        </button>}/>
      {!rows.length&&<p className="search-no-results">No matching notes.</p>}
      <footer className="search-dialog-footer"><span><kbd>↑ ↓</kbd> select <kbd>Enter</kbd> open <kbd>Esc</kbd> close</span>
        {splitFrom?<button className="secondary-button" onClick={()=>select(null)}><Plus size={15}/>New note</button>:<span>Trash is searched separately.</span>}
      </footer>
    </section>
  </div>;
}
