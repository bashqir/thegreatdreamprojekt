// Эскалаторы метро: наклонная шахта за проёмом в стене — вниз в темноту (к поездам) или вверх к свету (в город).
// Стена комнаты кончается пустотой, поэтому шахту любой глубины строим за ней, не трогая пол комнаты.
// Ступени — отдельная сетка: сдвигается на одну ступень по кругу — эскалатор «едет».
//   decor   — проходима только площадка, дальше ограждение («点検中» у работающего, цепь у стоящего)
//   passage — эскалатор на месте двери: шагнула на ступени — переход в соседнюю комнату
import * as THREE from 'three';
import { mat } from './ps1.js';

const SLOPE = Math.PI / 6, TAN = Math.tan(SLOPE), TREAD = 0.4, RISE = TREAD * TAN;
const LANE = 1.0, BAL = 0.22;
export const escWidth = (lanes) => lanes * LANE + (lanes + 1) * BAL;
export const escLanes = (w) => Math.max(1, Math.min(3, Math.floor((w - BAL) / (LANE + BAL))));
const HP = Math.PI / 2;

// коробка с UV в метрах (как у стен): не растягивает текстуру на длинных наклонных деталях
function mbox(lu, ly, lv, tile = 2) {
  const g = new THREE.BoxGeometry(lu, ly, lv, Math.max(1, Math.round(lu / 1.5)), 1, 1), uv = g.attributes.uv, pos = g.attributes.position, nrm = g.attributes.normal;
  for (let i = 0; i < uv.count; i++) { const nx = Math.abs(nrm.getX(i)), ny = Math.abs(nrm.getY(i)), x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i); if (ny > 0.5) uv.setXY(i, x / tile, z / tile); else if (nx > 0.5) uv.setXY(i, z / tile, y / tile); else uv.setXY(i, x / tile, y / tile); }
  return g;
}

