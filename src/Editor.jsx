import React,{forwardRef,useEffect,useImperativeHandle,useRef} from 'react';
import {EditorState,Compartment,Transaction} from '@codemirror/state';
import {EditorView,keymap,drawSelection,highlightSpecialChars,lineNumbers} from '@codemirror/view';
import {defaultKeymap,indentWithTab} from '@codemirror/commands';
import {markdown} from '@codemirror/lang-markdown';
import {syntaxHighlighting,defaultHighlightStyle} from '@codemirror/language';
import {search,SearchQuery,setSearchQuery,findNext,findPrevious,replaceNext,replaceAll} from '@codemirror/search';
import {activeNoteId,revision} from '../core/model.mjs';
import {imageLine} from '../core/attachments.mjs';
import {noteImages,pasteNoteImages} from './NoteImages.js';
import {editorSelection,storedSelection,selectionCommands} from './selection.mjs';

function replacements(changes) {
  const result = [];
  changes.iterChanges((from, to, _fromB, _toB, insert) => result.push({from, to, insert:insert.toString()}));
  return result;
}

export const Editor=forwardRef(function Editor({state,id,issue,live,canEdit,notify},ref){
  const host=useRef(null),view=useRef(null),props=useRef({state,id,issue,live,canEdit,notify}),remote=useRef(false);
  const compartments=useRef({wrap:new Compartment(),lines:new Compartment()});
  props.current={state,id,issue,live,canEdit,notify};
  function syncView(restoreScroll) {
    const v = view.current, latest = props.current.live.current;
    if (!v || !latest.notes[id]) return;
    const saved = latest.workspace.views[id], text = revision(latest,id).text;
    const changes = v.state.doc.toString() === text ? undefined : {from:0, to:v.state.doc.length, insert:text};
    const selection = saved && editorSelection(saved);
    // Keep CodeMirror's temporary goal column when moving through shorter lines.
    const current = v.state.selection;
    const moved = selection && (selection.mainIndex !== current.mainIndex || selection.ranges.length !== current.ranges.length ||
      selection.ranges.some((r,i) => r.anchor !== current.ranges[i].anchor || r.head !== current.ranges[i].head));
    remote.current = true;
    try {
      if (changes || moved) {
        v.dispatch({changes, selection, annotations:Transaction.addToHistory.of(false), scrollIntoView:!!changes && !restoreScroll});
      }
      if (restoreScroll && saved?.mode !== 'preview') {
        const block = v.lineBlockAt(Math.min(restoreScroll.scroll, v.state.doc.length));
        v.scrollDOM.scrollTop = block.top + (restoreScroll.scrollOffset || 0);
      }
    } finally { remote.current = false; }
  }
  useImperativeHandle(ref,()=>({
    focus:()=>view.current?.focus(),
    restoreView:syncView,
    runSelection:name=>{
      const v = view.current;
      if (!v || !Object.hasOwn(selectionCommands,name) || !props.current.canEdit()) return;
      v.focus();
      selectionCommands[name](v);
    },
    find:(back=false)=>{(back?findPrevious:findNext)(view.current);},
    replace:(all=false)=>{(all?replaceAll:replaceNext)(view.current);},
    insert:text=>{const v=view.current;if(!v)return;v.dispatch(v.state.replaceSelection(text));v.focus();},
    pasteBelowImage:image=>{
      const v=view.current;
      const widget=image.closest('.note-image');
      if(!v||!image.isConnected||!widget||!v.contentDOM.contains(widget))return false;
      const {doc}=v.state;
      const line=doc.lineAt(v.posAtDOM(widget));
      const reference=Array.from(line.text.matchAll(imageLine))[0];
      if(reference?.[2]!==image.dataset.slateAttachment)return false;
      const changes=line.to===doc.length?{from:line.to,insert:'\n'}:undefined;
      v.dispatch({changes,selection:{anchor:line.to+1},scrollIntoView:true});
      v.focus();
      return true;
    },
    blur:()=>view.current?.contentDOM.blur()
  }),[id]);
  useEffect(()=>{
    const current=props.current, saved=current.state.workspace.views[id]||{anchor:0,head:0,scroll:0},r=revision(current.state,id);
    const saveScroll=v=>{
      if(remote.current||!v.dom.isConnected)return;
      const p=props.current,top=v.lineBlockAtHeight(v.scrollDOM.scrollTop);
      p.issue('VIEW',{id,view:{scroll:top.from,scrollOffset:v.scrollDOM.scrollTop-top.top}});
    };
    const v=new EditorView({parent:host.current,state:EditorState.create({doc:r.text,selection:editorSelection(saved),extensions:[
      highlightSpecialChars(),drawSelection(),noteImages,markdown(),syntaxHighlighting(defaultHighlightStyle),search(),
      EditorState.allowMultipleSelections.of(true),
      EditorView.clickAddsSelectionRange.of(event=>event.altKey),
      keymap.of([
        {key:'Mod-d',run:selectionCommands.selectNext},
        {key:'Mod-Shift-l',run:selectionCommands.splitLines},
        indentWithTab,...defaultKeymap
      ]),
      compartments.current.wrap.of(current.state.prefs.wrap?EditorView.lineWrapping:[]),
      compartments.current.lines.of(current.state.prefs.lineNumbers?lineNumbers():[]),
      EditorView.contentAttributes.of({'aria-label':'Note editor','data-testid':'note-editor',spellcheck:'true'}),
      EditorView.updateListener.of(update=>{
        if(remote.current)return;
        const p=props.current;
        if(update.docChanged){
          p.issue('EDIT',{id,base:p.live.current.notes[id].head,changes:replacements(update.changes),
            before:storedSelection(update.startState.selection),after:storedSelection(update.state.selection)});
        }else if(update.selectionSet)p.issue('VIEW',{id,view:storedSelection(update.state.selection)});
      }),EditorView.domEventHandlers({
        scroll:(_event,v)=>{saveScroll(v);},
        paste:(event,v)=>pasteNoteImages(event,v,()=>{
          const p=props.current,latest=p.live.current;
          return view.current===v&&p.canEdit()&&!latest.workspace.collection&&activeNoteId(latest)===id&&latest.workspace.views[id]?.mode!=='preview';
        },message=>props.current.notify(message),({changes,selection},attachments)=>{
          const p=props.current;
          p.issue('EDIT',{id,base:p.live.current.notes[id].head,changes:replacements(changes),
            before:storedSelection(v.state.selection),after:storedSelection(selection)},attachments);
        })
      })
    ]})});view.current=v;
    const frame=requestAnimationFrame(()=>syncView(props.current.live.current.workspace.views[id]));
    return()=>{cancelAnimationFrame(frame);view.current=null;v.destroy();};
  },[id]);
  useEffect(()=>syncView(),[state.notes[id].head,state.workspace.views[id]?.anchor,state.workspace.views[id]?.head,state.workspace.views[id]?.extra]);
  useEffect(()=>{const v=view.current;if(!v)return;remote.current=true;v.dispatch({effects:[compartments.current.wrap.reconfigure(state.prefs.wrap?EditorView.lineWrapping:[]),compartments.current.lines.reconfigure(state.prefs.lineNumbers?lineNumbers():[])]});remote.current=false;},[state.prefs.wrap,state.prefs.lineNumbers]);
  useEffect(()=>{view.current?.dispatch({effects:setSearchQuery.of(new SearchQuery({...state.find,search:state.find.query,regexp:false}))});},[state.find.query,state.find.replace,state.find.caseSensitive,state.find.wholeWord]);
  return <div className="editor-host" ref={host}/>;
});
