import { labelHack } from './hackbutton.js';
import { W } from './state.js';
import { input } from './input.js';
import { audio } from './audio.js';
import { bankScreen } from './atm.js';
import { computer } from './kiri.js';
import { accessMode } from './locks.js';
import { authorize, findCard, hackOptions } from './raidinv.js';
import { Vector3 } from 'three';

const node=(tag,text='',cls='')=>{
  const e=document.createElement(tag);e.className=cls;e.textContent=text;return e;
};
function button(text,action){
  const b=node('button',text);b.type='button';
  b.onclick=()=>{audio.play('btn0',{vol:.25});action();};
  return b;
}
const point=new Vector3();
let hint,wire,focus;
export function clearAccess(){
  if(hint)hint.hidden=wire.hidden=true;
  focus=null;
}
export function accessTick(L,open){
  if(!L){clearAccess();return;}
  if(!hint){
    hint=node('aside','','accessHint');wire=node('i','','accessWire');
    document.body.append(wire,hint);
  }
  if(focus!==L){
    clearAccess();focus=L;
    const {profile}=hackOptions(L);
    const k=input.label('use'), title=L.nm+(L.tag?' / '+L.tag:'');
    hint.replaceChildren(node('strong',title),node('div',L.spilled?'Доступ открыт':L.sealed?'Взлом невозможен':'Замок · ур. '+profile.level),
      node('span',k+'  Взаимодействовать'));
  }
  const pr=L.focusProp||L.prop;
  point.copy(pr.obj?.position||L.pos);
  point.y+=pr.def.h*(pr.s||1)*.55;
  point.project(W.camera);
  hint.hidden=wire.hidden=point.z>1||point.z< -1;
  const x=(1+point.x)*innerWidth/2,y=(1-point.y)*innerHeight/2;
  const w=hint.offsetWidth,h=hint.offsetHeight,dx=Math.min(innerWidth*.12,150);
  const right=x+dx+w<innerWidth-12;
  const left=Math.max(8,Math.min(innerWidth-w-8,right?x+dx:x-dx-w));
  const top=Math.max(8,Math.min(innerHeight-h-8,y-h*.85));
  const a=left+(right?0:w)-x,b=top+h/2-y;
  hint.style.transform='translate('+left+'px,'+top+'px)';
  wire.style.width=Math.hypot(a,b)+'px';
  wire.style.transform='translate('+x+'px,'+y+'px) rotate('+Math.atan2(b,a)+'rad)';
  if(input.pressed('use')){clearAccess();open(L);}
}
const notes=[
  ['Последний рейс','Я всё ещё прихожу к первому поезду. Сегодня на платформе горели все лампы. За стеклом кабины никого. Поезд встал у отметки и ровно через сорок секунд закрыл двери.'],
  ['Архив • смена 07','Не списывай старые терминалы. В день Трагедии они работали отдельно от сети. У нас больше нет других копий.'],
  ['Черновик • маме','Ты просила написать, когда я доберусь. Я у проходной. Твоя карта ещё открывает дверь. На столе лежат очки, а в кружке давно высох чай.']
];
export function terminal(p,L,finish){
  const mode=accessMode(L);
  if(mode==='pin'&&!L.training)return keypad(p,L,finish);
  if(mode==='pc')return computer(p,L,finish,notes);
  if(mode==='bank')return bankScreen(p,L,finish);
  const overlay=node('div','','accessOS'),box=node('section');
  const bar=node('header'),body=node('main'),foot=node('footer'),status=node('div','','status');
  const title=L.nm;
  bar.append(node('strong',title),button('×',()=>finish('exit')));
  box.append(bar,body,status,foot);overlay.append(box);document.body.append(overlay);
  const message=text=>{status.textContent=text;audio.play('empty',{vol:.32});};
  function key(e){
    e.stopImmediatePropagation();
    if(e.code==='Escape'){e.preventDefault();finish('exit');}
  }
  window.addEventListener('keydown',key,true);
  function page(label){
    status.textContent='';foot.replaceChildren();
    body.replaceChildren(node('h2',label));body.scrollTop=0;
  }
  function accepted(value){
    if(!authorize(p,L,value)){message('Доступ отклонён');return;}
    finish('exit');
  }
  function login(){
    page(mode==='card'?'Считыватель карт':'Контроль доступа');
    const {profile,manual,tool}=hackOptions(L);
    const bypass=button('Взлом',()=>finish('bypass'));
    bypass.disabled=L.sealed||(!manual&&!tool);
    foot.append(node('span',L.sealed?'Взлом невозможен':'Замок · ур. '+profile.level),bypass);
    if(!L.sealed&&!manual&&!tool)status.textContent='Нужен навык взлома или мультитул нужного уровня';
    if(L.training){body.append(node('p','Учебный контур'));return;}
    if(mode==='card'){
      body.append(node('output','ID '+L.tag),node('p',findCard(L)?'Разовый ключ найден':'Подходящего ключа нет'),
        button('Приложить карту',()=>findCard(L)?accepted():message('Карта не подходит')));
    }else body.append(node('p','Нет внешнего порта авторизации'));
  }
  login();
  return {overlay,update(){},close(){overlay.remove();window.removeEventListener('keydown',key,true);}};
}

