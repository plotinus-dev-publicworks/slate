const {randomUUID}=require('node:crypto');
class CloseCoordinator {
  constructor(){this.pending=null;}
  request(kind){
    if(!['quit','update'].includes(kind))throw new Error('Invalid close intent.');
    if(this.pending){if(kind==='update'&&this.pending.kind!=='update')throw new Error('Slate is already closing.');return {...this.pending,fresh:false};}
    this.pending={id:randomUUID(),kind,finished:false};return {...this.pending,fresh:true};
  }
  finish(id){if(!this.pending||this.pending.id!==id||this.pending.finished)return null;this.pending.finished=true;return {...this.pending};}
  cancel(id){if(!this.pending||this.pending.id!==id)return null;const intent=this.pending;this.pending=null;return intent;}
}
module.exports={CloseCoordinator};
