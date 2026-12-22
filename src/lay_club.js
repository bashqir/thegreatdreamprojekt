// Клуб INSOMNIA — точка высадки в Городе (nav.js, station club). Своя планировка генератора `club`, её выбирает
// RULES.town для клетки точки клуба (layouts.js). Правила — .claude/skills/room-design.
// Замысел: подпольный клуб в старом бомбоубежище (слепое пятно ДРЁМЫ, story_decisions.md). У глухой стены сцена:
// стойка диджея (модель автора, club_dj_booth), за ней LED-экраны, по бокам порталы колонок, над краем сцены ферма
// с прожекторами. Перед сценой барьер, за ним мошпит на резине, дальше светящийся танцпол под шаром диско.
// У одной стены бар со стеллажами бутылок, у другой лаунж: VIP-диваны с кальянами. В глубине угол с кинескопами
// и креслами-мешками, гермодверь убежища — служебный ход «К боссу». Центр (танцпол) пустой: там бой с мини-боссом.
// Свет — эмиссивный (модели glow_*, экраны, плитка), ламп своих шесть; больше 8 с лампами дверей — пул берёт ближние (assignLights). Светомузыки пока нет: варианты у автора.
import * as THREE from 'three';
import { mat } from './ps1.js';
import { PROPS } from './props.js';
import { frame, lanes, LAYER, snap, barRack } from './prefabs.js';
import { neonSignF } from './neon.js';
import { danceTex, clubTex } from './club.js';

const PI = Math.PI;
const JPF = '"Yu Gothic","Meiryo","MS Gothic",sans-serif';
const rotFacingIn = (s) => [0, 270, 180, 90][s];

// проверка свободного места в системе frame (центр и размер в её осях)
const freeIn = (B, G, gx, gz, w, d, pad = 0.1) => { const [x, z] = G.pt(gx, gz); const [ww, dd] = G.dims(w, d); return B.free(x, z, ww, dd, pad); };

