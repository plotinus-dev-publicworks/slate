const {EventEmitter}=require('node:events');
const semver=require('semver');

const DOWNLOADS='https://github.com/BC-works/slate-downloads/releases/latest';
class UpdateController extends EventEmitter {
  constructor({version,unsupported=null,automatic=true,createUpdater,prepareInstall,installFailed=()=>{}}){
    super();this.createUpdater=createUpdater;this.prepareInstall=prepareInstall;this.installFailed=installFailed;
    this.client=null;this.operation=null;
    this.state={revision:0,phase:unsupported?'unsupported':'idle',currentVersion:version,automatic,candidate:null,progress:null,error:null,unsupported,downloadsUrl:DOWNLOADS};
  }
  snapshot(){return structuredClone(this.state);}
  change(patch){
    const next={...this.state,...patch,revision:this.state.revision+1};
    const needsCandidate=['available','downloading','ready','preparing','installing'].includes(next.phase);
    if(needsCandidate!==Boolean(next.candidate)||needsCandidate&&!this.newer(next.candidate.version))throw new Error('Invalid update candidate state.');
    if(Boolean(next.progress)!==(next.phase==='downloading'))throw new Error('Invalid update progress state.');
    this.state=next;this.emit('change',this.snapshot());return this.snapshot();
  }
  newer(version){return Boolean(semver.valid(version)&&!semver.prerelease(version)&&semver.gt(version,this.state.currentVersion));}
  candidate(info){return {version:info.version,releaseDate:typeof info.releaseDate==='string'?info.releaseDate:null,notes:typeof info.releaseNotes==='string'?info.releaseNotes:Array.isArray(info.releaseNotes)?info.releaseNotes.map(n=>String(n.note||'')).join('\n\n'):''};}
  fail(operation,error){
    if(this.operation!==operation)return;
    this.operation=null;this.client=null;
    this.change({phase:'error',candidate:null,progress:null,error:{stage:operation.kind,message:String(error?.message||error||'The update could not complete.')}});
  }
  check(){
    if(this.state.unsupported||['ready','preparing','installing'].includes(this.state.phase))return Promise.resolve(this.snapshot());
    if(this.operation)return this.operation.promise;
    let client;
    try{client=this.createUpdater();}catch(error){return Promise.resolve(this.change({phase:'error',candidate:null,progress:null,error:{stage:'check',message:String(error.message||error)}}));}
    const operation={kind:'check'};this.client=client;this.operation=operation;
    client.autoDownload=false;client.autoInstallOnAppQuit=false;client.allowPrerelease=false;client.allowDowngrade=false;client.logger=null;
    client.on('error',error=>{
      if(this.client!==client)return;
      if(this.state.phase==='installing'){this.preparationFailed(error,'install');this.installFailed(error);}
      else if(this.operation)this.fail(this.operation,error);
    });
    client.on('download-progress',progress=>{
      if(this.client!==client||this.operation?.kind!=='download'||this.state.phase!=='downloading')return;
      const total=Number.isFinite(progress.total)?Math.max(0,progress.total):0;
      const transferred=Number.isFinite(progress.transferred)?Math.max(0,Math.min(total||Infinity,progress.transferred)):0;
      this.change({progress:{transferred,total}});
    });
    client.on('update-downloaded',info=>{
      if(this.client===client&&this.operation?.kind==='download'&&info.version===this.state.candidate?.version)this.operation.verified=true;
    });
    this.change({phase:'checking',candidate:null,progress:null,error:null});
    operation.promise=(async()=>{
      try{
        const result=await client.checkForUpdates();
        if(this.operation!==operation||this.client!==client)return this.snapshot();
        const info=result?.updateInfo;
        if(!info||!semver.valid(info.version))throw new Error('The update feed did not return a valid version.');
        this.operation=null;
        const snapshot=this.change({phase:this.newer(info.version)?'available':'current',candidate:this.newer(info.version)?this.candidate(info):null});
        if(this.state.automatic&&snapshot.phase==='available')queueMicrotask(()=>{if(this.client===client&&this.state.phase==='available')this.download();});
        return snapshot;
      }catch(error){this.fail(operation,error);return this.snapshot();}
    })();return operation.promise;
  }
  download(){
    if(this.operation)return this.operation.promise;
    if(this.state.phase!=='available'||!this.client)return Promise.resolve(this.snapshot());
    const operation={kind:'download',verified:false},client=this.client;this.operation=operation;
    this.change({phase:'downloading',progress:{transferred:0,total:0},error:null});
    operation.promise=(async()=>{
      try{
        await client.downloadUpdate();
        if(this.operation!==operation||this.client!==client)return this.snapshot();
        if(!operation.verified)throw new Error('The updater did not confirm a verified download.');
        this.operation=null;const snapshot=this.change({phase:'ready',progress:null});
        if(this.state.automatic)queueMicrotask(()=>{if(this.client===client&&this.state.phase==='ready'&&!this.state.error)this.requestInstall();});
        return snapshot;
      }catch(error){this.fail(operation,error);return this.snapshot();}
    })();return operation.promise;
  }
  requestInstall(){
    if(this.state.phase!=='ready'||this.operation)return this.snapshot();
    this.change({phase:'preparing',error:null});
    try{this.prepareInstall();}catch(error){this.preparationFailed(error);}
    return this.snapshot();
  }
  preparationFailed(error,stage='prepare'){
    if(!['preparing','installing'].includes(this.state.phase))return this.snapshot();
    return this.change({phase:'ready',error:{stage,message:String(error?.message||error||'Slate could not prepare to restart.')}});
  }
  installPrepared(){
    if(this.state.phase!=='preparing'||!this.client)throw new Error('No verified update is prepared for installation.');
    this.change({phase:'installing',error:null});
    try{this.client.quitAndInstall(true,true);}catch(error){this.preparationFailed(error,'install');this.installFailed(error);}
    return this.snapshot();
  }
}
module.exports={UpdateController,DOWNLOADS};
