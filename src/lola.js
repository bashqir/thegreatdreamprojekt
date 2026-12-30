import * as THREE from 'three';
import { staticTile, quietSignal } from './signal.js';

export function tvOn(c){
  if(quietSignal())return;
  c.animate([
    {transform:'scale(.06,.012)',opacity:.3},
    {transform:'scale(1,.018)',opacity:1,offset:.3},
    {transform:'scale(1,1.035)',offset:.85},
    {transform:'scale(1)'}
  ],{duration:225,easing:'ease-out'});
}

import { kitTabsCanvas, panel, KIT } from './pixui.js';

let faces,skin;
function portraits(){
  if(!faces){faces=new Image();faces.src=new URL('../assets/atlas/lola-dialogue.webp',import.meta.url).href;}
  return faces;
}
// Expression keys match the scene editor. Coordinates are local to the portrait.
const expressions={
  // Inner brow height and mouth curve
  sad:[323,313,-17], angry:[388,382,-11], skeptical:[369,317,4],
  serious:[357,350,0], surprise:[321,304,0], joy:[344,338,34]
};
function expression(g,mood,speaking){
  const pose=expressions[mood];
  if(!pose)return;
  const [left,right,smile]=pose;
  const skin='#d5ecef', ink='#182e39';
  g.fillStyle=skin;
  g.beginPath();g.moveTo(293,328);g.lineTo(350,316);g.lineTo(395,319);
  g.lineTo(412,377);g.lineTo(383,368);g.quadraticCurveTo(348,345,300,355);g.fill();
  g.beginPath();g.moveTo(459,373);g.lineTo(490,320);g.lineTo(548,307);
  g.lineTo(588,344);g.quadraticCurveTo(524,337,475,379);g.fill();
  g.strokeStyle=ink;g.lineWidth=15;g.lineCap='round';
  g.beginPath();g.moveTo(305,339);g.quadraticCurveTo(344,left-23,390,left);g.stroke();
  g.beginPath();g.moveTo(480,right);g.quadraticCurveTo(536,right-32,577,332);g.stroke();
  g.fillStyle=skin;g.fillRect(405,548,116,54);
  g.strokeStyle=ink;g.lineWidth=10;
  g.beginPath();g.moveTo(419,569);g.quadraticCurveTo(460,569+smile,504,566);g.stroke();
  if(speaking||mood==='surprise'){
    g.fillStyle=ink;g.beginPath();g.ellipse(459,570+smile*.5,22,speaking?13:8,0,0,Math.PI*2);g.fill();
  }
}
// Keep the portrait still. Eyelids and a two-state mouth use the source artwork's coordinates.
// Two display pixels per sprite pixel. Quantize once per pose, never per typed letter.
const sprites=new Map();
const palette=[
  [15,22,32],[25,44,55],[39,61,73],[46,79,85],[57,96,102],
  [73,118,123],[96,144,148],[128,171,175],[162,205,206],
  [68,73,100],[93,99,130],[123,128,157],[151,158,183],[178,190,207],
  [183,216,221],[212,235,239],[247,251,250]
];
function paintLola(g,closed,speaking,mood='neutral'){
  if(!faces.naturalWidth)return;
  const key=mood+':'+Number(closed)+Number(speaking);
  let frame=sprites.get(key);
  if(!frame){
    frame=document.createElement('canvas');frame.width=56;frame.height=91;
    const ctx=frame.getContext('2d',{willReadFrequently:true});
    ctx.scale(.5,.5);
    drawPose(ctx,closed,speaking,mood);
    const image=ctx.getImageData(0,0,56,91),data=image.data;
    for(let i=0;i<data.length;i+=4){
      if(data[i+3]<120){data[i+3]=0;continue;}
      let best=Infinity,ink;
      for(const rgb of palette){
        const d=(data[i]-rgb[0])**2+2*(data[i+1]-rgb[1])**2+(data[i+2]-rgb[2])**2;
        if(d<best){best=d;ink=rgb;}
      }
      data.set(ink,i);data[i+3]=255;
    }
    ctx.putImageData(image,0,0);
    // Keep eyes and the two mouth shapes readable at native sprite resolution.
    const dot=(x,y,w,color)=>{ctx.fillStyle=color;ctx.fillRect(x,y,w,1);};
    ctx.resetTransform();
    for(const [x,w] of [[17,5],[27,6]]){
      if(!closed){
        dot(x,28,w,'#192c37');
        dot(x+1,29,w-1,'#f7fbfa');
        dot(x+2,29,2,'#192c37');
        dot(x+2,30,2,'#396066');
        dot(x+1,31,w-2,'#2e4f55');
      }else dot(x,30,w,'#192c37');
    }
    const bend=['angry','serious','sad'].includes(mood)?-1:1;
    const curve=mood==='joy'||mood==='angry'||mood==='sad';
    dot(23,38,5,'#2e4f55');
    if(curve){
      dot(24,38,3,'#d4ebef');
      dot(24,38+bend,3,'#2e4f55');
    }
    if(speaking||mood==='surprise')dot(24,curve?38:39,3,'#192c37');
    sprites.set(key,frame);
  }
  g.save();g.imageSmoothingEnabled=false;
  g.drawImage(frame,0,1,112,182);g.restore();
}
function drawPose(g,closed,speaking,mood){
  if(!faces.naturalWidth)return;
  g.save();
  g.imageSmoothingEnabled=true;
  g.imageSmoothingQuality='high';
  g.translate(0,13);
  g.scale(113/1024,113/1024);
  g.drawImage(faces,0,0,1024,1536);
  expression(g,mood,speaking);
  if(closed){
    g.fillStyle='#a5d1d6';
    g.strokeStyle='#182e39';g.lineWidth=13;
    for(const [x,w] of [[315,95],[480,119]]){
      g.beginPath();g.moveTo(x,393);g.quadraticCurveTo(x+w*.5,330,x+w,408);
      g.lineTo(x+w,445);g.quadraticCurveTo(x+w*.5,480,x+5,446);g.fill();
      g.beginPath();g.moveTo(x,424);g.quadraticCurveTo(x+w*.5,454,x+w,426);g.stroke();
    }
  }
  if(speaking && !expressions[mood]){
    g.fillStyle='#203844';
    g.beginPath();g.moveTo(420,570);g.quadraticCurveTo(458,583,501,568);
    g.quadraticCurveTo(457,617,420,570);g.fill();
  }
  g.restore();
}
// The inventory may open after a line has started. Opening Tab never extends it.
let portrait, portraitHost, portraitTimer, lastLine;
export function bindLolaPortrait(host){
  portraitHost=host;
  if(lastLine)showPortrait();
}
export function lolaLine(seconds,mood='neutral'){
  lastLine={until:performance.now()+seconds*1000+10000,mood};
  if(portraitHost)showPortrait();
}
function showPortrait(){
  clearTimeout(portraitTimer);
  const remaining=lastLine.until-performance.now();
  if(remaining<=0){lastLine=null;portrait?.remove();return;}
  if(!portrait){
    portrait=document.createElement('canvas');
    portrait.width=113;portrait.height=183;portrait.className='lola-idle';
    portrait.setAttribute('aria-hidden','true');
    if(!portraits().naturalWidth)faces.addEventListener('load',drawPortrait,{once:true});
  }
  const returning=!portrait.isConnected||portrait.classList.contains('shutdown');
  portrait.classList.remove('shutdown');
  if(!portrait.isConnected)portraitHost.append(portrait);
  drawPortrait();
  if(returning)tvOn(portrait);
  portraitTimer=setTimeout(()=>{
    lastLine=null;
    if(quietSignal()){portrait.remove();return;}
    portrait.classList.add('shutdown');
    portraitTimer=setTimeout(()=>portrait.remove(),420);
  },remaining);
}
function drawPortrait(){
  if(!lastLine)return;
  const g=portrait.getContext('2d');
  g.clearRect(0,0,portrait.width,portrait.height);
  paintLola(g,false,false,lastLine.mood);
}
function displaySkin(){
  if(skin)return skin;
  skin=kitTabsCanvas(384,224,[{x:12,w:89,on:true}]);
  const g=skin.getContext('2d');
  const inset={...KIT.in,c:4,ol:1,bv:2,ink:[12,10,12]};
  g.drawImage(panel(117,189,inset),8,28);
  g.drawImage(panel(246,189,inset),130,28);
  return skin;
}
export function lolaScreen(){
  portraits();
  const c=document.createElement('canvas');c.width=384;c.height=224;
  const g=c.getContext('2d');g.imageSmoothingEnabled=false;
  const frame=displaySkin();
  let previous='',message='',lines=[],size=24;
  let nextFault=1.3+Math.random()*5, lastAge=0, fault=0;
  function draw(text,age,mood='neutral'){
    const n=Math.min(text.length,Math.floor(age*29));
    const phase=age%3.73;
    const closed=phase>2.91 && phase<3.04;
    const beat=Math.floor(age*4);
    const mouth=n<text.length && age*4-beat<.44 && /[аеёиоуыэюя]/i.test(text.slice(beat*7,beat*7+7));
    const elapsed=age>=lastAge?age-lastAge:age;
    lastAge=age;
    nextFault-=elapsed;
    fault=Math.max(0,fault-elapsed);
    if(nextFault<=0){fault=.16;nextFault=5+Math.random()*6;}
    const band=quietSignal()?0:Math.ceil(fault*24);
    const key=[text,mood,n,closed,mouth,faces.naturalWidth,band].join('/');
    if(previous===key)return false;
    previous=key;
    g.clearRect(0,0,c.width,c.height);g.drawImage(frame,0,0);
    g.font='24px SGPix,monospace';g.fillStyle='#ece4da';g.fillText('ЛОЛА',16,23);
    g.save();g.translate(10,31);paintLola(g,closed,mouth,mood);g.restore();
    if(band){
      g.save();
      const y=38+band*31;
      g.beginPath();g.rect(10,31,113,183);g.clip();
      g.drawImage(c,10,y,113,14,band%2?17:3,y,113,14);
      g.globalAlpha=.24;
      if(staticTile.naturalWidth)g.drawImage(staticTile,10,31,113,183);
      g.restore();
    }
    // Wrap the complete line before typing, so words never jump on screen.
    if(message!==text){
      message=text;
      for(size of [24,21,18,15,12]){
        g.font=size+'px SGPix,monospace';lines=[''];
        for(const word of message.split(' ')){
          const i=lines.length-1, next=lines[i]?lines[i]+' '+word:word;
          if(lines[i] && g.measureText(next).width>224)lines.push(word);
          else lines[i]=next;
        }
        if(lines.length*(size+4)<=161)break;
      }
    }
    g.font=size+'px SGPix,monospace';
    let index=0;
    lines.forEach((line,i)=>{
      g.fillText(line.slice(0,Math.max(0,n-index)),141,40+size+i*(size+4),224);
      index+=line.length+1;
    });
    if(n<text.length){g.fillStyle='#e8be68';g.fillRect(141,204,222*n/text.length,2);}
    return true;
  }
  return {c,draw};
}
export function handset(parent){
  const pad=new THREE.Group();parent.add(pad);
  const {c,draw}=lolaScreen();
  const map=new THREE.CanvasTexture(c);map.colorSpace=THREE.SRGBColorSpace;
  map.magFilter=map.minFilter=THREE.NearestFilter;map.generateMipmaps=false;
  function part(geo,options,x,y,z){
    const m=new THREE.Mesh(geo,new THREE.MeshBasicMaterial(options));
    m.position.set(x,y,z);pad.add(m);
  }
  function bar(x,y,z,w,h,d,color){part(new THREE.BoxGeometry(w,h,d),{color},x,y,z);}
  bar(0,0,-.009,.279,.166,.007,0x1a2631);
  for(const s of [-1,1]){
    bar(s*.138,0,-.003,.005,.166,.012,0x61798a);
    bar(0,s*.081,-.003,.272,.004,.012,0x90a7ac);
    bar(s*.133,-.054,-.001,.012,.048,.014,0x243241);
    bar(s*.133,-.035,.006,.008,.003,.001,0xffac55);
  }
  bar(-.142,.032,-.004,.003,.031,.006,0xffab49);
  bar(.142,.044,-.004,.003,.018,.006,0x68fbee);
  part(new THREE.PlaneGeometry(.27,.157),{map,transparent:true,opacity:.94},0,0,0);
  let text='Вада Хизеши. Поиск сообщений…',age=0,mood='neutral';
  pad.respond=(t,emo)=>{text=t;mood=emo;age=0;};
  pad.tick=dt=>{age+=dt;if(draw(text,age,mood))map.needsUpdate=true;};
  pad.tick(0);
  return pad;
}

