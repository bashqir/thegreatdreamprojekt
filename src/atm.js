import { labelHack } from './hackbutton.js';
import { audio } from './audio.js';
import { withdraw } from './locks.js';
import { authorize } from './raidinv.js';

// Рисуем заставку дисплея один раз в родном разрешении терминала.
let artwork;
function skyline(){
  if(artwork)return artwork;
  const canvas=document.createElement('canvas');
  canvas.width=288;canvas.height=61;
  const g=canvas.getContext('2d');
  let seed=127;
  const rand=n=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296*n)|0;
  const rect=(x,y,w,h,c)=>{g.fillStyle=c;g.fillRect(x|0,y|0,w,h);};
  const ink='#071833',light='#85fbf8';
  ['#102555','#153975','#195395','#2478b0','#47a8c9','#90dbdb'].forEach((c,i)=>rect(0,i*9,288,16,c));
  for(let i=0;i<58;i++)rect(90+rand(198),rand(34),rand(14)+1,1,'#93edff3b');
  for(let y=-15;y<=15;y++){
    const r=Math.floor(Math.sqrt(238-y*y));
    if(y<5||y%3)rect(213-r,23+y,r*2+1,1,y<0?'#ffe9b2':'#ff967c');
  }
  for(let x=95;x<259;x++){
    const d=Math.abs(185-x),h=19+Math.floor(Math.max(0,d-4)*.69);
    rect(x,h,1,55,x<184?'#24518a':'#3386b0');
    if(d<15)rect(x,h,1,Math.max(0,7-Math.floor(d*.38)+rand(3)),x<184?'#90d4ed':'#fff1c8');
  }
  for(let layer=0;layer<3;layer++){
    for(let x=80;x<288;){
      const w=4+rand(6+layer*4),y=38+layer*7-rand(9)-Math.floor(Math.max(0,Math.abs(x-197)-30)*rand(7)*.09);
      const c=['#22659c','#14396b',ink][layer];
      rect(x,y,w,61-y,c);rect(x+2,y-2,3,2,c);
      if(rand(3)===0){rect(x+2,y-6,1,6,c);rect(x+2,y-6,1,1,'#ff836e');}
      for(let j=y+2;j<60;j+=3)for(let k=x+1;k<x+w-1;k+=3)
        if(rand(3))rect(k,j,2,1,rand(6)?['#5bb1d1','#44c4df',light][layer]:'#ffce93');
      x+=w+1;
    }
  }
  for(const [x,y,w] of [[152,14,9],[247,10,12],[262,18,14]]){
    rect(x,y,w,60,ink);rect(x+2,y-3,w-4,3,ink);rect(x+4,y-8,1,7,ink);rect(x+4,y-9,1,1,'#ff9b7c');
    for(let j=y+2;j<55;j+=3)rect(x+1,j,w-3,1,rand(4)?'#2987ad':light);
    rect(x+w-2,y+2,1,26,'#ff9078');
  }
  rect(0,55,288,6,ink);
  for(let x=120;x<288;x+=13)rect(x,56,8,1,'#44b1d6');
  for(let x=232;x<288;x++)for(const y of [0,4])rect(x,16+y-((x-250)**2)/100,1,1,ink);
  rect(278,1,2,55,ink);rect(272,6,14,2,ink);rect(274,10,10,1,ink);
  for(let y=0;y<61;y++){
    const x=143-(y*.56|0);
    rect(0,y,x,1,'#0b244b');
    for(let j=0;j<20;j++)if(rand(20)>j)rect(x+j,y,1,1,'#0b244b');
  }
  // Две вершины логотипа AOI.
  for(let i=0;i<19;i++){
    rect(23-(i*.68|0),16+i,6,1,light);
    rect(26+(i*.68|0),16+i,6,1,light);
    if(i>9)rect(25-((i-10)*.65|0),16+i,6,1,'#ffd582');
  }
  return artwork=canvas;
}
export function bankScreen(p,L,finish){
  const a=L.account,overlay=document.createElement('div');
  overlay.className='accessOS bank';
  overlay.innerHTML=`
    <div class="atmShell" role="dialog" aria-modal="true" aria-label="AOI Bank">
      <div class="atmRim"><i></i><span>AOI &nbsp; / &nbsp; AT-08</span><b></b></div>
      <div class="atmLCD">
        <div class="atmSky"><strong>AOI BANK</strong><small>アオイ銀行</small></div>
        <main></main>
        <div class="atmBase"><span></span><button class="leave">Выйти</button></div>
      </div>
      <div class="atmSlot"><i></i></div>
    </div>`;
  const q=s=>overlay.querySelector(s),body=q('main'),line=q('.atmBase span');
  const sound=(id='btn0')=>audio.play(id,{vol:.32,rev:0});
  q('.atmSky').prepend(skyline());
  document.body.append(overlay);
  const exit=()=>finish('exit');
  q('.leave').onclick=exit;
  const hack=document.createElement('button');
  hack.className='atmOverride';
  const key=e=>{
    e.stopImmediatePropagation();
    if(e.code==='Escape'){e.preventDefault();exit();}
  };
  window.addEventListener('keydown',key,true);
  function login(){
    labelHack(hack,L);
    hack.onclick=()=>{if(!L.spilled)finish('bypass');};
    overlay.append(hack);
    overlay.classList.add('withOverride');
    body.innerHTML=`
      <form>
        <h2>Вход в банк</h2>
        <label>Логин<input required autocomplete="off" maxlength="32" spellcheck="false" autocapitalize="off"></label>
        <label>Пароль<input required type="password" inputmode="numeric" autocomplete="new-password" maxlength="32"></label>
        <button class="go">Войти</button>
      </form>
      <div class="atmKeys"></div>
      <div class="atmMsg" role="status"></div>`;
    line.textContent='Счёт № '+a.number;
    const [user,pass]=body.querySelectorAll('input'),msg=q('.atmMsg');
    let active=user;
    for(const field of [user,pass]){
      field.onfocus=()=>{active=field;};
      field.oninput=()=>{msg.textContent='';};
    }
    const pad=q('.atmKeys');
    for(const k of [...'123456789','С','0','←']){
      const b=document.createElement('button');b.textContent=k;
      if(k==='С'||k==='←')b.setAttribute('aria-label',k==='С'?'Очистить':'Стереть цифру');
      b.onclick=()=>{
        sound();active.focus();msg.textContent='';
        const i=active.selectionStart,j=active.selectionEnd;
        if(k==='С')active.value='';
        else if(k==='←')active.setRangeText('',i===j?Math.max(0,i-1):i,j,'end');
        else if(active.value.length<32||i!==j)active.setRangeText(k,i,j,'end');
      };
      pad.append(b);
    }
    q('form').onsubmit=e=>{
      e.preventDefault();
      if(authorize(p,L,{login:user.value.trim().toLowerCase(),pass:pass.value})){sound('jewel');account();return;}
      sound('empty');msg.textContent='Неверный логин или пароль';pass.value='';pass.focus();
    };
    user.focus();
  }
  function account(){
    hack.remove();
    overlay.classList.remove('withOverride');
    const balance=a.balance*5;
    line.textContent='Счёт № '+a.number;
    body.innerHTML=`
      <div class="atmAccount">
        <h2>Текущий счёт</h2>
        <div class="atmHolder"><small></small><strong></strong></div>
        <div class="atmBalance"><span>Доступно</span><strong></strong></div>
        <button class="go">Снять всё</button>
      </div>`;
    q('.atmHolder small').textContent=a.human?'Владелец':'Серийный номер андроида';
    q('.atmHolder strong').textContent=a.owner;
    q('.atmBalance strong').textContent=balance+' у.е.';
    const b=q('.go');
    if(!balance){b.disabled=true;b.textContent='Средства сняты';return;}
    b.onclick=()=>{
      if(!a.balance||!overlay.isConnected)return;
      withdraw(L);
      if(a.balance)return;
      sound('coin');
      q('.atmSlot').classList.add('paid');
      body.innerHTML=`<div class="atmReceipt"><h2>Заберите наличные</h2>
        <div>Выдано <strong></strong></div><div>Остаток <b>0 у.е.</b></div>
        <button class="go">Завершить</button></div>`;
      q('.atmReceipt strong').textContent=balance+' у.е.';
      q('.leave').hidden=true;
      q('.go').onclick=exit;
      q('.go').focus({preventScroll:true});
    };
  }
  if(L.spilled)account();else login();
  return {overlay,update(){},close(){overlay.remove();window.removeEventListener('keydown',key,true);}};
}