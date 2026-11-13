import React,{useLayoutEffect,useRef} from 'react';
import {Plus,X,FileText,Archive} from 'lucide-react';
import {title,notePath,childrenOf,subnoteTabs,effectiveStatus} from '../core/model.mjs';

export function Subnotes({state,id,command,open,closeTabs,newSubnote,popup}){
  const host=useRef(null);
  useLayoutEffect(()=>{host.current?.querySelectorAll('[aria-selected="true"]').forEach(tab=>tab.scrollIntoView({block:'nearest',inline:'nearest'}));},[state.workspace.subtabs,id]);
  const path=notePath(state,id),parents=path.filter((note,index)=>index===0||childrenOf(state,note.id).length||subnoteTabs(state,note.id).tabs.length);
  return <section ref={host} className="subnote-stack" aria-label="Subnote navigation">{parents.map(parent=>{
    const view=subnoteTabs(state,parent.id),name=title(state,parent.id);
    return <div className="subnote-row" key={parent.id}>
      <div className="subnote-context" title={name}><span>Subnotes</span><small>{name}</small></div>
      <div className="subnote-tabs" role="tablist" aria-label={`Subnotes of ${name}`}>
        <button role="tab" aria-selected={view.active===null} className={`subnote-tab subnote-main ${view.active===null?'active':''}`} aria-label={`${name} — main note`} onClick={()=>open(parent.id)}><FileText size={14}/><span>Main note</span></button>
        {view.tabs.map((child,index)=><div key={child} role="tab" tabIndex={0} aria-selected={view.active===child} className={`subnote-tab ${view.active===child?'active':''}`} draggable onDragStart={event=>event.dataTransfer.setData('application/slate-subtab',JSON.stringify({parentId:parent.id,id:child}))} onDragOver={event=>event.preventDefault()} onDrop={event=>{event.preventDefault();try{const moved=JSON.parse(event.dataTransfer.getData('application/slate-subtab'));if(moved.parentId===parent.id)command('REORDER',{id:moved.id,index});}catch{}}} onClick={()=>open(child)} onKeyDown={event=>{if(event.target!==event.currentTarget)return;if(event.key==='Enter'||event.key===' '){event.preventDefault();open(child);}}} onAuxClick={event=>{if(event.button===1){event.preventDefault();closeTabs([child]);}}} onContextMenu={event=>popup(event,'note',child)}>
          {effectiveStatus(state,child)==='archived'?<Archive size={13}/>:<FileText size={13}/>}<span title={title(state,child)}>{title(state,child)}</span><button className="subnote-close" aria-label={`Close subnote ${title(state,child)}`} onClick={event=>{event.stopPropagation();closeTabs([child]);}}><X size={13}/></button>
        </div>)}
      </div>
      <button className="icon-button add-subnote" aria-label={`New subnote in ${name}`} title={`New subnote in ${name}`} disabled={effectiveStatus(state,parent.id)!=='active'} onClick={()=>newSubnote(parent.id)}><Plus size={17}/></button>
    </div>;
  })}</section>;
}
