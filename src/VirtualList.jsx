import React,{forwardRef,useCallback,useEffect,useImperativeHandle,useLayoutEffect,useRef,useState} from 'react';

// Fixed geometry applies only to long lists. Short lists retain their normal rows.
export const VirtualList=forwardRef(function VirtualList({items,renderItem,itemKey=item=>item.id,rowHeight=72,external=false,className='',...props},ref){
  const host=useRef(null),virtual=items.length>80,frame=useRef(null);
  const [range,setRange]=useState({start:0,end:20}),[dragKey,setDragKey]=useState(null);
  const viewport=useCallback(()=>external?host.current?.closest('.sidebar-scroll'):host.current,[external]);
  const geometry=useCallback(()=>{const parent=viewport(),element=host.current;if(!parent||!element)return null;return {parent,offset:external?element.getBoundingClientRect().top-parent.getBoundingClientRect().top+parent.scrollTop:0,height:parent.clientHeight};},[viewport,external]);
  const measure=useCallback(()=>{
    if(!virtual)return;const value=geometry();if(!value)return;
    const visible=Math.ceil((value.height||600)/rowHeight),start=Math.max(0,Math.min(Math.max(0,items.length-visible-10),Math.floor((value.parent.scrollTop-value.offset)/rowHeight)-5)),end=Math.min(items.length,start+visible+10);
    setRange(old=>old.start===start&&old.end===end?old:{start,end});
  },[virtual,geometry,rowHeight,items.length]);
  const reveal=useCallback(index=>{
    if(index<0||index>=items.length)return;
    if(!virtual){host.current?.children[index]?.scrollIntoView({block:'nearest'});return;}
    const value=geometry();if(!value)return;const top=value.offset+index*rowHeight,bottom=top+rowHeight;
    if(top<value.parent.scrollTop)value.parent.scrollTop=top;else if(bottom>value.parent.scrollTop+value.height)value.parent.scrollTop=bottom-value.height;
    measure();
  },[items.length,virtual,geometry,rowHeight,measure]);
  useImperativeHandle(ref,()=>({scrollToIndex:reveal,element:host.current}),[reveal]);
  useLayoutEffect(measure);
  useEffect(()=>{
    if(!virtual)return;const parent=viewport();if(!parent)return;
    parent.addEventListener('scroll',measure,{passive:true});const observer=new ResizeObserver(measure);observer.observe(parent);
    return()=>{parent.removeEventListener('scroll',measure);observer.disconnect();};
  },[virtual,viewport,measure]);
  useEffect(()=>()=>cancelAnimationFrame(frame.current),[]);
  const indices=Array.from({length:Math.max(0,Math.min(items.length,range.end)-range.start)},(_,index)=>range.start+index);
  const dragged=dragKey===null?-1:items.findIndex(item=>String(itemKey(item))===dragKey);if(dragged>=0&&!indices.includes(dragged))indices.push(dragged);
  const key=event=>{
    if(!virtual||!external||!['ArrowDown','ArrowUp'].includes(event.key))return;
    const row=event.target.closest('[data-virtual-index]');if(!row)return;event.preventDefault();const index=Math.max(0,Math.min(items.length-1,Number(row.dataset.virtualIndex)+(event.key==='ArrowDown'?1:-1)));reveal(index);
    cancelAnimationFrame(frame.current);frame.current=requestAnimationFrame(()=>host.current?.querySelector(`[data-virtual-index="${index}"] .note-row-main`)?.focus());
  };
  return <div {...props} ref={host} className={`${className}${virtual?' virtual-list':''}`} onKeyDownCapture={key} onDragStartCapture={event=>{if(virtual)setDragKey(event.target.closest('[data-virtual-key]')?.dataset.virtualKey??null);}} onDragEndCapture={()=>setDragKey(null)}>
    {virtual?<div style={{height:items.length*rowHeight,position:'relative'}}>{indices.map(index=><div key={itemKey(items[index])} data-virtual-index={index} data-virtual-key={String(itemKey(items[index]))} data-virtual-row="true" style={{position:'absolute',top:index*rowHeight,height:rowHeight,left:0,right:0}}>{renderItem(items[index],index)}</div>)}</div>:items.map(renderItem)}
  </div>;
});
