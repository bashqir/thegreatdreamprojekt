import {loadRaid,saveRaid} from './raid.js';
import { labelHack } from './hackbutton.js';
import { W } from './state.js';
import { audio } from './audio.js';
import { authorize, remoteUnlock } from './raidinv.js';
import { accessCodes, floorPin, scanFloor } from './locks.js';
import { art } from './kiri-art.js';

const apps={files:'Файлы',mail:'Почта',net:'Управление'};
function el(tag,cls='',text=''){
  const n=document.createElement(tag);n.className=cls;n.textContent=text;return n;
}
function btn(text,fn,cls=''){
  const b=el('button',cls,text);b.type='button';
  b.onclick=()=>{audio.play('btn0',{vol:.22});fn();};return b;
}
export function computer(p,L,finish,notes){
  const a=L.account,overlay=el('div','accessOS kiri'),monitor=el('div','kMonitor'),lcd=el('div','kLCD');
  const top=el('div','kStrip'),desk=el('main','kDesk'),bar=el('div','kBar');
  const close=()=>finish('exit');
  const brand=el('div','kBrand','KIRI OS');brand.prepend(art('logo'));
  const time=el('time'),exit=btn('Выйти',close);
  top.append(brand,el('span','','5.2'),time,exit);
  // Один WebP на терминал. Вход и рабочий стол используют одно изображение.
  const wallpaper=el('img','kWallpaper');
  wallpaper.alt='';wallpaper.draggable=false;
  wallpaper.src=new URL('../assets/kiri/'+(Number(a.number)%19)+'.webp',import.meta.url).href;
  lcd.append(wallpaper,top,desk,bar);
  const bezel=el('div','kBezel');bezel.append(el('i'));
  monitor.append(lcd,bezel);overlay.append(monitor);document.body.append(overlay);
  let current='',lastMinute=-1;
  function update(){
    const minute=Math.floor(Date.now()/60000);
    if(lastMinute===minute)return;
    lastMinute=minute;
    const now=new Date(),two=n=>String(n).padStart(2,'0');
    const month=now.getMonth()+1,day=month===2?Math.min(now.getDate(),28):now.getDate();
    time.textContent=two(day)+'.'+two(month)+'.2050   '+now.toTimeString().slice(0,5);
  }
  const hack=btn('',()=>finish('bypass'),'atmOverride');
  function keys(e){
    e.stopImmediatePropagation();
    if(e.code==='Escape'){e.preventDefault();if(current)home();else close();}
  }
  window.addEventListener('keydown',keys,true);
  function frame(icon,title){
    const box=el('div','kWindow'),head=el('div','kHead',title);
    head.prepend(art(icon));head.append(btn('×',current?home:close));
    box.append(head);desk.replaceChildren(box);return box;
  }
  function login(){
    labelHack(hack,L);
    overlay.append(hack);
    const box=frame('key','Вход в систему');box.classList.add('kLogin');
    const form=el('form'),status=el('div','kStatus');
    form.innerHTML='<label>Логин<input autocomplete="off" maxlength="32" spellcheck="false"></label><label>Пароль<input type="password" maxlength="32" autocomplete="new-password"></label>';
    const [user,pass]=form.querySelectorAll('input');
    const submit=el('button','kAccept','Войти');
    status.setAttribute('role','status');
    form.append(status,submit);box.append(form);
    bar.replaceChildren(el('span','','Терминал № '+a.number),el('span','','Локальная сеть'));
    if(L.training){status.textContent='Учебный контур';submit.disabled=user.disabled=pass.disabled=true;}
    else user.focus();
    form.onsubmit=e=>{
      e.preventDefault();
      if(authorize(p,L,{login:user.value.trim().toLowerCase(),pass:pass.value})){
        audio.play('jewel',{vol:.28});home();return;
      }
      audio.play('empty',{vol:.3});status.textContent='Неверный логин или пароль';pass.value='';pass.focus();
    };
  }
  function launch(id){
    current=id;
    for(const b of bar.querySelectorAll('button'))b.classList.toggle('chosen',b.dataset.app===id);
    const box=frame(id,apps[id]);
    if(id==='net')network(box);else reader(box,id);
  }
  function home(){
    hack.remove();current='';scanFloor();desk.replaceChildren();
    bar.replaceChildren(btn('Рабочий стол',home));
    const col=el('div','kIcons');desk.append(col);
    for(const [id,title] of Object.entries(apps)){
      const b=btn(title,()=>launch(id));b.prepend(art(id));col.append(b);
      const short=btn('',()=>launch(id));short.title=title;short.dataset.app=id;short.append(art(id));bar.append(short);
    }
    bar.append(el('span','',a.owner));
    if(L.training)desk.append(el('div','kTask',!W.run.lesson.sluice?'Управление → Шлюз № 04':!a.infoRead?'Файлы → Памятка смены':'Выйди и открой вкладку «Санко»'));
  }
  function collectInfo(button){
    const xp=a.infoXP;
    if(!xp||a.infoRead||!L.spilled)return;
    a.infoRead=true;
    const run=W.run;
    if(L.training){
      if(run.lesson.terminal)return;
      run.lesson.terminal=true;
      run.meta.sankoXP=(run.meta.sankoXP||0)+xp;
    }else if(!W.test){
      const m=loadRaid();
      m.sankoXP=(m.sankoXP||0)+xp;saveRaid(m);run.meta.sankoXP=m.sankoXP;
    }
    audio.cue('buy','btn0',{vol:.5});
    // Break the file row into small, independently delayed pixel tiles.
    const rect=button.getBoundingClientRect(),screen=lcd.getBoundingClientRect();
    const label=el('div','kInfoAward','Полезные сведения: + '+xp+' XP');
    lcd.append(label);
    label.style.left=Math.max(4,Math.min(rect.left-screen.left,screen.width-label.offsetWidth-5))+'px';
    label.style.top=Math.max(label.offsetHeight+12,rect.top-screen.top-label.offsetHeight)+'px';
    label.onanimationend=()=>label.remove();
    button.disabled=true;button.replaceChildren();button.classList.add('kDissolve');
    for(let i=0;i<60;i++){
      const tile=el('i','');tile.style.animationDelay=Math.random()*.38+'s';
      button.append(tile);
    }
    setTimeout(()=>button.remove(),900);
  }
  function reader(box,id){
    const mail=id==='mail',rows=mail?[
      ['Пересменка','Диспетчер','Оставь разовые карты сменщику. Сверяй номер со считывателем, у каждой двери свой ключ.']
    ]:[['service.log','Служба связи','Проверка линии завершена. При отключении связи команды сохраняются до следующего подключения сектора.']];
    if(mail){
      const seen=new Set();
      for(const dev of accessCodes()){
        if(dev.pin!==floorPin()&&!dev.local&&Number(a.number)%3===0)continue;
        const key=dev.nm+' / '+dev.where+' / '+dev.pin;
        if(seen.has(key))continue;
        seen.add(key);
        rows.unshift([dev.nm+' · '+dev.where,'Охрана','Код доступа на текущую смену',dev.pin]);
      }
    }else{
      const [title,text]=notes[Number(a.number)%notes.length];rows.unshift([title+'.txt','Личные файлы',text]);
    }
    if(!mail&&a.infoXP&&!a.infoRead){
      rows.splice(1,0,L.training?
        ['Памятка смены','Оператор затворов','Откройте «Управление», выберите шлюз № 04 и нажмите «Открыть». Зелёная лампа над проходом означает, что затвор поднят. Перед выходом проверьте снаряжение и подготовку.',null,true]:
        ['Полевые записи','Архив техслужбы','При обходе ищите свежие следы на пыли у стен. За съёмными панелями часто оставляют аварийные запасы.',null,true]);
    }
    const split=el('div','kSplit'),list=el('div','kList'),view=el('article');
    const read=a.read||=[];
    const caption=el('div','kCaption',(mail?'Входящие':'Мои документы')+'  /  '+rows.length);
    list.append(caption);split.append(list,view);box.append(split);
    for(const [i,[name,by,text,pin,bonus]] of rows.entries()){
      const marker=name+'|'+(pin||'');
      function select(){
        for(const row of list.querySelectorAll('button'))row.classList.toggle('chosen',row===b);
        if(!read.includes(marker))read.push(marker);
        b.classList.remove('unread');
        view.replaceChildren(el('small','',mail?'От кого   /   '+by:by),el('h3','',name),el('p','',text));
        if(pin)view.append(el('div','kCode','ПИН   '+pin));
        view.scrollTop=0;
        if(bonus){collectInfo(b);caption.textContent='Мои документы  /  '+(rows.length-1);}
      }
      const b=btn(name,select,bonus||mail&&!read.includes(marker)?'unread':'');list.append(b);
      if(!i)select();
    }
  }
  function network(box){
    const tabs=el('div','kTabs'),list=el('div','kDevices');
    const local=btn('Комната',()=>draw(false)),floor=btn('Этаж',()=>draw(true));
    tabs.append(local,floor);box.append(tabs,list);
    function draw(all,keep=false){
      const scroll=keep?list.scrollTop:0;
      local.classList.toggle('chosen',!all);floor.classList.toggle('chosen',all);
      list.replaceChildren();
      function row(loc,name,state,label,disabled,fn){
        const line=el('div','kLine'),b=btn(label,fn);b.disabled=disabled;
        line.append(el('small','',loc),el('span','',name),el('span','kState',state),b);list.append(line);
      }
      if(L.training){
        const l=W.run.lesson;
        row('Здесь','Шлюз № 04',l.sluice?'Открыт':'Закрыт',l.sluice?'Готово':'Открыть',!!l.sluice,()=>{
          l.sluice=true;audio.syn('shutter',{vol:.7});draw(all,true);
        });
      }
      const turrets=W.enemies.some(e=>e.type==='turret'&&!e.dead&&!e.removed);
      if(turrets||all&&W.zone.enemies.includes('turret')){
        const st=all?W.floor:W.room.cell.state,blocked=!all&&W.floor.offline;
        row(all?'Этаж':'Здесь','Защищённые турели',blocked||st.offline?'Выкл.':'Вкл.',st.offline?'Включить':'Отключить',blocked,()=>{st.offline=!st.offline;draw(all,true);});
      }
      for(const c of all?W.floor.cells.values():[W.room.cell])for(const dev of c.state?.network||[]){
        if(dev.local)continue;
        row(c===W.room.cell?'Здесь':c.x+','+c.y,dev.nm,dev.open?'Открыто':'Закрыто',dev.open?'Готово':'Открыть',dev.open,()=>{
          if(remoteUnlock(c,dev))draw(all,true);else audio.play('empty',{vol:.25});
        });
      }
      if(L.training&&W.run.lesson.sluice&&!a.infoRead)list.append(btn('Открыть файлы смены',()=>launch('files')));
      if(!list.children.length)list.append(el('p','','Нет подключённых устройств'));
      list.scrollTop=scroll;
    }
    draw(false);
  }
  update();if(L.spilled)home();else login();
  return {overlay,update,close(){overlay.remove();window.removeEventListener('keydown',keys,true);}};
}