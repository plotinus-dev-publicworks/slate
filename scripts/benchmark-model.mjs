import {performance} from 'node:perf_hooks';import {mkdtempSync,rmSync} from 'node:fs';import {tmpdir} from 'node:os';import {join,resolve} from 'node:path';import {pathToFileURL,fileURLToPath} from 'node:url';
import {seedBenchmark} from '../tests/benchmark-fixture.mjs';
const base=resolve(process.argv[2]||fileURLToPath(new URL('..',import.meta.url))),model=await import(pathToFileURL(join(base,'core/model.mjs'))),{Store}=await import(pathToFileURL(join(base,'core/store.mjs')));
const dir=mkdtempSync(join(tmpdir(),'slate-model-bench-'));let store;
try{const file=join(dir,'library.sqlite');seedBenchmark(file,{notes:1000,largeNotes:1,largeChars:10000,versions:3000,legacySchema:model.SCHEMA<4});store=new Store(file);let state=store.state;const id=state.workspace.active;
const started=performance.now();for(let index=0;index<1000;index++)state=model.transition(state,{id:`view-${index}`,at:'2026-11-10T12:00:00Z',type:'VIEW',payload:{id,view:{anchor:index%50,head:index%50}}});const elapsed=performance.now()-started;
const text='A'.repeat(262144),command={id:'sample',at:'2026-11-10T12:00:00Z',type:'EDIT',payload:{id:'note',base:'revision',text:text+'x',after:{anchor:text.length+1,head:text.length+1}}},compact={...command,payload:{...command.payload,text:undefined,changes:[{from:text.length,to:text.length,insert:'x'}]}};
console.log(JSON.stringify({base,notes:Object.keys(state.notes).length,revisions:Object.keys(state.revisions).length,cursorMoves:1000,elapsedMs:Number(elapsed.toFixed(2)),legacyEditBytes:Buffer.byteLength(JSON.stringify(command)),compactEditBytes:Buffer.byteLength(JSON.stringify(compact)),revisionMapShared:state.revisions===store.state.revisions}));
}finally{store?.close();rmSync(dir,{recursive:true,force:true});}
