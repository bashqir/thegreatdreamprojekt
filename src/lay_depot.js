// Убежище — брошенное электродепо метро (главное меню игры). Шаблон комнаты (как в редакторе), его можно переделать
// в редакторе уровней: зона «Убежище», файл rooms/depot/depot.json. Пока своего нет — берётся этот, depotDoc().
//
// На севере две линии: дальняя за парапетом (поезд проходит для атмосферы) и линия у перрона — подходишь к парапету,
// E — выбираешь маршрут, приходит поезд, едешь в рейд. Жилой вагон стоит на тупике. Станции модулей — у стен.
// Особые элементы шаблона:
//   { k: 'station', id }               — точка станции модуля (E), id из hideout.js
//   { k: 'hubline', role: 'far'|'raid', len } — линия поезда: вдалеке (проходит сам) или поезд в рейд (стоит у этой точки)
//   { k: 'prefab', id: 'rail', o: { len, portal, contact } } — путь метро; portal — проёмы в торцевых стенах (тоннели)
//   req: { m, min, max } у любого элемента — показывать, только когда уровень модуля m в пределах [min, max]
const r2 = (v) => Math.round(v * 100) / 100;

// путь метро: щебень, шпалы, два рельса, контактный рельс; вдоль локального X, длина len
export function railLine(B, x, z, r, o = {}) {
  const along = Math.round((((r % 180) + 180) % 180)) === 90 ? 'z' : 'x', TW = 3.4, NC = { noCol: true, noNav: true, tile: 1 };
  let len = o.len || 20;
  // поезда по пути (gimmicks.js TrainLine): путь — от стены до стены по своей оси, в торцах тоннели, поезд въезжает из темноты
  if (o.trains === 'pass' || o.trains === 'stop') {
    len = along === 'x' ? B.w : B.d; if (along === 'x') x = 0; else z = 0; o = { ...o, portal: true };
    const rr = ((Math.round(r) % 360) + 360) % 360, sgn = along === 'x' ? (rr === 180 ? -1 : 1) : (rr === 270 ? -1 : 1);
    (B.tracks ||= []).push({ axis: along, off: along === 'x' ? z : x, len, ext: 9.5, through: true, stop: o.trains === 'stop', edge: (o.edge || 0) * sgn, editor: true });
  }
  const box = (a, y, lat, la, h, lw, tex, col) => (along === 'x' ? B.solidBox(x + a, y, z + lat, la, h, lw, tex, col, NC) : B.solidBox(x + lat, y, z + a, lw, h, la, tex, col, NC));
  (B.floorPatches ||= []).push(along === 'x' ? { x, z, w: len, d: TW, tex: 'ballast', tile: 1.5 } : { x, z, w: TW, d: len, tex: 'ballast', tile: 1.5 });
  for (let a = -len / 2 + 0.3; a <= len / 2; a += 0.72) box(a, 0.045, 0, 0.24, 0.09, 2.55, 'wood_dark', 0x8a7a6a);
  for (const k of [-0.76, 0.76]) { box(0, 0.16, k, len, 0.12, 0.08, 'metal', 0xd8dce0); box(0, 0.1, k, len, 0.03, 0.18, 'metal_dark', 0x9a9a9a); }
  if (o.contact !== 0) { const cr = (o.contact ?? -1) * 1.42; for (let a = -len / 2 + 1; a <= len / 2; a += 3) box(a, 0.15, cr, 0.14, 0.2, 0.14, null, 0xc8c0a0); box(0, 0.3, cr, len, 0.08, 0.12, 'metal', 0x8a8a8a); box(0, 0.4, cr + 0.06 * Math.sign(cr), len, 0.04, 0.3, 'wood', 0xa08860); }
  if (o.portal) { const c = along === 'x' ? z : x; for (const sd of along === 'x' ? [1, 3] : [0, 2]) (B.wallGaps ||= []).push({ side: sd, a: c - TW / 2 - 0.1, b: c + TW / 2 + 0.1, h: 3.9, depth: 9.5 }); }
}

