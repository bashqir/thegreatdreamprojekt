// Последние километры. Карты и постановка правятся в редакторах, здесь только правила урока.
import * as THREE from 'three';
import { W } from './state.js';
import { dlgOf } from './storydata.js';
import { audio } from './audio.js';
import { input } from './input.js';
import { newUid } from './loot.js';
import { starterCase } from './raidinv.js';
import { loadRaid,saveRaid,gunToItem } from './raid.js';

import { lessonStage, decorateLesson, escapeTarget } from './prologue-stage.js';
import { guide, hideGuide, pointAt, guided } from './prologue-ui.js';

const H=W.hooks, vec=(x,y,z)=>new THREE.Vector3(x,y,z);
const stock=(id,n=1)=>({uid:newUid(),id,n,r:0,x:0,y:0});
let t;
function remark(key){
  if(t.seen.has(key)||t.time<(t.quietUntil||0))return;
  const line=dlgOf('pro_radio')?.nodes?.[key]?.text;
  if(!line)return;
  t.seen.add(key);t.quietUntil=t.time+4;
  H.allyBark('hero',line,3);
}
H.lessonStage=lessonStage;
H.hideLesson=()=>{ hideGuide();t=null;W.hpFloor=0; };
H.lessonRope=(e,i)=>{
  if(e.def.fly)return;
  const land=e.pos.clone(),anchor=land.clone().setY(W.room.H||12);
  const line=new THREE.Mesh(new THREE.CylinderGeometry(.032,.032,1,6),new THREE.MeshBasicMaterial({color:0x211c22}));
  W.room.group.add(line);
  e.arrive={kind:'rope',t:0,dur:2.5+i*.47,lane:{anchor},land};
  (W.room.lines ||= []).push({line,e,land,anchor});
};
function checkpoint(room){
  if(W.storyPreview)return;
  const m=loadRaid(),p=W.player,r=W.run;
  if(!m.story || m.story.intro==='done')return;
  m.story.prologue={room,slots:p.slots,inv:r.inv,bar:r.lesson.bar,
    coins:r.coins,terminal:r.lesson.terminal,sluice:r.lesson.sluice,xp:r.meta.sankoXP,skills:r.meta.sankoSkills};
  saveRaid(m);
}
H.tutorialRoom=cell=>{
  hideGuide();
  const id=cell.tplName,R=W.room;
  t={id,time:0,seen:new Set(),exit:vec(0,1,-R.hd),stage:decorateLesson(id,R)};
  W.hpFloor=id==='pro_echo' ? .1 : 0;
  checkpoint(id);
  if(id==='pro_pipe'){
    t.door=R.locks.find(l=>l.kind==='airlock');
    if(t.door)t.door.training='pipe';
  }
  if(id==='pro_watch'){
    t.box=starterCase(vec(1.3,0,-6),0,[
      gunToItem({id:'pistol',affixes:['calibrated']}),gunToItem({id:'epistol'}),
      stock('ammo',50),stock('medkit'),stock('can_coffee'),stock('grenade')]);
  }
  if(id==='pro_control'){
    t.pc=R.locks.find(l=>l.kind==='computer');
    if(t.pc){t.pc.training=true;t.pc.hackOrder=[0];t.pc.account.infoXP=1500;}
  }
  if(id==='pro_spill'){
    t.tool=starterCase(vec(3,0,-33),0,[stock('multitool')]);
    t.tool.nm='Комплект';
    audio.play('siren_echo',{vol:.36});
  }
};
H.lessonClear=()=>{
  const xp=W.room.pendingXP||0;
  if(!xp||W.room.cell.xpPaid)return;
  W.room.cell.xpPaid=true;
  W.run.meta.sankoXP+=xp;t.reward=xp;t.rewardEnd=t.time+5;
};
H.lessonTerminal=()=> 'Пост оператора · доступ открыт';
const inventory=()=>Object.values(W.run.inv).flatMap(g=>g.items);
function missingGun(){
  const items=inventory(),guns=Object.values(W.player.slots);
  return ['pistol','epistol'].find(id=>!items.some(i=>i.gun===id)&&!guns.some(g=>g?.id===id));
}
const unbound=()=>['pistol','epistol'].find(id=>!W.run.lesson.bar.some(i=>i?.gun===id));
const nextSkill=()=>['athletics','oneHand'].find(k=>!W.run.meta.sankoSkills[k]);
H.lessonReady=()=>{
  if(t.id==='pro_pipe')return !!t.door?.spilled;
  if(t.id==='pro_watch')return !missingGun()&&!unbound()&&!!W.player.gun();
  if(t.id==='pro_control')return W.run.lesson.sluice&&W.run.lesson.terminal&&!nextSkill();
  return t.id!=='pro_road'||t.jumped;
};
function keyFor(id){
  const i=W.run.lesson.bar.findIndex(it=>it?.id===id||it?.gun===id);
  return i<0?null:'w'+(i+1)%10;
}
const names={pistol:'пистолет',epistol:'электропистолет'};
H.lessonInventory=guided(()=>{
  if(!t)return;
  const ask=(txt,selector,keys=[])=>guide('СНАРЯЖЕНИЕ',txt,keys,selector);
  if(['pro_watch','pro_spill'].includes(t.id) && document.querySelector('#ri_invPanel')?.dataset.view!=='inv')
    return ask('Вернись к вещам.','#ri_invPanel .ktab[data-t="inv"]');
  const item=it=>it?'#invScr .iitem[data-uid="'+it.uid+'"]':'';
  const empty='#ri_gunRack [data-hotbar]:not(.bound)';
  const held=document.querySelector('.iitem.ghost')?.dataset.uid;
  const dragging=it=>it && String(it.uid)===held;
  const bind=(it,nm)=>dragging(it)?ask('Отпусти над свободной ячейкой.',empty):
    ask('Перетащи '+nm+' на панель внизу.',item(it)||empty);
  if(t.id==='pro_watch'){
    const missing=missingGun(),free=unbound();
    if(missing)return ask(t.box.spilled?'Закрой рюкзак и подбери оружие.':'Закрой рюкзак и разбей контейнер ногой.','',['inv']);
    if(free)return bind(inventory().find(o=>o.gun===free),names[free]);
    if(!keyFor('can_coffee')&&inventory().some(it=>it.id==='can_coffee'))
      return bind(inventory().find(o=>o.id==='can_coffee'),'кофе');
  }
  if(t.id==='pro_control'&&W.run.lesson.terminal&&nextSkill()){
    const k=nextSkill(),tab='#invScr .ktab[data-t="sanko"]';
    if(!document.querySelector(tab+'.on'))return ask('Открой вкладку «Санко». В файле нашлось 1500 XP.',tab);
    const sel='[data-skill="'+k+'"] .skbuy';
    return guide('ОБНОВЛЕНИЕ',k==='athletics'?'Выбери «Атлетика». Перекат станет быстрее.':'Улучши владение одноручным оружием. Проверь отдачу в следующем зале.',[],sel);
  }
  if(t.id==='pro_spill'&&!keyFor('can_coffee')&&inventory().some(it=>it.id==='can_coffee'))
    return bind(inventory().find(o=>o.id==='can_coffee'),'кофе');
  return ask('Вернись к маршруту.','',['inv']);
});
function travel(txt='Следуй к следующему проходу.'){
  guide('МАРШРУТ',txt,[]);pointAt(t.exit,'Выход');
}
function watch(){
  if(missingGun()){
    if(W.player.pos.distanceTo(t.box.pos)<8)remark('sight');
    if(!t.box.spilled){
      guide('ПОСТ ОХРАНЫ','Разбей замки контейнера ударами ноги.',['kick']);
      pointAt(t.box.pos,'Контейнер');
    } else {
      const dropped=W.room.floor.find(f=>f.rec.it.gun===missingGun());
      guide('ПОСТ ОХРАНЫ','Подбери оружие с пола.',['use']);
      if(dropped)pointAt(dropped.mesh.position,'Оружие');
    }
    return;
  }
  if(unbound())return guide('БЫСТРЫЙ ДОСТУП','Назначь оба пистолета на панель внизу.',['inv']);
  if(!W.player.gun())return guide('ПРОВЕРКА ОРУЖИЯ','Достань пистолет. Номер совпадает с ячейкой внизу.',[keyFor('pistol')]);
  remark('armed');travel('Проверь коридор за постом охраны.');
}
function control(){
  const l=W.run.lesson;
  if(!t.pc?.spilled||!l.sluice||!l.terminal){
    const outside=W.player.pos.x<1.6;
    if(t.time>1&&!t.pc?.spilled)remark('terminal');
    const task=!t.pc?.spilled?'Войди в кабинет справа. На компьютере выбери «Взлом» и соедини контакты.':
      !l.sluice?'В «Управлении» открой затвор шлюза № 04.':'Открой «Файлы» и прочти «Памятку смены».';
    pointAt(outside?vec(1.7,1,1):t.pc?.pos,outside?'Пост оператора':'Компьютер');
    return guide('ШЛЮЗ № 04',task,['use']);
  }
  remark('learn');
  if(nextSkill())return guide('ПОЛУЧЕНО 1500 XP','Открой вкладку «Санко». Улучши атлетику и владение одноручным оружием.',['inv']);
  travel('Затвор поднят. Возвращайся в трубу и иди к сбросу.');
}
function fight(p){
  if(!W.room.locked){
    if(t.id==='pro_echo'){t.exit.set(8,1,W.player.pos.z>-9?-10:-W.room.hd);if(!(t.time<t.rewardEnd))return travel('К посту оператора ведёт правая труба.');}
    if(t.time<t.rewardEnd)return travel('Зал зачищен. За всех противников начислено '+t.reward+' XP.');
    return travel();
  }
  if(t.time>.4)remark(t.id==='pro_cistern'?'drop':'drone');
  if(t.id==='pro_cistern')return hideGuide();
  if(p.hp<55 && inventory().some(it=>it.id==='medkit'))return guide('ПОВРЕЖДЕНИЯ','Используй аптечку из рюкзака, чтобы восстановить корпус.',['heal']);
  for(const a of ['aim','fire','reload','kick'])if(input.held(a))t.seen.add(a);
  const enemy=W.enemies.find(e=>!e.dead&&e.def.fly);
  if(enemy&&!t.seen.has('fire'))pointAt(enemy.pos,'Оса');
  if(!t.seen.has('fire'))return guide('КОНТАКТ','Возьми Осу на прицел и стреляй.',['aim','fire']);
  if(!t.seen.has('reload')&&p.gun()?.id==='pistol'&&p.stats.ammo>0)return guide('МАГАЗИН','Перезарядись за колонной.',['reload']);
  if(p.gun()?.id!=='epistol')return guide('РЕЗЕРВ','Электропистолет сам восстанавливает заряд.',[keyFor('epistol')]);
  guide('БЛИЖНИЙ БОЙ','Оттолкни подошедшего робота пинком.',['kick']);
}
H.tutorialTick=guided(dt=>{
  if(!t || W.run.lesson.finishing)return;
  const p=W.player,z=p.pos.z;
  if(p.dead)return hideGuide();
  t.time+=dt;
  t.stage?.(dt,t.time);
  for(const {line,e,anchor,land} of W.room.lines||[]){
    const h=e.arrive?anchor.y-land.y:Math.max(0,line.scale.y-dt*9);
    line.scale.y=h;line.visible=h>.01;line.position.copy(anchor);line.position.y-=h/2;
  }
  switch(t.id){
    case 'pro_road':
      if(t.jumped)return;
      if(p.pos.x>=101 && Math.abs(z+58)<1.9){
        t.jumped=true;hideGuide();H.bridgeCut();return;
      }
      if(z<=-42 || t.ambush){
        t.ambush=true;
        const [x,lane]=escapeTarget(p.pos.x);
        pointAt(vec(x,1,lane),x>=101?'Водосброс 04':'К проходу');
        if(p.pos.x<10)return guide('ГВАРДЕЕЦ','Направо! Уходи по эстакаде.',['sprint']);
        if(p.pos.x<95)return guide('ОБРЫВ','Меняй полосу перед провалами.',['left','right']);
        return guide('ВОДОСБРОС 04','К обрыву! Внизу вода.',['sprint']);
      }
      pointAt(vec(0,1,-55),'Перекрёсток');
      if(z>51)return guide('ПОГОНЯ','Беги к перекрёстку. Осмотрись мышью.',['up','left','down','right']);
      if(z>38){
        pointAt(vec(1,0,38),'Ограждение');
        return guide('ПРЕПЯТСТВИЕ','Прыгни на ходу, чтобы перемахнуть.',['roll']);
      }
      if(z>0)return guide('ПОГОНЯ','Держи спринт, чтобы набрать скорость.',['sprint']);
      return guide('МАНЁВР','На свободном месте эта же клавиша запускает перекат.',['roll']);
    case 'pro_pipe':{
      const branch=t.door?.pos.z??(20-W.room.hd);
      const pile=W.room.collectorHeaps?.find(o=>z>=o.z-.15&&z<o.z+9);
      if(pile && !p.parkour){
        pointAt(pile,'Завал');
        return guide('ПАРКУР','У самого завала нажми прыжок на ходу.',['roll']);
      }
      if(t.door?.spilled){
        if(p.pos.x>4 && z>branch-13){hideGuide();return pointAt(vec(8,1,branch-15),'Шлюз');}
        return travel();
      }
      if(z<branch+11 && t.door){
        pointAt(t.door.pos,'Гермодверь');
        return guide('ВЗЛОМ','Открой панель и выбери «Взлом».',['use']);
      }
      return hideGuide();
    }
    case 'pro_watch':
      
      return watch();
    case 'pro_echo':case 'pro_cistern':return fight(p);
    case 'pro_control':return control();
    case 'pro_spill':{
      if(t.time>.4)remark(p.spdT>0?'boost':'spill');
      pointAt(t.exit,'Насосный зал');
      if(z< -25&&z> -37&&t.tool.G.items.length){pointAt(t.tool.pos,'Мультитул');return guide('БОКОВОЙ ШЛЮЗ','Разбей контейнер. Внутри мультитул для сейфа.',['kick']);}
      if(z< -25 && z> -37){
        const lock=W.room.locks.find(l=>l.kind===(p.pos.x<0?'wall_cache':'card_safe'));
        if(lock&&!lock.spilled){
          pointAt(lock.pos,lock.kind==='wall_cache'?'Трещина':'Сейф');
          return guide('НЕОБЯЗАТЕЛЬНО',lock.kind==='wall_cache'?'Гранатой можно вскрыть тайник. Отойди перед броском.':'Подойди к сейфу и выбери мультитул. Не отходи восемь секунд.',[lock.kind==='wall_cache'?'inv':'use']);
        }
      }
      if(p.quickItem)return guide('РАСХОДНИК','Используй предмет в руке.',['fire']);
      if(inventory().some(it=>it.id==='can_coffee'))return guide('АВАРИЙНЫЙ СБРОС',keyFor('can_coffee')?'Достань кофе. Сейчас пригодится разгон.':'Назначь кофе на хотбар, чтобы ускориться.',[keyFor('can_coffee')||'inv']);
      return travel('Беги к насосному залу. На разгоне можно разбивать ящики.');
    }
    case 'pro_tracks':
      if(!W.room.breached){
        if(W.room.fullPockets)return guide('ГРАНАТА','Освободи место в карманах или рюкзаке для гранаты.',['inv']);
        pointAt(vec(0,1.5,-8.65),'Трещина в бетоне');
        if(z>4)return guide('ОТСТОЙНИК','Пройди между резервуарами к дальней стене.',[]);
        return guide('ХРУПКАЯ СТЕНА','Брось гранату к основанию стены и отойди от взрыва.',['bomb']);
      }
      if(z< -10.7){hideGuide();H.finishLesson();return;}
      pointAt(vec(0,1,-11),'Пролом');return guide('ПРОХОД','Загляни за стену.',[]);
  }
});
