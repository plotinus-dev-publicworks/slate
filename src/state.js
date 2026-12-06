import {useEffect,useRef,useState,useCallback} from 'react';
import {pendingImages} from './NoteImages.js';
import {transition,freezeRevision} from '../core/model.mjs';
export function useLibrary(){
  const [state,setState]=useState(null),[status,setStatus]=useState('loading'),[error,setError]=useState(null),[backupError,setBackupError]=useState(null),[location,setLocation]=useState({dataPath:null,recovery:null});
  const live=useRef(null),queue=useRef([]),running=useRef(null),failure=useRef(null);
  const drain=useCallback(()=>{
    if(running.current)return running.current;
    running.current=(async()=>{
      while(queue.current.length&&!failure.current){
        try{
          const {command,attachments}=queue.current[0];
          await window.margin.dispatch(command,attachments);
          for(const image of attachments)pendingImages.delete(image.id);
          queue.current.shift();
        }
        catch(e){failure.current=e;setError(e.message);setStatus('error');break;}
      }
      if(!queue.current.length){setStatus('saved');setError(null);}
    })().finally(()=>{running.current=null;});return running.current;
  },[]);
  const issue=useCallback((type,payload={},attachments=[])=>{
    if(!live.current)throw new Error('The library is still opening.');
    const c={id:crypto.randomUUID(),type,payload,at:new Date().toISOString()};
    const next=transition(live.current,c);if(next===live.current)return;
    for(const image of attachments)pendingImages.set(image.id,image);
    live.current=next;setState(next);queue.current.push({command:c,attachments});if(!failure.current)setStatus('saving');drain();return c;
  },[drain]);
  const flush=useCallback(async()=>{while(queue.current.length){if(failure.current)throw failure.current;await drain();}if(failure.current)throw failure.current;},[drain]);
  const retry=useCallback(async()=>{failure.current=null;setError(null);setStatus('saving');await drain();},[drain]);
  useEffect(()=>{
    if(!window.margin){setError('Open Slate with the desktop launcher to access your local library.');setStatus('error');return;}
    const off=window.margin.onAction(value=>{if(value&&typeof value==='object'&&'backupError'in value)setBackupError(value.backupError);});
    window.margin.load().then(({state,backupError,dataPath,recovery,notice})=>{for(const r of Object.values(state.revisions))freezeRevision(r);live.current=state;setState(state);setLocation({dataPath,recovery,notice});setBackupError(backupError);setStatus('saved');}).catch(e=>{failure.current=e;setError(e.message);setStatus('error');});
    return off;
  },[]);
  return {state,live,issue,flush,retry,status,error,backupError,...location};
}
