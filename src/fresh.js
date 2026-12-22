// Трейт «свежий» (автор 2026-12-09): напиток из бара клуба INSOMNIA. Предмет { ..., fresh: 1 } действует втрое сильнее
// (лечение и регенерация ×3) и даёт свой бонус на минуту. Тот же бонус повторно — таймер с начала, не складывается.
import { W } from './state.js';
import { hud } from './hud.js';

export const FRESH_MUL = 3, FRESH_T = 60;
// бонусы: что меняет в статах Санко (mul — множитель, add — прибавка), иконка для полосы бафов
export const FRESH_BONUS = {
  rate: { nm: 'Разгон', ic: '⚡', ds: 'скорострельность +20%', mul: { fireRateMul: 1.2 } },
  dmg: { nm: 'Злость', ic: '💢', ds: 'урон +20%', mul: { damage: 1.2 } },
  speed: { nm: 'Лёгкие ноги', ic: '👟', ds: 'скорость бега +15%', mul: { moveSpeed: 1.15 } },
  armor: { nm: 'Толстая шкура', ic: '🛡', ds: 'входящий урон −15%', add: { damageReduction: 0.15 } },
  regen: { nm: 'Ремонт на ходу', ic: '🔧', ds: '+1 HP в секунду', add: { regen: 1 } },
  crit: { nm: 'Твёрдая рука', ic: '🎯', ds: 'шанс крита +12%', add: { critChance: 0.12 } },
  reload: { nm: 'Ловкие пальцы', ic: '✋', ds: 'перезарядка на 25% быстрее', mul: { reloadMul: 0.75 } },
};
// какой бонус у какого напитка
export const FRESH_OF = {
  tushonka: 'rate', ramune: 'rate', adrena: 'dmg', chuhai: 'dmg', sakura_cola: 'speed', melon_soda: 'speed',
  vodka: 'armor', beer_z: 'armor', beer_dark: 'armor', water: 'regen', ion_charge: 'reload', can_coffee: 'reload', green_tea: 'crit',
};
export const freshBonus = (id) => FRESH_BONUS[FRESH_OF[id]] || null;
// строка эффекта для описаний: «+30 HP, регенерация +3 HP/с на 10 с · Разгон: скорострельность +20% на минуту»
export function freshLine(id, use) {
  const u = use || {}, b = freshBonus(id), k = FRESH_MUL, out = [];
  if (u.hp) out.push(`+${u.hp * k} HP`);
  if (u.regen) out.push(`регенерация +${+(u.regen * k).toFixed(1)} HP/с на ${u.t || 10} с`);
  if (u.turboMax) out.push(`ускорение на ${u.t} с`);
  if (b) out.push(`${b.nm}: ${b.ds} на минуту`);
  return out.join(' · ');
}

function apply(S, b, sign) {
  for (const [k, v] of Object.entries(b.mul || {})) S[k] = sign > 0 ? S[k] * v : S[k] / v;
  for (const [k, v] of Object.entries(b.add || {})) S[k] += sign * v;
}
// выпила свежий напиток id: бонус на минуту
export function startFresh(id) {
  const p = W.player, key = FRESH_OF[id], b = FRESH_BONUS[key]; if (!p || !b) return null;
  const T = (p.fresh ||= {});
  if (!T[key]) apply(p.stats, b, 1);
  T[key] = FRESH_T;
  hud.buffs();
  return b;
}
// раз в кадр (игра идёт): таймеры бонусов; кончился — стат назад. Раз в секунду — обновить полосу бафов
let acc = 0;
export function tickFresh(dt) {
  const p = W.player, T = p && p.fresh; if (!T) return;
  let any = false, gone = false;
  for (const key of Object.keys(T)) {
    T[key] -= dt; any = true;
    if (T[key] <= 0) { apply(p.stats, FRESH_BONUS[key], -1); delete T[key]; gone = true; }
  }
  acc += dt;
  if (gone || (any && acc >= 1)) { acc = 0; hud.buffs(); }
}
// для полосы бафов: [{ key, nm, ic, ds, left }]
export function freshList() {
  const T = W.player && W.player.fresh; if (!T) return [];
  return Object.entries(T).map(([key, left]) => ({ key, left, ...FRESH_BONUS[key] }));
}
