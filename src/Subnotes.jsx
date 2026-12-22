import React, {useId, useLayoutEffect, useRef, useState} from 'react';
import {Archive, ChevronDown, ChevronLeft, ChevronRight, FileText, Plus, X} from 'lucide-react';
import {childrenOf, effectiveStatus, notePath, subnoteTabs, title} from '../core/model.mjs';

const dragType = 'application/slate-subtab';

function MainNoteTab({selected, name, onClick, onContextMenu}) {
  return <button type="button" role="tab" aria-selected={selected} aria-label={`${name} — main note`}
    className={`subnote-tab subnote-main${selected ? ' active' : ''}`} onClick={onClick} onContextMenu={onContextMenu}>
    <FileText size={14}/><span>Main note</span>
  </button>;
}

function SubnoteTab({state, parentId, id, index, selected, open, closeTabs, command, popup, children}) {
  const name = title(state, id);
  const isOpen = index >= 0;
  const Icon = effectiveStatus(state, id) === 'archived' ? Archive : FileText;

  function drop(event) {
    event.preventDefault();
    try {
      const moved = JSON.parse(event.dataTransfer.getData(dragType));
      if (moved.parentId === parentId && subnoteTabs(state, parentId).tabs.includes(moved.id)) {
        command('REORDER', {id: moved.id, index});
      }
    } catch {}
  }

  return <div role="tab" tabIndex={0} aria-selected={selected} className={`subnote-tab${selected ? ' active' : ''}`}
    draggable={isOpen} onDragStart={isOpen ? event => event.dataTransfer.setData(dragType, JSON.stringify({parentId, id})) : undefined}
    onDragOver={isOpen ? event => { if (event.dataTransfer.types.includes(dragType)) event.preventDefault(); } : undefined}
    onDrop={isOpen ? drop : undefined} onClick={() => open(id)}
    onKeyDown={event => {
      if (event.target === event.currentTarget && (event.key === 'Enter' || event.key === ' ')) {
        event.preventDefault();
        open(id);
      }
    }} onAuxClick={event => {
      if (isOpen && event.button === 1) {
        event.preventDefault();
        closeTabs([id]);
      }
    }} onContextMenu={event => popup(event, 'note', id)}>
    <Icon size={13}/><span title={name}>{name}</span>
    {children}
    {isOpen && <button type="button" className="subnote-close" aria-label={`Close subnote ${name}`}
      onClick={event => { event.stopPropagation(); closeTabs([id]); }}><X size={13}/></button>}
  </div>;
}

function SubnoteBranch({state, parentId, label, open, closeTabs, command, popup, newSubnote}) {
  const popoverId = useId();
  const panel = useRef(null);
  const [browsingId, setBrowsingId] = useState(null);
  const insideBranch = browsingId && notePath(state, browsingId).some(note => note.id === parentId);
  const id = insideBranch && effectiveStatus(state, browsingId) !== 'trashed' ? browsingId : parentId;
  const name = title(state, id);
  const view = subnoteTabs(state, id);
  const closed = browsingId ? childrenOf(state, id).filter(note => !view.tabs.includes(note.id)) : [];

  useLayoutEffect(() => {
    if (browsingId) panel.current?.querySelector('[aria-selected="true"]')?.focus();
  }, [browsingId]);

  function select(noteId) {
    panel.current.hidePopover();
    open(noteId);
  }

  function contextMenu(event, kind, noteId) {
    popup(event, kind, noteId);
    panel.current.hidePopover();
  }

  return <>
    <button type="button" className="subnote-branch-toggle" aria-label={label} title={label} popoverTarget={popoverId}
      onClick={event => event.stopPropagation()}><ChevronDown size={14}/></button>
    <div ref={panel} id={popoverId} popover="auto" className="subnote-branch" onClick={event => event.stopPropagation()}
      onToggle={event => setBrowsingId(event.currentTarget.matches(':popover-open') ? parentId : null)}>
      {browsingId && <>
        <div className="subnote-branch-header">
          {id !== parentId && <button type="button" className="subnote-branch-toggle" aria-label={`Back to ${title(state, state.notes[id].parentId)}`}
            onClick={() => setBrowsingId(state.notes[id].parentId)}><ChevronLeft size={15}/></button>}
          <span title={name}>{name}</span>
          {newSubnote && <button type="button" className="icon-button add-subnote" aria-label={`New subnote in ${name}`}
            title={`New subnote in ${name}`} disabled={effectiveStatus(state, id) !== 'active'}
            onClick={() => { panel.current.hidePopover(); newSubnote(id); }}><Plus size={15}/></button>}
        </div>
        <div className="subnote-branch-list" role="tablist" aria-label={`Subnotes of ${name}`}>
          <MainNoteTab selected={view.active === null} name={name} onClick={() => select(id)} onContextMenu={event => contextMenu(event, 'note', id)}/>
          {[...view.tabs, ...closed.map(note => note.id)].map((child, index) => <SubnoteTab key={child}
            state={state} parentId={id} id={child} index={index < view.tabs.length ? index : -1}
            selected={view.active === child} open={select} closeTabs={closeTabs} command={command} popup={contextMenu}>
            {childrenOf(state, child).length > 0 && <button type="button" className="subnote-branch-toggle"
              aria-label={`Show subnotes of ${title(state, child)}`} onClick={event => { event.stopPropagation(); setBrowsingId(child); }}><ChevronRight size={14}/></button>}
          </SubnoteTab>)}
        </div>
      </>}
    </div>
  </>;
}

export function Subnotes({state, rootId, count, command, open, closeTabs, newSubnote, popup}) {
  const host = useRef(null);
  const view = subnoteTabs(state, rootId);
  const name = title(state, rootId);
  const branchActions = {state, command, open, closeTabs, popup};

  useLayoutEffect(() => {
    host.current?.querySelector(':scope > [aria-selected="true"]')?.scrollIntoView({block: 'nearest', inline: 'nearest'});
  }, [view]);

  return <section className="subnote-stack" aria-label="Subnote navigation">
    <div className="subnote-context">Subnotes</div>
    <div ref={host} className="subnote-tabs" role="tablist" aria-label={`Subnotes of ${name}`}>
      <MainNoteTab selected={view.active === null} name={name} onClick={() => open(rootId)} onContextMenu={event => popup(event, 'note', rootId)}/>
      {view.tabs.map((child, index) => <SubnoteTab key={child} {...branchActions} parentId={rootId} id={child} index={index}
        selected={view.active === child}>
        {childrenOf(state, child).length > 0 && <SubnoteBranch {...branchActions} parentId={child} newSubnote={newSubnote}
          label={`Show subnotes of ${title(state, child)}`}/>}
      </SubnoteTab>)}
    </div>
    {count > view.tabs.length && <SubnoteBranch {...branchActions} parentId={rootId} label={`Show all subnotes of ${name}`}/>}
    <button type="button" className="icon-button add-subnote" aria-label={`New subnote in ${name}`} title={`New subnote in ${name}`}
      disabled={effectiveStatus(state, rootId) !== 'active'} onClick={() => newSubnote(rootId)}><Plus size={17}/></button>
  </section>;
}
