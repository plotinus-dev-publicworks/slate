import React,{useEffect,useState} from 'react';
import {Download,RotateCcw,Loader2,Check,ArrowUpRight,AlertCircle} from 'lucide-react';

export function useUpdates(){
  const [updates,setUpdates]=useState(null);
  useEffect(()=>{
    if(!window.margin?.updates)return;
    let alive=true;
    const accept=snapshot=>{if(alive)setUpdates(current=>!current||snapshot.revision>=current.revision?snapshot:current);};
    const off=window.margin.onUpdate(accept);
    window.margin.updates('get').then(accept).catch(()=>{});
    return()=>{alive=false;off();};
  },[]);
  return updates;
}
export function updateLabel(updates){
  const phase=updates?.phase;
  if(phase==='checking')return 'Checking for updates…';
  if(phase==='available')return `Slate ${updates.candidate.version} is available`;
  if(phase==='downloading')return updates.progress?.total?`Downloading update · ${Math.floor(100*updates.progress.transferred/updates.progress.total)}%`:'Downloading update…';
  if(phase==='ready')return 'Update ready to install';
  if(phase==='preparing')return 'Saving before restart…';
  if(phase==='installing')return 'Installing update…';
  if(phase==='current')return 'You’re up to date';
  if(phase==='error')return updates.error?.stage==='download'?'Couldn’t download the update':'Couldn’t check for updates';
  if(phase==='unsupported')return 'Get the installed version';
  return 'Check for updates';
}
export function SidebarUpdate({updates,open}){
  if(!updates||!['available','downloading','ready','preparing','installing','error'].includes(updates.phase))return null;
  const downloading=updates.phase==='downloading',complete=['ready','preparing','installing'].includes(updates.phase),failed=updates.phase==='error';
  const percent=updates.progress?.total?Math.floor(100*updates.progress.transferred/updates.progress.total):null;
  return <div className="sidebar-update" data-testid="sidebar-update" role="status">
    <button className="sidebar-update-button" onClick={open} disabled={['preparing','installing'].includes(updates.phase)}><Download size={15}/><span>{failed?(updates.error?.stage==='download'?'Update download failed':'Update check failed'):complete?'Update ready':'Update available'}</span></button>
    {(downloading||complete)&&<progress aria-label="Update download progress" max={complete?1:updates.progress?.total||1} value={complete?1:updates.progress?.total?updates.progress.transferred:undefined}/>}
    <small>{failed?'Open to retry.':updates.error?'Automatic update paused.':downloading?`Downloading${percent===null?'…':` · ${percent}%`}`:complete?'Saving and installing…':'Downloading in the background…'}</small>
  </div>;
}
export function UpdatesPanel({updates,run}){
  if(!updates)return <p className="dialog-description">Opening update settings…</p>;
  const busy=['checking','downloading','preparing','installing'].includes(updates.phase);
  return <div className="updates-panel">
    <div className="update-heading">{busy?<Loader2 className="spin" size={23}/>:updates.phase==='current'?<Check size={23}/>:<Download size={23}/>}<div><strong>{updateLabel(updates)}</strong><span>Installed version · {updates.currentVersion}</span></div></div>
    {updates.candidate&&<p className="dialog-description">Version {updates.candidate.version}{updates.automatic?' downloads in the background and installs after your workspace is saved and backed up.':updates.phase==='ready'?' has downloaded and is ready. Your notes will be saved and backed up before restarting.':' is available.'}</p>}
    {updates.phase==='downloading'&&<progress aria-label="Update download progress" max={updates.progress?.total||1} value={updates.progress?.transferred||0}/>}
    {updates.error&&<p className="update-error" role="alert"><AlertCircle size={15}/><span>{updates.error.message}{updates.phase==='ready'?' Save your latest changes, then try restarting again.':' Check your connection and try again.'}</span></p>}
    {updates.unsupported&&<p className="dialog-description">{updates.unsupported}</p>}
    {updates.candidate?.notes&&<div className="update-release-notes"><h3>What’s new</h3><p>{updates.candidate.notes}</p></div>}
    <div className="dialog-footer">
      <button className="text-button" onClick={()=>window.margin.external(updates.downloadsUrl)}>Downloads & release notes<ArrowUpRight size={13}/></button>
      {updates.phase==='available'?<button className="primary-button" onClick={()=>run('download')}><Download size={14}/>Download update</button>:updates.phase==='ready'?<button className="primary-button" onClick={()=>run('install')}><RotateCcw size={14}/>Restart to install</button>:updates.phase!=='unsupported'&&<button className="secondary-button" disabled={busy} onClick={()=>run('check')}>{busy?<Loader2 size={14} className="spin"/>:<RotateCcw size={14}/>}Check for updates</button>}
    </div>
    <p className="fine-print">{updates.automatic?'New versions download and install automatically.':'Updates are downloaded only when you choose.'} Your notes stay on this device.</p>
  </div>;
}
