// Роглайт: бафы (49 из старой игры), редкости, карточки, подбор, лавки, мета-прогресс.
import { autoPlace, newUid } from './loot.js';
import { rigGrow } from './ammo.js';
import * as THREE from 'three';
import { supplyCase, lootSurface, dropMark } from './loot-art.js';
import { W, emit } from './state.js';
import { rarityFallbackOrder, RARITY, GUNS, dropGunIds, newGun, gunPrice, rollAffix, rollDefect, AFFIXES, DEFECTS } from './weapons.js';
import { audio } from './audio.js';
import { GROUPS } from './physics.js';
import { mat } from './ps1.js';
import { gunModel } from './weapons.js';
import { RNG, pick, shuffle, rand, randi } from './util.js';

export const BUFFS = [
  { id: 'dmg', ic: '🗡️', nm: 'Заточка', ds: '+20% урона', base: 35, stack: true },
  { id: 'rof', ic: '⚡', nm: 'Спусковой крючок', ds: '+15% скорострельности', base: 35, stack: true },
  { id: 'spd', ic: '👟', nm: 'Ботинки', ds: '+12% скорости бега', base: 30, stack: true },
  { id: 'hp', ic: '❤️', nm: 'Живучесть', ds: '+25 к макс. HP', base: 35, stack: true },
  { id: 'regen', ic: '✚', nm: 'Регенерация', ds: '+0.6 HP в секунду', base: 45, stack: true },
  { id: 'multi', ic: '🔱', nm: 'Двойной ствол', ds: '+1 пуля за выстрел', base: 75, stack: true, max: 5 },
  { id: 'pierce', ic: '➹', nm: 'Бронебойность', ds: 'Пробивает +1 врага насквозь', base: 55, stack: true, max: 6 },
  { id: 'crit', ic: '🎯', nm: 'Меткий глаз', ds: '+8% шанс крит. попадания', base: 45, stack: true, max: 8 },
  { id: 'critd', ic: '💥', nm: 'Смертельный крит', ds: '+50% к урону критов', base: 50, stack: true },
  { id: 'life', ic: '🩸', nm: 'Вампиризм', ds: '+2 HP за каждое убийство', base: 55, stack: true },
  { id: 'armor', ic: '🛡️', nm: 'Толстая шкура', ds: '−15% получаемого урона', base: 55, stack: true, max: 5 },
  { id: 'dodge', ic: '🌀', nm: 'Скользкий', ds: '+8% шанс уклонения', base: 55, stack: true, max: 6 },
  { id: 'coin', ic: '🪙', nm: 'Жадность', ds: '+30% монет с врагов', base: 40, stack: true },
  { id: 'boss', ic: '☠️', nm: 'Охотник на боссов', ds: '+30% урона боссам', base: 50, stack: true },
  { id: 'mag', ic: '📦', nm: 'Патронташ', ds: '+4 к размеру магазина', base: 35, stack: true },
  { id: 'reload', ic: '🔃', nm: 'Быстрые руки', ds: '−20% времени перезарядки', base: 40, stack: true, max: 4 },
  { id: 'range', ic: '🔭', nm: 'Дальнобойность', ds: '+30% дальности выстрела', base: 30, stack: true },
  { id: 'spread', ic: '✛', nm: 'Кучность', ds: '−30% разброса', base: 35, stack: true, max: 4 },
  { id: 'explos', ic: '🧨', nm: 'Разрывные пули', ds: 'Взрыв по площади при попадании', base: 80, stack: true, max: 3 },
  { id: 'adren', ic: '🔥', nm: 'Адреналин', ds: '+40% скорострельности при HP<30%', base: 45 },
  { id: 'bers', ic: '😡', nm: 'Берсерк', ds: '+40% урона при HP<30%', base: 45 },
  { id: 'streak', ic: '🎏', nm: 'Раж', ds: 'Серия убийств повышает урон', base: 50 },
  { id: 'glass', ic: '🔮', nm: 'Стеклянная пушка', ds: '+60% урона, но −25% макс. HP', base: 60 },
  { id: 'revive', ic: '👼', nm: 'Второе дыхание', ds: 'Одно воскрешение с 50% HP', base: 130 },
  { id: 'thorns', ic: '🌵', nm: 'Шипы', ds: 'Урон атакующему в ближнем бою', base: 45 },
  { id: 'magnet', ic: '🧲', nm: 'Магнит', ds: 'Монеты и припасы тянутся к тебе', base: 25 },
  { id: 'lucky', ic: '🍀', nm: 'Удача', ds: '+4% к шансу вкусных дропов', base: 60, stack: true, max: 4 },
  { id: 'pocket', ic: '🎒', nm: 'Сумка для разгрузки', ds: '+2 ячейки только под патроны', base: 35, stack: true, max: 4 },
  { id: 'ebat', ic: '🔋', nm: 'Энергобатарейка', ds: '+1 к магазину электрооружия', base: 40, stack: true, max: 5 },
  { id: 'thick', ic: '🧱', nm: 'Очень толстая кожа', ds: '+40 HP, но −12% скорости бега', base: 55 },
  { id: 'patron', ic: '💼', nm: 'Меценат', ds: '−15% цены в магазинах', base: 55, stack: true, max: 3 },
  { id: 'stim', ic: '💊', nm: 'Стимпак', ds: 'Ремкомплект даёт +40% скорости на 5с', base: 45 },
  { id: 'sapper', ic: '💣', nm: 'Сапёр', ds: '+1 бомба, +35% урона бомб', base: 50, stack: true, max: 3 },
  { id: 'rico', ic: '🔗', nm: 'Рикошетчик', ds: '+1 отскок пуль от стен', base: 50, stack: true, max: 3 },
  { id: 'rungun', ic: '🏃', nm: 'Стрелок на бегу', ds: 'В движении −разброс и +15% скорострельности', base: 50 },
  { id: 'first', ic: '🎯', nm: 'Первый выстрел', ds: 'Первый выстрел после перезарядки — крит', base: 55 },
  { id: 'medkit', ic: '🩹', nm: 'Полевая аптечка', ds: '+1 ремкомплект, лечит на 10% больше', base: 50, stack: true, max: 3 },
  { id: 'vest', ic: '🪖', nm: 'Бронежилет', ds: '+10 щита, восстанавливается через 10с без урона', base: 60, stack: true, max: 5 },
  { id: 'collect', ic: '🌟', nm: 'Коллекционер', ds: 'Награды — 4 карты вместо 3', base: 70 },
  { id: 'vabank', ic: '⚖️', nm: 'Ва-банк', ds: 'РИСК: +30% урона, но −15% макс. HP', base: 55, stack: true },
  { id: 'heavy', ic: '🐌', nm: 'Тяжёлый калибр', ds: 'РИСК: +30% урона, но −15% скорости бега', base: 55, stack: true },
  { id: 'fanat', ic: '🏹', nm: 'Фанатик', ds: 'РИСК: +12% крит-шанс, но −18% скорострельности', base: 55, stack: true },
  { id: 'swift', ic: '💨', nm: 'Стремительная', ds: '+2 заряда кувырка', base: 60, stack: true, max: 3 },
  { id: 'katana', ic: '🗡️', nm: 'Киберкатана', ds: 'Даёт киберкатану для ближнего боя.', base: 70 },
  { id: 'carbon', ic: '🛠', nm: 'Карбоновые пластины', ds: 'Неуязвимость при входе в комнату: 2с → 6с', base: 60 },
  { id: 'flywh', ic: '⚙️', nm: 'Маховик', ds: 'Убийство: +8% хода и стрельбы, до 3 стаков', base: 55 },
];
export const BUFF_BY_ID = {}; BUFFS.forEach((b) => (BUFF_BY_ID[b.id] = b));
const BUFF_RARITY = { magnet: 'common', spd: 'common', range: 'common', dmg: 'common', rof: 'common', hp: 'common', mag: 'common', spread: 'common', pocket: 'common', coin: 'common',
  reload: 'uncommon', ebat: 'uncommon', crit: 'uncommon', regen: 'uncommon', adren: 'uncommon', bers: 'uncommon', thorns: 'uncommon', stim: 'uncommon', sapper: 'uncommon', thick: 'uncommon', heavy: 'uncommon', swift: 'uncommon',
  critd: 'rare', boss: 'rare', streak: 'rare', rico: 'rare', rungun: 'rare', medkit: 'rare', life: 'rare', armor: 'rare', dodge: 'rare', pierce: 'rare', patron: 'rare', first: 'rare', vabank: 'rare', fanat: 'rare', carbon: 'rare', flywh: 'rare',
  lucky: 'epic', vest: 'epic', collect: 'epic', glass: 'epic', katana: 'epic',
  multi: 'legend', explos: 'legend', revive: 'legend' };
