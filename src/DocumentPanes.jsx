import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {Link2, X} from 'lucide-react';
import {marked} from 'marked';
import DOMPurify from 'dompurify';
import {activeNoteId, backlinks, paneNoteIds, revision, title} from '../core/model.mjs';
import {validImageId} from '../core/attachments.mjs';
import {Editor} from './Editor.jsx';
import {mountNoteImage} from './NoteImages.js';
import {usePageTurn} from './usePageTurn.jsx';

const dateText = at => new Date(at).toLocaleDateString(undefined, {month: 'short', day: 'numeric'});

function DocumentPane({state, id, side, focused, live, editors, issue, canEdit, notify,
  open, action, setModal, showImageMenu, systemDark, closePane}) {
  const body = usePageTurn(state, systemDark, id);
  const register = useCallback(editor => {
    if (editor) editors.current.set(id, editor);
    else editors.current.delete(id);
  }, [editors, id]);
  const note = state.notes[id];
  const preview = state.workspace.views[id]?.mode === 'preview';
  const text = revision(state, id).text;
  const words = useMemo(() => {
    let count = 0;
    const word = /\S+/gu;
    while (word.exec(text)) count++;
    return count;
  }, [text]);
  const links = useMemo(() => backlinks(state, id).length, [state.notes, id]);
  const activate = () => {
    if (live.current.workspace.split?.other === id) open(id);
  };
  const label = side === 'left' ? 'Left pane' : 'Right pane';

  return <section className={`document-pane${focused ? ' focused' : ''}`} data-side={side}
    aria-label={closePane ? label : 'Note'} onPointerDownCapture={activate} onFocusCapture={activate}>
    <div className="document-heading">
      {note.dailyKey && <div className="eyebrow">Daily note · {note.dailyKey}</div>}
      <div className="pane-title">
        <h1 title="Double-click to rename" onDoubleClick={() => action('rename', id)}>{title(state, id)}</h1>
        {closePane && <button className="icon-button" aria-label={`Close ${side} pane`}
          title={`Close ${side} pane`} onClick={closePane}><X size={16}/></button>}
      </div>
      <div className="document-meta">
        <span>Edited {dateText(note.lastEditAt)}</span><span className="meta-dot">·</span>
        <span>{words} {words === 1 ? 'word' : 'words'}</span>
        {links > 0 && <><span className="meta-dot">·</span>
          <button onClick={() => setModal({type:'backlinks', id})}>
            <Link2 size={12}/>{links} linked {links === 1 ? 'note' : 'notes'}
          </button></>}
      </div>
    </div>
    <div className="document-divider" role="separator" aria-label="Start of note"/>
    <div ref={body} onContextMenu={showImageMenu} className={`document-body${preview ? ' previewing' : ''}`}>
      <div className={preview ? 'editor-hidden' : 'editor-visible'}>
        <Editor key={id} ref={register} state={state} id={id} issue={issue} live={live} canEdit={canEdit} notify={notify}/>
      </div>
      {preview && <Markdown key={id} text={text} onNote={open} notify={notify}/>}
    </div>
  </section>;
}

// Keep the drag preview local so neither editor re-renders on pointer movement.
function PaneLayout({left, right, split, command}) {
  const [drag, setDrag] = useState(null);
  useEffect(() => { if (!split) setDrag(null); }, [split]);
  const ratio = drag?.ratio ?? split?.ratio;
  function position(event) {
    const percent = 100 * (event.clientX - drag.left) / drag.width;
    return Math.max(25, Math.min(75, Math.round(percent)));
  }
  function resize(value) {
    command('RESIZE_SPLIT', {ratio: value});
  }
  return <div className={split ? 'document-panes split' : 'document-panes'}
    style={split ? {'--left-width': ratio + '%'} : undefined}>
    {left}
    {split && <div role="separator" aria-label="Resize panes" tabIndex={0} aria-orientation="vertical"
      aria-valuemin={25} aria-valuemax={75} aria-valuenow={ratio}
      className="pane-divider" title="Drag to resize · Double-click to center"
      onDoubleClick={() => resize(50)}
      onKeyDown={event => {
        const values = {ArrowLeft: ratio - 5, ArrowRight: ratio + 5, Home: 25, End: 75, Enter: 50};
        if (Object.hasOwn(values, event.key)) {
          event.preventDefault();
          resize(values[event.key]);
        }
      }}
      onPointerDown={event => {
        if (event.button !== 0 || !event.isPrimary) return;
        const {left, width} = event.currentTarget.parentElement.getBoundingClientRect();
        setDrag({left, width, start: event.clientX});
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={event => {
        if (drag && event.currentTarget.hasPointerCapture(event.pointerId)) setDrag({...drag, ratio: position(event)});
      }}
      onPointerUp={event => {
        if (!drag || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
        if (event.clientX !== drag.start) resize(position(event));
        setDrag(null);
      }}
      onPointerCancel={() => setDrag(null)} onLostPointerCapture={() => setDrag(null)}/>}
    {right}
  </div>;
}

export function DocumentPanes({state, command, exitSplit, ...props}) {
  const [left, right] = paneNoteIds(state);
  const focused = activeNoteId(state);
  const split = state.workspace.split;
  return <PaneLayout split={split} command={command}
    left={<DocumentPane {...props} state={state} id={left} side="left" focused={focused === left}
      closePane={split && (() => exitSplit(right))}/>}
    right={split && <DocumentPane {...props} state={state} id={right} side="right" focused={focused === right}
      closePane={() => exitSplit(left)}/>}/>;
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
