import { W } from './state.js';

// Отдельный буфер терминала. Никаких копий сцены WebGL и собственных таймеров.
function interference(overlay,screen){
  if(!screen)return ()=>{};
  screen.inert=true;
  screen.classList.add('hkDevice');
  screen.classList.remove('withOverride');
  screen.querySelector('.atmOverride')?.remove();
  overlay.prepend(screen);
  // Срезы копируются только один раз. Сдвигаем содержимое дисплея внутри рамки.
  const lcd=screen.querySelector('.atmLCD,.kLCD,.pinLCD')||screen.querySelector('section');
  if(!lcd)return ()=>{};
  const host=document.createElement('div');
  host.className='hkGlass';
  lcd.replaceWith(host);
  host.append(lcd);
  const copies=[];
  for(let i=0;i<2;i++){
    const copy=lcd.cloneNode(true);
    copy.classList.add('hkEcho');copy.setAttribute('aria-hidden','true');
    copy.querySelectorAll('canvas').forEach((el,j)=>el.getContext('2d').drawImage(lcd.querySelectorAll('canvas')[j],0,0));
    host.append(copy);copies.push(copy);
  }
  const noise=document.createElement('canvas');
  noise.width=192;noise.height=132;noise.className='hkStatic';host.append(noise);
  const ctx=noise.getContext('2d'),image=ctx.createImageData(192,132);
  return (t,strong,quiet)=>{
    const rand=n=>Math.floor(Math.random()*n);
    for(let i=0;i<image.data.length;i+=4){
      const v=rand(256);
      image.data[i]=v;image.data[i+1]=Math.min(255,v+32);image.data[i+2]=v;image.data[i+3]=255;
    }
    ctx.putImageData(image,0,0);
    ctx.fillStyle='#b8ffff';ctx.fillRect(0,t*50%137,192,2);
    for(let i=0;i<32;i++)ctx.fillRect(rand(192),rand(132),rand(38),1);
    noise.style.opacity=quiet?.07:strong?.38:.19;
    copies.forEach((copy,j)=>{
      const points=[];
      for(let y=rand(8);y<99;y+=10+rand(9)){
        const end=y+1+rand(strong?8:4);
        points.push('0 '+y+'%','100% '+y+'%','100% '+end+'%','0 '+end+'%');
      }
      copy.style.clipPath='polygon('+points.join(',')+')';
      copy.style.transform='translateX('+(j?-1:1)*(quiet?0:2+rand(strong?12:5))+'%)';
    });
  };
}
export function hackSignal(panel,overlay,screen){
  const distort=interference(overlay,screen);
  const cv=document.createElement('canvas'),g=cv.getContext('2d');
  cv.className='hkSignal';cv.setAttribute('aria-hidden','true');panel.prepend(cv);
  const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
  const tau=Math.PI*2, start=performance.now();
  let last=-Infinity,burst=-1;
  function path(points,color,fill=false){
    g.beginPath();
    for(const [x,y] of points)g.lineTo(Math.round(x)+.5,Math.round(y)+.5);
    if(fill){g.closePath();g.fillStyle=color;g.fill();}
    else{g.strokeStyle=color;g.stroke();}
  }
  function frame(now,urgent=false){
    const tick=Math.floor((now-start)*12/1000);
    if(tick===last)return;
    const w=216,h=270;
    if(cv.width!==w||cv.height!==h){cv.width=w;cv.height=h;}
    else if(reduce&&last>=0)return;
    last=tick;
    const t=reduce?0:tick/12,x=w/2,y=131;
    distort(t,now<burst||t%2.6<.28,W.noFlash||reduce);
    const radius=Math.min(89,x*.81);
    const lit=urgent?'#ff8b67':'#82f8ec',edge=urgent?'#99574e':'#247a83';
    g.fillStyle='#061219e8';g.fillRect(0,0,w,h);
    for(let i=-22;i<=22;i++)path([[x+i*5,174],[x+i*45,h]],'#174047');
    for(let i=0;i<14;i++){
      const v=174+Math.pow((i+t*2)%14,2)*.55;
      path([[0,v],[w,v]],'#174047');
    }
    for(let j=0;j<3;j++){
      const ring=(i)=>{
        const a=tau*i/96+t*(j===0?.37:-.21),r=radius*(1-j*.07);
        const v=Math.sin(a)*r*(j===2?.32:1),u=Math.cos(a)*r;
        return [x+u,y+v+(j===2?u*.27:0)];
      };
      for(let i=0;i<96;i++){
        if(j===0&&i%8!==0||j===1&&i%32>23)continue;
        path([ring(i),ring(i+1)],j===0?lit:edge);
      }
    }
    const a=t*tau/7-.35,cs=Math.cos(a),sn=Math.sin(a),s=radius/88;
    function project([u,v,z]){
      const d=z*cs-u*sn,k=300/(300-d)*s;
      return [x+(u*cs+z*sn)*k,y+(v+d*.19)*k+Math.sin(t*2)*3,d];
    }
    const faces=[];
    function face(points,col){
      const pts=points.map(project);
      faces.push({pts,col,z:pts.reduce((n,p)=>n+p[2],0)/pts.length});
    }
    function solid(points,depth,colors){
      for(const sign of [-1,1])face(points.map(([u,v])=>[u,v,sign*depth]),colors[0]);
      for(let i=0;i<points.length;i++){
        const p=points[i],q=points[(i+1)%points.length];
        face([[...p,depth],[...q,depth],[...q,-depth],[...p,-depth]],colors[1+i%2]);
      }
    }
    const metal=['#53b7bc','#30828e','#184956'];
    for(const k of [-1,1])solid([[k*23,-6],[k*23,-27],[k*14,-27],[k*14,-6]],5,metal);
    const arc=(i,r)=>[Math.cos(i*Math.PI/8)*r,-27-Math.sin(i*Math.PI/8)*r];
    for(let i=0;i<8;i++)solid([arc(i,23),arc(i+1,23),arc(i+1,14),arc(i,14)],5,metal);
    solid([[-30,-12],[30,-12],[35,-7],[35,34],[29,40],[-29,40],[-35,34],[-35,-7]],13,['#104655','#297882','#082a36']);
    for(const k of [-1,1]){
      const key=[[-7,6],[-3,2],[3,2],[7,6],[7,12],[3,16],[5,26],[-5,26],[-3,16],[-7,12]];
      face(key.map(([u,v])=>[u,v,14*k]),lit);
    }
    for(const f of faces.sort((a,b)=>a.z-b.z)){
      path(f.pts,f.col,true);
      path([...f.pts,f.pts[0]],f.col===lit?lit:edge);
    }
    const scan=Math.round((t*56)%178+y-89);
    g.fillStyle='#64ffe613';g.fillRect(0,scan-7,w,7);
    g.fillStyle='#64ffe64d';g.fillRect(0,scan,w,1);
    if(!W.noFlash&&!reduce){
      const tear=now<burst||t%3.8<.19;
      if(tear)for(let i=0;i<6;i++){
        const r=Math.floor(Math.random()*263);
        g.drawImage(cv,0,r,w,4,Math.round(Math.random()*20-10),r,w,4);
      }
      g.fillStyle='#88ffef50';
      for(let i=0;i<(tear?130:26);i++)g.fillRect(Math.random()*w|0,Math.random()*h|0,tear?4:1,1);
    }
  }
  frame.hit=()=>{burst=performance.now()+220;};
  frame(start);
  return frame;
}