// B — строитель комнаты; side — стена (0 N, 1 E, 2 S, 3 W); c — середина проёма вдоль стены
// o: { dir: 'down'|'up', lanes, run (м по горизонтали), running, passage, h (высота проёма), wall (текстура шахты) }
export function buildEscalator(B, side, c, o = {}) {
  const [dx, dz] = [[0, -1], [1, 0], [0, 1], [-1, 0]][side];
  const bx = side % 2 ? (side === 1 ? B.hw : -B.hw) : c, bz = side % 2 ? c : (side === 0 ? -B.hd : B.hd);
  const phi = Math.atan2(-dz, dx), lx = -dz, lz = dx;   // локальная X — наружу, Z — вдоль стены
  const lanes = Math.max(1, Math.min(3, o.lanes || 2)), Wt = escWidth(lanes), up = o.dir === 'up', sg = up ? 1 : -1;
  const run = Math.max(6, o.run || 16), u0 = 1.6, u1 = u0 + run, drop = run * TAN, H0 = Math.max(2.6, o.h || 3.4), uEnd = u1 + 2.4;
  const running = o.running !== false, wallTex = o.wall || 'tiles_metro';
  const at = (u, v = 0) => [bx + dx * u + lx * v, bz + dz * u + lz * v];
  const place = (g) => { g.rotateY(phi); g.translate(bx, 0, bz); return g; };
  const add = (g, m) => B.addStatic(place(g), m);
  // деталь в локальных осях; pitch — наклон вдоль шахты (вверх или вниз по ходу)
  const part = (cu, cy, cv, lu, ly, lv, m, pitch = 0, tile = 2) => { const g = mbox(lu, ly, lv, tile); if (pitch) g.rotateZ(pitch); g.translate(cu, cy, cv); add(g, m); };
  const yTop = up ? drop + 2 * RISE + 0.03 : -drop;   // дальняя площадка: у подъёма чуть выше последних ступеней
  const yOf = (u) => (u <= u0 ? 0 : u >= u1 ? yTop : sg * (u - u0) * TAN);   // линия носиков ступеней
  const mid = (u0 + u1) / 2, slopeLen = run / Math.cos(SLOPE), pitch = sg * SLOPE;
  // The rails and landing strips must stay aligned with the moving treads.
  const stable=(tex,col,opts)=>mat(tex,col,{...opts,stable:true});
  const M = {
    metal: stable('metal', 0xb8bcc0), dark: stable('metal_dark', 0x8a8a8a), rubber: stable(null, 0x141414), ceil: stable('metal_dark', 0x9a9a9a),
    lamp: stable(null, running ? 0xf2f6ff : 0x3a3e44, { basic: true }), lampDead: stable(null, 0x2a2c30, { basic: true }),
    skirt: stable(null, running ? 0xbfe6ff : 0x2c3034, { basic: true }), yellow: stable(null, 0xe8c020, { basic: true }),
  };

  // ---------------------------------------------------------------- площадка у входа (гребёнка) и нижняя / верхняя площадка
  part(u0 / 2, -0.15, 0, u0, 0.3, Wt + 0.3, M.metal, 0, 1);
  part(u0 - 0.06, 0.004, 0, 0.08, 0.01, Wt - 0.1, M.yellow);
  part((u1 + uEnd) / 2, yTop - 0.15, 0, uEnd - u1, 0.3, Wt + 0.3, M.metal, 0, 1);

  // ---------------------------------------------------------------- ступени (одна сетка на все ленты): носик — жёлтая кромка
  {
    const P = [], UV = [], N = [];
    const quad = (a, b, c2, d, n, v0, v1) => { for (const [p, uv] of [[a, [0, v0]], [b, [1, v0]], [c2, [1, v1]], [a, [0, v0]], [c2, [1, v1]], [d, [0, v1]]]) { P.push(...p); UV.push(...uv); N.push(...n); } };
    const nSteps = Math.ceil(run / TREAD) + (up ? 0 : 2);   // у подъёма лишние ступени спрятаны под верхней площадкой
    for (let k = 0; k < lanes; k++) {
      const v0 = -Wt / 2 + BAL + k * (LANE + BAL), v1 = v0 + LANE;
      for (let i = -1; i < nSteps; i++) {
        // верх ступени: -1-я прячется под площадкой у входа, дальше каждая на подъём ниже/выше — цикл сдвига бесшовный
        const ua = u0 + i * TREAD, ub = ua + TREAD, yt = -0.012 + sg * (i + 1) * RISE;
        // проступь (вид сверху): у носика — жёлтая полоса
        quad([ua, yt, v0], [ua, yt, v1], [ub, yt, v1], [ub, yt, v0], [0, 1, 0], 0, 0.62);
        // подступенок: у спуска — за ступенью вниз, у подъёма — перед ступенью вверх (его видно снизу)
        if (up && i >= 0) quad([ua, yt - RISE, v0], [ua, yt - RISE, v1], [ua, yt, v1], [ua, yt, v0], [-1, 0, 0], 0.62, 1);
        if (!up) quad([ub, yt, v0], [ub, yt, v1], [ub, yt - RISE, v1], [ub, yt - RISE, v0], [1, 0, 0], 0.62, 1);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
    place(g);
    const mesh = new THREE.Mesh(g, stable('esc_steps', running ? 0xffffff : 0xa8a49a, { side: 'double' })); B.group.add(mesh);
    if (running) (B.escalators ||= []).push({ mesh, dx: dx * TREAD, dy: sg * RISE, dz: dz * TREAD, speed: 0.6 / TREAD });
    // под ступенями — ферма: между лентами не видно пустоты
    part(mid, yOf(mid) - 0.45, 0, slopeLen + 0.6, 0.3, Wt, M.dark, pitch);
  }

  // ---------------------------------------------------------------- балюстрады, поручни, подсветка бортов
  for (let k = 0; k <= lanes; k++) {
    const v = -Wt / 2 + BAL / 2 + k * (LANE + BAL);
    part(mid, yOf(mid) + 0.5, v, slopeLen, 0.95, 0.14, M.metal, pitch);
    part(mid, yOf(mid) + 1.0, v, slopeLen + 0.2, 0.07, 0.11, M.rubber, pitch);
    part(mid, yOf(mid) + 0.08, v, slopeLen, 0.06, BAL + 0.04, M.skirt, pitch);
    // тумбы на площадках
    part(u0 - 0.55, 0.5, v, 1.1, 0.95, 0.14, M.metal); part(u0 - 0.55, 1.0, v, 1.2, 0.07, 0.11, M.rubber);
    part(u1 + 0.55, yTop + 0.5, v, 1.1, 0.95, 0.14, M.metal); part(u1 + 0.55, yTop + 1.0, v, 1.2, 0.07, 0.11, M.rubber);
  }

  // ---------------------------------------------------------------- шахта: стены, наклонный потолок, световые панели
  const yLo = Math.min(0, yTop) - 1.2, yHi = Math.max(H0, yTop + H0) + 0.6, wy = (yLo + yHi) / 2, wh = yHi - yLo;
  for (const s of [-1, 1]) { const [wx, wz] = at((0.2 + uEnd) / 2, s * (Wt / 2 + 0.17)); B.solidBox(wx, wy, wz, uEnd - 0.2, wh, 0.3, wallTex, 0xffffff, { ry: phi, noCol: true, noNav: true }); }
  part(u0 / 2 + 0.1, H0 + 0.12, 0, u0 + 0.2, 0.24, Wt + 0.6, M.ceil);
  part(mid, yOf(mid) + H0 + 0.12, 0, slopeLen + 0.4, 0.24, Wt + 0.6, M.ceil, pitch);
  part((u1 + uEnd) / 2, yTop + H0 + 0.12, 0, uEnd - u1 + 0.2, 0.24, Wt + 0.6, M.ceil);
  for (let u = u0 + 1.2, i = 0; u < u1; u += 2.4, i++) part(u, yOf(u) + H0 - 0.03, 0, 1.3, 0.05, Math.min(1.2, Wt * 0.45), !running && i % 3 === 1 ? M.lampDead : M.lamp, pitch);
  // конец шахты: внизу — темнота (туман слоями), наверху — свет города
  {
    const ye = yTop + H0 / 2;
    part(uEnd + 0.2, ye, 0, 0.3, H0 + 1, Wt + 0.6, up ? mat(null, 0xdce6ee, { basic: true }) : mat(null, 0x020203, { basic: true }));
    const fogM = up ? mat(null, 0x5a646e, { basic: true, blending: 'add' }) : mat(null, 0x000000, { basic: true, transparent: true, opacity: 0.32 });
    for (let k = 0; k < 5; k++) { const u = u1 - 5 + k * 1.6, g = new THREE.PlaneGeometry(Wt + 0.4, H0 + 1.6); g.rotateY(-HP); g.translate(u, yOf(u) + H0 / 2, 0); add(g, fogM); }
  }
  // свет у входа в шахту; гул работающего эскалатора
  { const [x, z] = at(u0 + 1, 0); B.light(x, z, { y: H0 - 0.4, col: 0xeef4ff, i: running ? 1.5 : 0.7, d: 10, fixture: false, flicker: running ? 0 : 1 }); if (running) B.emit('server', x, 1, z); }

  // ---------------------------------------------------------------- вывеска над проёмом (со стороны комнаты)
  {
    const [x, z] = at(-0.15, 0), ry = [0, -HP, Math.PI, HP][side];
    B.label(up ? 'ВЫХОД В ГОРОД ↑ · 出口' : '↓ К ПОЕЗДАМ · ホーム', x, H0 + 0.34, z, ry, { decal:true, w: 256, h: 32, size: 15, pw: Math.min(3.6, Wt + 0.6), ph: 0.44, bg: up ? '#123a24' : '#14203a', fg: '#ffffff', border: '#e8e0c0' });
  }

  // ---------------------------------------------------------------- не проход: дальше площадки не пускают
  if (!o.passage) {
    const [gx, gz] = at(1.05, 0);
    (B.guardCols ||= []).push(side % 2 ? [gx, 1.5, gz, 0.15, 1.5, Wt / 2 + 0.2] : [gx, 1.5, gz, Wt / 2 + 0.2, 1.5, 0.15]);
    const bar = running ? M.yellow : M.dark;
    for (const s of [-1, 1]) part(0.95, 0.5, s * (Wt / 2 - 0.15), 0.08, 1.0, 0.08, M.dark);
    part(0.95, 0.9, 0, 0.06, running ? 0.12 : 0.04, Wt - 0.3, bar);
    const [lx2, lz2] = at(0.85, 0);
    B.label(running ? '点検中 · РЕМОНТ' : 'НЕ РАБОТАЕТ', lx2, 1.25, lz2, [0, -HP, Math.PI, HP][side], { decal:true, w: 128, h: 24, size: 11, pw: 1.2, ph: 0.24, bg: running ? '#e8c020' : '#2a2a2a', fg: running ? '#1a1a1a' : '#e8e0c0', border: '#1a1a1a' });
  }
  return { width: Wt, h: H0 };
}