// шаблон Убежища по умолчанию
export function depotDoc() {
  const W = 44, D = 34, hw = W / 2, hd = D / 2, items = [];
  let n = 0; const seed = () => 1009 + (n++) * 7919;
  const add = (it, req) => { if (req) it.req = req; it.seed = seed(); items.push(it); return it; };
  const P = (id, x, z, r = 0, req, o = {}) => add({ k: 'prop', id, x: r2(x), z: r2(z), r, ...o }, req);
  const R = (m, min, max) => ({ m, ...(min != null ? { min } : {}), ...(max != null ? { max } : {}) });
  const sign = (text, x, y, z, r, on = true, req) => add({ k: 'label', text, x: r2(x), z: r2(z), y, r, lo: { w: 256, h: 36, size: 17, pw: 3.6, ph: 0.5, bg: on ? '#2a1a08' : '#151515', fg: on ? '#ffd060' : '#6a6a64' } }, req);
  const st = (id, x, z) => add({ k: 'station', id, x, z });
  const S = hd - 0.06, WX = -hw + 0.06, EX = hw - 0.06;   // плоскость стен для табличек

  // ---------------------------------------------------------------- север: дальняя линия, парапет, линия в рейд, перрон
  const zFar = -hd + 2.5, zPar = zFar + 2.3, zRaid = zPar + 3.2, zEdge = zRaid + 1.9;
  add({ k: 'prefab', id: 'rail', x: 0, z: zFar, r: 0, o: { len: W, portal: true, contact: -1 } });
  add({ k: 'hubline', role: 'far', x: 0, z: zFar, r: 0, len: 130 });
  add({ k: 'box', x: 0, z: zPar, w: W, h: 1.1, d: 0.3, tex: 'concrete', col: '#9a968c' });                       // парапет до дальней линии
  add({ k: 'box', x: 0, z: zPar, y: 1.1, w: W, h: 0.06, d: 0.14, tex: 'metal', col: '#c8a030', solid: false });
  add({ k: 'prefab', id: 'rail', x: 0, z: zRaid, r: 0, o: { len: W, portal: true, contact: -1 } });
  const xBoard = 6;
  add({ k: 'hubline', role: 'raid', x: xBoard, z: zRaid, r: 0, len: 130 });
  // край перрона: жёлтая полоса и низкое ограждение с проходом там, где встаёт поезд
  add({ k: 'patch', x: 0, z: zEdge, w: W, d: 0.3, tex: 'concrete', col: '#d8c860', y: 0.018 });
  for (const [x0, x1] of [[-hw, xBoard - 4], [xBoard + 4, hw]]) add({ k: 'box', x: r2((x0 + x1) / 2), z: zEdge - 0.25, w: r2(x1 - x0), h: 0.9, d: 0.1, tex: 'metal', col: '#c8a830' });
  st('drezina', xBoard, zEdge + 1.1);
  sign('ПЕРРОН · ПОЕЗД В РЕЙД', xBoard, 4.6, zEdge - 0.3, 0);
  add({ k: 'player', x: xBoard, z: zEdge + 3.4, r: 180 });   // лицом к путям

  // ---------------------------------------------------------------- тупик с жилым вагоном
  const zSid = zEdge + 4.6, xSid = -12;
  add({ k: 'prefab', id: 'rail', x: xSid, z: zSid, r: 0, o: { len: 18, contact: 0 } });
  add({ k: 'hubline', role: 'parked', x: xSid, z: zSid, r: 0, len: 12 });   // вагон того же состава, что ходит по линиям
  st('living', xSid, zSid + 2.7);
  for (const [l, nm] of [[1, '4 МЕСТА'], [2, '8 МЕСТ'], [3, '12 МЕСТ']]) sign(`ЖИЛОЙ БЛОК · ${nm}`, xSid, 2.4, zSid + 1.43, 0, true, R('living', l, l));

  // ---------------------------------------------------------------- южная стена
  const atS = (id, x, dep, req, o) => P(id, x, hd - dep / 2 - 0.05, 180, req, o);
  for (let i = 0; i < 7; i++) atS('locker', -19.6 + i * 0.55, 0.5, R('locker', i < 3 ? 1 : i < 5 ? 2 : 3));
  st('locker', -18, hd - 2.4); sign('КОМНАТА СНАРЯГИ', -18, 3.0, S, 180);
  // уголок Санко
  atS('mattress', -10, 2, R('corner', null, 1)); P('box', -11.2, hd - 0.4, 0, R('corner', null, 1));
  P('bed', -10, hd - 1.12, 180, R('corner', 2)); P('rug', -10, hd - 2.6, 0, R('corner', 2)); P('poster', -11.4, hd - 0.02, 180, R('corner', 2)); P('nightstand', -11.2, hd - 0.3, 180, R('corner', 2));
  P('plant', -8.4, hd - 0.4, 180, R('corner', 3)); P('lamp_floor', -11.8, hd - 0.4, 180, R('corner', 3)); P('tv_old', -8.6, hd - 2.4, 0, R('corner', 3));
  st('corner', -10, hd - 3.6); sign('УГОЛОК САНКО', -10, 3.0, S, 180);
  // радиорубка
  atS('console', 0, 0.8); P('map_table', 0, hd - 3.4, 0);
  P('radio', 0.5, hd - 3.4, 0, R('radio', 2), { y: 0.9, on: true }); atS('server', 1.6, 0.9, R('radio', 2));
  P('holo_table', -2.2, hd - 3.4, 0, R('radio', 3)); P('antenna', 2.6, hd - 0.35, 0, R('radio', 3));
  st('radio', 0, hd - 5.2); sign('РАДИОРУБКА · КАРТА РЕЙДОВ', 0, 3.4, S, 180);
  // лаборатория и ремонт — Док
  P('aug_chair', 7.5, hd - 0.95, 180); atS('aug_station', 9.4, 1, R('lab', 2)); atS('server_neon', 5.7, 0.9, R('lab', 3));
  st('lab', 7.5, hd - 3.4); sign('СТАНЦИЯ ИМПЛАНТОВ', 7.5, 3.0, S, 180);
  atS('steel_table', 14, 0.8); P('hospital_bed', 16.3, hd - 1.15, 0, R('repair', 2));
  P('monitor', 14.3, hd - 0.45, 180, R('repair', 3), { y: 0.8, on: true }); P('gas_cyl', 12.6, hd - 0.3, 0, R('repair', 3)); P('gas_cyl', 12.2, hd - 0.3, 0, R('repair', 3));
  st('repair', 14, hd - 2.4); sign('ДОК · РЕМОНТ КОРПУСОВ', 14, 3.0, S, 180);
  add({ k: 'resident', id: 'doc', x: 12.6, z: hd - 1.3, r: 180 });   // Док — у стола, лицом в цех

  // ---------------------------------------------------------------- западная стена: склад; восточная: генераторная
  for (let i = 0; i < 6; i++) P('shelf_metal', -hw + 0.3, 12 - i * 2.0, 90, R('stash', i < 3 ? 1 : i < 5 ? 2 : 3));
  P('crate', -19.8, 0.2, 0, R('stash', 2)); P('crate', -19.8, -0.7, 17, R('stash', 2));
  st('stash', -19, 7); sign('СКЛАД', WX, 3.2, 7, 90);

  P('generator', hw - 0.7, 6.5, 270);
  for (const z of [3.6, 4.4, 9.4]) P('server', hw - 0.5, z, 270, R('gen', 2));
  P('cables', 19.6, 6.5, 90, R('gen', 2));
  P('data_pylon', hw - 0.35, 2.4, 270, R('gen', 3)); P('data_pylon', hw - 0.35, 10.6, 270, R('gen', 3));
  st('gen', 18.6, 6.5); sign('ГЕНЕРАТОРНАЯ', EX, 3.2, 6.5, 270);


  // ---------------------------------------------------------------- середина: модули, которых ещё нет (пока завал)
  const island = (id, nm, x, ids) => {
    const z = 4;
    P('rubble', x - 0.6, z, 17, R(id, null, 0)); P(ids[0], x + 0.9, z + 0.1, 12, R(id, null, 0));
    ids.forEach((pid, i) => P(pid, x - 1 + i * 1.2, z, 0, R(id, 1)));
    st(id, x, z + 1.9);
    const who = { armory: 'wick', fab: 'patch', junk: 'shoha' }[id]; if (who) add({ k: 'resident', id: who, x: x + 0.2, z: z - 0.9, r: 0 });   // за прилавком, лицом в цех
    sign(nm, x, 2.5, z - 0.9, 0, true, R(id, 1)); sign(nm + ' · НЕ ПОСТРОЕНО', x, 2.5, z - 0.9, 0, false, R(id, null, 0));
  };
  island('armory', 'ОРУЖЕЙНАЯ · ФИТИЛЬ', -12, ['crate', 'workbench']);
  island('fab', 'ФАБРИКАТОР', -4.5, ['spool', 'steel_table']);
  island('archive', 'АРХИВ', 4, ['filing', 'filing', 'filing']);
  island('junk', 'ЯЩИК МУСОРЩИЦ · ШУСТРИЛА', 12, ['crate_small', 'box_open']);
  add({ k: 'light', x: 12, z: 5.2, y: 2.4, col: '#ff9a50', i: 1.6, d: 10 }, R('gen', null, 0));   // фонарь Шустрилы, пока генератор не запущен

  // ---------------------------------------------------------------- свет: от Генераторной
  for (const [x, z] of [[-16, 10], [-8, 13], [0, 11], [8, 13], [15, 10], [-6, 4], [6, 4], [xBoard, zEdge + 1]]) add({ k: 'light', x, z, y: 5.6, col: '#ffc890', i: 2.6, d: 17, fixture: 'hanging_bulb' }, R('gen', 1, 1));
  P('fire_barrel', -6.5, hd - 5.8, 0, R('gen', null, 1));
  for (const x of [-16.5, -5.5, 5.5, 16.5]) for (const z of [zEdge + 1, 4, 12]) add({ k: 'light', x, z, y: 6.8, col: '#fff0d0', i: 1.6, d: 15, fixture: 'ceiling_lamp' }, R('gen', 2));
  for (const x of [-14, -4, 6, 16]) P('light_strip', x, zRaid, 90, R('gen', 3), { cy: 6.9 });

  // ---------------------------------------------------------------- завал (уйдёт с «Обустройством»): мусор и лужи
  for (const [id, x, z, r] of [['trash_bag', -16, 3, 0], ['tire', -7.5, 8.5, 0], ['pallet', 9, 8, 20], ['barrel', 17, 0.5, 0], ['plank', -2, 9, 35], ['crate_small', 18, 13, 10],
    ['cblock', -17, 13.5, 0], ['trash_bag', 2.5, 7.5, 0], ['tire', 10.5, 1, 0], ['pallet', -9, 1.2, 70], ['trash_bag', 15, 4, 0], ['barrel', -20, -3, 0]]) P(id, x, z, r);
  for (let i = 0; i < 22; i++) { const x = r2(-hw + 2 + ((i * 7.31) % 1) * (W - 4)), z = r2(zEdge + 1 + ((i * 3.77) % 1) * (hd - zEdge - 2)); P(i % 3 ? 'can' : 'bottle', x, z, (i * 47) % 360, null, { lit: true }); }
  for (const [x, z, w, d] of [[-8, 1, 3, 1.6], [6, 9, 2.2, 1.4], [15, -1, 2.6, 1.2]]) add({ k: 'patch', x, z, w, d, tex: 'water', col: '#6a767e', y: 0.016, tile: 1 });

  return { v: 1, title: 'Убежище — депо', zone: 'depot', w: W, d: D, indoor: true, H: 7, floor: 'concrete', wall: 'concrete_dark', ceil: 'metal_dark',
    doors: [0, 0, 0, 0], types: ['hub'], special: 'manual', on: true, items };
}

// запасной путь: если шаблона нет совсем — тот же depotDoc
export function registerDepot({ add, buildTemplate }) {
  add('depot', ['hub'], function depotHub(B) { buildTemplate(B, depotDoc(), 0); });
}
