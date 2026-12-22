// Эффект предмета на Санко — общий для инвентаря (raidinv.js) и вещи на полу (floorloot.js).
// Сначала проверка, потом дело вызывающего: предмет тратится только при ok.
import { W } from './state.js';
import { hud } from './hud.js';
import { audio } from './audio.js';
import { FRESH_MUL, startFresh } from './fresh.js';

export function applyItemUse(d, it = null) {
  const u = d && d.use, p = W.player;
  if (!u || !p) return { ok: false };
  const S = p.stats, fr = it && it.fresh ? FRESH_MUL : 1;
  if (u.hp && S.hp >= S.maxHp && !u.regen && !u.spd && !(it && it.fresh)) { hud.toast('Здоровье и так полное'); audio.play('empty', { vol: .4 }); return { ok: false, why: 'hp' }; }
  if (u.ammo && S.ammo >= S.ammoMax) { hud.toast('Патронов под завязку'); audio.play('empty', { vol: .4 }); return { ok: false, why: 'ammo' }; }
  if (u.hp) p.heal(u.hp * fr);
  if (u.regen) { const rg = u.regen * fr; p.regenBoost = (p.regenBoost || 0) + rg; setTimeout(() => { p.regenBoost = Math.max(0, (p.regenBoost || 0) - rg); }, (u.t || 10) * 1000); }
  if (u.spd) { p.spdMul = u.spd; p.spdT = Math.max(u.t || 6, u.turboMax && p.turboMax ? p.spdT : 0); p.turboMax = u.turboMax || 0; if (W.fx) W.fx.ring(p.pos.clone().setY(p.pos.y + 1), 1.4, 0x60c8ff, 0.45); }
  const fb = it && it.fresh ? startFresh(it.id) : null;
  if (u.ammo) S.ammo = Math.min(S.ammoMax, S.ammo + u.ammo);
  if (u.bomb) S.bombs = (S.bombs || 0) + u.bomb;
  audio.play(u.ammo ? 'bulletin' : u.bomb ? 'gun_draw' : 'repair', { vol: .7 });
  if (W.run) W.run.itemsUsed = (W.run.itemsUsed || 0) + 1;   // обучение: «вылечиться из инвентаря»
  return { ok: true, fresh: fb };
}