const CURSED = new Set(['glass', 'thick', 'vabank', 'heavy', 'fanat']);
BUFFS.forEach((b) => { b.rr = BUFF_RARITY[b.id] || 'common'; b.cursed = CURSED.has(b.id); });

function giveItem(id,drop=true) {
  const it={id,uid:newUid(),r:0}, I=W.run.inv;
  const grids=id==='grenade'?[I.pockets,I.backpack]:[I.backpack,I.pockets];
  if(grids.some(G=>G && autoPlace(G,it))) return true;
  if(drop) emit('overflowItem',it);
  return false;
}
export function applyBuff(id) {
  const p = W.player, S = p.stats; W.run.owned[id] = (W.run.owned[id] || 0) + 1;
  switch (id) {
    case 'dmg': S.damage *= 1.2; break; case 'rof': S.fireRateMul *= 1.15; break; case 'spd': S.moveSpeed *= 1.12; break;
    case 'hp': S.maxHp += 25; S.hp += 25; break; case 'regen': S.regen += 0.6; break; case 'multi': S.pelletBonus += 1; break;
    case 'pierce': S.pierce += 1; break; case 'crit': S.critChance += 0.08; break; case 'critd': S.critMult += 0.5; break;
    case 'life': S.lifesteal += 2; break; case 'armor': S.damageReduction = 1 - (1 - S.damageReduction) * 0.85; break; case 'dodge': S.dodge += 0.08; break;
    case 'coin': S.coinMult *= 1.3; break; case 'boss': S.bossDmg *= 1.3; break; case 'mag': S.magBonus += 4; break; case 'reload': S.reloadMul *= 0.8; break;
    case 'range': S.range *= 1.3; break; case 'spread': S.spreadMul *= 0.7; break; case 'pocket': rigGrow(2); break; case 'explos': S.explosive += 0.5; break;
    case 'adren': S.adrenaline = true; break; case 'bers': S.berserk = true; break; case 'streak': S.killstreak = true; break;
    case 'glass': S.damage *= 1.6; S.maxHp = Math.round(S.maxHp * 0.75); S.hp = Math.min(S.hp, S.maxHp); break;
    case 'revive': S.revive = true; break; case 'thorns': S.thorns = true; break; case 'magnet': S.magnet = true; break; case 'lucky': S.luck += 0.04; break;
    case 'ebat': S.eMagBonus += 1; break; case 'thick': S.maxHp += 40; S.hp += 40; S.moveSpeed *= 0.88; break; case 'patron': S.priceMult *= 0.85; break;
    case 'stim': S.stim = true; break; case 'sapper': giveItem('grenade'); S.bombDmgMul *= 1.35; break; case 'rico': S.bounceBonus += 1; break;
    case 'rungun': S.runGun = true; break; case 'first': S.firstShotBuff = true; break; case 'medkit': S.repairMax += 1; S.repair += 1; S.healMul += 0.1; break;
    case 'vest': S.armorShieldMax += 10; S.armorShield += 10; break; case 'collect': S.sphereCards = 4; break;
    case 'vabank': S.damage *= 1.3; S.maxHp = Math.round(S.maxHp * 0.85); S.hp = Math.min(S.hp, S.maxHp); break;
    case 'heavy': S.damage *= 1.3; S.moveSpeed *= 0.85; break; case 'fanat': S.critChance += 0.12; S.fireRateMul *= 0.82; break;
    case 'swift': S.dashMax += 2; p.dashCharges += 2; break; case 'katana': giveItem('cyberkatana'); break; case 'carbon': S.carbon = true; break; case 'flywh': S.flywheel = true; break;
  }
  emit('hud'); emit('buffs');
}
export function buffAvailable(b) {
  const n = W.run.owned[b.id] || 0;
  if (!b.stack && n) return false; if (b.stack && b.max && n >= b.max) return false; return true;
}
export function pickTreasureBuff() {
  for (const tier of rarityFallbackOrder(W.run, W.player.stats.luck)) { const bag = shuffle(BUFFS.filter((b) => b.rr === tier && buffAvailable(b))); if (bag.length) return bag[0].id; }
  return pick(BUFFS).id;
}
export function cardChoices(n) { const out = new Set(); let g = 0; while (out.size < n && g++ < 50) out.add(pickTreasureBuff()); return [...out]; }
export function shopPrice(id) { const b = BUFF_BY_ID[id]; const owned = W.run.owned[id] || 0; const z = W.run.zoneIdx; return Math.max(8, Math.round(b.base * 2.2 * (1 + 0.12 * (z - 1)) * (1 + 0.35 * owned) * W.player.stats.priceMult / 5) * 5); }
export function rollGunDrop() {
  const ids = dropGunIds();
  for (const tier of rarityFallbackOrder(W.run, W.player.stats.luck)) { const bag = ids.filter((id) => GUNS[id].rr === tier); if (bag.length) return pick(bag); }
  return 'smg';
}
// ствол с характером: аффикс или дефект
export function makeLootGun(id) {
  const g = newGun(id);
  const r = Math.random();
  if (r < 0.35) { const a = rollAffix(g); if (a) g.affixes.push(a); }
  else if (r < 0.55) { const d = rollDefect(g); if (d) g.defects.push(d); }
  return g;
}

