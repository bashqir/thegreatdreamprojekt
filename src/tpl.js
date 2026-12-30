// Ручные шаблоны из редактора уровней (editor.html):
//   data/rooms/<зона>/<имя>.json  — комната: размер, пол/стены, предметы, префабы, точки врагов и босса
//   data/floors/<зона>/<имя>.json — этаж: клетки, двери, типы комнат, какие шаблоны где стоят
//   data/links.json               — переходы между зонами (перекрывает LINKS из zones.js)
// Один и тот же код ставит предметы и в редакторе, и в игре — что видно в редакторе, то и будет.
import { PROPS } from './props.js';
import { frame, buildHouse, HOUSES, plot, chairsAround, LAYER, barRack } from './prefabs.js';
import { picSeed } from './atlas.js';
import { addRelief } from './relief.js';
import { campsite, tower, fallen, boulders, wreck, wagon } from './lay_forest.js';
import { apartmentBlock, garageRow, playground, carRow, trashSpot, laundry, stall } from './lay_town.js';
import { stack, containerRow, cargo, portCrane } from './lay_port.js';
import { danchi, apato, mansion, officeBlock, glassTower, zakkyo } from './lay_japan.js';
import { overpass, bridge } from './lay_bridge.js';
import { neonSign, neonTube, cyberWallF, securityPostF, hackNookF, augClinicF, serverRowF, neonAlleyF, billboardF } from './neon.js';
import { signGantry, signPost, speedSign, kmPost } from './signs.js';
import { addRoad, buildRoads, roadItem } from './roads.js';
import { modelItem } from './umodels.js';
import { buildBuilding } from './building.js';
import { DIRS, OPP, prepCell, PEACE_TYPES } from './floorgen.js';
import { makeRng, RNG } from './util.js';
import * as THREE from 'three';
import { mat } from './ps1.js';
import { LINKS } from './zones.js';

const PI = Math.PI;
export const hex = (c, d = 0xffffff) => (c == null || c === '' ? d : typeof c === 'number' ? c : parseInt(String(c).replace('#', ''), 16));

// типы комнат этажа (как в floorgen) — для фильтра шаблонов и редактора этажей
export const ROOM_TYPES = {
  start: 'Старт', normal: 'Обычная', tut: 'Обучение (мирная)', transit: 'Переход между зонами', boss: 'Босс', arena: 'Арена (волны)', champion: 'Логово чемпиона', mutator: 'Мутатор',
  nest: 'Мобильный фабрикатор', hives: 'Сборочный узел', duel: 'Дуэль', switches: 'Рубильники', timedfight: 'Бой на время', columns: 'Колонны',
  corridor: 'Коридор', colonnade: 'Колоннада', lshape: 'Г-образная', tshape: 'Т-образная', cross: 'Крест', mini: 'Малая',
  shop: 'Лавка', wshop: 'Оружейная', vending: 'Автоматы', treasure: 'Сокровищница', secret: 'Секретная', vault: 'Хранилище',
  trap: 'Ловушка', mystery: 'Загадка', sacrifice: 'Алтарь', quiet: 'Привал', forge: 'Мастерская', augment: 'Импланты', point: 'Точка высадки', big: 'Большой участок',
};

// ---------------------------------------------------------------- префабы для палитры
// fn(B, x, z, rotDeg, o) — ставит группу; opts — настраиваемые поля в редакторе
const HOUSE_NM = { izba: 'Минка', hut: 'Малая минка', dacha: 'Усадьба с энгавой', banya: 'Купальня офуро', saray: 'Склад кура', hunter: 'Горный дом ямагоя', forester: 'Дом лесничего', cabin: 'Домик рёкана' };
const KIND = { key: 'kind', nm: 'Товар', type: 'sel', list: [['shop', 'Лавка'], ['wshop', 'Оружие']], def: 'shop' };
import { railLine } from './lay_depot.js';
import { metroTunnel } from './metro-tunnel.js';
import { escWidth } from './escalator.js';
export const PREFABS = {};
const pf = (id, nm, g, fn, opts = []) => { PREFABS[id] = { id, nm, g, fn, opts }; };
// В редакторе видна машина в середине маршрута. Начало и конец задаёт длина.
for (const [id,title,model] of [['drive_car','Проезд машины','car_sedan'], ['drive_semi','Проезд фуры','fleet_semi']]) {
  pf(id,title,'Дороги и мосты',(B,x,z,r,o)=>{
    const yaw=r*Math.PI/180, half=Math.max(4,(+o.span || 40)/2);
    const route={yaw,half,speed:Math.max(1,+o.speed || 12),pause:Math.max(1,+o.pause || 10)};
    B.put(model,x,z,yaw-(id==='drive_semi'?Math.PI/2:0),{on:true,force:true,y:B.yOff||0,route});
  },[{key:'span',nm:'Длина пути, м',type:'num',def:40,min:8,max:160,step:1},
     {key:'speed',nm:'Скорость, м/с',type:'num',def:12,min:1,max:32,step:1},
     {key:'pause',nm:'Пауза, с',type:'num',def:10,min:1,max:120,step:1}]);
}
pf('crane_pallet','Подвес с кирпичом','Стройка',(B,x,z,r,o)=>{
  B.put('bricks',x,z,r*Math.PI/180,{on:true,force:true,y:(B.yOff||0)+5.1,craneLoad:true});
});
// эскалатор: шахта за проёмом в ближайшей стене (вниз — в темноту, вверх — к свету)
export function escalatorAt(B, x, z, o = {}) {
  const d = [z + B.hd, B.hw - x, B.hd - z, x + B.hw], side = d.indexOf(Math.min(...d)), c = side % 2 ? z : x;
  const lanes = Math.max(1, Math.min(3, +o.lanes || 2)), W2 = escWidth(lanes) / 2 + 0.25, len = side % 2 ? B.d : B.w;
  const cc = Math.max(-len / 2 + W2 + 0.3, Math.min(len / 2 - W2 - 0.3, c));
  (B.wallGaps ||= []).push({ side, a: cc - W2, b: cc + W2, h: Math.min(B.H - 0.2, +o.h || 3.4), esc: { dir: o.dir || 'down', lanes, run: +o.run || 16, running: o.running !== false, wall: o.wall || undefined } });
  // перед входом — свободно (не ставить туда реквизит)
  const inX = [0, -2, 0, 2][side], inZ = [2, 0, -2, 0][side], ex = side % 2 ? (side === 1 ? B.hw : -B.hw) + inX : cc, ez = side % 2 ? cc : (side === 0 ? -B.hd : B.hd) + inZ;
  B.rect(ex, ez, side % 2 ? 4 : W2 * 2, side % 2 ? W2 * 2 : 4, (k) => { if (!B.occ[k]) B.occ[k] = 2; });
}
pf('escalator', 'Эскалатор', 'Метро', (B, x, z, r, o) => escalatorAt(B, x, z, o),
  [{ key: 'dir', nm: 'Куда', type: 'sel', list: [['down', 'вниз, к поездам (в темноту)'], ['up', 'вверх, в город (к свету)']], def: 'down' },
    { key: 'lanes', nm: 'Ленты', type: 'num', def: 2, min: 1, max: 3, step: 1 }, { key: 'run', nm: 'Длина, м', type: 'num', def: 16, min: 6, max: 40, step: 1 },
    { key: 'running', nm: 'Работает', type: 'bool', def: true }, { key: 'h', nm: 'Высота проёма', type: 'num', def: 3.4, min: 2.6, max: 6, step: 0.1 }]);
pf('metro_tunnel', 'Тоннель выхода из депо', 'Метро', metroTunnel, [
  { key:'len', nm:'Длина, м', type:'num', def:12, min:8, max:48, step:1 },
  { key:'arrival', nm:'Высадка Санко', type:'bool', def:true }
]);
pf('rail', 'Путь метро', 'Метро', (B, x, z, r, o) => railLine(B, x, z, r, o),
  [{ key: 'len', nm: 'Длина, м', type: 'num', def: 20, min: 4, max: 200, step: 1 }, { key: 'portal', nm: 'Тоннели в торцевых стенах', type: 'bool', def: false },
    { key: 'contact', nm: 'Контактный рельс', type: 'sel', list: [[-1, 'с одной стороны'], [1, 'с другой'], [0, 'нет']], def: -1, numeric: true },
    // поезда по этому пути (рейд; в депо — свои линии): путь тогда идёт от стены до стены, в торцах — тоннели
    { key: 'trains', nm: 'Поезда', type: 'sel', list: [['', 'не ездят'], ['pass', 'проходят без остановки'], ['stop', 'останавливаются — станция']], def: '' },
    { key: 'edge', nm: 'Платформа', type: 'sel', list: [[0, 'нет'], [1, 'с одной стороны'], [-1, 'с другой']], def: 0, numeric: true }]);
for (const t of Object.keys(HOUSES)) pf('house_' + t, HOUSE_NM[t] || t, 'Дома', (B, x, z, r) => buildHouse(B, t, x, z, r));
pf('plot', 'Японский дом с садом', 'Дома', (B, x, z, r, o) => plot(B, x, z, r, o.w || 18, o.d || 18, { house: o.house || undefined }),
  [{ key: 'w', nm: 'Ширина', type: 'num', def: 18, min: 14, max: 26, step: 1 }, { key: 'd', nm: 'Глубина', type: 'num', def: 18, min: 14, max: 26, step: 1 },
    { key: 'house', nm: 'Дом', type: 'sel', list: [['', 'Случайный'], ...['izba', 'dacha', 'hunter', 'forester'].map((t) => [t, HOUSE_NM[t]])], def: '' }]);
