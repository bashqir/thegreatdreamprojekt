// Original SCAPEGOAT GLITCH_GIF. Keep playback in the browser compositor.
import { W } from './state.js';

export const staticTile = new Image();
staticTile.src = 'assets/sg-static.gif';
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
export const quietSignal = () => W.noFlash || reduced.matches;

let noise, tint, display, tube, owner, lastFrame, death=0, clock=0;
function mount(){
  const gl=document.getElementById('gl');
  if(!gl)return;
  const layer=(tag,style)=>{
    const el=document.createElement(tag);
    el.setAttribute('aria-hidden','true');
    el.style.cssText='position:fixed;inset:0;width:100%;height:100%;pointer-events:none;display:none;image-rendering:pixelated;'+style;
    return el;
  };
  noise=layer('div','background:url('+staticTile.src+') center/100% 100%;mix-blend-mode:color-burn');
  tint=layer('div','background:radial-gradient(ellipse,#91e8ff15 25%,#4494ffed);mix-blend-mode:screen');
  display=layer('canvas','');
  tube=layer('div','');
  tube.id='sgPowerOff';
  gl.after(noise,tint,display,tube);
}
function opacity(el,value){
  if(!value){if(!el.hidden){el.hidden=true;el.style.display='none';}return;}
  if(el.hidden||el.style.display==='none'){el.hidden=false;el.style.display='block';}
  el.style.opacity=value.toFixed(3);
}
// Rattle body trace. ? samples a node, ! sends an impulse, => is the reply.
const nodes=['balance','eye.L','eye.R','ear.L','ear.R','grip.L','grip.R','hip.L','hip.R','knee.L','knee.R','spine'];
const log=[
  'SANKO.core ?charge => CRITICAL',
  'SANKO !brace(fall)',
  ...nodes.map(node=>'body.'+node+' ?echo => LATE'),
  'core !pulse(body, 3)',
  'body ?echo(120ms) => SILENT',
  ...nodes.map(node=>'body.'+node+' ?echo => LOST'),
  'core !isolate(motion)',
  'motion ?stance => UNKNOWN',
  ...nodes.slice(5).map(node=>'body.'+node+' !release => FREE'),
  'SANKO !brace(fall) => ABORT',
  'core !seal(memory.lastRaid) => OK',
  'core ?reserve => ASLEEP',
  'core !wake(reserve) => PENDING',
  'senses !mute(ear.L, ear.R)',
  'senses !close(eye.L, eye.R)',
  'motion ?pulse => NONE',
  'core ?charge => EMPTY',
  'SANKO !sleep => NO REPLY',
  'RATTLE !cut(body)',
  'SANKO ?pulse => NONE',
  'RATTLE !cut(core) => BLACKOUT'
];
function faultsAt(g,w,h,t,quiet){
  if(t<.19)return;
  g.fillStyle=t>=1.5?'#000':'rgba(2,5,7,.94)';
  g.fillRect(0,0,w,h);
  if(t>=1.5)return;
  const count=Math.min(log.length,Math.floor((t-.19)*48));
  const rows=Math.floor((h-18)/13),start=Math.max(0,count-rows);
  g.font='12px SGPix, monospace';
  for(let i=start;i<count;i++){
    const y=15+(i-start)*13;
    const prefix='[RX.'+String(i+1).padStart(3,'0')+']';
    g.fillStyle='#809e90';g.fillText(prefix,7,y);
    g.fillStyle=i>=log.length-2?'#ff785f':i===0||i===15?'#ffbf6a':'#dce4d9';
    g.fillText(log[i],64,y,w-71);
  }
  g.fillStyle='#dce4d9';g.fillRect(7,18+(count-start)*13,7,2);
}
function streaks(g,w,h,strength){
  g.save();g.translate(w/2,h/2);g.scale(w/2,h/2);
  for(let i=1;i<=88;i++){
    const a=6.283*i/88+.035*Math.sin(i*21),x=Math.cos(a),y=Math.sin(a);
    const edge=1/Math.max(Math.abs(x),Math.abs(y));
    const phase=(clock*(1.55+i%5*.25)+i*.618)%1;
    const r=edge*(.99+phase*.18),len=(.2+.22*Math.sin(i*3.1)**2)*strength;
    const b=.002+(i%5)*.0009;
    g.fillStyle=i%5?'#fff5dc':'#83edff';g.globalAlpha=(1-phase)*strength*.76;
    g.beginPath();g.moveTo(x*(r-len),y*(r-len));g.lineTo(x*r-y*b,y*r+x*b);
    g.lineTo(x*r+y*b,y*r-x*b);g.fill();
  }
  g.restore();
}
export function tickSignal(dt){
  const p=W.player;
  if(owner!==p||W.mode!=='play'){
    if(death)document.body.classList.remove('signalLost');
    if(owner&&noise)for(const e of [noise,tint,display,tube])opacity(e,0);
    owner=W.mode==='play'?p:null;death=0;lastFrame=null;
  }
  if(!owner)return;
  if(!noise)mount();
  if(!noise)return;
  clock+=dt;
  const quiet=quietSignal(),hp=p.stats.hp/p.stats.maxHp;
  if(p.dead){
    if(!death)document.body.classList.add('signalLost');
    death+=dt;
  }else if(death){
    document.body.classList.remove('signalLost');
    death=0;
  }
  const shut=p.dead&&death>=1.5;
  if(shut&&!quiet){
    if(tube.style.display!=='block')tube.style.display='block';
    tube.hidden=false;
  }else if(tube.style.display!=='none')tube.style.display='none';
  const heal=p.dead?0:Math.min(1,(p.healSignal||0)*1.4/.42);
  const hurt=Math.min(1,(p.hitSignal||0)/.32);
  if(p.healSignal)p.healSignal=Math.max(0,p.healSignal-dt);
  if(p.hitSignal)p.hitSignal=Math.max(0,p.hitSignal-dt);
  const low=hp<.15?.05-.1*hp+.012*Math.sin(clock*9):0;
  opacity(noise,quiet||shut?0:p.dead?.95:Math.max(low,heal*.6,hurt*.72));
  opacity(tint,heal*(quiet?.14:.5));
  const strength=!quiet&&p.turboMax&&p.spdT>0&&!p.aiming&&!p.dead?
    Math.min(1,Math.max(0,(p.speedNow/p.stats.moveSpeed-1)/3)):0;
  if(!p.dead&&!strength){opacity(display,0);lastFrame=null;return;}
  const frame=(p.dead?'d':'s')+Math.floor((p.dead?death:clock)*30);
  if(frame===lastFrame)return;
  lastFrame=frame;
  const h=360,w=Math.max(240,Math.round(h*innerWidth/innerHeight));
  if(display.width!==w||display.height!==h){display.width=w;display.height=h;}
  const g=display.getContext('2d');g.clearRect(0,0,w,h);
  if(p.dead)faultsAt(g,w,h,death,quiet);
  else streaks(g,w,h,strength);
  opacity(display,1);
  return shut && death>=1.95;
}
