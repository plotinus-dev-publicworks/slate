import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {join,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';

const projectRoot=join(dirname(fileURLToPath(import.meta.url)),'..');
export const root=join(projectRoot,'design','slate-logos','red-thread-v5');
const inputs=join(root,'..','red-thread-v2');
const atlas='data:image/png;base64,'+readFileSync(join(inputs,'layers.png')).toString('base64');
const bounds=JSON.parse(readFileSync(join(inputs,'layer-bounds.json')));
export const INTRO=2.4,LOOP=5.2,FPS=15;
const W=64,H=80,INTRO_FRAMES=36;
const num=n=>Number(n.toFixed(6));
const clamp=x=>Math.max(0,Math.min(1,x));
const smooth=x=>{const q=clamp(x);return q*q*(3-2*q);};

// Introduction time clamps rather than wrapping. Geometry never restarts.
export function pose(seconds){
  const t=Math.max(0,seconds),fold=smooth((t-.8)/1.2),loose=smooth((t-.35)/.45),zoom=1+.25*smooth((t-2)/.4);
  const theta=fold*Math.PI*2,c=Math.cos(theta),s=Math.sin(theta),front=Math.max(0,c),inside=Math.max(0,-c);
  const rearOffset=1.5*smooth((fold-.75)/.25);
  return {fold,loose,zoom,angle:fold*360,center:-W/2*(1-inside),front,inside,
    frontSkew:Math.atan(-.15*s/Math.max(.0001,front))*180/Math.PI,
    insideSkew:Math.atan(.15*s/Math.max(.0001,inside))*180/Math.PI,
    insideX:-W*inside,insideY:-.15*s*W,
    rearOffset,showOuter:c>.0001?1:0,showInside:c<-.0001?1:0,
    foreground:fold<=.5?1:0,background:fold>.5?1:0,
    bookmark:smooth((t-1.8)/.2)};
}
export function cycleTime(seconds){return seconds<INTRO?-1:((seconds-INTRO)%LOOP+LOOP)%LOOP;}
export function phase(seconds){
  if(seconds<.35)return 'Closed';if(seconds<.8)return 'Untying';if(seconds<2)return 'Folding back';if(seconds<INTRO)return 'Settling';
  const t=cycleTime(seconds);return t<3.3?'Writing':t<4.35?'Resting':'Clearing';
}
const poses=Array.from({length:INTRO_FRAMES+1},(_,i)=>pose(i/FPS));
const introAttr=(name,values)=>`<animate class="intro-motion" attributeName="${name}" values="${values.join(';')}" dur="${INTRO}s" repeatCount="1" fill="freeze" calcMode="discrete"/>`;
const introTransform=(kind,values)=>`<animateTransform class="intro-motion" attributeName="transform" type="${kind}" values="${values.join(';')}" dur="${INTRO}s" repeatCount="1" fill="freeze" calcMode="discrete"/>`;
function group(kind,initial,values,body,animated){return `<g transform="${kind}(${initial})">${animated?introTransform(kind,values):''}${body}</g>`;}
function sprite(name,x,y,w,h){return `<svg x="${x}" y="${y}" width="${w}" height="${h}" viewBox="${bounds.layers[name].join(' ')}" preserveAspectRatio="none" overflow="hidden"><use href="#__I__-art"/></svg>`;}
// These four curves are the sole source for both ink reveal and pen movement.
// Small ascenders, backstrokes and uneven endings suggest handwriting, not text.
export const scribbles=[
  {style:'long-looped',width:.64,start:.2,end:.88,d:'M12 21 C14 20.8 16 17.4 16 14.6 C16 11.8 13.1 16.2 14 19.3 C14.8 22 17.4 21.4 18.6 19.5 C19.9 17.5 21.1 17.3 21.4 19 C21.9 21.6 19.1 22.2 19.3 20.1 C19.6 17.3 22.4 19 23.4 20.5 C24.9 22.7 27.1 17.5 28.3 18.9 C29.6 20.3 27.7 22.1 29.4 20.9 M32 20.4 C34.5 19.2 35.7 14.2 34.7 13.9 C32.9 13.3 32.7 22.6 35.1 21.2 C36.8 20.2 36.3 18.3 37.5 18.4 C39.3 18.5 37.7 22 39.6 21 C41.6 20.1 42.7 17.5 43.4 19 C44.5 21.8 46.9 21.7 50.6 19.2'},
  {style:'tight-angular',width:.58,start:1.04,end:1.63,d:'M13.2 33.6 L15.1 31 C16.1 29.8 16 34.8 17.2 33 L19.1 30.4 L18.3 33.8 C18.1 34.6 20.4 31 21.2 30.8 C22.5 30.6 21 34 22.4 33.2 L24.3 31.1 L24 33.8 L26.3 31 C27.2 29.9 26.2 34.4 27.7 33.2 M30.2 33.1 C31.8 32.5 33.4 30.4 33.8 31.3 C34.3 32.5 31.4 34.5 31.9 32.9 L35.5 30.2 L34.5 33.5 L37.1 30.8 C38.5 29.7 37 34.3 38.4 33 L40.7 30.7 C42 29.5 40.5 33 42 32.4 L45.8 31.1'},
  {style:'tall-flourished',width:.72,start:1.8,end:2.56,d:'M12 45.1 C9.5 43.4 13.3 38.1 16.3 39.5 C19 40.8 13.2 44.8 13 43 C12.7 40.8 17.5 47.6 19.3 44.5 C20.7 41.9 22.3 38.7 22.2 40.9 C22 44.4 17.6 52.5 17.5 49.1 C17.4 46.9 23.1 42.1 24.2 44.7 C25.2 47.1 26.2 43 28.3 43.8 M31.7 44.8 C33.4 42.6 35.5 36.9 34.1 37.8 C31.8 39.2 32.4 47.6 35.1 44.5 C37.9 41.4 38.5 42.3 37.1 45.3 C35.6 48.4 36.8 49.1 39.4 44.7 C41.5 41.1 43.1 41.9 42 44.5 C41.1 47 43.8 44.5 45 43.7 C46.5 42.6 44.6 46.3 46.4 44.7 C48.1 43.3 50.4 44.7 51.2 42.3'},
  {style:'short-relaxed',width:.62,start:2.7,end:3.24,d:'M14 57.3 C17 60.2 21.1 54.2 18.4 54.4 C15 54.5 16.6 60.3 20.2 58 C21.8 56.8 22.1 56.2 22.5 57.3 C23.4 59.7 25.1 57.1 26.4 57.3 C28.7 57.6 27.4 60 29.3 58.3 M32.3 57.8 C33.7 56.2 34.2 55.4 35 56.7 C35.9 58.2 33.7 59.3 34.6 58.2 C35.6 57.2 37.3 59 40.7 56.6'}
];
function writing({time=INTRO+3.5,animated=true,begin=INTRO}={}){
  let markup='';const local=cycleTime(time);
  for(const line of scribbles){
    const start=num(line.start/LOOP),end=num(line.end/LOOP),visible=local>=line.start&&local<4.34,progress=clamp((local-line.start)/(line.end-line.start));
    markup+=`<path class="scribble" d="${line.d}" pathLength="1" fill="none" stroke="#d8c7a4" stroke-width="${line.width}" stroke-linecap="round" stroke-linejoin="round" style="shape-rendering:geometricPrecision" stroke-dasharray="1 1" stroke-dashoffset="${animated?1:num(1-progress)}" opacity="${animated?0:visible?0.92:0}">${animated?`<animate class="writing-motion" attributeName="stroke-dashoffset" values="1;1;0;0" keyTimes="0;${start};${end};1" begin="${begin}s" dur="${LOOP}s" repeatCount="indefinite"/><animate class="writing-motion" attributeName="opacity" values="0;0;.92;.92;0;0" keyTimes="0;${start};${num(start+.002)};.835;.93;1" begin="${begin}s" dur="${LOOP}s" repeatCount="indefinite"/>`:''}</path>`;
    if(animated){
      markup+=`<g data-part="stylus" opacity="0"><animateMotion class="writing-motion" path="${line.d}" keyPoints="0;0;1;1" keyTimes="0;${start};${end};1" calcMode="linear" begin="${begin}s" dur="${LOOP}s" repeatCount="indefinite"/><animate class="writing-motion" attributeName="opacity" values="0;0;1;1;0;0" keyTimes="0;${start};${num(start+.001)};${num(end-.001)};${end};1" begin="${begin}s" dur="${LOOP}s" repeatCount="indefinite"/><path d="M0 1V-1H1V-3H3V-5H4V-7H5V-9H7V-6H6V-4H4V-2H2V1Z" fill="#38271e"/><path d="M1 0V-2H2V-4H4V-6H5V-8H6V-5H5V-3H3V-1H2V0Z" fill="#cea570"/><rect width="1" height="1" fill="#f1dfbc"/></g>`;
    }
  }
  return `<g data-part="writing">${markup}</g>`;
}
function cover(p,animated){
  let inner=sprite('left',0,0,W,H);
  inner=group('scale',`${num(p.inside)} 1`,poses.map(p=>`${num(p.inside)} 1`),inner,animated);
  inner=group('skewY',num(p.insideSkew),poses.map(p=>num(p.insideSkew)),inner,animated);
  inner=group('translate',`${num(p.insideX)} ${num(p.insideY)}`,poses.map(p=>`${num(p.insideX)} ${num(p.insideY)}`),inner,animated);
  inner=`<g opacity="${p.showInside}">${animated?introAttr('opacity',poses.map(p=>p.showInside)):''}${inner}</g>`;
  function ribbon(side){
    let r=`<g clip-path="url(#__I__-ribbon-${side})">${sprite('ribbon',-6,27,76,51)}</g>`;
    if(side==='right')r=group('rotate',`${num(p.loose*10)} 56 38`,poses.map(p=>`${num(p.loose*10)} 56 38`),r,animated);
    r=group('translate',side==='left'?`${num(-18*p.loose)} ${num(-3*p.loose)}`:`${num(17*p.loose)} ${num(5*p.loose)}`,poses.map(p=>side==='left'?`${num(-18*p.loose)} ${num(-3*p.loose)}`:`${num(17*p.loose)} ${num(5*p.loose)}`),r,animated);
    return `<g opacity="${num(1-p.loose)}">${animated?introAttr('opacity',poses.map(p=>num(1-p.loose))):''}${r}</g>`;
  }
  let outer=sprite('cover',0,0,W,H)+ribbon('left')+ribbon('right');
  outer=group('scale',`${num(p.front)} 1`,poses.map(p=>`${num(p.front)} 1`),outer,animated);
  outer=group('skewY',num(p.frontSkew),poses.map(p=>num(p.frontSkew)),outer,animated);
  outer=`<g opacity="${p.showOuter}">${animated?introAttr('opacity',poses.map(p=>p.showOuter)):''}${outer}</g>`;
  return group('translate',`${num(p.rearOffset)} ${num(p.rearOffset*.65)}`,poses.map(p=>`${num(p.rearOffset)} ${num(p.rearOffset*.65)}`),inner+outer,animated);
}
function scene({time=0,intro=true,animateWriting=true,begin=INTRO}={}){
  const p=pose(intro?time:INTRO),coverMarkup=cover(p,intro);
  const rear=`<g data-part="cover-behind" opacity="${p.background}">${intro?introAttr('opacity',poses.map(p=>p.background)):''}${coverMarkup}</g>`;
  const fore=`<g data-part="cover-foreground" opacity="${p.foreground}">${intro?introAttr('opacity',poses.map(p=>p.foreground)):''}${coverMarkup}</g>`;
  const surface=`<g data-part="writing-surface">${sprite('right',0,0,W,H)}${writing({time,animated:animateWriting,begin})}</g>`;
  const bookmark=`<g data-part="bookmark" opacity="${num(p.bookmark)}">${intro?introAttr('opacity',poses.map(p=>num(p.bookmark))):''}<path d="M-2 30H1V44L-1 42L-3 44V32Z" fill="#8d272d"/><path d="M-1 30H1V41H-1Z" fill="#c24641"/></g>`;
  let body=group('translate',`${num(p.center)} 0`,poses.map(p=>`${num(p.center)} 0`),rear+surface+bookmark+fore,intro);
  body=`<g transform="translate(96 40)">${body}</g>`;
  body=group('scale',num(p.zoom),poses.map(p=>num(p.zoom)),`<g transform="translate(-96 -80)">${body}</g>`,intro);
  return `<g transform="translate(96 80)">${body}</g>`;
}
export function logoSvg({id='slate-red-thread-v5',time=0,mode='full'}={}){
  const live=mode==='full'?scene({time:0,intro:true,animateWriting:true}):mode==='writing'?scene({intro:false,animateWriting:true,begin:0}):scene({time,intro:false,animateWriting:false});
  return `<svg xmlns="http://www.w3.org/2000/svg" width="384" height="320" viewBox="24 24 144 112" role="img" aria-label="Slate tablet opens once; four cursive scribbles write in a loop"><title>Slate · Red Thread, Cursive Scribbles</title><style>image{image-rendering:pixelated}rect,path{shape-rendering:crispEdges}.still{display:none}@media(prefers-reduced-motion:reduce){.animated{display:none}.still{display:inline}}</style><defs><image id="__I__-art" href="${atlas}" width="${bounds.width}" height="${bounds.height}"/><clipPath id="__I__-ribbon-left"><rect x="-10" y="0" width="52" height="90"/></clipPath><clipPath id="__I__-ribbon-right"><rect x="42" y="0" width="42" height="90"/></clipPath></defs><g class="animated">${live}</g><g class="still">${scene({time:INTRO+3.5,intro:false,animateWriting:false})}</g></svg>`.replaceAll('__I__',id);
}
mkdirSync(root,{recursive:true});
const asset=logoSvg();
writeFileSync(join(root,'slate-red-thread-foldback.svg'),asset);
writeFileSync(join(root,'slate-red-thread-writing-loop.svg'),logoSvg({mode:'writing'}));
writeFileSync(join(root,'slate-red-thread-open-still.svg'),logoSvg({time:INTRO+3.5,mode:'still'}));
writeFileSync(join(projectRoot,'src','assets','slate-red-thread.svg'),asset);
const css=readFileSync(join(root,'preview.css'),'utf8');
const html=`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Slate · Fold back, stay open</title><style>${css}</style></head><body><header><span class="wordmark">slate<span>.</span></span><span class="study">07 / RED THREAD · FINAL / 1.1</span></header><main><section id="capture"><div class="eyebrow">ONE TABLET. A LITTLE ROOM TO THINK.</div><h1>Fold back. Stay open.</h1><p class="description">Four handwriting rhythms, one quiet little slate.<br>The slate stays open while the handwriting loops.</p><div class="hero" id="hero"></div><div class="native-label">IN THE APP · ACTUAL HEADER SIZE</div><div class="native-header"><div class="small" id="small"></div><b>slate.</b><span class="native-menu">File Edit View</span><span class="native-window">− □ ×</span></div><div class="sequence"><span>OPEN ONCE</span><em>→</em><span>STAY OPEN</span><em>→</em><span>WRITING ↻</span></div></section><div class="controls"><button id="play" aria-pressed="true">Ⅱ Pause</button><button id="replay">↺ Replay opening</button><input id="scrub" type="range" min="0" max="7.6" step=".01" value="0" aria-label="Animation position"><span class="phase" id="phase">Closed</span><span class="time" id="time">0.0 / 7.6</span><select id="theme" aria-label="Preview background"><option value="">Midnight</option><option value="paper">Paper</option></select></div><div class="jumps"><span>Jump to</span><button data-time="0">Closed</button><button data-time="2.4">Open</button><button data-time="4.6">Writing</button><button data-time="5.9">Finished</button><button id="writingLoop" aria-label="Play writing loop">▶ Writing loop</button></div><div class="links"><a href="slate-red-thread-writing-only.gif" download>Download writing loop ↗</a><a href="slate-red-thread-foldback.svg" download>Download animated SVG ↗</a></div><p class="note">Opening plays once. The cover stays behind one writing surface. Pause or scrub to inspect it; replaying the opening requires the Replay opening button.</p></main><script>
const template=${JSON.stringify(asset)};const INTRO=${INTRO},LOOP=${LOOP};const phase=${phase.toString()};const cycleTime=${cycleTime.toString()};
document.getElementById('hero').innerHTML=template.replaceAll('slate-red-thread-v5','hero-r7v5');document.getElementById('small').innerHTML=template.replaceAll('slate-red-thread-v5','small-r7v5');
const roots=[...document.querySelectorAll('#hero>svg,#small>svg')],master=roots[0],scrub=document.getElementById('scrub'),play=document.getElementById('play');
function update(){const t=master.getCurrentTime(),position=t<INTRO?t:INTRO+cycleTime(t);document.getElementById('phase').textContent=phase(t);document.getElementById('time').textContent=position.toFixed(1)+' / 7.6';scrub.value=position;play.textContent=master.animationsPaused()?'▶ Play':'Ⅱ Pause';play.setAttribute('aria-pressed',String(!master.animationsPaused()));}
function seek(t,pause=true){roots.forEach(root=>{if(pause)root.pauseAnimations();root.setCurrentTime(Number(t));});update();}
function setPaused(value){const t=master.getCurrentTime();roots.forEach(root=>{root.setCurrentTime(t);if(value)root.pauseAnimations();else root.unpauseAnimations();});update();}
play.addEventListener('click',()=>setPaused(!master.animationsPaused()));document.getElementById('replay').addEventListener('click',()=>{seek(0);setPaused(false);});document.getElementById('writingLoop').addEventListener('click',()=>{seek(INTRO);setPaused(false);});scrub.addEventListener('input',e=>seek(e.target.value));document.querySelectorAll('[data-time]').forEach(b=>b.addEventListener('click',()=>seek(b.dataset.time)));document.getElementById('theme').addEventListener('change',e=>document.body.className=e.target.value);
window.setLogoTime=t=>seek(t);window.setLogoPaused=value=>setPaused(value);
if(matchMedia('(prefers-reduced-motion:reduce)').matches)seek(INTRO+3.5);
setInterval(update,80);
</script></body></html>`;
writeFileSync(join(root,'index.html'),html);
console.log('Built fold-back intro and stationary writing loop.');
