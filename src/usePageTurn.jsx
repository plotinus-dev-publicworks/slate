import {useLayoutEffect,useRef} from 'react';
import {activeNoteId,notePath,subnoteTabs,childrenOf} from '../core/model.mjs';

// Decoration only: the existing editor, commands and saved view own the page.
export function usePageTurn(state,systemDark){
  const body=useRef(null),previous=useRef(null);
  const id=state?activeNoteId(state):null,root=state?.workspace.active,head=state?.notes[id]?.head,collection=state?.workspace.collection;
  const theme=state?.prefs.theme==='system'?(systemDark?'dark':'paper'):state?.prefs.theme;
  useLayoutEffect(()=>{
    const from=previous.current;previous.current=collection?null:{id,root};
    const node=body.current,media=matchMedia('(prefers-reduced-motion: reduce)');
    if(!node||collection||!from?.id||from.id===id||from.root!==root||!state.notes[from.id]||media.matches)return;
    const before=notePath(state,from.id),after=notePath(state,id);let shared=0;
    while(shared<before.length&&shared<after.length&&before[shared].id===after[shared].id)shared++;
    let direction=after.length>=before.length?1:-1;
    if(shared<before.length&&shared<after.length){
      const parent=after[shared-1].id,open=subnoteTabs(state,parent).tabs,a=before[shared].id,b=after[shared].id;
      const siblings=open.includes(a)&&open.includes(b)?open:childrenOf(state,parent).map(note=>note.id);
      direction=siblings.indexOf(b)>=siblings.indexOf(a)?1:-1;
    }
    let turn=node.animate([
      {opacity:.92,transform:`perspective(1100px) translateX(${direction*6}px) rotateY(${-direction*1.6}deg)`,transformOrigin:direction>0?'0% 50%':'100% 50%'},
      {opacity:1,transform:'perspective(1100px) translateX(0) rotateY(0deg)',transformOrigin:direction>0?'0% 50%':'100% 50%'}
    ],{duration:160,easing:'cubic-bezier(.16,1,.3,1)',fill:'none'});
    const inputs=['pointerdown','keydown','beforeinput','compositionstart','focusin'];
    const detach=()=>{for(const event of inputs)node.removeEventListener(event,stop);media.removeEventListener('change',motion);};
    const stop=()=>{turn?.cancel();turn=null;detach();};
    const motion=event=>{if(event.matches)stop();};
    for(const event of inputs)node.addEventListener(event,stop,{passive:true});media.addEventListener('change',motion);
    turn.onfinish=()=>{turn=null;detach();};
    return stop;
  },[id,root,head,collection,theme]);
  return body;
}
