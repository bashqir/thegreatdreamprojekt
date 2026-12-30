// Испытания электронных замков. Одна попытка использует каждый выбранный модуль один раз.
import { hackSignal } from './hacksignal.js';
export const MULTITOOL_SECONDS = 8;
export const LOCK_SECONDS = [0, 14, 25, 38, 52, 68];
export const PROGRAMS = ['Контакты','Трубы','Кликер','Пароль','Синхронизация'];
const rnd = n => Math.floor(Math.random()*n);
function shuffled(list) {
  const a = [...list];
  for (let i=a.length-1;i>0;--i) {
    const j=rnd(i+1);
    [a[i],a[j]]=[a[j],a[i]];
  }
  return a;
}
export function lockProfile(target, run) {
  if(run.tutorial && target.training==='pipe') return {level:3,rank:0,manualMax:3,seconds:Infinity};
  if(run.tutorial && target.training) return {level:1,rank:0,manualMax:1,seconds:60};
  const depth = Math.floor((run.zoneIdx || 0)/2);
  const base = ({console:1,server:2,safe:3,computer:1,atm:2,cargo_case:2,card_safe:3,wall_cache:2,security_door:3,airlock:4,hack_reader:3,hack_keypad:3})[target.kind] || 1;
  const requested=Number(target.lockLevel || target.prop?.lockLevel);
  const level=Math.min(5,Math.max(1,Math.trunc(requested || base+depth)));
  const rank = Math.min(3,Math.max(0,run.meta?.sankoSkills?.hacking | 0));
  return { level, rank, manualMax:[0,2,3,5][rank], seconds:LOCK_SECONDS[level] };
}
const node = (tag, cls, label='') => {
  const el=document.createElement(tag); el.className=cls; el.textContent=label; return el;
};
function button(label, action) {
  const el=node('button','',label);
  el.type='button'; el.onclick=action; return el;
}
function board(host,n) {
  const grid=node('div','hkBoard');
  grid.style.setProperty('--n',n);
  host.append(grid); return grid;
}
const edges=[1,2,4,8]; // верх, право, низ, лево
function adjacent(i,n,d) {
  if (d===0) return i<n ? -1 : i-n;
  if (d===1) return i%n===n-1 ? -1 : i+1;
  if (d===2) return i>=n*(n-1) ? -1 : i+n;
  return i%n===0 ? -1 : i-1;
}
function line(cell,mask) {
  for (let d=0;d<4;d++)cell.children[d].hidden=!(mask & edges[d]);
}
function segment() {
  const b=button('');
  for(let d=0;d<4;d++)b.append(node('i','branch'));
  return b;
}
// Случайные развороты конца цепочки сохраняют непрерывный путь без пересечений.
export function wiring(level) {
  const n=[0,3,4,4,5,6][level], count=[0,2,3,4,4,5][level];
  const order=Array.from({length:n*n},(_,i)=>Math.floor(i/n)%2 ? i+n-1-2*(i%n) : i);
  for(let k=0;k<n*n*3;k++) {
    if(rnd(2))order.reverse();
    const j=order.indexOf(adjacent(order[0],n,rnd(4)));
    if(j>1)order.unshift(...order.splice(0,j).reverse());
  }
  const sizes=Array(count).fill(3);
  for(let i=3*count;i<n*n;i++)sizes[rnd(count)]++;
  return {n, paths:sizes.map(size=>order.splice(0,size))};
}
function contacts(ctx) {
  const {level,host,info,win,tick}=ctx, {n,paths}=wiring(level);
  const g=board(host,n), cells=[], ends=new Map(), routes=paths.map(()=>[]);
  const colors=['#7ceded','#ffae65','#e992d1','#b1ee71','#a8a2ff'];
  let active=-1, drag=false;
  paths.forEach((p,k)=>{ends.set(p[0],k);ends.set(p.at(-1),k);});
  function paint() {
    let count=0;
    for(const [i,b] of cells.entries()) {
      line(b,0); b.style.color=colors[ends.get(i)]||''; b.classList.remove('lit','current');
    }
    routes.forEach((p,k)=>{
      if(p.length>1 && ends.get(p.at(-1))===k)count++;
      p.forEach((i,j)=>{
        const b=cells[i]; b.style.color=colors[k]; b.classList.add('lit');
        if(k===active && j===p.length-1)b.classList.add('current');
        let mask=0;
        for(let d=0;d<4;d++){
          const to=adjacent(i,n,d);
          if(to===p[j-1] || to===p[j+1])mask|=edges[d];
        }
        line(b,mask);
      });
    });
    info.textContent='Цепи  '+count+' / '+paths.length;
    if(count===paths.length)win();
  }
  function visit(i,start) {
    const p=routes[active], end=ends.get(i);
    if(p && p.includes(i)) {
      p.splice(p.indexOf(i)+1);
    } else if(p && edges.some((_,d)=>adjacent(p.at(-1),n,d)===i) &&
              (end==null || end===active) && !routes.some(r=>r.includes(i))) {
      p.push(i);
      if(end===active)active=-1;
    } else if(start && end!=null) {
      active=end; routes[active]=[i];
    } else return;
    paint(); tick();
  }
  for(let i=0;i<n*n;i++) {
    const b=segment();b.dataset.index=i;b.setAttribute('aria-label','Контакт '+(i+1));
    if(ends.has(i))b.append(node('b','',String(ends.get(i)+1)));
    b.onpointerdown=e=>{if(e.button===0){drag=true;visit(i,true);}};
    b.onclick=e=>{if(!e.detail)visit(i,true);};
    cells.push(b);g.append(b);
  }
  g.onpointermove=e=>{
    if(!drag || !(e.buttons&1))return;
    const b=document.elementFromPoint(e.clientX,e.clientY)?.closest('button');
    if(b && g.contains(b))visit(+b.dataset.index,false);
  };
  g.onpointerup=g.onpointercancel=()=>{drag=false;};
  paint();
}
const rotate = m => ((m<<1)&15)|(m>>3);
export function pipeline(level) {
  const n=[0,3,3,4,5,6][level], start=rnd(n), masks=Array(n*n).fill(0);
  let y=start;
  for(let x=0;x<n;x++) {
    masks[y*n+x]|=8;
    const dest=(x===0 || rnd(3)!==0) ? (y+1+rnd(n-1))%n : y;
    while(y!==dest) {
      const step=Math.sign(dest-y);
      masks[y*n+x]|=step>0?4:1; y+=step;
      masks[y*n+x]|=step>0?1:4;
    }
    masks[y*n+x]|=2;
  }
  const tiles=masks.map(m=>{
    let tile=m || (rnd(2)?3:5);
    for(let i=rnd(4);i>0;i--)tile=rotate(tile);
    return tile;
  });
  // Вход изначально перекрыт даже при удачном случайном раскладе.
  while(tiles[start*n]&8)tiles[start*n]=rotate(tiles[start*n]);
  return {n,start,end:y,tiles,masks};
}
function pipes({host,level,info,tick,win}) {
  const {n,start,end,tiles}=pipeline(level), g=board(host,n);
  const source=start*n, sink=end*n+n-1;
  function flow(){
    const wet=new Set(tiles[source]&8 ? [source] : []);
    for(const i of wet)for(let d=0;d<4;d++){
      const to=adjacent(i,n,d);
      if(to>=0 && tiles[i]&edges[d] && tiles[to]&edges[(d+2)%4])wet.add(to);
    }
    tiles.forEach((m,i)=>{line(g.children[i],m);g.children[i].classList.toggle('lit',wet.has(i));});
    if(wet.has(sink) && tiles[sink]&2)win();
  }
  tiles.forEach((m,i)=>{
    const b=segment(); b.onclick=()=>{tiles[i]=rotate(tiles[i]); tick();flow();};
    b.setAttribute('aria-label','Труба '+(i+1));
    if(i===source || i===sink)b.append(node('strong',i===source?'inlet':'outlet','▶'));
    g.append(b);
  });
  info.textContent='Вход  ▶  Выход';flow();
}
function clicker(ctx) {
  const {host,level,info,tick,win}=ctx;
  const total=5+level*4;
  let charge=0, decay=Infinity;
  ctx.frame=now=>{
    if(now<decay || !charge)return;
    const period=540-level*50;
    const loss=1+Math.floor((now-decay)/period);
    charge=Math.max(0,charge-loss);decay+=loss*period;paint();
  };
  const btn=button('',e=>{
    if(charge>=total)return;
    tick();charge++;decay=performance.now()+1050-level*90;paint();
    if(charge===total)win();
  });
  btn.className='hkPulse';
  const fill=node('i',''),label=node('b','');
  btn.append(fill,label);host.append(btn);
  function paint(){fill.style.height=charge/total*100+'%';label.textContent=Math.floor(charge/total*100)+'%';info.textContent='Импульсы  '+charge+' / '+total;}
  paint();
}
const words=['ВОЛНА','ВЕСНА','ВОРОН','КОРОБ','КОМАР','КОРМА','ФОРМА','ФОРУМ','ПОРОГ','ПОХОД','ПОТОК','МОТОР','ХОЛОД','ГОЛОД','ГОЛОС','КОЛОС','ВОЛОС','ВЫХОД','ПОЕЗД','ПОЛЁТ','ПУЛЬС','ПУЛЬТ','ПУНКТ','ПЛАТА','ЛОТОС','ЛОТОК','ЛИМОН','ТИГРЫ','СЕТКА','ВЕТКА','МЕТКА','МЕТРО','МЕСТО','ТЕСТО','ТЕКСТ'];
function password({host,level,info,tick,win,penalty}) {
  const n=2+2*level, secret=words[rnd(words.length)];
  const score=w=>[...w].filter((c,i)=>secret[i]===c).length;
  const near=shuffled(words.filter(w=>w!==secret && score(w)>0)).slice(0,n-1);
  const options=shuffled([secret,...near,...shuffled(words.filter(w=>w!==secret&&!near.includes(w)))].slice(0,n));
  const box=node('div','hkWords');host.append(box);
  info.textContent='Совпадения по позиции';
  for(const w of options) {
    const b=button('',()=>{
      b.disabled=true;
      if(w===secret){win();return;}
      b.lastChild.textContent=score(w)+'/5';
      if(level<=2)[...b.firstChild.children].forEach((el,i)=>el.classList.toggle('hit',w[i]===secret[i]));
      penalty(1.5+level*.5);
    });
    const text=node('span',''); for(const c of w)text.append(node('i','',c));
    b.append(text,node('small','','·')); box.append(b);
  }
}
function tune({host,level,info,tick,win}) {
  const size=level+3, count=level<3?2:3;
  const goal=[rnd(size),rnd(size),count===3?rnd(size):0];
  const values=goal.map((v,i)=>i<count?(v+1+rnd(size-1))%size:0);
  const scope=node('canvas','hkScope');scope.width=288;scope.height=100;
  const c=scope.getContext('2d');host.append(scope);
  const tracks=[];
  function plot(v,color) {
    c.fillStyle=color;
    for(let i=0;i<288;i++){
      const y=49+Math.round((12+32*v[1]/(size-1))*Math.sin(2*Math.PI*((1+v[0]*.5)*i/288+v[2]/size)));
      c.fillRect(i,y,2,2);
    }
  }
  function draw(){
    c.clearRect(0,0,288,100);c.fillStyle='#06131699';c.fillRect(0,0,288,100);
    c.fillStyle='#153238';
    for(let x=0;x<288;x+=12)c.fillRect(x,0,1,100);
    for(let y=1;y<100;y+=12)c.fillRect(0,y,288,1);
    plot(goal,'#ffca65');plot(values,'#7ceded');
    let correct=0;
    tracks.forEach((meter,i)=>{
      const ok=values[i]===goal[i];if(ok)correct++;
      meter.parentNode.classList.toggle('match',ok);
      meter.textContent=(values[i]+1)+' / '+size;
    });
    info.textContent='Совпадение  '+correct+' / '+count;
    if(correct===count)win();
  }
  for(let i=0;i<count;i++){
    const row=node('div','hkTune'),meter=node('b','');
    const change=d=>{values[i]=(values[i]+d+size)%size;tick();draw();};
    row.append(node('span','',['Частота','Амплитуда','Фаза'][i]),button('−',()=>change(-1)),meter,button('+',()=>change(1)));
    tracks.push(meter);host.append(row);
  }
  draw();
}