pf('apartment', 'Хрущёвка', 'Город', (B, x, z, r, o) => apartmentBlock(B, x, z, r, o.len || 26, o.depth || 10, o.floors || 5, { tex: o.tex || undefined }),
  [{ key: 'len', nm: 'Длина', type: 'num', def: 26, min: 10, max: 60, step: 1 }, { key: 'depth', nm: 'Глубина', type: 'num', def: 10, min: 6, max: 16, step: 1 }, { key: 'floors', nm: 'Этажей', type: 'num', def: 5, min: 1, max: 9, step: 1 },
    { key: 'tex', nm: 'Стены', type: 'sel', list: [['', 'Случайно'], ['brick', 'Кирпич'], ['brick_white', 'Белый кирпич'], ['plaster', 'Штукатурка'], ['concrete', 'Бетон']], def: '' }]);
// японские дома и офисы (lay_japan.js) — фон без входа, фасад смотрит в +z
const N = (key, nm, def, min, max, step = 1) => ({ key, nm, type: 'num', def, min, max, step });
const S = (key, nm, list) => ({ key, nm, type: 'sel', list: [['', 'Случайно'], ...list], def: '' });
pf('jp_danchi', 'Данти — панельный дом (団地)', 'Япония: жильё', (B, x, z, r, o) => danchi(B, x, z, r, o),
  [N('len', 'Длина', 36, 16, 60), N('floors', 'Этажей', 5, 2, 8), S('rail', 'Балконы', [['concrete', 'Бетонный парапет'], ['mixed', 'Бетон и перила'], ['rail', 'Решётка']]), N('num', 'Номер корпуса (0 — любой)', 0, 0, 99)]);
pf('jp_apato', 'Апато — двухэтажка с галереей (アパート)', 'Япония: жильё', (B, x, z, r, o) => apato(B, x, z, r, o),
  [N('units', 'Квартир на этаже', 4, 2, 8), S('wall', 'Стены', [['cream', 'Кремовая штукатурка'], ['beige', 'Бежевая штукатурка'], ['siding', 'Сайдинг'], ['tile', 'Плитка']])]);
pf('jp_mansion', 'Мансён — многоэтажка в плитке (マンション)', 'Япония: жильё', (B, x, z, r, o) => mansion(B, x, z, r, o),
  [N('len', 'Длина', 26, 14, 48), N('floors', 'Этажей', 8, 4, 15), S('tile', 'Плитка', [['beige', 'Бежевая'], ['brown', 'Коричневая'], ['gray', 'Серая'], ['white', 'Белая']])]);
pf('jp_zakkyo', 'Дзаккё — узкий дом с вывесками (雑居ビル)', 'Япония: жильё', (B, x, z, r, o) => zakkyo(B, x, z, r, o),
  [N('len', 'Ширина', 7, 5, 12), N('depth', 'Глубина', 14, 8, 20), N('floors', 'Этажей', 7, 3, 12)]);
pf('jp_office', 'Офисное здание (オフィスビル)', 'Япония: офисы', (B, x, z, r, o) => officeBlock(B, x, z, r, o),
  [N('len', 'Длина', 24, 12, 48), N('depth', 'Глубина', 16, 10, 30), N('floors', 'Этажей', 7, 3, 16),
    S('style', 'Остекление', [['ribbon', 'Ленточное'], ['grid', 'Сетка с рёбрами'], ['punched', 'Отдельные окна']]), S('skin', 'Отделка', [['tile', 'Бежевая плитка'], ['granite', 'Гранит'], ['panel', 'Металл'], ['brown', 'Коричневая плитка']])]);
pf('jp_tower', 'Стеклянная башня', 'Япония: офисы', (B, x, z, r, o) => glassTower(B, x, z, r, o),
  [N('len', 'Ширина', 24, 16, 40), N('depth', 'Глубина', 24, 16, 40), N('floors', 'Этажей', 22, 8, 45),
    S('glazing', 'Остекление', [['auto','Авто'], ['blue','Синее'], ['smoke','Дымчатое'], ['aqua','Бирюзовое']])]);
// эстакады и мосты: кладут свой настил (deck) — за его краем пола нет, внизу декорации нижнего уровня
pf('overpass', 'Эстакада (настил на опорах)', 'Дороги и мосты', (B, x, z, r, o) => overpass(B, x, z, r, o),
  [N('len', 'Длина', 40, 8, 256), N('lanes', 'Полос', 2, 1, 6), S('barrier', 'Ограждение', [['jersey', 'Бетонный отбойник'], ['rail', 'Металлическое']]), { key: 'lamps', nm: 'Фонари', type: 'bool', def: true }, N('step', 'Шаг опор', 16, 8, 40), N('depth', 'Высота над землёй (0 — как в комнате)', 0, 0, 40)]);
PREFABS.overpass.deck = true;
pf('bridge', 'Мост', 'Дороги и мосты', (B, x, z, r, o) => bridge(B, x, z, r, o),
  [N('len', 'Длина', 36, 8, 256), N('width', 'Ширина', 7, 3, 20), S('style', 'Конструкция', [['truss', 'Фермы'], ['arch', 'Арка']]), { key: 'water', nm: 'Река внизу', type: 'bool', def: true }, N('depth', 'Высота над землёй (0 — как в комнате)', 0, 0, 40)]);
PREFABS.bridge.deck = true;
// дорожные знаки: строки указателя через «;», в строке — название, расстояние и стрелка: «ГОРОД 12 →»
const SLINES = (v, def) => String(v || def).split(';').map((x) => x.trim()).filter(Boolean);
const SCOL = S('color', 'Цвет', [['green', 'Зелёный (скоростная)'], ['blue', 'Синий (обычная)']]);
pf('sign_gantry', 'Указатели над дорогой (рама)', 'Дороги и мосты', (B, x, z, r, o) => signGantry(B, x, z, r, { span: o.span || 14, color: o.color || 'green', signs: [o.s1, o.s2, o.s3].filter(Boolean).map((t) => ({ lines: SLINES(t) })).concat(o.s1 || o.s2 || o.s3 ? [] : [{ lines: ['ГОРОД 12 →', 'ПОРТ 31 ↑'] }]) }),
  [N('span', 'Пролёт', 14, 4, 40), { key: 's1', nm: 'Указатель 1', type: 'text', def: 'ГОРОД 12 →; ПОРТ 31 ↑' }, { key: 's2', nm: 'Указатель 2', type: 'text', def: '' }, { key: 's3', nm: 'Указатель 3', type: 'text', def: '' }, SCOL]);
pf('sign_post', 'Указатель у обочины', 'Дороги и мосты', (B, x, z, r, o) => signPost(B, x, z, r, { lines: SLINES(o.text, 'ГОРОД 12 →'), w: o.w || 3.2, color: o.color || 'green' }),
  [{ key: 'text', nm: 'Строки (через ;)', type: 'text', def: 'ГОРОД 12 →' }, N('w', 'Ширина', 3.2, 1.2, 8, 0.2), SCOL]);
pf('speed_sign', 'Ограничение скорости', 'Дороги и мосты', (B, x, z, r, o) => speedSign(B, x, z, r, { v: o.v || 60 }), [N('v', 'Скорость', 60, 5, 130, 5)]);
pf('km_post', 'Километровый столбик', 'Дороги и мосты', (B, x, z, r, o) => kmPost(B, x, z, r, { v: o.v ?? 12 }), [N('v', 'Километр', 12, 0, 999)]);
// неон: вывеска и трубка (ставятся у стены, лицом в комнату)
const NCOL = S('col', 'Цвет', [['pink', 'Розовый'], ['cyan', 'Голубой'], ['yellow', 'Жёлтый'], ['green', 'Кислотный'], ['purple', 'Фиолетовый'], ['orange', 'Оранжевый']]);
pf('neon_sign', 'Неоновая вывеска', 'Неон', (B, x, z, r, o) => neonSign(B, x, z, r, { ...o, text: o.text || undefined, vertical: !!o.vertical, y: o.h || undefined }),
  [{ key: 'text', nm: 'Текст', type: 'text', def: '' }, NCOL, { key: 'vertical', nm: 'Столбиком', type: 'bool', def: false }, N('h', 'Высота центра', 2.4, 0.6, 12, 0.1)]);
pf('neon_tube', 'Неоновая трубка', 'Неон', (B, x, z, r, o) => neonTube(B, x, z, r, { ...o, y: o.h || undefined }),
  [N('len', 'Длина', 4, 0.5, 20, 0.5), NCOL, N('h', 'Высота', 2.6, 0.2, 12, 0.1)]);
