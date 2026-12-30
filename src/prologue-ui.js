import * as THREE from 'three';
import { W } from './state.js';
import { input } from './input.js';

const panel=document.createElement('aside'),line=document.createElement('canvas');
panel.id='proGuide';line.id='proLine';
panel.innerHTML='<header></header><div></div><footer></footer>';
line.setAttribute('aria-hidden','true');
document.body.append(line,panel);
const [cap,body,row]=panel.children, v=new THREE.Vector3();
const clamp=(x,a,b)=>Math.max(a,Math.min(x,b));
let focused,signature,world,name,tip,side=1,lastTarget;

export function hideGuide(){
  panel.hidden=line.hidden=true;
  focused?.classList.remove('proFocus');focused=null;signature='';
  world=tip=null;
}
hideGuide();
export function guide(title,txt,keys,sel){
  tip={title,txt,keys,sel};
}
export function pointAt(pos,label){
  world=pos;name=label;
}
// Collect both the action and its target before laying out the callout.
export function guided(update){
  return dt=>{
    tip=world=null;
    update(dt);
    if((!tip&&!world)||!['inv','play'].includes(W.mode))return hideGuide();
    place();
  };
}
function place(){
  const inv=W.mode==='inv',target=tip?.sel?document.querySelector(tip.sel):null;
  if(focused!==target){
    focused?.classList.remove('proFocus');focused=target;
    focused?.classList.add('proFocus');
    if(focused?.matches('.skbuy'))focused.scrollIntoView({block:'nearest'});
  }
  const w=innerWidth,h=innerHeight,margin=Math.max(9,w*.014);
  const rect=target?.getBoundingClientRect();
  let x,y,angle=0,edge=false;
  if(world){
    v.copy(world);v.y+=.76;v.project(W.camera);
    const behind=v.z>1||!Number.isFinite(v.x+v.y);
    if(behind){v.x=v.x>0?-2:2;v.y=0;}
    const scale=Math.max(1,Math.abs(v.x)/.9,Math.abs(v.y)/.79);
    x=w*(.5+.5*v.x/scale);y=h*(.5-.5*v.y/scale);
    edge=scale>1;angle=Math.atan2(y-h/2,x-w/2);
  }else if(rect?.width){
    x=rect.left+rect.width/2;y=rect.top+rect.height/2;
  }
  const anchored=x!=null;
  const title=tip?.title||name;
  const labels=tip?.keys.filter(Boolean).map(k=>input.label(k))||[];
  const sig=[title,tip?.txt,...labels,inv].join('|');
  if(sig!==signature){
    signature=sig;
    panel.hidden=false;panel.classList.toggle('overInv',inv);
    body.textContent=tip?.txt||'';
    row.replaceChildren(...labels.map(k=>{const el=document.createElement('kbd');el.textContent=k;return el;}));
  }
  const text=world?(name+'  ·  '+Math.ceil(W.player.pos.distanceTo(world))+' м'):title;
  if(cap.textContent!==text)cap.textContent=text;
  const pw=panel.offsetWidth,ph=panel.offsetHeight;
  const gap=clamp(w*.055,28,90);
  let left=w-pw-margin,top=inv?margin:h*.21;
  line.hidden=!anchored;
  if(anchored){
    const key=target||name;
    if(lastTarget!==key){side=x>w*.56?-1:1;lastTarget=key;}
    const rightRoom=w-(rect?.right??x),leftRoom=rect?.left??x;
    if(side>0&&rightRoom<pw+gap+margin&&leftRoom>rightRoom+20)side=-1;
    else if(side<0&&leftRoom<pw+gap+margin&&rightRoom>leftRoom+20)side=1;
    const vertical=rect && Math.max(leftRoom,rightRoom)<pw+gap+margin;
    if(vertical){
      const above=y>h/2;
      y=above?rect.top-5:rect.bottom+5;
      top=above?y-ph-28:y+28;left=x-pw/2;
    }else{
      if(rect)x=side>0?rect.right+5:rect.left-5;
      left=side>0?x+gap:x-gap-pw;
      top=y-ph*.5-(inv?0:h*.115);
      if(!inv&&y>h*.64)top=y-ph-h*.095;
    }
    if(target?.matches('.skbuy') && side>0){
      const info=document.querySelector('#ri_inspCol .in')?.getBoundingClientRect();
      if(info?.height)top=Math.min(top,info.top-ph-12);
    }
    left=clamp(left,margin,w-pw-margin);
    top=clamp(top,margin,h-ph-margin);
    if(!inv&&left<w*.5&&left+pw>w*.5&&top<h*.54&&top+ph>h*.46)top=margin;
    if(!inv&&left+pw>w*.82&&top<h*.22)top=h*.235;
    if(!inv&&left<w*.32&&top+ph>h*.72)top=h*.7-ph;
    const dx=clamp(x,left,left+pw)-x,dy=clamp(y,top,top+ph)-y;
    stroke(x,y,dx,dy,edge,angle);
  }
  panel.style.transform='translate('+Math.round(left)+'px,'+Math.round(top)+'px)';
}
// Draw at the HUD's logical resolution, including the angled leader.
const ink=line.getContext('2d');
let lastStroke='';
function stroke(x,y,dx,dy,edge,angle){
  const px=Math.max(2,Math.round(innerHeight/420));
  const X=Math.round(dx/px),Y=Math.round(dy/px);
  const a=edge?Math.round(angle*4/Math.PI):0;
  const ox=7-Math.min(X,0),oy=7-Math.min(Y,0);
  line.style.transform='translate('+Math.round(x-ox*px)+'px,'+Math.round(y-oy*px)+'px)';
  const key=[X,Y,edge,a,px].join('/');
  if(key===lastStroke)return;
  lastStroke=key;
  const w=Math.abs(X)+15,h=Math.abs(Y)+15;
  if(line.width!==w)line.width=w;
  if(line.height!==h)line.height=h;
  line.style.width=w*px+'px';line.style.height=h*px+'px';
  ink.clearRect(0,0,w,h);
  const n=Math.max(Math.abs(X),Math.abs(Y),1);
  const c=Math.cos(a*Math.PI/4),s=Math.sin(a*Math.PI/4);
  for(const border of [1,0]){
    ink.fillStyle=border?'#130f18':'#ffce59';
    const dot=(i,j)=>ink.fillRect(ox+i-border,oy+j-border,1+2*border,1+2*border);
    for(let i=0;i<=n;i++)dot(Math.round(X*i/n),Math.round(Y*i/n));
    for(let i=-5;i<=5;i++)for(let j=-5;j<=5;j++){
      const d=Math.abs(i)+Math.abs(j);
      if(!edge){if(d<=4 && (border||d>=3))dot(i,j);}
      else{
        const u=Math.round(i*c+j*s),t=Math.abs(Math.round(j*c-i*s));
        if(u>=-3 && u<=4 && t<=(4-u)*.65 && u>=-1-t)dot(i,j);
      }
    }
  }
  if(!edge){ink.fillStyle='#fffae5';ink.fillRect(ox,oy,1,1);}
}