function keypad(p,L,finish){
  const overlay=node('div','','accessOS pinOS withOverride');
  const box=node('div','','pinBox'),lcd=node('div','','pinLCD');
  const state=node('span'),digits=node('div','','pinDigits'),pad=node('div','','pinKeys');
  const hack=button('',()=>finish('bypass'));
  hack.className='atmOverride';
  labelHack(hack,L);
  const close=button('×',()=>finish('exit'));close.title='Закрыть (Esc)';
  const plate=node('div','','pinPlate');
  plate.append(node('b','KIRI'),node('span','KP-04'),node('i'),close);
  const line=node('div','','pinLine');
  state.setAttribute('role','status');
  line.append(state,node('span','PIN'));
  lcd.append(line,digits);
  const slots=Array.from({length:4},()=>node('span'));
  digits.append(...slots);
  const name=node('div',L.nm,'pinName');
  box.append(plate,name,lcd,pad,node('div','','pinGrille'));
  overlay.append(hack,box);document.body.append(overlay);
  let code='',done=false,timer;
  const keys=new Map();
  function paint(text='Введите код',kind=''){
    box.dataset.state=kind;
    state.textContent=text;
    slots.forEach((s,i)=>s.textContent=code[i]??'_');
  }
  function press(k){
    if(done)return;
    if(k==='OK'){
      if(code.length<4){paint('Нужно 4 цифры','error');audio.play('empty',{vol:.25});return;}
      if(authorize(p,L,code)){
        done=true;hack.disabled=true;paint('Открыто','open');
        audio.play('btn1',{vol:.35});timer=setTimeout(()=>finish('exit'),360);return;
      }
      code='';paint('Неверный код','error');audio.play('empty',{vol:.32});return;
    }
    if(k==='←')code=code.slice(0,-1);
    else if(code.length<4)code+=k;
    paint();
  }
  for(const k of [...'123456789','←','0','OK']){
    const b=button(k,()=>press(k));
    if(k==='←')b.title='Стереть (Backspace)';
    if(k==='OK')b.title='Подтвердить (Enter)';
    keys.set(k,b);pad.append(b);
  }
  function key(e){
    e.stopImmediatePropagation();
    if(e.code==='Escape'){e.preventDefault();finish('exit');return;}
    const k=e.key==='Enter'?'OK':e.key==='Backspace'?'←':e.key;
    const b=keys.get(k);
    if(!b||e.ctrlKey||e.altKey||e.metaKey)return;
    e.preventDefault();
    if(!e.repeat&&!done){
      b.animate([{transform:'translateY(.09em)',filter:'brightness(1.35)'},{}],130);
      b.click();
    }
  }
  paint();window.addEventListener('keydown',key,true);
  return {overlay,update(){},close(){clearTimeout(timer);overlay.remove();window.removeEventListener('keydown',key,true);}};
}
