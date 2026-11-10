// Deterministic desktop fixture, loaded only in unpackaged development tests.
const {EventEmitter}=require('node:events');
const {writeFileSync}=require('node:fs');
const {join}=require('node:path');
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
function createUpdater({app,dataPath}){
  return new class extends EventEmitter {
    async checkForUpdates(){await pause(60);return {updateInfo:{version:'9.9.9',releaseNotes:'A fixture release for testing save-before-restart.'}};}
    async downloadUpdate(){this.emit('download-progress',{total:100,transferred:25});await pause(100);this.emit('download-progress',{total:100,transferred:100});this.emit('update-downloaded',{version:'9.9.9'});return ['fixture'];}
    quitAndInstall(){writeFileSync(join(dataPath,'update-installed.json'),JSON.stringify({installed:true}));app.quit();}
  }();
}
module.exports={createUpdater};