// One pixel-art bezel around the live inventory. Redraw only on viewport changes.
let bezel, motion;
function drawBezel(){
  const scale=Math.max(1,Math.round(Math.min(innerHeight/470,innerWidth/640)));
  const w=Math.ceil(innerWidth/scale), h=Math.ceil(innerHeight/scale);
  if(bezel.width===w && bezel.height===h)return;
  bezel.width=w;bezel.height=h;
  const g=bezel.getContext('2d');
  const box=(x,y,a,b,c)=>{g.fillStyle=c;g.fillRect(Math.floor(x),Math.floor(y),a,b);};
  const ink='#060a10',dark='#121b25',steel='#405564',lit='#82959c';
  const rim=Math.max(9,Math.min(13,Math.floor(w*.019))), top=Math.max(8,Math.min(11,Math.floor(h*.034)));
  for(const [i,c] of [ink,lit,steel,dark,'#263441'].entries()){
    box(i,3+i,w-2*i,top-3-i,c);box(i,h-top+3,w-2*i,top-3-i,c);
    box(i,3+i,rim-i,h-3-2*i,c);box(w-rim,3+i,rim-i,h-3-2*i,c);
  }
  for(const s of [-1,1]){
    const x=s<0?rim-1:w-rim;
    box(x,top,1,h-2*top+3,ink);
    for(const y of [top+9,h-top-9]){
      const u=s<0?rim/2:w-rim/2;
      box(u-2,y-2,4,4,ink);box(u-1,y-1,2,2,steel);
    }
    for(let i=0;i<5;i++){
      const n=5-i;
      box(s<0?rim:w-rim-n,top+i,n,1,dark);
      box(s<0?rim:w-rim-n,h-top+2-i,n,1,dark);
    }
  }
  const key=(x,len,c)=>{
    box(x,0,len,5,ink);box(x+1,1,len-2,3,steel);box(x+2,1,len-4,1,c);
  };
  key(w*.16,24,lit);key(w*.16+26,24,lit);key(w*.78,30,'#ffa54b');
  const y=Math.floor(h/2),x=Math.floor(rim/2);
  // Recessed lens, a reflected glint and a mechanical side key.
  for(const [r,c] of [[x-1,ink],[x-2,lit],[x-3,ink],[x-4,'#224559']]){
    for(let i=-r;i<=r;i++){
      const half=Math.floor(Math.sqrt(r*r-i*i));
      box(x-half,y+i,half*2+1,1,c);
    }
  }
  box(x-1,y-1,1,1,'#a1f7fa');
  box(w-rim+1,y-16,rim-2,32,ink);
  box(w-rim+2,y-15,rim-4,29,steel);
  box(w-rim+3,y-14,rim-6,27,dark);
  box(w-x-1,y-5,2,10,'#70dbd3');
}
const lift=[
  {transform:'perspective(145vh) translateY(28vh) rotateX(84deg)',offset:0},
  {transform:'perspective(145vh) translateY(10vh) rotateX(52deg)',offset:.33},
  {transform:'perspective(145vh) translateY(0vh) rotateX(8deg)',offset:.72},
  {transform:'perspective(145vh) translateY(0vh) rotateX(-.6deg)',offset:.9},
  {transform:'perspective(145vh) translateY(0vh) rotateX(0deg)'}
];
const reducedPda=matchMedia('(prefers-reduced-motion: reduce)');
export function resetPda(screen){
  if(motion){motion.onfinish=null;motion.cancel();motion=null;}
  screen.classList.remove('pda','pda-moving','pda-exit');
  bezel?.remove();
  removeEventListener('resize',drawBezel);
}
export function raisePda(screen){
  bezel??=document.createElement('canvas');
  bezel.className='pda-frame';bezel.setAttribute('aria-hidden','true');
  screen.append(bezel);screen.classList.add('pda');
  drawBezel();addEventListener('resize',drawBezel);
  if(reducedPda.matches)return;
  screen.classList.add('pda-moving');
  motion=screen.animate(lift,{duration:265,easing:'ease-in-out'});
  motion.onfinish=()=>{
    screen.classList.remove('pda-moving');motion=null;
    screen.dispatchEvent(new Event('pda-ready'));
  };
}
export function lowerPda(screen){
  if(!screen.classList.contains('pda')||reducedPda.matches)return resetPda(screen);
  screen.classList.add('pda-exit','pda-moving');
  if(!motion){
    motion=screen.animate(lift,{duration:265,easing:'ease-in-out'});
    motion.currentTime=265;
  }else if(!motion.currentTime)return resetPda(screen);
  motion.onfinish=()=>resetPda(screen);
  motion.playbackRate=-1.45;
  motion.play();
}