// кибер 2050-го: наборы у стены (локально +z — в комнату)
pf('cyber_wall', 'Стена-соты с терминалом', 'Кибер', (B, x, z, r, o) => cyberWallF(B, frame(B, x, z, r), { len: o.len || 6 }), [N('len', 'Длина', 6, 2, 30, 1)]);
pf('security_post', 'Пост охраны', 'Кибер', (B, x, z, r) => securityPostF(B, frame(B, x, z, r)));
pf('hack_nook', 'Уголок хакера', 'Кибер', (B, x, z, r) => hackNookF(B, frame(B, x, z, r)));
pf('aug_clinic', 'Клиника имплантов', 'Кибер', (B, x, z, r) => augClinicF(B, frame(B, x, z, r)));
pf('server_row', 'Ряд серверов с неоном', 'Кибер', (B, x, z, r, o) => serverRowF(B, frame(B, x, z, r), { n: o.n || 6 }), [N('n', 'Стоек', 6, 2, 20, 1)]);
pf('neon_alley', 'Неоновый фасад (вывески, голограммы)', 'Кибер', (B, x, z, r, o) => neonAlleyF(B, frame(B, x, z, r), { len: o.len || 8, y: o.h || undefined }), [N('len', 'Длина', 8, 3, 40, 1), N('h', 'Высота нижних', 2.6, 1, 12, 0.1)]);
pf('billboard', 'Рекламный щит', 'Кибер', (B, x, z, r, o) => billboardF(B, frame(B, x, z, r),o));
pf('garages', 'Ряд гаражей', 'Город', (B, x, z, r, o) => garageRow(B, x, z, r, o.n || 4), [{ key: 'n', nm: 'Боксов', type: 'num', def: 4, min: 1, max: 10, step: 1 }]);
pf('playground', 'Детская площадка', 'Город', (B, x, z, r) => playground(B, x, z, r));
pf('carrow', 'Парковка', 'Город', (B, x, z, r, o) => carRow(B, x, z, r, o.n || 4), [{ key: 'n', nm: 'Мест', type: 'num', def: 4, min: 1, max: 12, step: 1 }]);
pf('trash', 'Мусорка за стенкой', 'Город', (B, x, z, r) => trashSpot(B, x, z, r));
pf('laundry', 'Бельевые верёвки', 'Город', (B, x, z, r) => laundry(B, x, z, r));
pf('stall', 'Рыночный прилавок', 'Город', (B, x, z, r) => stall(B, x, z, r));
pf('campsite', 'Стоянка у костра', 'Лес', (B, x, z, r) => campsite(B, x, z, r));
pf('tower', 'Охотничья вышка', 'Лес', (B, x, z, r) => tower(B, x, z, r));
pf('fallen', 'Бурелом', 'Лес', (B, x, z, r) => fallen(B, x, z, r));
pf('boulders', 'Валуны', 'Лес', (B, x, z, r) => boulders(B, x, z, r));
pf('wreck', 'Сгоревшая машина', 'Лес', (B, x, z, r) => wreck(B, x, z, r));
pf('wagon', 'Кибитка торговца', 'Лавки', (B, x, z, r, o) => { wagon(B, x, z, r, o.kind || 'shop'); const F = frame(B, x, z, r); const [vx, vz] = F.pt(0, 1.75); B.vendor = { x: vx, z: vz, rot: F.th, kind: o.kind || 'shop' }; }, [KIND]);
pf('counter', 'Прилавок с продавцом', 'Лавки', (B, x, z, r, o) => shopCounter(B, x, z, r, o.kind || 'shop'), [KIND]);
pf('stack', 'Штабель контейнеров', 'Порт', (B, x, z, r, o) => stack(B, x, z, r, o.h || 2), [{ key: 'h', nm: 'Ярусов', type: 'num', def: 2, min: 1, max: 4, step: 1 }]);
pf('controw', 'Ряд контейнеров', 'Порт', (B, x, z, r, o) => containerRow(B, x, z, r, o.n || 4, o.h || 3), [{ key: 'n', nm: 'Штабелей', type: 'num', def: 4, min: 1, max: 12, step: 1 }, { key: 'h', nm: 'Ярусов до', type: 'num', def: 3, min: 1, max: 4, step: 1 }]);
pf('cargo', 'Груз на поддонах', 'Порт', (B, x, z, r) => cargo(B, x, z, r));
pf('crane', 'Портальный кран', 'Порт', (B, x, z, r, o) => portCrane(B, x, z, r, o.boom || 14), [{ key: 'boom', nm: 'Стрела', type: 'num', def: 14, min: 4, max: 24, step: 1 }]);
pf('bar_rack', 'Стойка с бухлом', 'Бар и клуб', (B, x, z, r, o) => barRack(B, x, z, r, o),
  [{ key: 'mix', nm: 'На полках', type: 'sel', list: [['mix', 'пиво внизу, выше спиртное'], ['liquor', 'только спиртное'], ['beer', 'только пиво'], ['soda', 'газировка и энергетики']], def: 'mix' },
    { key: 'fill', nm: 'Заполнено', type: 'num', def: 0.85, min: 0.2, max: 1, step: 0.05 },
    { key: 'neon', nm: 'Неон полок', type: 'sel', list: [['pink', 'розовый'], ['cyan', 'голубой'], ['violet', 'фиолетовый']], def: 'pink' }]);
pf('dining', 'Стол со стульями', 'Наборы', (B, x, z, r, o) => { const t = frame(B, x, z, r).put(o.table || 'table', 0, 0, 0); if (t) chairsAround(B, t, o.chair || 'chair', o.n ?? 4); },
  [{ key: 'table', nm: 'Стол', type: 'sel', list: [['table', 'Обычный'], ['table_cloth', 'Со скатертью'], ['table_round', 'Круглый'], ['steel_table', 'Железный']], def: 'table' }, { key: 'n', nm: 'Стульев', type: 'num', def: 4, min: 0, max: 4, step: 1 }]);
pf('bedset', 'Кровать с тумбочкой', 'Наборы', (B, x, z, r, o) => { const F = frame(B, x, z, r); const id = o.bed || 'bed'; const d = PROPS[id]; F.put(id, 0, 0, 0); const n = F.put('nightstand', d.w / 2 + 0.32, -d.d / 2 + 0.24, 0); if (n) B.on('lamp_table', n, 0, 0); },
  [{ key: 'bed', nm: 'Кровать', type: 'sel', list: [['bed', 'Одна'], ['bed_double', 'Двуспальная'], ['bunk', 'Двухъярусная'], ['hospital_bed', 'Больничная']], def: 'bed' }]);
pf('office2050','Голографическое рабочее место','Офис 2050',(B,x,z,r)=>{
  const f=frame(B,x,z,r); f.put('holo_desk',0,0); f.put('office_chair',0,1,0);
});
pf('office_cleaner','Пылесос с базой','Офис 2050',(B,x,z,r,o)=>frame(B,x,z,r).put('cleaner_dock',0,0,0,{radius:o.radius}),
  [{key:'radius',nm:'Радиус уборки, м',type:'num',def:8,min:2,max:24,step:1}]);
pf('officeset', 'Рабочее место', 'Наборы', (B, x, z, r) => { const F = frame(B, x, z, r); const d = F.put('desk', 0, 0, 0); if (d) { B.on('monitor', d, 0, -0.12); B.on('keyboard', d, 0, 0.15); } F.put('office_chair', 0, 0.75, 0); });
pf('kitchen', 'Кухня в ряд', 'Наборы', (B, x, z, r) => { const F = frame(B, x, z, r); F.put('fridge', -1.85, 0, 0); F.put('kcab', -0.95, 0.04, 0); F.put('ksink', -0.05, 0.04, 0); F.put('stove', 0.85, 0.04, 0); F.put('kcab_drawer', 1.75, 0.04, 0); });
pf('sandbags', 'Баррикада из мешков', 'Наборы', (B, x, z, r, o) => { const F = frame(B, x, z, r); const n = o.n || 3, w = PROPS.sandbags.w; for (let i = 0; i < n; i++) F.put('sandbags', (i - (n - 1) / 2) * w, 0, 0); },
  [{ key: 'n', nm: 'Секций', type: 'num', def: 3, min: 1, max: 8, step: 1 }]);
pf('pallets', 'Штабель поддонов', 'Наборы', (B, x, z, r, o) => { const F = frame(B, x, z, r); for (let k = 0; k < (o.h || 4); k++) F.put('pallet', 0, 0, 0, { y: k * 0.14 }); },
  [{ key: 'h', nm: 'Высота', type: 'num', def: 4, min: 1, max: 10, step: 1 }]);
pf('fence', 'Забор (ряд секций)', 'Наборы', (B, x, z, r, o) => { const F = frame(B, x, z, r); const n = o.n || 4, w = PROPS.fence.w; for (let i = 0; i < n; i++) if (!(o.hole && i === Math.floor(n / 2))) F.put('fence', (i - (n - 1) / 2) * w, 0, 0); },
  [{ key: 'n', nm: 'Секций', type: 'num', def: 4, min: 1, max: 20, step: 1 }, { key: 'hole', nm: 'Дыра посередине', type: 'bool', def: false }]);

// прилавок у стены: локальный z=0 — стена за спиной продавца, покупатели со стороны +z
const NEON = { shop: ['#5affd0', 0x5affd0, 'ЛАВКА'], wshop: ['#ff5a3a', 0xff5a3a, 'ОРУЖИЕ'] };
function shopCounter(B, x, z, r, t) {
  const F = frame(B, x, z, r), indoor = B.indoor;
  const [neonCss, neonHex, word] = NEON[t] || NEON.shop;
  const c1 = F.put('checkout', -1.05, 2.35, 180), c2 = F.put('checkout', 1.05, 2.35, 180);
  for (const c of [c1, c2]) if (c) { B.on(B.pick(['can', 'bottle', 'radio', 'lamp_table']), c, -.5, 0); B.on(t === 'wshop' ? 'ammo_box' : B.pick(['can', 'books', 'plant_small']), c, .45, 0); }
  F.put('crate', -2.6, 2.35, 0); F.put('crate', 2.6, 2.35, 0);
  F.put('shelf_metal', -2.3, 0.35, 0); F.put('shelf_metal', 2.3, 0.35, 0);
  if (t === 'wshop') { F.put('gas_mask_rack', 0, 0.2, 0); F.put('mil_crate', -3.9, 1.1, 90); F.put('mil_crate', 3.9, 1.1, 90); }
  else { F.put('fridge', -3.9, 0.5, 0); F.put('box', 3.8, 0.6, 0); F.put('box', 3.9, 1.3, 0); }
  F.light(0, 1.9, { y: indoor ? B.H - .2 : 2.9, col: 0xffc890, i: 1.9, d: 7.5, fixture: indoor ? 'hanging_bulb' : false });
  F.light(0, 0.6, { y: 2.4, col: neonHex, i: 1.3, d: 5.5 });
  F.label(word, 0, indoor ? Math.min(B.H - 0.45, 2.55) : 2.6, 0.08, 0, { w: 192, h: 40, size: 20, pw: 2.6, ph: 0.55, bg: '#0a0612', border: neonCss, fg: neonCss });
  const [vx, vz] = F.pt(0, 1.45); B.vendor = { x: vx, z: vz, rot: F.th, kind: t };
}

