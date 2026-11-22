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
export const Editor=forwardRef(function Editor({state,id,issue,live,canEdit,notify},ref){
  const host=useRef(null),view=useRef(null),props=useRef({state,id,issue,live,canEdit,notify}),remote=useRef(false);
  const compartments=useRef({wrap:new Compartment(),lines:new Compartment()});
  props.current={state,id,issue,live,canEdit,notify};
  useImperativeHandle(ref,()=>({
    focus:()=>view.current?.focus(),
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
  }),[]);
  useEffect(()=>{
    const current=props.current, saved=current.state.workspace.views[id]||{anchor:0,head:0,scroll:0},r=revision(current.state,id);
    const saveView=v=>{
      if(remote.current||!v.dom.isConnected)return;
      const p=props.current,sel=v.state.selection.main,top=v.lineBlockAtHeight(v.scrollDOM.scrollTop);
      p.issue('VIEW',{id,view:{anchor:sel.anchor,head:sel.head,scroll:top.from,scrollOffset:v.scrollDOM.scrollTop-top.top}});
    };
    const v=new EditorView({parent:host.current,state:EditorState.create({doc:r.text,selection:{anchor:saved.anchor,head:saved.head},extensions:[
      highlightSpecialChars(),drawSelection(),noteImages,markdown(),syntaxHighlighting(defaultHighlightStyle),search(),
      keymap.of([indentWithTab,...defaultKeymap]),
      compartments.current.wrap.of(current.state.prefs.wrap?EditorView.lineWrapping:[]),
      compartments.current.lines.of(current.state.prefs.lineNumbers?lineNumbers():[]),
      EditorView.contentAttributes.of({'aria-label':'Note editor','data-testid':'note-editor',spellcheck:'true'}),
      EditorView.updateListener.of(update=>{
        if(remote.current)return;
        const p=props.current;
        if(update.docChanged){const before=update.startState.selection.main,after=update.state.selection.main;
          const changes=[];update.changes.iterChanges((from,to,_fromB,_toB,insert)=>changes.push({from,to,insert:insert.toString()}));
          p.issue('EDIT',{id,base:p.live.current.notes[id].head,changes,before:{anchor:before.anchor,head:before.head},after:{anchor:after.anchor,head:after.head}});
        }else if(update.selectionSet)saveView(update.view);
      }),EditorView.domEventHandlers({
        scroll:(_event,v)=>{saveView(v);},
        paste:(event,v)=>pasteNoteImages(event,v,()=>{
          const p=props.current,latest=p.live.current;
          return view.current===v&&p.canEdit()&&!latest.workspace.collection&&activeNoteId(latest)===id&&latest.workspace.views[id]?.mode!=='preview';
        },message=>props.current.notify(message),(change,position,attachments)=>{
          const p=props.current,before=v.state.selection.main;
          const after={anchor:position,head:position};
          p.issue('EDIT',{id,base:p.live.current.notes[id].head,changes:[change],before:{anchor:before.anchor,head:before.head},after},attachments);
        })
      })
    ]})});view.current=v;
    const frame=requestAnimationFrame(()=>{remote.current=true;const block=v.lineBlockAt(saved.scroll||0);v.scrollDOM.scrollTop=block.top+(saved.scrollOffset||0);remote.current=false;});
    return()=>{cancelAnimationFrame(frame);view.current=null;v.destroy();};
  },[id]);
  useEffect(()=>{
    const v=view.current;if(!v)return;const r=revision(state,id),saved=state.workspace.views[id];remote.current=true;
    try{
      const changes=v.state.doc.toString()!==r.text?{from:0,to:v.state.doc.length,insert:r.text}:undefined;
      const sel=v.state.selection.main,selection=saved&&(sel.anchor!==saved.anchor||sel.head!==saved.head)?{anchor:saved.anchor,head:saved.head}:undefined;
      if(changes||selection)v.dispatch({changes,selection,annotations:Transaction.addToHistory.of(false),scrollIntoView:Boolean(changes)});
    }finally{remote.current=false;}
  },[state.notes[id].head,state.workspace.views[id]?.anchor,state.workspace.views[id]?.head]);
  useEffect(()=>{const v=view.current;if(!v)return;remote.current=true;v.dispatch({effects:[compartments.current.wrap.reconfigure(state.prefs.wrap?EditorView.lineWrapping:[]),compartments.current.lines.reconfigure(state.prefs.lineNumbers?lineNumbers():[])]});remote.current=false;},[state.prefs.wrap,state.prefs.lineNumbers]);
  useEffect(()=>{view.current?.dispatch({effects:setSearchQuery.of(new SearchQuery({...state.find,search:state.find.query,regexp:false}))});},[state.find.query,state.find.replace,state.find.caseSensitive,state.find.wholeWord]);
  return <div className="editor-host" ref={host}/>;
});