// ---------------------------------------------------------------- подбор
const PICK = {
  coin: { col: 0xffd040, r: 0.11, snd: 'coin' }, hp: { col: 0xff4050, r: 0.15, snd: 'take' }, ammo: { col: 0xd8c070, r: 0.14, snd: 'take' },
  bomb: { col: 0x2a2a2a, r: 0.15, snd: 'take' }, repair: { col: 0x60ffb0, r: 0.15, snd: 'repair' }, buff: { col: 0xc8a2ff, r: 0.22, snd: 'jewel' }, gun: { col: 0xffffff, r: 0.3, snd: 'swap0' },
  orb: { col: 0xc8a2ff, r: 0.3, snd: 'jewel' },
};
const pickGeo = { coin: new THREE.CylinderGeometry(1, 1, 0.3, 8).rotateX(Math.PI / 2), box: new THREE.BoxGeometry(1.4, 1, 1), ball: new THREE.OctahedronGeometry(1, 0) };
const DOWN = new THREE.Vector3(0, -1, 0), _o = new THREE.Vector3();
function floorUnder(p) {
  if (!W.phys) return 0;
  const h = W.phys.ray(_o.set(p.x, p.y + 0.6, p.z), DOWN, 5, GROUPS.rayStatic);
  return h && h.normal.y > 0.6 ? Math.max(-20, h.point.y) : 0;
}
// «Шар» за зачистку комнаты (решение автора 2026-12-09): тумба-пилон с парящим шаром, E — выбор одного бафа из трёх
function orbMesh() {
  const g = new THREE.Group();
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.32, 0.12, 8), mat('metal_dark', 0x3a3e46)); base.position.y = 0.06; g.add(base);
  const col = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.15, 0.62, 6), mat('metal', 0x5a5e66)); col.position.y = 0.43; g.add(col);
  const cup = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.03, 4, 12), mat(null, 0xc8a2ff, { basic: true })); cup.rotation.x = Math.PI / 2; cup.position.y = 0.76; g.add(cup);
  const ball = new THREE.Mesh(new THREE.IcosahedronGeometry(0.16, 1), mat(null, 0xd8b8ff, { basic: true })); ball.position.y = 1.02; g.add(ball);
  const halo = new THREE.Mesh(new THREE.IcosahedronGeometry(0.24, 1), new THREE.MeshBasicMaterial({ color: 0xa070ff, transparent: true, opacity: 0.25, depthWrite: false, blending: THREE.AdditiveBlending })); ball.add(halo);
  g.userData.ball = ball; g.userData.halo = halo;
  return g;
}
export function spawnPickup(kind, pos, o = {}) {
  const P = PICK[kind]; let mesh;
  if (kind === 'orb') {
    mesh = orbMesh(); mesh.position.set(pos.x, floorUnder(pos), pos.z); W.room.group.add(mesh);
    const pk = { kind, mesh, pos: mesh.position, vel: new THREE.Vector3(), t: 0, still: true, ball: mesh.userData.ball, halo: mesh.userData.halo, ...o };
    W.pickups.push(pk); return pk;
  }
  if (kind === 'gun') { mesh = gunModel(o.gun.id, { noRoll: true }).obj; mesh.scale.setScalar(1.1); }
  else if (kind === 'repair' || kind === 'ammo') {
    mesh = supplyCase(kind); mesh.scale.setScalar(kind === 'ammo' ? 2.8 : 2.2);
  } else {
    const geo = kind === 'coin' ? pickGeo.coin : kind === 'buff' || kind === 'hp' ? pickGeo.ball : pickGeo.box;
    const m = kind === 'buff' ? mat(null, P.col, { basic: true }) : lootSurface('pickup', P.col);
    if (kind !== 'buff') { m.emissive.setHex(P.col); m.emissiveIntensity = 0.35; }
    mesh = new THREE.Mesh(geo, m); mesh.scale.setScalar(P.r);
  }
  if (!o.still && !o.price && kind !== 'buff') {
    const marker = dropMark(kind, kind === 'coin' ? .24 : .37);
    marker.scale.divideScalar(mesh.scale.x);
    marker.position.y /= mesh.scale.y;
    mesh.add(marker);
  }
  // gy — пол под предметом (луч вниз): раньше пол везде считался на нуле — добыча со второго этажа проваливалась
  // на первый, на полу дома (он на фундаменте) тонула в нём и подпрыгивала под ним. Товар на постаменте — как был
  const gy = o.still ? 0 : floorUnder(pos);
  mesh.position.copy(pos); mesh.position.y = Math.max(gy + 0.3, pos.y);
  W.room.group.add(mesh);
  const pk = { kind, mesh, pos: mesh.position, vel: new THREE.Vector3(rand(-2, 2), rand(2, 4), rand(-2, 2)), t: 0, gy, gx: pos.x, gz: pos.z, ...o };
  if (o.still) pk.vel.set(0, 0, 0);
  if (kind === 'buff' || kind === 'gun') { pk.vel.set(0, 0, 0); pk.float = mesh.position.y; }
  W.pickups.push(pk);
  return pk;
}
export function dropLoot(pos, kind = 'any', coins = 0) {
  const S = W.player.stats;
  const n = Math.round(coins * S.coinMult);
  for (let i = 0; i < Math.min(8, Math.ceil(n / 3)); i++) spawnPickup('coin', pos.clone(), { value: Math.ceil(n / Math.min(8, Math.ceil(n / 3))) });
  const r = Math.random();
  if (kind === 'food') { spawnPickup('hp', pos.clone(), { value: 15 }); return; }
  if (kind === 'ammo') { spawnPickup('ammo', pos.clone(), { value: 20 }); return; }
  if (kind === 'coins') { for (let i = 0; i < 4; i++) spawnPickup('coin', pos.clone(), { value: 5 }); return; }
  if (r < 0.14) spawnPickup('hp', pos.clone(), { value: 10 });
  else if (r < 0.36) spawnPickup('ammo', pos.clone(), { value: 12 });
  else if (r < 0.40) spawnPickup('bomb', pos.clone());
  else if (r < 0.42 + S.luck) spawnPickup('repair', pos.clone());
}
export function updatePickups(dt) {
  const p = W.player; if (!p) return;
  for (let i = W.pickups.length - 1; i >= 0; i--) {
    const k = W.pickups[i]; k.t += dt;
    if (k.kind === 'orb') { k.ball.position.y = 1.02 + Math.sin(k.t * 2) * 0.05; k.ball.rotation.y += dt * 1.4; k.halo.material.opacity = 0.18 + Math.sin(k.t * 3) * (W.noFlash ? 0.02 : 0.08); continue; }
    if (k.float !== undefined) { k.mesh.position.y = k.float + Math.sin(k.t * 2) * 0.1; k.mesh.rotation.y += dt * 1.5; }
    else {
      k.vel.y -= 14 * dt; k.pos.addScaledVector(k.vel, dt);
      // отъехал — пол под ним заново (сошёл с этажа, скатился с пола дома)
      if (Math.abs(k.pos.x - k.gx) + Math.abs(k.pos.z - k.gz) > 0.4) { k.gx = k.pos.x; k.gz = k.pos.z; k.gy = floorUnder(k.pos); }
      const fy = (k.gy || 0) + 0.2;
      if (k.pos.y < fy) {
        k.pos.y = fy;
        if (!k.sounded) {
          audio.lootImpact(k.kind==='gun'?'heavy':k.kind==='coin'?'small':'medium',k.pos,-k.vel.y);
          k.sounded=true;
        }
        k.vel.y = Math.abs(k.vel.y) * 0.35; k.vel.x *= 0.6; k.vel.z *= 0.6; }
      k.pos.x = Math.max(-W.room.hw + .3, Math.min(W.room.hw - .3, k.pos.x)); k.pos.z = Math.max(-W.room.hd + .3, Math.min(W.room.hd - .3, k.pos.z));
      k.mesh.rotation.y += dt * 3;
    }
    const d = Math.hypot(p.pos.x - k.pos.x, p.pos.z - k.pos.z);
    const auto = k.kind !== 'buff' && k.kind !== 'gun' && !k.price;
    if (auto && (p.stats.magnet || k.kind === 'coin') && d < (p.stats.magnet ? 7 : 2.2) && k.t > 0.4) { const to = new THREE.Vector3(p.pos.x - k.pos.x, 0, p.pos.z - k.pos.z).normalize(); k.pos.addScaledVector(to, dt * 9); }
    if (auto && d < 0.8 && k.t > 0.3) { if (takePickup(k)) { W.room.group.remove(k.mesh); W.pickups.splice(i, 1); } }
  }
}
export function takePickup(k) {
  const p = W.player, S = p.stats;
  if (k.kind === 'coin') {
    if(k.atmKey){
      const coins=W.room.cell.state.atmCoins;
      if(!coins?.[k.atmKey] || k.collected)return false;
      k.collected=true;
      coins[k.atmKey]--;
    }
    W.run.coins += k.value || 1; audio.syn('coin', { vol: 0.5 }); emit('hud'); return true;
  }
  if (k.kind === 'hp') { if (S.hp >= S.maxHp) return false; p.heal(k.value || 10); audio.play('take', { vol: 0.6 }); return true; }
  if (k.kind === 'ammo') { if (S.ammo >= S.ammoMax) return false; S.ammo = Math.min(S.ammoMax, S.ammo + (k.value || 12)); audio.play('take', { vol: 0.6 }); emit('hud'); return true; }
  if (k.kind === 'bomb') { if(!giveItem('grenade',false)) return false; audio.play('take', { vol: 0.6 }); emit('hud'); return true; }
  if (k.kind === 'repair') { if (S.repair >= S.repairMax) return false; S.repair++; audio.play('repair', { vol: 0.6 }); emit('hud'); return true; }
  if (k.kind === 'buff') { applyBuff(k.buff); audio.play('jewel', { vol: 0.8 }); emit('toast', `${BUFF_BY_ID[k.buff].ic} ${BUFF_BY_ID[k.buff].nm}: ${BUFF_BY_ID[k.buff].ds}`); return true; }
  if (k.kind === 'gun') { emit('takeGun', k.gun); return true; }
  if (k.kind === 'orb') { audio.play('jewel', { vol: 0.8 }); emit('orb'); return true; }
  return false;
}

// ---------------------------------------------------------------- мета
const META_KEY = 'hood_meta_v1';
export function loadMeta() { try { return JSON.parse(localStorage.getItem(META_KEY)) || { runs: 0, wins: 0, best: 0, shards: 0, unlocked: [] }; } catch (e) { return { runs: 0, wins: 0, best: 0, shards: 0, unlocked: [] }; } }
export function saveMeta(m) { try { localStorage.setItem(META_KEY, JSON.stringify(m)); } catch (e) { } }
export const META_PERKS = [
  { id: 'start_smg', nm: 'Самопальный ПП', ds: 'Начинать забег с самопальным ПП', cost: 30 },
  { id: 'start_hp', nm: 'Закалённый корпус', ds: '+20 макс. HP в начале забега', cost: 25 },
  { id: 'start_coins', nm: 'Заначка', ds: '+60 монет в начале забега', cost: 20 },
  { id: 'start_bombs', nm: 'Подрывник', ds: '+2 бомбы в начале забега', cost: 20 },
  { id: 'start_card', nm: 'Подарок судьбы', ds: 'Выбор бафа в начале забега', cost: 40 },
];
export { RARITY, AFFIXES, DEFECTS };