// настройки дороги поверх профиля (пусто — как в профиле)
export function roadOver(it) {
  const o = {};
  if (+it.lanes > 0) o.lanes = +it.lanes;
  if (it.side !== undefined && it.side !== '' && it.side !== null) o.side = +it.side;
  if (it.lamps === false) o.lamps = 0;
  if (it.cross === false) o.cross = false;
  if (it.lights === false) o.lights = false;
  if (+it.park > 0) o.park = Math.min(1, +it.park);
  if (it.bins) o.bins = true;
  if (it.block) o.block = true;
  return o;
}
// ---------------------------------------------------------------- один элемент шаблона
// X, Z, R — мировое место и поворот (градусы) с учётом поворота всего шаблона; k — четверти поворота шаблона
export function placeItem(B, it, X, Z, R, k = 0) {
  // Убежище: элемент виден только при нужном уровне модуля (в редакторе без предпросмотра — всё)
  if (it.req && B.cell && B.cell.hubLv) { const l = B.cell.hubLv[it.req.m] ?? 0; if (l < (it.req.min ?? 0) || l > (it.req.max ?? 3)) return null; }
  const rad = R * PI / 180, odd = (((R / 90) % 2) + 2) % 2 === 1;
  // сдвиг по высоте: от родителя (префаб на нижнем уровне) и «нижний уровень» — на глубину комнаты под настилом
  const Y0 = (B.yOff || 0) + (it.low ? -(B.below > 0 ? B.below : 8) : 0);
  // префаб, свой префаб, стена: своя высота сдвигает всё, что они ставят (ниже пола — декорация нижнего уровня)
  const lifted = (fn) => { const y0 = B.yOff; B.yOff = Y0 + (+it.y || 0); try { return fn(); } finally { B.yOff = y0; } };
  switch (it.k) {
    case 'prop': {
      const pr = B.put(it.id, X, Z, rad, { force: true, pf: true, authored: true, y: (it.y || 0) + Y0, s: it.s || 1, litter: !!it.lit, messy: !!it.messy, on: !!it.on, mute: !!it.mute, nobreak: !!it.nobreak, ceilY: it.cy != null ? it.cy + Y0 : undefined, seed: it.seed, model: it.model || undefined, pic: it.pic ?? undefined, pic2:it.pic2, neon: it.neon || undefined, ps: it.u ? picSeed(it.u) : undefined });
      if (pr) { if (it.tag) pr[it.tag] = true; if (it.fabType) pr.o.fabType = it.fabType; if(it.sealed)pr.sealed=true; if(it.pin)pr.pin=it.pin; if (it.lockLevel) pr.lockLevel = it.lockLevel; if (it.chest) pr.chest = it.chest; }
      return pr;
    }
    case 'prefab': { const P = PREFABS[it.id]; if (P) lifted(() => P.fn(B, X, Z, R, it.id==='billboard' ? {...it.o, pic:it.pic, pic2:it.pic2, u:it.u, seed:it.seed} : it.o || {})); return null; }
    case 'uprefab': {
      // свой префаб: его предметы с поворотом всей группы; вложенность — не глубже 4
      const P = userPrefab(it.id); if (!P || (B._pfDepth || 0) > 4) return null;
      B._pfDepth = (B._pfDepth || 0) + 1;
      const c = Math.cos(rad), s = Math.sin(rad), rng0 = B.rng;
      lifted(() => {
        for (const ch of P.items || []) {
          B.rng = makeRng((((ch.seed >>> 0) ^ (it.seed >>> 0)) >>> 0) || 1);
          const lx = ch.x || 0, lz = ch.z || 0;
          try { placeItem(B, ch, X + lx * c + lz * s, Z - lx * s + lz * c, (ch.r || 0) + R, k); } catch (e) { console.warn('uprefab', it.id, e); }
        }
      });
      B.rng = rng0; B._pfDepth--;
      return null;
    }
    case 'box': {
      // низкая плита (тротуар, бордюр, ступень до 25 см) — по ней ходят, навсетку не перекрывает
      const solid = it.solid !== false, slab = (it.y || 0) + it.h <= 0.25 && (it.y || 0) > -0.1;
      const o = { noCol: !solid, noNav: !solid || it.nav === false || slab, tile: it.tile || 2, hide: !!it.hide };
      // угол не кратен 90° — поворачиваем саму коробку (коллизия — по габариту)
      if (Math.abs(R % 90) > 0.01) B.solidBox(X, (it.y || 0) + Y0 + it.h / 2, Z, it.w, it.h, it.d, it.tex || null, hex(it.col), { ...o, ry: rad });
      else frame(B, X, Z, R).box(0, (it.y || 0) + it.h / 2, 0, it.w, it.h, it.d, it.tex || null, hex(it.col), o);
      return null;
    }
    case 'wall': { lifted(() => wallItem(B, it, X, Z, R)); return null; }
    case 'patch': {
      const [w, d] = odd ? [it.d, it.w] : [it.w, it.d];
      (B.floorPatches ||= []).push({ x: X, z: Z, w, d, tex: it.tex || 'dirt', y: (it.y ?? LAYER.path) + Y0, col: hex(it.col), tile: it.tile || 2, q: odd ? 1 : 0 });
      return null;
    }
    case 'light':
      B.light(X, Z, { y: (it.y ?? (B.indoor ? B.H - 0.15 : 3.2)) + Y0, col: hex(it.col, 0xfff0d0), i: it.i ?? 1.6, d: it.d ?? 10, flicker: it.flicker ? 1 : 0, fixture: it.fixture || false });
      return null;
    case 'mesh': { meshItem(B, it, X, Z, rad, R); return null; }
    case 'building': {
      // здание из конструктора (режим «Стройка»): в запись комнаты — целиком, элементом
      B._recOff = (B._recOff || 0) + 1;
      try { buildBuilding(B, it, X, Z, R, Y0, B._bview && B._bview.u === it.u ? B._bview : null); } finally { B._recOff--; }
      const e = JSON.parse(JSON.stringify(it)); delete e.u; e.x = Math.round(X * 1000) / 1000; e.z = Math.round(Z * 1000) / 1000; e.r = ((R % 360) + 360) % 360;
      (B._models ||= []).push(e);
      return null;
    }
    case 'model': {
      // своя модель или вывеска-жетон (data/rooms/model/<id>.json)
      const M = userModel(it.id); if (!M) return null;
      modelItem(B, it, M, X, Z, rad, Y0);
      const e = { k: 'model', id: it.id, x: Math.round(X * 1000) / 1000, z: Math.round(Z * 1000) / 1000, r: ((R % 360) + 360) % 360 };
      if (it.y) e.y = it.y; if (+it.s > 0 && +it.s !== 1) e.s = +it.s; if (it.solid === false) e.solid = false; if (it.low) e.low = true;
      (B._models ||= []).push(e);   // для записи комнаты в редактор
      return null;
    }
    case 'label':
      if (it.lo) { B.label(it.text || 'ТЕКСТ', X, (it.y ?? 2.2) + Y0, Z, rad, it.lo); return null; }
      B.label(it.text || 'ТЕКСТ', X, (it.y ?? 2.2) + Y0, Z, rad, { w: it.pw > 2.5 ? 256 : 160, h: 32, size: it.size || 14, pw: it.pw || 2, ph: it.ph || 0.4, bg: it.bg || '#1a2a3a', fg: it.fg || '#e8e0c0', border: it.border || it.fg || '#d8d0b0' });
      return null;
    case 'terrain': addRelief(B,it,X,Z,R); return null;
    case 'water': {
      const [w, d] = odd ? [it.d, it.w] : [it.w, it.d];
      if(it.bank && !B.channel && !B.indoor && !B.decks?.length) {
        B.river(w>=d,w>=d?Z:X,Math.min(w,d),+it.bank,Math.max(w,d),w>=d?X:Z,it.bend ?? (B.cell?.tpl?.t.name==='gen_river'?1.5:0),
          (it.falls||0)*(k===2||k===1&&it.w>=it.d||k===3&&it.w<it.d?-1:1),
          Math.abs(it.cliff)===1 && (k===2||k===1&&it.w<it.d||k===3&&it.w>=it.d)?-it.cliff:it.cliff,
          (it.flow||1)*(k===2||k===1&&it.w>=it.d||k===3&&it.w<it.d?-1:1),
          (it.fork||0)*(k===2||k===1&&it.w<it.d||k===3&&it.w>=it.d?-1:1));
        if(it.ford){
          B.channel.ford=true;
          B.channel.waterY=-.38;
          B.water.at(-1).y=-.38;
        }
        return null;
      }
      B.water_(X, Z, w, d, { block: !!it.block, y: (it.y ?? 0.04) + Y0 });
      if (it.block) B.mark(X, Z, w, d, true);
      return null;
    }
    case 'road': {
      // дорога — ломаная по осям; сеть (стыки, перекрёстки, разметка) строится после всех элементов
      const c = Math.cos(rad), s = Math.sin(rad);
      const pts = (it.pts || []).map(([px, pz]) => [X + px * c + pz * s, Z - px * s + pz * c]);
      addRoad(B, pts, it.profile || 'street', roadOver(it));
      return null;
    }
    case 'deck': {
      // настил: здесь есть пол (эстакада, мост, крыша); за краем всех настилов — пустота до нижнего уровня
      const [w, d] = odd ? [it.d, it.w] : [it.w, it.d];
      B.deck(X, Z, w, d);
      if (it.slab !== false) B.solidBox(X, -0.52, Z, w, 1.0, d, it.tex || 'concrete', hex(it.col, 0xb4b0a8), { noCol: true, noNav: true });
      return null;
    }
    case 'blocker': {
      const [w, d] = odd ? [it.d, it.w] : [it.w, it.d], hh = (+it.h > 0 ? +it.h : 3) / 2;
      (B.guardCols ||= []).push([X, (+it.y || 0) + Y0 + hh, Z, w / 2, hh, d / 2]);
      if (!(Y0 < -0.3)) B.mark(X, Z, w, d, true);
      return null;
    }
    case 'nogo': {
      const [w, d] = odd ? [it.d, it.w] : [it.w, it.d];
      // нормаль — к центру комнаты по главной оси: туда выносится появление врага
      const ax = Math.abs(X) / B.hw > Math.abs(Z) / B.hd;
      (B.noGo ||= []).push({ x0: X - w / 2, x1: X + w / 2, z0: Z - d / 2, z1: Z + d / 2, nx: ax ? -Math.sign(X) : 0, nz: ax ? 0 : -Math.sign(Z) });
      return null;
    }
    // зона-триггер катсцены: Санко зашла — играет катсцена с этим именем (редактор катсцен), если подходит её условие
    // зона выхода (автор 2026-12-02): встала, E — эвакуация, другая зона или назад; когда открыта — when (game.js setupExits)
    case 'exitzone': { const [w, d] = odd ? [it.d, it.w] : [it.w, it.d]; (B.exitZones ||= []).push({ act: it.act || 'zone', to: it.to || '', when: it.when || 'boss', label: it.label || '', mark: it.mark !== false, x: X, z: Z, y: +it.y || 0, w, d, ry: 0 }); return null; }
    case 'range': {
      const [w,d]=odd?[it.d,it.w]:[it.w,it.d];
      (B.ranges ||= []).push({x:X,z:Z,y:(+it.y||0)+Y0,w,d,h:it.h||3});
      return null;
    }
    case 'cutzone': { const [w, d] = odd ? [it.d, it.w] : [it.w, it.d]; (B.cutZones ||= []).push({ id: it.cut || '', x0: X - w / 2, x1: X + w / 2, z0: Z - d / 2, z1: Z + d / 2 }); return null; }
    // радио — источник музыки (music.setEmitters): точка, громкость, радиус полной силы, эхо, звук приёмника или чистый, своя подборка
    case 'radio': (B.radios ||= []).push({ x: X, y: (+it.y || 0) + 0.15 + Y0, z: Z, vol: it.vol ?? 1, ref: it.ref ?? 4, rev: it.rev ?? 0.6, tone: it.tone || 'radio', key: it.key || '' }); return null;
    // y — высота точки (поставлена на этаж здания, настил, крышу); раньше терялась, и враг появлялся на первом этаже
    case 'enemy': (B.tplEnemies ||= []).push({ x: X, y: (+it.y || 0) + Y0, z: Z, rot: rad, type: it.type || '', pose: it.pose || 'Idle', elite: !!it.elite, wave: it.wave || 0 }); return null;
    case 'boss': B.bossSpot = { x: X, z: Z, rot: rad, id: it.id || '' }; return null;
    case 'player': B.spawn = [X, Z]; B.spawnRot = rad; return null;
    // Убежище: станция модуля (E) и линия поезда — вдалеке (проходит сам) или поезд в рейд (останавливается здесь)
    case 'station': (B.stations ||= []).push({ id: it.id || 'stash', x: X, y: (+it.y || 0) + Y0, z: Z, rot: rad }); return null;
    // Убежище: где стоит жилец (Фитиль, Латка); поворот — куда смотрит
    case 'resident': (B.npcSpots ||= []).push({ id: it.id || 'patch', x: X, y: (+it.y || 0) + Y0, z: Z, rot: rad, walk: it.walk || null, wr: +it.wr || 0 }); return null;
    case 'hubline': (B.hubLines ||= []).push({ role: it.role || 'far', x: X, z: Z, rot: rad, len: it.len || 120 }); return null;
    case 'exit': (B.exitSpots ||= {})[it.kind || 'evac'] = { x: X, z: Z, rot: rad }; return null;
    case 'vendor': B.vendor = { x: X, y: (+it.y || 0) + Y0, z: Z, rot: rad, kind: it.kind || 'shop' }; return null;
    // клуб (crowd.js): посетитель — кто и чем занят; толпа — сколько человек в прямоугольнике; бармен — продаёт свежие напитки
    case 'patron': (B.patrons ||= []).push({ x: X, y: (+it.y || 0) + Y0, z: Z, rot: rad, model: it.model || '', act: it.act || 'stand', seat: it.seat ?? null }); return null;
    case 'crowd': { const [w, d] = odd ? [it.d || 4, it.w || 4] : [it.w || 4, it.d || 4]; (B.crowds ||= []).push({ x: X, y: (+it.y || 0) + Y0, z: Z, rot: rad, w, d, n: it.n ?? 6, act: it.act || 'dance' }); return null; }
    case 'barman': B.barman = { x: X, y: (+it.y || 0) + Y0, z: Z, rot: rad }; return null;
    // зона лута (floorloot.js): прямоугольник уже в осях комнаты, вещи от n0 до n1 с шансом chance
    case 'lootzone': { const [w, d] = odd ? [it.d || 1, it.w || 1] : [it.w || 1, it.d || 1]; (B.lootZones ||= []).push({ x: X, y: (+it.y || 0) + Y0, z: Z, rot: 0, w, d, n: [it.n0 ?? 1, it.n1 ?? 2], tag: it.tag || 'any', chance: it.chance ?? 1 }); return null; }
  }
  return null;
}
// деталь из разобранного префаба: готовая сетка (колесо, тент, окно, скат крыши) с материалом
function meshItem(B, it, X, Z, rad, R) {
  const g = new THREE.BufferGeometry(), n = it.p.length / 3;
  g.setAttribute('position', new THREE.Float32BufferAttribute(it.p, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(it.uv && it.uv.length === n * 2 ? it.uv : new Array(n * 2).fill(0), 2));
  if (it.c && it.c.length === n * 3) g.setAttribute('color', new THREE.Float32BufferAttribute(it.c, 3));
  if (it.i) g.setIndex(it.i);
  if (it.n && it.n.length === n * 3) g.setAttribute('normal', new THREE.Float32BufferAttribute(it.n, 3)); else g.computeVertexNormals();
  g.rotateY(rad); g.translate(X, it.y || 0, Z);
  if (it.roof) {
    // скат крыши: прячется, когда игрок внутри дома (прямоугольник дома — относительно детали)
    const c = Math.cos(rad), s = Math.sin(rad), odd = Math.round(R / 90) % 2 !== 0;
    (B.roofGeos ||= []).push({ x: X + it.roof.x * c + it.roof.z * s, z: Z - it.roof.x * s + it.roof.z * c, w: odd ? it.roof.d : it.roof.w, d: odd ? it.roof.w : it.roof.d, parts: [{ g, tex: it.tex || null, col: hex(it.col) }] });
  } else B.addStatic(g, mat(it.tex || null, hex(it.col), it.mo || {}));
}
// стена с проёмами: вдоль локальной оси x, длина len, проёмы {at, w, h, y} (y>0 — окно с подоконником)
function wallItem(B, it, X, Z, R) {
  const F = frame(B, X, Z, R), L = it.len || 4, H = it.h || (B.indoor ? B.H : 2.6), T = it.t || 0.2, tex = it.tex || B.wallTex || 'brick', col = hex(it.col);
  const gaps = (it.gaps || []).map((g) => ({ a: g.at - g.w / 2, b: g.at + g.w / 2, h: Math.min(H, g.h || 2.1), y: g.y || 0 })).sort((p, q) => p.a - q.a);
  let cur = -L / 2;
  for (const g of gaps) {
    if (g.a > cur + 0.02) F.box((cur + g.a) / 2, H / 2, 0, g.a - cur, H, T, tex, col);
    const top = g.y + g.h;
    if (H - top > 0.03) F.box((g.a + g.b) / 2, top + (H - top) / 2, 0, g.b - g.a, H - top, T, tex, col, { noNav: true });
    if (g.y > 0.03) F.box((g.a + g.b) / 2, g.y / 2, 0, g.b - g.a, g.y, T, tex, col);
    cur = Math.max(cur, g.b);
  }
  if (L / 2 > cur + 0.02) F.box((cur + L / 2) / 2, H / 2, 0, L / 2 - cur, H, T, tex, col);
}

// ---------------------------------------------------------------- шаблон целиком
export const rotPt = (x, z, k) => { const th = k * PI / 2, c = Math.round(Math.cos(th)), s = Math.round(Math.sin(th)); return [x * c + z * s, -x * s + z * c]; };
export const rotSide = (s, k) => (s - k + 8) % 4;   // локальная сторона шаблона → сторона в мире
// настройки оболочки (пол, стены, потолок, кромка) — до расстановки
export function applyShell(B, t, k = 0) {
  const zone = B.zone;
  B.indoor = t.indoor ?? !zone.outdoor;
  B.H = t.H || (B.indoor ? (zone.outdoor ? 3 : zone.ceilH || 3.2) : zone.ceilH || 3.2);
  B.floorTex = t.floor || zone.floor; B.wallTex = t.wall || zone.wall || 'concrete';
  B.ceilTex = B.indoor ? (t.ceil || zone.ceil || 'plaster') : null;
  if (t.floorCol) B.floorCol = hex(t.floorCol);
  if (t.wallCol) B.wallCol = hex(t.wallCol);
  if (t.edge) B.edgeStyle = t.edge;
  if (t.edgeNone && t.edgeNone.length) B.edgeNone = t.edgeNone.map((s) => rotSide(s, k));
  B.horizon = Number.isFinite(t.horizon) ? Math.min(400,Math.max(0,t.horizon)) : undefined;
  B.noMargin = B.horizon==null ? !!t.noMargin : B.horizon===0;
  if (t.quietHeal) B.quietHeal = true;
  if (t.fog > 0) B.fogFar = +t.fog;
  // нижний уровень (под настилом): глубина и земля
  if (t.below > 0) B.below = +t.below;
  if (t.belowFloor) B.belowTex = t.belowFloor;
  if (t.belowCol) B.belowCol = hex(t.belowCol);      // своя дальность тумана, м (большие карты: шоссе, поля)
  // пол обрывается у стороны (причал над морем): d — расстояние от центра, сторона поворачивается с шаблоном
  if (t.floorClip) { const s = rotSide(t.floorClip.side, k); B.floorClip = { side: s, at: (s === 0 || s === 3 ? -1 : 1) * t.floorClip.d }; }
  B.tplSpecial = t.special !== 'manual';
  B.tplEnemyMode = t.enemies || 'manual';
  // двери шаблона: сдвиг вдоль стены, размер, вид — сторона и сдвиг поворачиваются вместе с шаблоном
  if (t.doorCfg && t.doorCfg.some(Boolean)) {
    B.doorCfg = [null, null, null, null];
    for (let s = 0; s < 4; s++) {
      const c = t.doorCfg[s]; if (!c) continue;
      const o = +c.off || 0, lp = [[o, -1], [1, o], [o, 1], [-1, o]][s], wp = rotPt(lp[0], lp[1], k), ws = rotSide(s, k);
      B.doorCfg[ws] = { ...c, off: ws % 2 ? wp[1] : wp[0] };
    }
    for (let i = 0; i < B.occ.length; i++) if (B.occ[i] === 2) B.occ[i] = 0;
    B.reserveDoors();
  }
}
export function buildTemplate(B, t, k = 0) {
  applyShell(B, t, k);
  const line=B.cell?.riverLine;
  // Прореживать поляну можно только там, где генератор сам добавил русло.
  const clearForRiver=line && !t.items?.some(it=>it.k==='water' && it.bank);
  if(line && (t.name==='gen_clearing'||line.routed))B.river(line.horiz,line.off,line.width,2.25,0,0,line.bend,line.falls,line.cliff,line.flow,line.fork);
  const rng0 = B.rng;
  // предмет только для своих типов комнаты (it.only): автоматы — только если клетке выпал тип «Автоматы» и т.п.
  const kind = B.cell ? (B.cell.big ? 'big' : B.cell.type) : B.type;
  for (const it of t.items || []) {
    if (it.only && it.only.length && kind && !it.only.includes(kind)) continue;
    B.rng = makeRng((it.seed >>> 0) || 1);
    const [X, Z] = rotPt(it.x || 0, it.z || 0, k);
    if(line?.routed && it.k==='water')continue;
    if(clearForRiver && B.channel && it.k==='prop' && !it.y && !it.on && B.channel.distance(X,Z)<B.channel.bank+1)continue;
    try { placeItem(B, it, X, Z, (it.r || 0) + k * 90, k); } catch (e) { console.warn('tpl item', it, e); }
  }
  B.rng = rng0;
  if (B.roads) buildRoads(B);   // дорожная сеть: после всех элементов — она видит все дороги сразу
  // «авто»: точки врагов из шаблона становятся местами для генератора
  if (B.tplEnemyMode === 'auto' && B.tplEnemies) { for (const e of B.tplEnemies) B.npc(e.x, e.z, e.rot, e.pose, { y: e.y }); B.tplEnemies = null; }
}

// ---------------------------------------------------------------- загрузка
export const TPL = { rooms: [], floors: [], ready: false };
const get = (u) => fetch(u, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
export async function loadTemplates() {
  const idx = await get('data/index.json');
  if (!idx) { TPL.ready = true; return TPL; }
  // Old static manifests may predate the prologue. Keep the editor floor authoritative.
  const prologue=await get('data/floors/town/prologue.json');
  if(prologue){
    for(const c of prologue.cells)if(c.room && !idx.rooms.some(r=>r.zone==='town'&&r.name===c.room))
      idx.rooms.push({zone:'town',name:c.room});
    if(!idx.floors.some(f=>f.zone==='town'&&f.name==='prologue'))idx.floors.push({zone:'town',name:'prologue'});
  }
  TPL.rooms = (await Promise.all((idx.rooms || []).map(async (e) => { const t = await get(`data/rooms/${e.zone}/${e.name}.json`); return t && { ...t, zone: e.zone, name: e.name }; }))).filter(Boolean);
  TPL.floors = (await Promise.all((idx.floors || []).map(async (e) => { const t = await get(`data/floors/${e.zone}/${e.name}.json`); return t && { ...t, zone: e.zone, name: e.name }; }))).filter(Boolean);
  if (idx.links) { const L = await get('data/links.json'); if (L) for (const z of Object.keys(L)) if (LINKS[z]) LINKS[z] = L[z]; }
  TPL.ready = true;
  return TPL;
}
// свои префабы (редактор): data/rooms/prefab/<имя>.json, предметы — относительно своей точки (0, 0)
export const userPrefab = (name) => TPL.rooms.find((t) => t.zone === 'prefab' && t.name === name) || null;
export const userPrefabs = () => TPL.rooms.filter((t) => t.zone === 'prefab');
// свои модели и вывески-жетоны: «зона» model
export const userModel = (name) => TPL.rooms.find((t) => t.zone === 'model' && t.name === name) || null;
export const userModels = () => TPL.rooms.filter((t) => t.zone === 'model');
export const roomTpl = (zone, name) => TPL.rooms.find((t) => t.zone === zone && t.name === name) || null;

// подходит ли шаблон к клетке: тип, двери (с поворотом, если разрешён) и правила комнаты из редактора (автор 2026-11-30):
// maxPer — не больше стольких раз за этаж, doorsMin — дверей у клетки не меньше, leadsTo — в какие типы комнат она может вести
export const prefersAuthored = (c) => PEACE_TYPES.has(c.type) && c.type !== 'quiet';
const cellKind = (c) => (c.big && !PEACE_TYPES.has(c.type) ? 'big' : c.type);
const garageMap = (t) => t.zone === 'highway' && (t.name === 'highway_carworkshop' ||
  (t.name === 'novaya_komnata' && t.items?.some(i => ['neon_repair_shop', 'makoto_sign', 'makoto_banner'].includes(i.id)) && t.items.some(i => i.id === 'ws_weld_table')));
export function garageFits(c, floor) {
  const t = roomTpl('highway', 'highway_carworkshop') || TPL.rooms.find(garageMap);
  if (!t || t.on === false || !rulesFit(t, c, floor)) return null;
  const ks = doorFits(t, c, floor);
  return ks.length ? { t, ks } : null;
}
// те же правила и у своих версий планировок генератора (replaces)
function rulesFit(t, c, floor) {
  if (floor && t.maxPer > 0 && ((floor.tplUsed || {})[t.name] || 0) >= t.maxPer) return false;
  const sides = [0, 1, 2, 3].filter((s) => c.doors[s] || (c.secret || []).includes(s));
  if (t.doorsMin > 0 && sides.length < t.doorsMin) return false;
  if (floor && t.leadsTo && t.leadsTo.length) {
    for (const s of sides) { const n = floor.cells.get(floor.key(c.x + DIRS4[s][0], c.y + DIRS4[s][1])); if (n && !t.leadsTo.includes(cellKind(n))) return false; }
  }
  return true;
}
function fitsCell(t, c, floor) {
  const types = t.types && t.types.length ? t.types : ['normal'];
  if (!types.includes(cellKind(c))) return [];
  if (!rulesFit(t, c, floor)) return [];
  return doorFits(t, c, floor);
}
const hasChance = (t) => t.chance != null && t.chance !== '' && isFinite(t.chance);
const countUse = (t, floor) => { if (floor) { floor.tplUsed ||= {}; floor.tplUsed[t.name] = (floor.tplUsed[t.name] || 0) + 1; } };
const DIRS4 = [[0, -1], [1, 0], [0, 1], [-1, 0]];
export function doorFits(t, c, floor = null) {
  const need = [0, 1, 2, 3].filter((s) => c.doors[s] || (c.secret || []).includes(s));
  const allow = t.doors || [true, true, true, true];
  const out = [], rules = floor && hasDoorRules(t);
  for (const k of t.rotate === false ? [0] : [0, 1, 2, 3]) {
    const world = [false, false, false, false]; for (let s = 0; s < 4; s++) if (allow[s]) world[rotSide(s, k)] = true;
    if (need.every((s) => world[s]) && (!rules || doorRulesOk(t, c, k, floor))) out.push(k);
  }
  return out;
}
// правила дверей (автор 2026-12-02): у каждой двери шаблона (doorCfg[s]) свои условия для генератора, с поворотом комнаты.
//   need — дверь обязательна: шаблон встаёт только туда, где с этой стороны есть проход;
//   to   — в какие типы комнат она может вести (несколько);
//   maps — в какие ручные карты этой зоны (имена шаблонов, несколько). Сосед уже выбран — должен быть одной из них;
//          ещё нет — получает заказ (tplWant) и строится одной из них. Ни одна к соседу не подходит — шаблон сюда не встаёт;
//   pass — какой проход: door обычная дверь, secret тайная стена, esc эскалатор этажа (пусто — любой)
const passOf = (c, s) => ((c.secret || []).includes(s) ? 'secret' : c.doorEsc && c.doorEsc[s] ? 'esc' : 'door');
const nbOf = (floor, c, s) => floor.cells.get(floor.key(c.x + DIRS4[s][0], c.y + DIRS4[s][1]));
const openAt = (c, s) => !!(c.doors[s] || (c.secret || []).includes(s));
export const hasDoorRules = (t) => !!(t.doorCfg && t.doorCfg.some((q) => q && (q.need || (q.to && q.to.length) || (q.maps && q.maps.length) || q.pass)));
// заказанные карты, которые вообще могут встать в клетку: тип и двери (свои правила дверей у них проверятся, когда до неё дойдёт очередь)
function wantFits(names, n, zoneId) {
  return TPL.rooms.some((t) => t.zone === zoneId && t.on !== false && names.includes(t.name) && (t.types && t.types.length ? t.types : ['normal']).includes(cellKind(n)) && doorFits(t, n).length);
}
function doorRulesOk(t, c, k, floor) {
  for (let s = 0; s < 4; s++) {
    const q = t.doorCfg[s]; if (!q) continue;
    const ws = rotSide(s, k);
    if (!openAt(c, ws)) { if (q.need) return false; continue; }
    if (q.pass && passOf(c, ws) !== q.pass) return false;
    const n = nbOf(floor, c, ws); if (!n) continue;
    if (q.to && q.to.length && !q.to.includes(cellKind(n))) return false;
    if (q.maps && q.maps.length) {
      const nm = n.tpl ? n.tpl.t.name : n.tplName || null;
      if (nm) { if (!q.maps.includes(nm)) return false; }
      else if (n.planned) return false;   // сосед уже построен генератором
      else { const want = n.tplWant ? n.tplWant.filter((x) => q.maps.includes(x)) : q.maps; if (!want.length || !wantFits(want, n, t.zone)) return false; }
    }
  }
  return true;
}
// шаблон выбран: соседям за дверями с картами — заказ (planFloor вызывает после assignTpl)
export function doorWants(c, floor) {
  const sel = c.tpl; if (!sel || !floor || !hasDoorRules(sel.t)) return;
  for (let s = 0; s < 4; s++) {
    const q = sel.t.doorCfg[s]; if (!q || !q.maps || !q.maps.length) continue;
    const ws = rotSide(s, sel.k); if (!openAt(c, ws)) continue;
    const n = nbOf(floor, c, ws); if (!n || n.tpl || n.tplName) continue;
    n.tplWant = n.tplWant ? n.tplWant.filter((x) => q.maps.includes(x)) : q.maps.slice();
  }
}

// Заготовки редактора, включая сохранённые версии встроенных планировок,
// выбираются до планирования генератором. Веса действуют только между картами.
export function pickRoomTpl(c, zoneId, rng, floor = null, lay = null, alternatives = null) {
  if(zoneId==='town' && c.type==='point' && c.pointId==='club'){
    const club=roomTpl(zoneId,'gen_club');
    if(!club || club.on===false)return null;
    const fits=doorFits(club,c);
    if(fits.length)return {t:club,k:fits[Math.floor(rng()*fits.length)]};
    // A four-way junction needs a service entrance beside the stage.
    // Keep the editor template immutable, including on subsequent floors.
    const doorCfg=[...(club.doorCfg||[])];
    doorCfg[0]={open:'neon',off:13.6};
    return {t:{...club,doors:[true,true,true,true],doorCfg},k:0};
  }
  if (c.tplName) {
    if (lay) return null;
    const t = roomTpl(zoneId, c.tplName); if (!t) return null;
    const ks = doorFits(t, c); return { t, k: ks.length ? ks[Math.floor(rng() * ks.length)] : 0 };
  }
  if (c.ship || c.shipSide != null) return null;
  const take = (t, ks) => { countUse(t, floor); return { t, k: ks[Math.floor(rng() * ks.length)] }; };
  if (!lay && zoneId === 'highway' && c.type === 'point' && c.pointId === 'garage') {
    const fit = garageFits(c, floor);
    if (fit) return take(fit.t, fit.ks);
  }
  const cand = [], kind = cellKind(c);
  for (const t of TPL.rooms) {
    if (t.zone !== zoneId || t.on === false || garageMap(t)) continue;
    const types = t.types?.length ? t.types : ['normal'];
    if (lay) {
      // Только версии встроенных планировок. Чужие тематические карты
      // (например, узкий привал) не должны превращаться в арену.
      if (!t.replaces || (t.replaces !== lay && !alternatives?.has(t.replaces))) continue;
      if (!types.includes(kind) && (t.special === 'manual' || !types.includes('normal'))) continue;
    } else {
      if (!types.includes(kind) || t.replaces === 'club') continue;
      if (t.replaces && types.includes('normal') && !c.tplWant?.includes(t.name)) continue;
      if (prefersAuthored(c) && types.includes('normal') && !c.tplWant?.includes(t.name)) continue;
      if (c.hwCross && t.replaces !== 'jam') continue;
    }
    const weight = (t.weight ?? 1) * (hasChance(t) ? Math.max(0, t.chance) / 100 : 1);
    if (!(weight > 0) || !rulesFit(t, c, floor)) continue;
    const ks = doorFits(t, c, floor);
    if (ks.length) cand.push({ t, ks, weight, used: floor?.tplUsed?.[t.name] || 0 });
  }
  if (!cand.length) return null;
  const requested = cand.filter(q => c.tplWant?.includes(q.t.name));
  let pool = requested.length ? requested : cand;
  const prefer = test => {
    const matches = pool.filter(test);
    if (matches.length) pool = matches;
  };
  if (!lay && prefersAuthored(c)) prefer(q => q.t.types?.length === 1);
  if (['treasure', 'vault', 'trap', 'secret'].includes(kind)) {
    // Если есть готовая награда, не тратим этот тупик на пустую заготовку.
    prefer(q => q.t.items?.some(it => it.tag === 'treasure'));
  }
  if (lay) {
    // Явно отмеченный тип важнее универсальной версии с автозаполнением.
    prefer(q => q.t.types?.includes(kind));
    if (floor && pool.length > 1) {
      const near = new Set(DIRS4.map((_, s) => nbOf(floor, c, s)?.tpl?.t.name));
      prefer(q => !near.has(q.t.name));
    }
  }
  const least = Math.min(...pool.map(q => q.used));
  prefer(q => q.used === least);
  if (lay) prefer(q => q.t.replaces === lay);
  let r = rng() * pool.reduce((sum, q) => sum + q.weight, 0);
  const win = pool.find(q => (r -= q.weight) < 0) || pool[pool.length - 1];
  return take(win.t, win.ks);
}
export const overridesOf = (zoneId, lay) => TPL.rooms.filter((t) => t.zone === zoneId && t.replaces === lay);
// применить шаблон к клетке: размер, «здание или улица»
export function assignTpl(c, sel, zone) {
  const { t, k } = sel;
  c.tpl = sel; c.lay = 'tpl:' + t.name;
  c.indoor = t.indoor ?? !zone.outdoor;
  const odd = k % 2 === 1;
  c.w = odd ? t.d : t.w; c.d = odd ? t.w : t.d;
  c.sign = t.sign || null;
}

// ---------------------------------------------------------------- этаж из редактора
// клетка: {x, y, type, doors:[0|1|2 ×4] (2 — тайная стена с этой стороны), room, lay, w, d, big, boss, mutator}
export function pickFloorTpl(zoneId) {
  const list = TPL.floors.filter((f) => f.zone === zoneId && f.on !== false && (f.cells || []).some((c) => c.type === 'start'));
  if (!list.length) return null;
  const tot = list.reduce((s, f) => s + (f.weight ?? 1), 0);
  let r = RNG() * (tot + 1); if (r >= tot) return null;
  for (const f of list) { r -= f.weight ?? 1; if (r < 0) return f; }
  return null;
}
export function floorFromTpl(ft) {
  const cells = new Map(), key = (x, y) => x + ',' + y;
  let start = null;
  for (const tc of ft.cells) {
    const d = tc.doors || [0, 0, 0, 0];
    const c = { x: tc.x, y: tc.y, type: tc.type || 'normal', doors: d.map((v) => v === 1), secret: [0, 1, 2, 3].filter((s) => d[s] === 2) };
    if (tc.big) c.big = true;
    prepCell(c);
    if (tc.w) c.w = tc.w; if (tc.d) c.d = tc.d;
    if (tc.room) c.tplName = tc.room;
    if (tc.lay) c.forceLay = tc.lay;
    if (tc.boss) c.bossId = tc.boss;
    if (tc.mutator) c.mutator = tc.mutator;
    if (tc.waves) c.waves = tc.waves;
    if (c.type === 'start') start = { x: c.x, y: c.y };
    cells.set(key(c.x, c.y), c);
  }
  // двери всегда парные: дверь у соседа, тайник — дверью у секретки
  for (const c of cells.values()) for (let s = 0; s < 4; s++) {
    const n = cells.get(key(c.x + DIRS[s][0], c.y + DIRS[s][1]));
    if (!n) { c.doors[s] = false; c.secret = c.secret.filter((q) => q !== s); continue; }
    if (c.secret.includes(s)) n.doors[OPP[s]] = true;
    else if (c.doors[s] && !n.doors[OPP[s]] && !n.secret.includes(OPP[s])) n.doors[OPP[s]] = true;
  }
  const st = cells.get(key(start.x, start.y)); st.dist = 0; const q = [st];
  while (q.length) { const c = q.shift(); for (let s = 0; s < 4; s++) { if (!c.doors[s]) continue; const n = cells.get(key(c.x + DIRS[s][0], c.y + DIRS[s][1])); if (n && n.dist === undefined) { n.dist = c.dist + 1; q.push(n); } } }
  for (const c of cells.values()) if (c.dist === undefined) c.dist = 99;
  return { cells, key, start, tpl: ft.name };
}
export { PEACE_TYPES };

// ---------------------------------------------------------------- запись постройки в элементы шаблона
// Префаб или целую планировку собираем «на запись»: каждый вызов строителя (предмет, блок, сетка, свет,
// надпись, вода) становится отдельным элементом; после — пол, крыши, продавец, точки врагов, старт.
const hexS = (c) => (typeof c === 'string' ? c : '#' + ((c ?? 0xffffff) >>> 0).toString(16).padStart(6, '0'));
const r3 = (v) => Math.round(v * 1000) / 1000;
const degOf = (a) => { const d = Math.round((a || 0) * 1800 / PI) / 10; return ((d % 360) + 360) % 360; };
export function meshOf(g, m) {
  g.computeBoundingBox(); const bb = g.boundingBox, cx = r3((bb.min.x + bb.max.x) / 2), cz = r3((bb.min.z + bb.max.z) / 2);
  const P = g.attributes.position, p = [];
  for (let i = 0; i < P.count; i++) p.push(r3(P.getX(i) - cx), r3(P.getY(i)), r3(P.getZ(i) - cz));
  const A = (a, k) => (a ? Array.from({ length: a.count * a.itemSize }, (_, i) => Math.round(a.array[i] * k) / k) : null);
  const mk = (m && m.userData && m.userData.mk) || { tex: null, col: m && m.color ? m.color.getHex() : 0xffffff, opts: {} };
  const it = { k: 'mesh', x: cx, z: cz, r: 0, p, tex: mk.tex || '', col: hexS(mk.col) };
  const n = A(g.attributes.normal, 100), uv = A(g.attributes.uv, 1000), c = A(g.attributes.color, 100);
  if (n) it.n = n; if (uv) it.uv = uv; if (c) it.c = c; if (g.index) it.i = Array.from(g.index.array);
  const mo = { ...(mk.opts || {}) }; delete mo.vc; if (Object.keys(mo).length) it.mo = mo;
  return it;
}
export function recordBuild(B, run, opt = {}) {
  const out = [], byPr = new Map(); let inBox = 0;
  const put0 = B.put, box0 = B.solidBox, st0 = B.addStatic, light0 = B.light, label0 = B.label, water0 = B.water_;
  B.put = function (id, x, z, rot = 0, o = {}) {
    if (this._recOff) return put0.call(this, id, x, z, rot, o);
    const pr = put0.call(this, id, x, z, rot, o);
    // декор нижнего уровня — без объекта реквизита, но записать нужно
    if (!pr && (o.y ?? 0) < -0.3 && PROPS[id]) { const e = { k: 'prop', id, x: r3(x), z: r3(z), r: degOf(rot), y: r3(o.y) }; if (o.s && o.s !== 1) e.s = o.s; if(id==='tent' && o.model)e.model=o.model; out.push(e); return pr; }
    if (!pr) return pr;
    const e = { k: 'prop', id, x: r3(x), z: r3(z), r: degOf(rot) };
    if (pr.y && !PROPS[id].ceil) e.y = r3(pr.y); if (pr.s !== 1) e.s = pr.s; if (o.litter) e.lit = true; if (o.messy) e.messy = true; if (o.on) e.on = true; if (o.mute) e.mute = true;
    // картинка из атласов (этикетка, плакат, экран метро) и неон стеллажа — при разборке префаба остаются те же
    if (o.pic2 != null) e.pic2 = o.pic2;
    if (o.pic != null) e.pic = o.pic; else if (o.lbl != null) e.pic = o.lbl; else if (o.n != null && PROPS[id].pic) e.pic = o.n; if (o.neon) e.neon = o.neon;
    if (id==='tent' && o.model) e.model=o.model;
    out.push(e); byPr.set(pr, e); return pr;
  };
  B.solidBox = function (x, y, z, w, h, d, tex, col = 0xffffff, o = {}) {
    if (this._recOff) return box0.call(this, x, y, z, w, h, d, tex, col, o);
    inBox++; try { box0.call(this, x, y, z, w, h, d, tex, col, o); } finally { inBox--; }
    const e = { k: 'box', x: r3(x), z: r3(z), y: r3(y - h / 2), w: r3(w), h: r3(h), d: r3(d), tex: tex || '', col: hexS(col), solid: !o.noCol, r: o.ry ? degOf(o.ry) : 0 };
    if (o.noNav && !o.noCol) e.nav = false; if (o.tile && o.tile !== 2) e.tile = o.tile; if (o.hide) e.hide = true;
    out.push(e);
  };
  B.addStatic = function (g, m) { st0.call(this, g, m); if (!inBox && !this._recOff) out.push(meshOf(g, m)); };
  B.light = function (x, z, o = {}) { if (this._recOff) return light0.call(this, x, z, o); const n = this.lights.length; light0.call(this, x, z, o); const L = this.lights[n]; if (L) out.push({ k: 'light', x: r3(L.x), z: r3(L.z), y: r3(L.y), col: hexS(L.col), i: L.i, d: L.d, flicker: !!L.flicker, fixture: '' }); };
  B.label = function (text, x, y, z, ry, o = {}) { label0.call(this, text, x, y, z, ry, o); out.push({ k: 'label', text, x: r3(x), z: r3(z), y: r3(y), r: degOf(ry), lo: { ...o } }); };
  B.water_ = function (x, z, w, d, o = {}) { water0.call(this, x, z, w, d, o); const e = { k: 'water', x: r3(x), z: r3(z), w: r3(w), d: r3(d), block: !!o.block }; if (o.bank) Object.assign(e,{bank:o.bank,bend:o.bend,falls:o.falls,cliff:o.cliff,flow:o.flow,fork:o.fork}); if (o.y != null) e.y = o.y; out.push(e); };
  try { run(B); } finally { delete B.put; delete B.solidBox; delete B.addStatic; delete B.light; delete B.label; delete B.water_; }
  // предметы, которые планировка потом убрала (освободила центр под спец-объект), не берём
  const alive = new Set(B.props), dead = new Set();
  for (const [pr, e] of byPr) { if (!alive.has(pr)) { dead.add(e); continue; } if (pr.treasure) e.tag = 'treasure'; if (pr.nest) { e.tag = 'nest'; e.fabType = pr.o.fabType; } if(pr.sealed)e.sealed=true; if(pr.pin)e.pin=pr.pin; if (pr.lockLevel) e.lockLevel = pr.lockLevel; if (pr.chest) e.chest = pr.chest; }
  const items = out.filter((e) => !dead.has(e));
  for (const r of B.roads || []) items.push(roadItem(r));
  for (const m of B._models || []) items.push({ ...m });
  for (const p of B.floorPatches || []) { if (p.road) continue; const e = p.q % 2 ? { k: 'patch', x: r3(p.x), z: r3(p.z), w: r3(p.d), d: r3(p.w), r: 90, tex: p.tex, y: p.y ?? 0.01 } : { k: 'patch', x: r3(p.x), z: r3(p.z), w: r3(p.w), d: r3(p.d), tex: p.tex, y: p.y ?? 0.01 }; if (p.col != null && p.col !== 0xffffff) e.col = hexS(p.col); if (p.tile && p.tile !== 2) e.tile = p.tile; items.push(e); }
  for (const rg of B.roofGeos || []) for (const p of rg.parts) { const e = meshOf(p.g, mat(p.tex, p.col ?? 0xffffff, {})); delete e.mo; e.roof = { x: r3(rg.x - e.x), z: r3(rg.z - e.z), w: rg.w, d: rg.d }; items.push(e); }
  for (const rf of B.roofs || []) { const g = new THREE.BoxGeometry(rf.w, 0.15, rf.d); g.translate(rf.x, rf.h + 0.08, rf.z); const e = meshOf(g, mat(rf.tex, 0xffffff, {})); e.roof = { x: r3(rf.x - e.x), z: r3(rf.z - e.z), w: rf.w, d: rf.d }; items.push(e); }
  if (B.vendor) items.push({ k: 'vendor', x: r3(B.vendor.x), y: r3(B.vendor.y || 0), z: r3(B.vendor.z), r: degOf(B.vendor.rot), kind: B.vendor.kind });
  if (opt.npcs !== false) for (const n of B.npcs || []) items.push({ k: 'enemy', x: r3(n.x), z: r3(n.z), r: degOf(n.rot), type: '', pose: n.pose || 'Idle', elite: false, wave: 0 });
  if (B.spawn) items.push({ k: 'player', x: r3(B.spawn[0]), z: r3(B.spawn[1]), r: degOf(B.spawnRot ?? PI) });
  for (const d of B.decks || []) items.push({ k: 'deck', x: r3(d.x), z: r3(d.z), w: r3(d.w), d: r3(d.d), slab: false });
  for (const g of B.noGo || []) items.push({ k: 'nogo', x: r3((g.x0 + g.x1) / 2), z: r3((g.z0 + g.z1) / 2), w: r3(g.x1 - g.x0), d: r3(g.z1 - g.z0) });
  return items;
}
