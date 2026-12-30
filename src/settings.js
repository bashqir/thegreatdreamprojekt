import { input, bindings, ACTIONS, keyName } from './input.js';
import { PIX, setUiScale } from './pixui.js';

const tabs = [
  ['video','Изображение','M1 2H15V12H1ZM5 15H11M8 12V15'],
  ['audio','Звук','M1 6H4L8 2V14L4 10H1ZM11 5V11M14 3V13'],
  ['mouse','Мышь','M5 1H11L13 3V12L11 15H5L3 12V3ZM3 7H13M8 1V7'],
  ['keys','Управление','M1 3H15V13H1ZM3 6H5M7 6H9M11 6H13M4 10H12'],
];
const fields = {
  video:[['fs','Полный экран при запуске'],['ui','Масштаб интерфейса',[[0,'Авто'],[1,'×1'],[2,'×2'],[3,'×3'],[4,'×4']]],
    ['fog','Дымка',[[.6,'Лёгкая'],[1,'Густая']]],['noflash','Без мерцания и вспышек']],
  audio:[['vol','Общая громкость',.05],['mus','Музыка',.05],['hum','Гул техники',.05]],
  mouse:[['sens','Чувствительность',.0001],['inv','Инверсия по вертикали']],
};
const labels = Object.assign({},...ACTIONS.map(([,group])=>group));
const el=(tag,cls,text)=>{const e=document.createElement(tag);e.className=cls;if(text!=null)e.textContent=text;return e;};
function button(text,fn,cls='') {
  const b=el('button',cls,text); b.type='button'; b.onclick=fn; return b;
}
export function settingsPanel(set, defaults, apply, click, back) {
  const root=document.getElementById('settingsScr'), q=s=>root.querySelector(s);
  const nav=q('nav'), body=q('.prefBody'), modal=q('dialog'), reset=q('.prefReset');
  const jumps=el('div','prefJumps');
  nav.after(jumps);
  let tab='video', capture=null;
  function refresh(keep=false) {
    const top=keep?body.scrollTop:0;
    body.replaceChildren();
    jumps.replaceChildren();
    for(const b of nav.children) b.setAttribute('aria-selected',b.dataset.tab===tab);
    reset.textContent=tab==='keys'?'Сбросить клавиши':'Сбросить раздел';
    if(tab==='keys') drawKeys();
    else for(const [id,title,options] of fields[tab]) {
      const row=el('div','prefRow'), name=el('span','',title);
      row.append(name); body.append(row);
      if(Array.isArray(options)) {
        const choices=el('div','prefChoice');
        for(const [value,text] of options) {
          const b=button(text,()=>{
            if(id==='ui') setUiScale(value); else set[id]=value;
            apply(id); click();
            for(const other of choices.children) other.setAttribute('aria-pressed',other===b);
          });
          b.setAttribute('aria-pressed',(id==='ui'?(PIX.mul||0):set[id])===value);
          b.setAttribute('aria-label',title+' '+text);
          choices.append(b);
        }
        row.append(choices);
      } else if(options) {
        const range=el('input',''), out=el('output',''), box=el('div','prefRange');
        range.type='range'; range.min=id==='sens'?.0006:0; range.max=id==='sens'?.006:1;
        range.step=options; range.value=set[id]; range.setAttribute('aria-label',title);
        const sync=()=>{
          out.textContent=id==='sens'?(+range.value*1000).toFixed(1).replace('.',','):Math.round(range.value*100)+'%';
          range.setAttribute('aria-valuetext',out.textContent);
          range.style.setProperty('--level',100*(range.value-range.min)/(range.max-range.min)+'%');
        };
        range.oninput=()=>{set[id]=+range.value;sync();apply(id);};
        range.onchange=click;
        const step=dir=>{if(dir>0)range.stepUp();else range.stepDown();range.oninput();click();};
        const less=button('−',()=>step(-1)),more=button('+',()=>step(1));
        less.setAttribute('aria-label',title+' меньше');more.setAttribute('aria-label',title+' больше');
        box.append(less,range,more,out); row.append(box); sync();
      } else {
        const b=button('',()=>{set[id]=!set[id];sync();apply(id);click();},'prefSwitch');
        const sync=()=>{b.setAttribute('aria-checked',!!set[id]); b.textContent=set[id]?'Вкл':'Выкл';};
        b.setAttribute('role','switch'); b.setAttribute('aria-label',title); sync(); row.append(b);
      }
    }
    body.scrollTop=top;
  }
  function drawKeys() {
    for(const [title,group] of ACTIONS) {
      const h=el('div','prefGroup',title);
      jumps.append(button(title,()=>{body.scrollTop=h.nextElementSibling.offsetTop-h.offsetHeight;click();}));
      h.append(el('span','','Основная'),el('span','','Вторая'));body.append(h);
      for(const [id,label] of Object.entries(group)) {
        const row=el('div','prefKey');row.append(el('span','',label));
        bindings.keys(id).forEach((code,slot)=>{
          const b=button(keyName(code),()=>listen(id,slot));
          b.disabled=code==='Escape';
          b.setAttribute('aria-label',label+' '+(slot?'вторая':'основная')+' '+keyName(code));
          row.append(b);
        });
        body.append(row);
      }
    }
  }
  let pending=null;
  function closeModal(){pending=null;capture=null;modal.close();input.clear();}
  function ask(title,detail,actions) {
    modal.replaceChildren(el('h2','',title),el('p','',detail));
    const box=el('div','prefActions');
    box.append(button('Отмена',closeModal));
    for(const [name,fn] of actions)box.append(button(name,fn));
    modal.append(box);
    if(!modal.open)modal.showModal();
  }
  function listen(id,slot) {
    const pair=bindings.keys(id);
    const commit=code=>{
      const ok=bindings.set(id,slot,code);
      closeModal();refresh(true);click();
      if(!ok)ask('Ошибка сохранения','Настройки действуют до перезагрузки.',[]);
    };
    ask(labels[id],'Нажмите клавишу или кнопку мыши',pair[slot]&&pair[1-slot]?[['Убрать',()=>commit('')]]:[]);
    capture=code=>{
      if(!bindings.valid(code)) {q('dialog p').textContent='Клавиша недоступна';return;}
      const owner=bindings.owner(code);
      if(owner && owner[0]!==id) {
        capture=null;
        const old=pair[slot] || (!bindings.keys(owner[0])[1-owner[1]] && pair[1-slot]);
        if(old==='Escape'){ask('Клавиша занята',labels[owner[0]],[]);return;}
        const msg=keyName(code)+' → '+labels[id]+'\n'+(old?keyName(old)+' → ':'')+labels[owner[0]]+(old?'':' без '+keyName(code));
        ask('Клавиша занята',msg,[[old?'Поменять':'Переназначить',()=>commit(code)]]);
      } else commit(code);
    };
  }
  function select(id){tab=id;refresh();}
  for(const [id,title,path] of tabs){
    const b=button(title,()=>{click();select(id);});
    b.dataset.tab=id;b.setAttribute('role','tab');
    b.insertAdjacentHTML('afterbegin','<svg viewBox="0 0 16 16" aria-hidden="true"><path d="'+path+'"/></svg>');
    nav.append(b);
  }
  reset.onclick=()=>ask(reset.textContent+'?',tabs.find(t=>t[0]===tab)[1],[['Сбросить',()=>{
    if(tab==='keys')bindings.reset();
    else {
      for(const [id] of fields[tab]) if(id==='ui')setUiScale(0);else set[id]=defaults[id];
      apply();
    }
    closeModal();refresh();click();
  }]]);
  const leave=()=>{input.clear();click();back();};
  q('#bSetBack').onclick=leave;
  addEventListener('keydown',e=>{
    if(!root.classList.contains('on'))return;
    if(e.code==='Escape'||capture) {
      e.stopImmediatePropagation();e.preventDefault();
      if(e.repeat)return;
      if(e.code==='Escape')modal.open?closeModal():leave();
      else capture(e.code);
    } else if(e.code==='Tab') e.stopImmediatePropagation();
  },true);
  addEventListener('mousedown',e=>{
    if(!capture || (e.button===0 && e.target.closest?.('dialog button')))return;
    e.preventDefault();e.stopImmediatePropagation();
    pending={fn:capture,button:e.button};
  },true);
  addEventListener('mouseup',e=>{
    if(!pending || pending.button!==e.button)return;
    const {fn}=pending;
    pending=null;
    if(modal.open && fn===capture)fn('Mouse'+e.button);
  },true);
  addEventListener('blur',()=>{pending=null;});
  modal.oncancel=e=>{e.preventDefault();closeModal();};
  return id=>{input.clear();select(id||tab);};
}
