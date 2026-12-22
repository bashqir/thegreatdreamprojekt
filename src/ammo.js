// Патроны — предмет инвентаря (решение автора 2026-12-09): стак до 100 штук в клетке 1×1, отдельного кармана под патроны нет.
// Запас Санко — сумма стаков в разгрузке, карманах, рюкзаке и подсумке. Сколько влезет, столько и унесёт.
// stats.ammo и stats.ammoMax (player.js) — свойства поверх этих стеков: старый код «ammo -= n» сам снимает патроны со стеков.
// Без инвентаря (Убежище, проверочные комнаты) запас — просто число, как раньше.
import { W } from './state.js';
import { autoPlace, newUid, dims } from './loot.js';

export const AMMO_STACK = 100;
export const isAmmo = (it) => it && it.id === 'ammo';
// старая «пачка» без счётчика (склад, рецепт фабрикатора) — 40 штук
export const ammoN = (it) => (it.n == null ? 40 : it.n);
export const ammoLive = () => !!(W.run && W.run.inv && !W.run.hub);
// порядок: сначала разгрузка (для неё и сделана), потом карманы, рюкзак; подсумок — последним, его жалко
function grids() {
  const I = W.run && W.run.inv; if (!I) return [];
  return [I.rig, I.pockets, I.backpack, I.secure].filter((G) => G && G.w > 0 && G.h > 0);
}
export function ammoCount() {
  let n = 0;
  for (const G of grids()) for (const it of G.items) if (isAmmo(it) && !it.hid) n += ammoN(it);
  return n;
}
// сколько ещё влезет: свободное место в начатых стеках и пустые клетки по 100
function freeCells(G) {
  const used = new Set();
  for (const it of G.items) { const [w, h] = dims(it); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) used.add((it.x + x) + ',' + (it.y + y)); }
  return G.w * G.h - used.size;
}
export function ammoRoom(only = null) {
  let n = 0;
  for (const G of only ? [only] : grids()) { for (const it of G.items) if (isAmmo(it) && !it.hid) n += Math.max(0, AMMO_STACK - ammoN(it)); n += freeCells(G) * AMMO_STACK; }
  return n;
}
// снять k патронов: с самых маленьких стеков, чтобы клетки освобождались
export function takeAmmo(k) {
  let got = 0;
  for (const G of grids()) {
    const st = G.items.filter((it) => isAmmo(it) && !it.hid).sort((a, b) => ammoN(a) - ammoN(b));
    for (const it of st) {
      if (got >= k) return got;
      const t = Math.min(k - got, ammoN(it)); it.n = ammoN(it) - t; got += t;
      if (it.n <= 0) G.items.splice(G.items.indexOf(it), 1);
    }
  }
  return got;
}
// положить k патронов: досыпать в начатые стеки, потом новые стеки в пустые клетки. Вернёт, сколько не влезло
export function addAmmo(k, only = null) {
  k = Math.round(k); if (k <= 0) return 0;
  const gs = only ? [only] : grids();
  for (const G of gs) for (const it of G.items) {
    if (k <= 0) return 0;
    if (!isAmmo(it) || it.hid) continue;
    const t = Math.min(k, AMMO_STACK - ammoN(it)); if (t > 0) { it.n = ammoN(it) + t; k -= t; }
  }
  for (const G of gs) while (k > 0) {
    const it = { uid: newUid(), id: 'ammo', n: Math.min(AMMO_STACK, k), x: 0, y: 0, r: 0 };
    if (!autoPlace(G, it)) break;
    k -= it.n;
  }
  return k;
}
// свойства запаса на объекте характеристик: frac — дробный расход (огнемёт тратит по четверти патрона за тик)
export function ammoProps(S, start = 60, max = 100) {
  let pool = start, poolMax = max, frac = 0;
  Object.defineProperty(S, 'ammo', {
    enumerable: true, configurable: true,
    get() { if (!ammoLive()) return pool; const n = ammoCount(); if (n <= 0) frac = 0; return Math.max(0, n - frac); },
    set(v) {
      if (!ammoLive()) { pool = Math.max(0, v); return; }
      let d = v - this.ammo;
      if (d < 0) { frac -= d; const w = Math.floor(frac + 1e-6); if (w > 0) { const got = takeAmmo(w); frac = got < w ? 0 : frac - w; } }
      else if (d > 0) { if (d <= frac) frac -= d; else { d -= frac; frac = 0; addAmmo(d); } }
    },
  });
  // «полный запас» с инвентарём — всё, что влезает: так проверки «патронов под завязку» значат «некуда класть»
  Object.defineProperty(S, 'ammoMax', {
    enumerable: true, configurable: true,
    get() { return ammoLive() ? this.ammo + ammoRoom() : poolMax; },
    set(v) { if (!ammoLive()) poolMax = v; },
  });
  // выдать патроны на рейд, когда инвентарь уже собран: добрать до того, что набралось в числе (60 + имплант «Подсумок»)
  Object.defineProperty(S, 'issueAmmo', { enumerable: false, value: () => { if (!ammoLive()) return; const have = ammoCount(); if (have < pool) addAmmo(pool - have); } });
  return S;
}
// «Сумка для разгрузки» (баф вместо «+40 к запасу»): +2 клетки только под патроны, до 8 клеток
const RIG_SHAPE = { 2: [2, 1], 4: [4, 1], 6: [3, 2], 8: [4, 2] };
export function rigGrow(cells = 2) {
  const I = W.run && W.run.inv; if (!I) return;
  const G = I.rig || (I.rig = { w: 0, h: 0, items: [] });
  const n = Math.min(8, G.w * G.h + cells), [w, h] = RIG_SHAPE[n] || [n, 1];
  const keep = G.items.splice(0); G.w = w; G.h = h;
  for (const it of keep) if (!autoPlace(G, it)) { for (const K of [I.pockets, I.backpack]) if (K && autoPlace(K, it)) break; }
}
