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
export function updateControl(updates){
  const phase=updates?.phase;
  if(phase==='available')return {label:'Download update',action:'download'};
  if(phase==='ready')return {label:'Restart to update',action:'install'};
  if(phase==='downloading')return {label:'Downloading update…',disabled:true};
  if(phase==='preparing')return {label:'Saving before restart…',disabled:true};
  if(phase==='installing')return {label:'Updating Slate…',disabled:true};
  if(phase==='error')return {label:'Retry update check',action:'check'};
  return {label:'Check for updates',action:'check',disabled:phase==='checking'||phase==='unsupported'};
}
export function UpdateActionButton({updates,run,className=''}){
  const control=updateControl(updates),Icon=control.disabled?Loader2:control.action==='install'?RotateCcw:Download;
  return <button className={`update-action ${className}`} onClick={event=>{if(event.detail<=1&&control.action)run(control.action);}} disabled={control.disabled}><Icon size={15} className={control.disabled?'spin':undefined}/><span>{control.label}</span></button>;
}
export function SidebarUpdate({updates,run}){
  if(!updates||!['available','downloading','ready','preparing','installing','error'].includes(updates.phase))return null;
  const downloading=updates.phase==='downloading',complete=['ready','preparing','installing'].includes(updates.phase),failed=updates.phase==='error';
  const percent=updates.progress?.total?Math.floor(100*updates.progress.transferred/updates.progress.total):null;
  return <div className="sidebar-update" data-testid="sidebar-update" role="status">
    <UpdateActionButton className="sidebar-update-button" updates={updates} run={run}/>
    {(downloading||complete)&&<progress aria-label="Update download progress" max={complete?1:updates.progress?.total||1} value={complete?1:updates.progress?.total?updates.progress.transferred:undefined}/>}
    <small title={updates.error?.message}>{failed?(updates.error?.stage==='download'?'Download failed.':'Couldn’t check for updates.'):updates.error?'Update paused. Click to retry.':downloading?`Downloading${percent===null?'…':` · ${percent}%`}`:updates.phase==='ready'?`Download complete · ${updates.candidate.version}`:updates.phase==='preparing'?'Saving notes and creating a backup…':updates.phase==='installing'?'Installing and reopening Slate…':`Update available · ${updates.candidate.version}`}</small>
  </div>;
}
export function UpdatesPanel({updates,run}){
  if(!updates)return <p className="dialog-description">Opening update settings…</p>;
  const busy=['checking','downloading','preparing','installing'].includes(updates.phase);
  return <div className="updates-panel">
    <div className="update-heading">{busy?<Loader2 className="spin" size={23}/>:updates.phase==='current'?<Check size={23}/>:<Download size={23}/>}<div><strong>{updateLabel(updates)}</strong><span>Installed version · {updates.currentVersion}</span></div></div>
    {updates.candidate&&<p className="dialog-description">Version {updates.candidate.version}{updates.phase==='ready'?' has downloaded. Choose Restart to update when you’re ready. Your notes will be saved and backed up first.':updates.phase==='downloading'?' is downloading. You can keep writing; installation waits for your restart click.':updates.phase==='preparing'||updates.phase==='installing'?' is being installed after saving and backing up your notes.':' is available. Choose Download update to download it.'}</p>}
    {updates.phase==='downloading'&&<progress aria-label="Update download progress" max={updates.progress?.total||1} value={updates.progress?.transferred||0}/>}
    {updates.error&&<p className="update-error" role="alert"><AlertCircle size={15}/><span>{updates.error.message}{updates.phase==='ready'?' Save your latest changes, then try restarting again.':' Check your connection and try again.'}</span></p>}
    {updates.unsupported&&<p className="dialog-description">{updates.unsupported}</p>}
    {updates.candidate?.notes&&<div className="update-release-notes"><h3>What’s new</h3><p>{updates.candidate.notes}</p></div>}
    <div className="dialog-footer">
      <button className="text-button" onClick={()=>window.margin.external(updates.downloadsUrl)}>Downloads & release notes<ArrowUpRight size={13}/></button>
      {updates.phase!=='unsupported'&&<UpdateActionButton className={['available','ready'].includes(updates.phase)?'primary-button':'secondary-button'} updates={updates} run={run}/>}
    </div>
    <p className="fine-print">Slate checks automatically. Downloading and restarting each wait for your click. Your notes stay on this device.</p>
  </div>;
}
