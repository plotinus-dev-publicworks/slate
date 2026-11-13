import React from 'react';
import {Archive,Trash2,Search,RotateCcw,X,FileText,ArrowLeft} from 'lucide-react';
import {searchNotes,title,revision,notePath} from '../core/model.mjs';

export function Collection({state,command,open,action}){
  const view=state.workspace.collection,isTrash=view.kind==='trash',name=isTrash?'Trash':'Archive';
  const rows=searchNotes(state,view.query,view.kind),Icon=isTrash?Trash2:Archive;
  return <section className="collection-panel" id="collection-panel" role="tabpanel" aria-labelledby="collection-tab">
    <header className="collection-header"><div><h1><Icon size={23}/>{name}</h1><p>{rows.length} {rows.length===1?'note':'notes'}{isTrash?' · Restore notes or delete them permanently. Restoring a subnote also restores its parent path.':' · Open notes or restore them to Recent notes.'}</p></div><button className="secondary-button" onClick={()=>command('COLLECTION',{kind:null})}><ArrowLeft size={14}/>Back to notes</button></header>
    <label className="collection-search"><Search size={16}/><input aria-label={`Search ${name.toLowerCase()}`} placeholder={`Search ${name.toLowerCase()}`} value={view.query} onChange={event=>command('COLLECTION',{query:event.target.value})}/>{view.query&&<button aria-label="Clear collection search" onClick={()=>command('COLLECTION',{query:''})}><X size={14}/></button>}</label>
    <div className="collection-list">{rows.map(note=>{
      const noteTitle=title(state,note.id),summary=revision(state,note.id).text.split('\n').find(line=>line.trim()&&!line.startsWith('#'))||'';
      return <div className="collection-row" key={note.id}><button className="note-row-main" onClick={()=>open(note.id)}><FileText size={16}/><span><strong>{noteTitle}</strong>{note.parentId&&<small className="collection-parent">{notePath(state,note.id).slice(0,-1).map(parent=>title(state,parent.id)).join(' / ')}</small>}{summary&&<small>{summary}</small>}</span></button><div className="collection-actions"><button className="secondary-button" aria-label={`Restore ${noteTitle}`} onClick={()=>command('STATUS',{id:note.id,status:'active'})}><RotateCcw size={14}/>Restore</button>{isTrash&&<button className="danger-text" aria-label={`Delete ${noteTitle} permanently`} onClick={()=>action('confirmPurge',note.id)}><Trash2 size={14}/>Delete…</button>}</div></div>;
    })}{!rows.length&&<p className="collection-empty">{view.query?'No matching notes.':`${name} is empty.`}</p>}</div>
  </section>;
}
