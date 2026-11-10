import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {join,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';

const projectRoot=join(dirname(fileURLToPath(import.meta.url)),'..');
const root=join(projectRoot,'design','slate-logos','red-thread-v2');
const atlas='data:image/png;base64,'+readFileSync(join(root,'layers.png')).toString('base64');
const bounds=JSON.parse(readFileSync(join(root,'layer-bounds.json')));
export const DURATION=8;
const FRAMES=96,W=64,H=80;
const num=n=>Number(n.toFixed(5));
const clamp=x=>Math.max(0,Math.min(1,x));
const smooth=x=>{const q=clamp(x);return q*q*(3-2*q);};
export function pose(seconds){
  const t=((seconds%DURATION)+DURATION)%DURATION/DURATION;
  const open=t<.15?0:t<.27?smooth((t-.15)/.12):t<.73?1:t<.85?1-smooth((t-.73)/.12):0;
  const loose=t<.08?0:t<.15?smooth((t-.08)/.07):t<.85?1:t<.93?1-smooth((t-.85)/.08):0;
  const cosine=Math.cos(Math.PI*open),sine=Math.sin(Math.PI*open),front=Math.max(0,cosine),back=Math.max(0,-cosine);
  return {open,loose,center:-W/2*(1-back),front,back,
    frontSkew:Math.atan(-.15*sine/Math.max(.0001,front))*180/Math.PI,
    backSkew:Math.atan(.15*sine/Math.max(.0001,back))*180/Math.PI,
    backX:-W*back,backY:-.15*sine*W,
    showFront:cosine>.0001?1:0,showBack:cosine<-.0001?1:0};
}
export function phase(seconds){const t=((seconds%8)+8)%8;return t<.64?'Closed':t<1.2?'Untying':t<2.16?'Opening':t<4.8?'Writing':t<5.84?'Reading':t<6.8?'Closing':t<7.44?'Tying':'Closed';}
const poses=Array.from({length:FRAMES+1},(_,i)=>pose(i/FRAMES*DURATION));
const attr=(name,values)=>`<animate attributeName="${name}" values="${values.join(';')}" dur="${DURATION}s" repeatCount="indefinite" calcMode="discrete"/>`;
const transform=(type,values)=>`<animateTransform attributeName="transform" type="${type}" values="${values.join(';')}" dur="${DURATION}s" repeatCount="indefinite" calcMode="discrete"/>`;
function group({kind,initial,values,body,animated=true}){return `<g transform="${kind}(${initial})">${animated?transform(kind,values):''}${body}</g>`;}
function sprite(name,x,y,w,h){const b=bounds.layers[name];return `<svg x="${x}" y="${y}" width="${w}" height="${h}" viewBox="${b.join(' ')}" preserveAspectRatio="none" overflow="hidden"><use href="#__I__-art"/></svg>`;}
const FONT={
 A:['010','101','111','101','101'],D:['110','101','101','101','110'],E:['111','100','110','100','111'],G:['111','100','101','101','111'],
 H:['101','101','111','101','101'],I:['111','010','010','010','111'],K:['101','101','110','101','101'],L:['100','100','100','100','111'],
 N:['101','111','111','111','101'],O:['111','101','101','101','111'],P:['110','101','110','100','100'],R:['110','101','110','101','101'],
 S:['111','100','111','001','111'],T:['111','010','010','010','010'],U:['101','101','101','101','111'],W:['101','101','111','111','101'],
 ' ':['000','000','000','000','000']
};
const words=[
 {side:'left',text:'SLATE',x:14,y:18,size:1.25,start:2.32,end:2.72},
 {side:'left',text:'IDEAS',x:14,y:33,size:1,start:2.8,end:3.12},
 {side:'left',text:'NOTES',x:14,y:46,size:1,start:3.2,end:3.52},
 {side:'right',text:'A THOUGHT',x:13,y:21,size:.95,start:3.56,end:4.08},
 {side:'right',text:'TO KEEP',x:13,y:35,size:1.1,start:4.14,end:4.64}
];
function writing(side,time=5,animated=true){
  let markup='';
  for(const word of words.filter(w=>w.side===side)){
    [...word.text].forEach((letter,letterIndex)=>(FONT[letter]||FONT.E).forEach((row,dy)=>[...row].forEach((bit,dx)=>{
      if(bit!=='1')return;const x=word.x+(letterIndex*4+dx)*word.size,y=word.y+dy*word.size;
      const start=(word.start+(word.end-word.start)*(letterIndex*4+dx)/(word.text.length*4-1))/DURATION;
      const visible=time/DURATION>=start&&time<6.96;
      markup+=`<rect class="letter" x="${num(x)}" y="${num(y)}" width="${word.size}" height="${word.size}" fill="#dbc9a5" opacity="${animated?0:visible?1:0}">${animated?`<animate attributeName="opacity" values="0;0;1;1;0;0" keyTimes="0;${num(start)};${num(start+.001)};.86;.87;1" dur="8s" repeatCount="indefinite"/>`:''}</rect>`;
    })));
  }
  if(side==='left')markup+=`<path d="M14 28H44" stroke="#94795b" stroke-width=".7" opacity=".6"/>`;
  if(side==='right')for(let i=0;i<17;i++){
    const start=(4.66+i*.006)/8;markup+=`<rect x="${13+i*1.3}" y="48" width="1" height=".8" fill="#b7a689" opacity="${animated?0:time>4.8&&time<6.96?1:0}">${animated?`<animate attributeName="opacity" values="0;0;1;1;0;0" keyTimes="0;${num(start)};${num(start+.001)};.86;.87;1" dur="8s" repeatCount="indefinite"/>`:''}</rect>`;
  }
  if(animated){
    const penValues=[],opacities=[];
    for(let f=0;f<=FRAMES;f++){
      const t=f/FRAMES*DURATION,word=words.find(w=>w.side===side&&t>=w.start&&t<=w.end);
      penValues.push(word?`${num(word.x+Math.floor((t-word.start)/(word.end-word.start)*(word.text.length*4-1))*word.size)} ${num(word.y+5*word.size)}`:'0 0');opacities.push(word?1:0);
    }
    markup+=`<g opacity="0">${transform('translate',penValues)}${attr('opacity',opacities)}<path d="M0 1V-1H1V-3H3V-5H4V-7H5V-9H7V-6H6V-4H4V-2H2V1Z" fill="#38271e"/><path d="M1 0V-2H2V-4H4V-6H5V-8H6V-5H5V-3H3V-1H2V0Z" fill="#cea570"/><rect x="0" y="0" width="1" height="1" fill="#f1dfbc"/></g>`;
  }
  return markup;
}
function faces(time=0,animated=true){
  const p=pose(time);
  const insideRight=sprite('right',0,0,W,H)+writing('right',time,animated);
  let insideLeft=sprite('left',0,0,W,H)+writing('left',time,animated);
  insideLeft=group({kind:'scale',initial:`${num(p.back)} 1`,values:poses.map(p=>`${num(p.back)} 1`),body:insideLeft,animated});
  insideLeft=group({kind:'skewY',initial:num(p.backSkew),values:poses.map(p=>num(p.backSkew)),body:insideLeft,animated});
  insideLeft=group({kind:'translate',initial:`${num(p.backX)} ${num(p.backY)}`,values:poses.map(p=>`${num(p.backX)} ${num(p.backY)}`),body:insideLeft,animated});
  insideLeft=`<g data-part="inside-left" opacity="${p.showBack}">${animated?attr('opacity',poses.map(p=>p.showBack)):''}${insideLeft}</g>`;
  const ribbonHalf=(side)=>{
    let ribbon=`<g clip-path="url(#__I__-ribbon-${side})">${sprite('ribbon',-6,27,76,51)}</g>`;
    if(side==='right')ribbon=group({kind:'rotate',initial:`${num(p.loose*10)} 56 38`,values:poses.map(p=>`${num(p.loose*10)} 56 38`),body:ribbon,animated});
    ribbon=group({kind:'translate',initial:side==='left'?`${num(-18*p.loose)} ${num(-3*p.loose)}`:`${num(17*p.loose)} ${num(5*p.loose)}`,values:poses.map(p=>side==='left'?`${num(-18*p.loose)} ${num(-3*p.loose)}`:`${num(17*p.loose)} ${num(5*p.loose)}`),body:ribbon,animated});
    return `<g opacity="${num(1-p.loose)}">${animated?attr('opacity',poses.map(p=>num(1-p.loose))):''}${ribbon}</g>`;
  };
  let cover=sprite('cover',0,0,W,H)+ribbonHalf('left')+ribbonHalf('right');
  cover=group({kind:'scale',initial:`${num(p.front)} 1`,values:poses.map(p=>`${num(p.front)} 1`),body:cover,animated});
  cover=group({kind:'skewY',initial:num(p.frontSkew),values:poses.map(p=>num(p.frontSkew)),body:cover,animated});
  cover=`<g data-part="front-face" opacity="${p.showFront}">${animated?attr('opacity',poses.map(p=>p.showFront)):''}${cover}</g>`;
  const hinges=`<rect x="-1.5" y="4" width="3" height="72" fill="#462f24"/><g fill="#b58a4b"><rect x="-2" y="17" width="5" height="5"/><rect x="-2" y="59" width="5" height="5"/></g><g fill="#e4bd79"><rect x="-1" y="17" width="1" height="5"/><rect x="-1" y="59" width="1" height="5"/></g>`;
  return group({kind:'translate',initial:`${num(p.center)} 0`,values:poses.map(p=>`${num(p.center)} 0`),body:insideRight+insideLeft+hinges+cover,animated});
}
export function logoSvg({id='slate-red-thread-v2',time=0,animated=true}={}){
  return `<svg xmlns="http://www.w3.org/2000/svg" width="384" height="320" viewBox="24 24 144 112" role="img" aria-label="Slate Red Thread tablet opens, writes, and closes in a loop"><title>Slate · Red Thread, Open &amp; Write</title><style>image{image-rendering:pixelated}rect,path{shape-rendering:crispEdges}.still{display:none}@media(prefers-reduced-motion:reduce){.animated{display:none}.still{display:inline}}</style><defs><image id="__I__-art" href="${atlas}" width="${bounds.width}" height="${bounds.height}"/><clipPath id="__I__-ribbon-left"><rect x="-10" y="0" width="52" height="90"/></clipPath><clipPath id="__I__-ribbon-right"><rect x="42" y="0" width="42" height="90"/></clipPath></defs><g transform="translate(96 40)">${animated?`<g class="animated">${faces(0,true)}</g><g class="still">${faces(5.2,false)}</g>`:faces(time,false)}</g></svg>`.replaceAll('__I__',id);
}
mkdirSync(root,{recursive:true});
const animated=logoSvg();
writeFileSync(join(root,'slate-red-thread-open-write.svg'),animated);
writeFileSync(join(root,'slate-red-thread-open-still.svg'),logoSvg({time:5.2,animated:false}));
writeFileSync(join(root,'slate-red-thread-closed-still.svg'),logoSvg({time:0,animated:false}));
mkdirSync(join(projectRoot,'src','assets'),{recursive:true});
writeFileSync(join(projectRoot,'src','assets','slate-red-thread.svg'),animated);
const appIcon=logoSvg({time:0,animated:false}).replace('width="384" height="320" viewBox="24 24 144 112"','width="512" height="512" viewBox="48 32 96 96"');
writeFileSync(join(projectRoot,'build','icon.svg'),appIcon);
const html=`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Slate · Red Thread, unfolded</title><style>
*{box-sizing:border-box}html,body{margin:0;min-height:100%;font:13px 'Segoe UI',system-ui,sans-serif;background:#15181a;color:#e7e2d6}body{--bg:#15181a;--panel:#1c2021;--border:#ffffff10;--text:#e7e2d6;--muted:#8d958d;--accent:#d2b283;background:var(--bg);color:var(--text)}body.paper{--bg:#efeee8;--panel:#faf9f3;--border:#28332618;--text:#30362f;--muted:#7b8176;--accent:#886740;color-scheme:light}header{max-width:850px;margin:auto;padding:27px 30px 0;display:flex;align-items:center;justify-content:space-between}.wordmark{font-size:22px;font-weight:600;letter-spacing:-.8px}.wordmark span{color:var(--accent)}.study{font:9px ui-monospace,monospace;letter-spacing:1px;color:var(--muted)}main{max-width:760px;margin:auto;padding:0 28px 28px}#capture{padding:30px 28px 25px;border:1px solid var(--border);border-radius:12px;background:var(--panel);margin-top:24px;text-align:center}.eyebrow{font-size:9px;letter-spacing:1.7px;color:var(--accent)}h1{font-size:27px;font-weight:450;letter-spacing:-.6px;margin:11px 0 8px}.description{color:var(--muted);font-size:11px;line-height:1.8;margin:0}.hero{height:300px;display:flex;align-items:center;justify-content:center;margin:-6px 0 -8px}.hero>svg{width:384px;max-width:100%;height:320px;overflow:hidden}.native-label{font-size:8px;letter-spacing:1px;color:var(--muted);margin-bottom:9px}.native-header{max-width:365px;margin:auto;height:43px;padding:0 12px;display:flex;align-items:center;gap:6px;border:1px solid var(--border);border-radius:6px;background:var(--bg)}.native-header .small{width:34px;height:28px;display:flex;align-items:center;justify-content:center}.small>svg{width:34px;height:28px}.native-header b{font-size:15px;font-weight:550;letter-spacing:-.5px}.native-menu{margin-left:15px;font-size:9px;word-spacing:9px;color:var(--muted)}.native-window{margin-left:auto;color:var(--muted);letter-spacing:6px;font-size:12px}.sequence{font-size:9px;color:var(--muted);display:flex;align-items:center;justify-content:center;gap:12px;margin-top:20px}.sequence em{color:var(--accent);font-style:normal;opacity:.5}.controls{margin:19px 2px;display:flex;align-items:center;gap:10px;flex-wrap:wrap}button,select,input{font:inherit}button,select{color:var(--text);background:var(--panel);border:1px solid var(--border);border-radius:5px;padding:7px 12px;font-size:10px;cursor:pointer}button:hover{border-color:var(--accent)}button:focus-visible,input:focus-visible,select:focus-visible,a:focus-visible{outline:2px solid var(--accent);outline-offset:3px}#play{min-width:70px}#scrub{flex:1;min-width:120px;accent-color:var(--accent);cursor:pointer}.phase{font-size:10px;color:var(--accent);min-width:55px}.time{font:9px ui-monospace,monospace;color:var(--muted)}.jumps{display:flex;align-items:center;gap:7px}.jumps span{color:var(--muted);font-size:9px;margin-right:3px}.jumps button{font-size:9px;padding:5px 9px}.links{border-top:1px solid var(--border);padding-top:17px;margin-top:22px;display:flex;justify-content:space-between;gap:15px;font-size:10px}.links a{color:var(--accent);text-decoration:none}.links a:hover{text-decoration:underline}.note{font-size:10px;color:var(--muted);line-height:1.8;margin-top:20px}@media(max-width:500px){header{padding:20px 18px 0}main{padding:0 15px 20px}#capture{padding:25px 13px 20px}.hero{height:260px}.hero>svg{width:330px;height:275px}h1{font-size:24px}.native-menu{margin-left:6px}.links{flex-direction:column}}
</style></head><body><header><span class="wordmark">slate<span>.</span></span><span class="study">07 / RED THREAD · REFINEMENT 02</span></header><main><section id="capture"><div class="eyebrow">YOUR CHOSEN TABLET, WITH A LITTLE LIFE</div><h1>Untie. Open. Write.</h1><p class="description">The ribbon loosens. The tablet opens.<br>A thought appears, line by line — then it starts again.</p><div class="hero" id="hero"></div><div class="native-label">IN THE APP · ACTUAL HEADER SIZE</div><div class="native-header"><div class="small" id="small"></div><b>slate.</b><span class="native-menu">File Edit View</span><span class="native-window">− □ ×</span></div><div class="sequence"><span>UNTIE</span><em>→</em><span>OPEN</span><em>→</em><span>WRITE</span><em>→</em><span>CLOSE</span></div></section><div class="controls"><button id="play" aria-pressed="true">Ⅱ Pause</button><button id="replay">↺ Replay</button><input id="scrub" type="range" min="0" max="8" step="0.01" value="0" aria-label="Animation position"><span class="phase" id="phase">Closed</span><span class="time" id="time">0.0 / 8.0</span><select id="theme" aria-label="Preview background"><option value="">Midnight</option><option value="paper">Paper</option></select></div><div class="jumps"><span>Jump to</span><button data-time="0">Closed</button><button data-time="2.2">Open</button><button data-time="3.8">Writing</button><button data-time="5.2">Finished</button></div><div class="links"><a href="slate-red-thread-open-write.gif" download>Download looping GIF ↗</a><a href="slate-red-thread-open-write.svg" download>Download animated SVG ↗</a></div><p class="note">Eight-second loop. The same animation is shown enlarged and at header size. Pause or drag the timeline to inspect any moment.</p></main><script>
const template=${JSON.stringify(animated)};const phase=${phase.toString()};
document.getElementById('hero').innerHTML=template.replaceAll('slate-red-thread-v2','hero-r7');document.getElementById('small').innerHTML=template.replaceAll('slate-red-thread-v2','small-r7');
const roots=[...document.querySelectorAll('#hero>svg,#small>svg')],master=roots[0],scrub=document.getElementById('scrub'),play=document.getElementById('play');
function update(){const t=master.getCurrentTime()%8;document.getElementById('phase').textContent=phase(t);document.getElementById('time').textContent=t.toFixed(1)+' / 8.0';scrub.value=t;play.textContent=master.animationsPaused()?'▶ Play':'Ⅱ Pause';play.setAttribute('aria-pressed',String(!master.animationsPaused()));}
function seek(t,pause=true){roots.forEach(root=>{if(pause)root.pauseAnimations();root.setCurrentTime(Number(t));});update();}
function setPaused(value){const t=master.getCurrentTime();roots.forEach(root=>{root.setCurrentTime(t);if(value)root.pauseAnimations();else root.unpauseAnimations();});update();}
play.addEventListener('click',()=>setPaused(!master.animationsPaused()));document.getElementById('replay').addEventListener('click',()=>{seek(0);setPaused(false);});scrub.addEventListener('input',e=>seek(e.target.value));document.querySelectorAll('[data-time]').forEach(b=>b.addEventListener('click',()=>seek(b.dataset.time)));document.getElementById('theme').addEventListener('change',e=>document.body.className=e.target.value);
window.setLogoTime=t=>seek(t);window.setLogoPaused=value=>setPaused(value);
if(matchMedia('(prefers-reduced-motion:reduce)').matches)seek(5.2);
setInterval(update,80);
</script></body></html>`;
writeFileSync(join(root,'index.html'),html);
console.log(`Built ${join(root,'index.html')} and the 8-second animated SVG.`);
