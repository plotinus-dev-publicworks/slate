// Release operator: transfer only approved distribution assets to the public feed.
// Uses the operator's existing gh connection; no token is put in the app or workflow.
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {setTimeout as pause} from 'node:timers/promises';
const sourceRepositoryId=1452200206;
const downloadsRepositoryId=1452939906;
const command=process.argv[2];
const checkOnly=command==='--check';
if(process.argv.length!==3||(!checkOnly&&!/^v\d+\.\d+\.\d+$/.test(command||'')))throw new Error('Usage: npm run publish:downloads -- <version tag | --check>');
function api(endpoint,body){return JSON.parse(execFileSync('gh',['api',endpoint,...(body?['--method','POST','--input','-']:[])],{input:body?JSON.stringify(body):undefined,encoding:'utf8',stdio:['pipe','pipe','pipe']})||'null');}
// Repository IDs survive transfers. Resolve the current names before any release operation.
const sourceRepo=api(`repositories/${sourceRepositoryId}`);
if(sourceRepo.id!==sourceRepositoryId||typeof sourceRepo.private!=='boolean')throw new Error('The Slate source repository must be readable.');
const downloadsRepo=api(`repositories/${downloadsRepositoryId}`);
if(downloadsRepo.id!==downloadsRepositoryId||downloadsRepo.private!==false||!downloadsRepo.permissions?.push)throw new Error('The Slate downloads repository must be public and writable.');
const source=sourceRepo.full_name;
const target=downloadsRepo.full_name;
const workflowPath=`repos/${target}/actions/workflows/publish.yml`;
if(api(workflowPath).state!=='active')throw new Error(`The Publish downloads workflow is not active in ${target}.`);
if(checkOnly){
  console.log(`${sourceRepo.private?'Private':'Public'} source readable: ${source}`);
  console.log(`Public downloads writable and publish workflow active: ${target}`);
  process.exit(0);
}

const tag=command,version=tag.slice(1),requestId=randomUUID();
const release=api(`repos/${source}/releases/tags/${tag}`);if(release.draft||release.prerelease)throw new Error('Build and publish the stable source release first');
const names=[`Slate-${version}-Setup-x64.exe`,`Slate-${version}-Setup-x64.exe.blockmap`,`Slate-${version}-x86_64.AppImage`,`Slate-${version}-x64.tar.gz`,'latest.yml','latest-linux.yml'];
const token=sourceRepo.private?(process.env.GH_TOKEN||process.env.GITHUB_TOKEN||execFileSync('gh',['auth','token'],{encoding:'utf8'}).trim()):null;
if(token&&/[\r\n"\\]/.test(token))throw new Error('Invalid gh credential format');
const files=names.map(name=>{
  const asset=release.assets.find(asset=>asset.name===name);if(!asset||asset.state!=='uploaded'||!/^sha256:[a-f0-9]{64}$/.test(asset.digest||''))throw new Error(`Missing verified release asset: ${name}`);
  const endpoint=sourceRepo.private?asset.url:`https://github.com/${source}/releases/download/${tag}/${name}`;
  const config=token?`header = "Authorization: Bearer ${token}"\nheader = "Accept: application/octet-stream"\n`:undefined;
  const headers=execFileSync('curl',['--silent','--show-error','--max-time','30','--proto','=https','--dump-header','-','--output','/dev/null',...(config?['--config','-']:[]),endpoint],{input:config,encoding:'utf8',stdio:['pipe','pipe','pipe']});
  const url=headers.match(/^location:\s*(.+)$/im)?.[1]?.trim();
  if(!url||!['release-assets.githubusercontent.com','objects.githubusercontent.com'].includes(new URL(url).hostname))throw new Error(`No supported temporary download link for ${name}`);
  return {name,size:asset.size,sha256:asset.digest.slice(7),url};
});
const notes=readFileSync(new URL(`../docs/releases/${tag}.md`,import.meta.url),'utf8');
const manifest=JSON.stringify({schema:1,tag,version,requestId,notes,files});if(Buffer.byteLength(manifest)>60000)throw new Error('Publication manifest is too large');
api(`${workflowPath}/dispatches`,{ref:downloadsRepo.default_branch,inputs:{tag,request_id:requestId,manifest}});
console.log(`Publishing ${tag} to ${target}; request ${requestId}`);
let run;
for(let attempt=0;attempt<24&&!run;attempt++){const runs=api(`${workflowPath}/runs?event=workflow_dispatch&per_page=30`);run=runs.workflow_runs.find(run=>run.display_title.includes(requestId));if(!run)await pause(5000);}
if(!run)throw new Error('Publication was dispatched but its run was not found. Inspect Actions before retrying.');
console.log(run.html_url);
for(let attempt=0;attempt<120;attempt++){
  const status=api(`repos/${target}/actions/runs/${run.id}`);
  if(status.status==='completed'){
    if(status.conclusion!=='success')throw new Error(`Publication ${status.conclusion}; inspect ${status.html_url}. A retry gets fresh transfer links.`);
    const published=api(`repos/${target}/releases/tags/${tag}`);
    if(published.draft||files.some(file=>!published.assets.some(asset=>asset.name===file.name&&asset.digest===`sha256:${file.sha256}`)))throw new Error('Published asset verification failed');
    console.log(`Published and verified ${published.html_url}`);process.exit(0);
  }
  if(attempt%4===0)console.log(`Public release workflow: ${status.status}`);
  await pause(10000);
}
throw new Error(`Publication is still running: ${run.html_url}. Inspect it before retrying.`);