const programs=[contacts,pipes,clicker,password,tune];
export function startChallenge(profile, name, sound, finish, screen) {
  const {level,seconds}=profile, order=profile.order || lockOrder(level);
  const overlay=node('div','hkOverlay'),panel=node('section','hkPanel');
  const head=node('header',''),title=node('h2',''),clock=node('time',''),bar=node('div','hkTime');
  const host=node('div','hkPlay'),info=node('div','hkInfo'),steps=node('div','hkSteps');
  const label=node('span','',name+'  /  '+['','I','II','III','IV','V'][level]);
  const exit=button('Отмена',()=>end('cancel'));
  // Keep the timer grid row even on untimed locks, or the board collapses into the title row.
  if(!Number.isFinite(seconds))bar.style.visibility='hidden';
  head.append(label,clock);
  for(const id of order)steps.append(node('i',''));
  const foot=node('footer','');foot.append(info,exit);
  const signal=hackSignal(panel,overlay,screen);
  panel.append(head,bar,steps,title,host,foot);overlay.append(panel);
  document.body.append(overlay);
  let index=0, ctx, ended=false, deadline=performance.now()+seconds*1000, swapAt=0, last='';
  function onKey(e) {
    if(e.code==='Escape'){e.preventDefault();e.stopImmediatePropagation();end('cancel');}
    else if(e.repeat)e.preventDefault();
  }
  window.addEventListener('keydown',onKey,true);
  function close(){
    ended=true;overlay.remove();window.removeEventListener('keydown',onKey,true);
  }
  function end(status) {
    if(ended)return;
    close();finish(status);
  }
  function win(){
    if(ended||swapAt)return;
    if(performance.now()>=deadline){end('timeout');return;}
    steps.children[index].className='done';sound('done');
    if(++index===level){end('success');return;}
    swapAt=performance.now()+420; host.inert=true;info.textContent='Готово';
  }
  function penalty(seconds){
    if(ended||swapAt)return;
    signal.hit();sound('error');if(!Number.isFinite(deadline))return;
    deadline-=seconds*1000;
    info.textContent='−'+seconds+' с';
    if(performance.now()>=deadline)end('timeout');
  }
  function next() {
    swapAt=0;
    const id=order[index];steps.children[index].className='now';
    title.textContent=(index+1)+' / '+level+'   '+PROGRAMS[id];
    host.replaceChildren();host.inert=false;host.dataset.program=id;
    ctx={host,level,info,tick:()=>sound('tick'),win,penalty};
    programs[id](ctx);
  }
  let nextAlarm=0;
  function update(){
    if(ended)return;
    const now=performance.now(),left=deadline-now;
    if(left<=0){end('timeout');return;}
    signal(now,left<=8000);
    if(swapAt && now>=swapAt)next();
    const s=Math.ceil(left/1000);
    const time=!Number.isFinite(s)?'∞':Math.floor(s/60)+':'+String(s%60).padStart(2,'0');
    if(time!==last){last=time;clock.textContent=time;panel.classList.toggle('urgent',s<=8);}
    if(left<=8000 && now>=nextAlarm){
      sound('alarm');nextAlarm=now+(left<3000?340:760);
    }
    if(!swapAt)ctx.frame?.(now);
    if(!Number.isFinite(seconds))return;
    bar.style.transform='scaleX('+left/(1000*seconds)+')';

  }
  next();update();
  return {update,close};
}

// Перед расходом предмета всегда даём выбор, в том числе отмену.
export function chooseHack(name,profile,manual,finish,screen) {
  const overlay=node('div','hkOverlay'),panel=node('section','hkPanel hkChoice');
  const label=node('header','',name+' · ур. '+profile.level);
  const close=()=>{overlay.remove();window.removeEventListener('keydown',onKey,true);};
  function select(mode){close();finish(mode);}
  function onKey(e){
    if(e.code==='Escape'){e.preventDefault();e.stopImmediatePropagation();select('cancel');}
  }
  panel.append(label);
  if(manual)panel.append(button('Вручную · '+(Number.isFinite(profile.seconds)?profile.seconds+' с':'∞'),()=>select('manual')));
  panel.append(button(`Мультитул ×1 · ${MULTITOOL_SECONDS} с · 100%`,()=>select('auto')),button('Отмена',()=>select('cancel')));
  const signal=hackSignal(panel,overlay,screen);
  overlay.append(panel); document.body.append(overlay);
  window.addEventListener('keydown',onKey,true);
  return {close,update(){signal(performance.now());}};
}
export function lockOrder(level) {return shuffled([0,1,2,3,4]).slice(0,level);}