export function registerClub({ add }) {
  add('town', 'plan', function club(B) {
    clubTex();
    B.indoor = true; B.H = 4.2; B.floorTex = 'concrete_dark'; B.wallTex = 'concrete'; B.ceilTex = 'concrete_dark';
    lanes(B);
    const H = B.H;
    // сцена — у стены без двери; дверей на все стороны — у северной, сбоку от двери
    const sides = [0, 2, 1, 3].filter((s) => !B.doors[s] && !B.secret.includes(s));
    const stageSide = sides.length ? sides[0] : 0, t = rotFacingIn(stageSide);
    const F = frame(B, 0, 0, t);
    const along = stageSide % 2 === 0, Wl = along ? B.w : B.d, Dl = along ? B.d : B.w, hw = Wl / 2, hd = Dl / 2;
    const Ld = [0, 1, 2, 3].map((ls) => { const s = (ls - t / 90 + 8) % 4; return !!(B.doors[s] || B.secret.includes(s)); });   // двери по местным сторонам
    const P = (id, lx, lz, lr = 0, o = {}) => F.put(id, lx, lz, lr, o);
    const zS = -hd;
    const sx = Ld[0] ? snap(hw - 4.2) : 0;

    // ---------------------------------------------------------- сцена и экраны
    P('club_stage', sx, zS + 1.5, 0);
    P('club_ledwall', sx, zS + 0.08, 0);
    for (const k of [-1, 1]) if (!(Ld[0] && k < 0)) P('club_ledside', sx + k * 2.9, zS + 0.08, 0);
    // место под стойку диджея (модель автора): на сцене, между ней и экраном проход для диджея
    P('club_dj_booth', sx, zS + 1.7, 0, { y: 0.45 });
    for (const k of [-1, 1]) {
      P('club_wedge', sx + k * 1.7, zS + 2.45, 180, { y: 0.45 });            // мониторы смотрят на диджея
      P('club_laser', sx + k * 2.65, zS + 2.55, 0, { y: 0.45 });
      P('club_movehead', sx + k * 2.65, zS + 0.75, 0, { y: 0.45 });
      // порталы: два сабвуфера и верх с рупором
      P('club_sub', sx + k * 3.55, zS + 0.6, 0); P('club_sub', sx + k * 3.55, zS + 0.6, 0, { y: 1.1 }); P('club_pa', sx + k * 3.55, zS + 0.6, 0, { y: 2.2 });
    }
    // ферма над краем сцены на цепях, на ней PAR и вращающиеся головы
    const tY = H - 0.6, tZ = zS + 2.6;
    for (const k of [-1, 1]) {
      P('club_truss', sx + k * 1.5, tZ, 0, { y: tY });
      for (const e of [0.2, 2.8]) { const g = new THREE.CylinderGeometry(0.012, 0.012, H - tY - 0.32, 4); g.translate(sx + k * e, tY + 0.32 + (H - tY - 0.32) / 2, tZ); F.geo(g, mat('metal_dark', 0x9a9aa0)); }
      P('club_movehead_hang', sx + k * 2.3, tZ, 0, { y: tY - 0.6 });
    }
    for (const lx of [-0.9, 0, 0.9]) P('club_par', sx + lx, tZ, 0, { y: tY - 0.55 });
    // лампы сцены и шара светомузыка плавно перекрашивает (club.js, только цвет); метка club — какая это лампа
    F.light(sx, zS + 1.4, { y: H - 0.3, col: 0x3ad8f0, i: 2.0, d: 12 }); B.lights[B.lights.length - 1].club = 'stage';

    // ---------------------------------------------------------- барьер и мошпит
    const zB = zS + 4.5;
    for (let i = -3.5; i <= 3.5; i += 1) P('club_barrier', sx + i, zB, 0);
    const pz0 = zB + 0.75, pz1 = zS + 9, pw = 9;
    F.patch(sx, (pz0 + pz1) / 2, pw, pz1 - pz0, 'club_rubber', LAYER.path);
    // жёлто-чёрная лента по краю мошпита
    F.patch(sx, pz1 - 0.06, pw, 0.12, 'hazard', LAYER.line);
    for (const k of [-1, 1]) F.patch(sx + k * (pw / 2 - 0.06), (pz0 + pz1) / 2, 0.12, pz1 - pz0, 'hazard', LAYER.line);
    // сценка: после ночи в мошпите — смятые банки, бутылка, пара целых банок у барьера
    const lit = [['can_crushed', -2.6, 0.4], ['can_crushed', 1.1, 1.6], ['can_crushed', 3.2, 0.9], ['beer_can', -0.6, 0.25], ['beer_can', 2.2, 0.3], ['pack_litter', -1.7, 2.1], ['bottle', 0.4, 2.6]];
    for (const [id, lx, lz] of lit) { const [x, z] = F.pt(sx + lx, pz0 + lz); B.put(id, x, z, B.R(0, 6.28), { force: true, litter: true }); }

    // ---------------------------------------------------------- танцпол и шар
    // до задних групп (у южной стены, глубина до 2,8 м) оставляем 3,2 м
    const dw = Math.min(8, Math.floor(Wl - 13)), dd = Math.min(6, Math.floor((hd - 3.2 - pz1) * 2) / 2), dz = pz1 + dd / 2;
    if (dd >= 3) {
      const key = danceTex(dw * 2, dd * 2, (B.cell.seed >>> 0) % 7 + 1);
      const g = new THREE.PlaneGeometry(dw, dd); g.rotateX(-PI / 2); g.translate(0, 0.03, dz);
      F.geo(g, mat(key, 0xffffff, { basic: true, ground: true }));
      // кромка: тонкая светящаяся рамка
      const edge = mat(null, 0x8a4aff, { basic: true });
      for (const [w, d, lx, lz] of [[dw + 0.1, 0.05, 0, dz - dd / 2], [dw + 0.1, 0.05, 0, dz + dd / 2], [0.05, dd, -dw / 2, dz], [0.05, dd, dw / 2, dz]]) { const e = new THREE.BoxGeometry(w, 0.02, d); e.translate(lx, 0.035, lz); F.geo(e, edge); }
      P('club_discoball', 0, dz, 0, { y: H - 1.32 });
      F.light(0, dz, { y: H - 1.6, col: 0xff3aa8, i: 2.2, d: 15 }); B.lights[B.lights.length - 1].club = 'disco';
    }

    // приехала поездом (вход не через дверь) — у дальнего края танцпола, лицом к сцене; не в сцене и не в мошпите
    { const [x, z] = F.pt(0, Math.min(hd - 4, pz1 + Math.max(dd, 3) + 0.5)); B.spawn = [x, z]; B.spawnRot = F.th + PI; }

    // ---------------------------------------------------------- группы у стен: бар, лаунж, угол с кинескопами
    // место вдоль стены ls (1 — восток, 2 — юг, 3 — запад местной системы): центр tt (местная координата вдоль стены)
    // ближе к pref, где свободно len × depth. У найденной системы стены G.tt — это tt, G.ls — стена
    const wallFrame = (ls, tt) => (ls === 1 ? F.sub(hw, tt, 270) : ls === 2 ? F.sub(tt, hd, 180) : F.sub(-hw, tt, 90));
    const slot = (ls, len, depth, pref, lo, hi) => {
      const L = ls === 2 ? hw : hd;
      const cand = []; for (let tt = -L + len / 2 + 0.3; tt <= L - len / 2 - 0.3; tt += 0.5) if ((lo == null || tt - len / 2 >= lo) && (hi == null || tt + len / 2 <= hi)) cand.push(snap(tt));
      cand.sort((a, b) => Math.abs(a - pref) - Math.abs(b - pref));
      for (const tt of cand) { const G = wallFrame(ls, tt); if (freeIn(B, G, 0, depth / 2 + 0.05, len, depth - 0.04, 0.05)) { G.tt = tt; G.ls = ls; return G; } }
      return null;
    };
    // гермодверь убежища (лучше в глубине), перед ней служебный ход «К боссу». Ставится первой из групп у стен:
    // без неё игра сама поставит зону «К боссу» куда придётся
    let doorG = null;
    // сначала стена без двери, в глубине; все стены с дверями — сбоку от прохода (slot обходит зоны дверей)
    const DC = [[2, hw - 3], [2, -hw + 3], [3, hd - 3], [1, hd - 3]];
    for (const [ls, pref] of [...DC.filter(([ls]) => !Ld[ls]), ...DC.filter(([ls]) => Ld[ls]), [3, 0], [1, 0]]) { doorG = slot(ls, 2.6, 2.8, pref); if (doorG) break; }
    if (doorG) {
      doorG.put('club_blast_door', 0, 0.17, 0);
      doorG.label('避難所 B-3', 0, 2.75, 0.06, 0, { w: 128, h: 32, size: 22, pw: 1.2, ph: 0.3, paint: true, fg: '#d8c040', font: JPF });
      const [x, z] = doorG.pt(0, 1.6); const ry = (doorG.rot / 90) % 2 ? PI / 2 : 0;
      (B.exitZones ||= []).push({ act: 'boss', to: '', when: 'always', label: '', mark: true, x, z, y: 0, w: 2.4, d: 2, ry });
      doorG.mark(0, 1.4, 2.6, 2.8, false);
      doorG.light(0, 1.2, { y: 3.0, col: 0x5affd0, i: 1.1, d: 7 });
    }
    // в системе стены G: x вдоль стены, +z в комнату. Бар: стеллажи с бутылками, бармену проход, стойка, табуреты
    const barG = slot(3, 4.4, 3.0, zS + 7.5) || slot(1, 4.4, 3.0, zS + 7.5) || slot(2, 4.4, 3.0, 0);
    if (barG) {
      for (const k of [-1, 1]) { const [x, z] = barG.pt(k * 1.0, 0.2); barRack(B, x, z, barG.rot, { mix: 'mix' }); }
      const c1 = barG.put('club_bar', -1.02, 1.75, 0), c2 = barG.put('club_bar', 1.02, 1.75, 0);
      if (c1) B.on('club_crt_mon', c1, -0.55, 0.05); if (c2) { B.on('liquor', c2, 0.3, 0.1); B.on('beer_can', c2, -0.2, 0.05); }
      for (const gx of [-1.5, -0.5, 0.5, 1.5]) barG.put('stool', gx, 2.6, 180);
      barG.put('club_screen', 0, 0.06, 0, { y: 2.35 });
      neonSignF(B, barG, { text: 'バー', col: 'pink', y: 3.45, vertical: false, light: false });
      barG.light(0, 1.6, { y: H - 0.3, col: 0xffa040, i: 1.6, d: 9 });
      barG.mark(0, 1.5, 4.4, 3.0);
    }
    // лаунж: два VIP-дивана полукругом, перед каждым кальян (шланги к дивану) и пуф
    const loungeG = slot(1, 6.6, 3.2, zS + 9.5) || slot(3, 6.6, 3.2, zS + 9.5) || slot(2, 6.6, 3.2, 0);
    if (loungeG) {
      for (const k of [-1, 1]) {
        loungeG.put('club_booth', k * 1.65, 1.06, 0);
        loungeG.put('club_hookah', k * 1.65, 2.6, 180);
        loungeG.put('ottoman', k * 1.65 + k * 0.9, 2.55, 0);
      }
      loungeG.light(0, 1.4, { y: H - 0.4, col: 0x8a5aff, i: 1.6, d: 10 });
      loungeG.mark(0, 1.6, 6.6, 3.2);
    }
    // угол с кинескопами: стопка мониторов и телевизор с антенной сверху, перед ней кресла-мешки и П-образный диван
    const crtG = slot(2, 3.2, 2.6, doorG && doorG.ls === 2 && doorG.tt > 0 ? -hw + 3 : hw - 3) || slot(3, 3.2, 2.6, hd - 3);
    if (crtG) {
      for (const gx of [-0.45, 0, 0.45]) crtG.put('club_crt_mon', gx, 0.3, 0);
      for (const gx of [-0.23, 0.23]) crtG.put('club_crt_mon', gx, 0.3, 0, { y: 0.51 });
      crtG.put('club_crt', 0, 0.3, 0, { y: 1.02 });
      crtG.put('club_beanbag', -0.85, 1.75, 0);
      crtG.put('club_beanbag', 0.85, 1.75, 90);
      crtG.mark(0, 1.2, 3.2, 2.6);
      crtG.light(0, 1.5, { y: 2.6, col: 0x6a8aff, i: 1.2, d: 7 });   // холодный отсвет кинескопов
    }
    const sofaG = slot(2, 2.8, 2.6, crtG && crtG.ls === 2 ? -crtG.tt : 0);
    if (sofaG) { sofaG.put('club_sectional', 0, 1.3, 0); sofaG.mark(0, 1.3, 2.8, 2.6); }
    // экраны на свободных стенах
    for (const [ls, tt] of [[1, -hd + 6.5], [3, hd - 6]]) { const G = slot(ls, 1.4, 0.6, tt); if (G) G.put('club_screen', 0, 0.06, 0); }

    // ---------------------------------------------------------- убежище: трубы под потолком по боковым стенам, воздуховод по задней
    const pipe = mat('rust', 0x8a6a5a), pipe2 = mat('metal', 0x6a7a6a);
    for (const k of [-1, 1]) for (const [y, r, m] of [[H - 0.3, 0.1, pipe], [H - 0.55, 0.06, pipe2]]) {
      const g = new THREE.CylinderGeometry(r, r, Dl - 0.3, 8); g.rotateX(PI / 2); g.translate(k * (hw - 0.22), y, 0); F.geo(g, m);
    }
    { const g = new THREE.CylinderGeometry(0.28, 0.28, Wl - 0.8, 10); g.rotateZ(PI / 2); g.translate(0, H - 0.45, hd - 0.45); F.geo(g, mat('metal', 0x8a8e92)); }
  });
}
