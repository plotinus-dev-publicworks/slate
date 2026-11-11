// Deterministic desktop fixture, loaded only in unpackaged development tests.
const {EventEmitter}=require('node:events');
const {writeFileSync,readFileSync,existsSync}=require('node:fs');
const {join}=require('node:path');
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
function createUpdater({app,dataPath}){
  return new class extends EventEmitter {
    async checkForUpdates(){await pause(process.env.MARGIN_TEST_UPDATE_SLOW==='1'?800:60);return {updateInfo:{version:'9.9.9',releaseNotes:'Update test release.'}};}
    async downloadUpdate(){const marker=join(dataPath,'update-download-started.json');const count=existsSync(marker)?JSON.parse(readFileSync(marker)).count:0;writeFileSync(marker,JSON.stringify({count:count+1}));this.emit('download-progress',{total:100,transferred:25});await pause(process.env.MARGIN_TEST_UPDATE_SLOW==='1'?1200:100);this.emit('download-progress',{total:100,transferred:100});this.emit('update-downloaded',{version:'9.9.9'});return ['fixture'];}
    quitAndInstall(silent,forceRun){writeFileSync(join(dataPath,'update-installed.json'),JSON.stringify({installed:true,args:[silent,forceRun]}));app.quit();}
  }();
}
module.exports={createUpdater};
