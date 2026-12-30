// HUD в пиксель-арте (pixui.js, по листу автора): слева портрет с полосами HP/STM и счётчиками,
// справа панель оружия с иконкой ствола, патронами и слотами, в центре пиксельный прицел.
// Миникарта, босс, подсказки, тосты, субтитры, урон и карточки — в тех же рамках.
// Всё рисуется в пикселях арта и растягивается в PIX.S раз; перерисовка — только когда что-то изменилось.
import * as THREE from 'three';
import { W } from './state.js';
import { GUNS, PROJ, effMag, AFFIXES, DEFECTS, RARITY } from './weapons.js';
import { BUFF_BY_ID } from './roguelite.js';
import { ZONES } from './zones.js';
import { DIRS } from './floorgen.js';
import { iconURL, stackCount } from './loot.js';
import { freshList } from './fresh.js';
import { PIX, PAL, cv, fit, panel, tabPanel, weaponPanel, segment, SEGP, smallText, bigText, gunIcon, emojiIcon, onScaleChange } from './pixui.js';

const $ = (id) => document.getElementById(id);
// кружок редкости: 7×7 пикселей, по строке [сдвиг, ширина]
const DOT7 = [[2, 3], [1, 5], [0, 7], [0, 7], [0, 7], [1, 5], [2, 3]];
const SP = () => PIX.sprites;
const css = (c) => (typeof c === 'string' ? c : `rgb(${c[0]},${c[1]},${c[2]})`);

// ---------------------------------------------------------------- мелкие иконки счётчиков
const ICONS = {
  bomb: ['....yo.....', '...o..y....', '.....#.....', '....###....', '..#######..', '.##hh#####.', '.#hh######.', '.#h#######.', '.#########.', '..#######..', '...#####...'],
  kit: ['...hhhhh...', '...h...h...', 'hhhhhhhhhhh', '#h#######h#', '###########', '#hoooowwoh#', '#hooowwooh#', '#hoowwoooh#', '#howwooooh#', '###########', '...........'],
  coin: ['...####....', '..#yyyy#...', '.#yYYyyy#..', '#yYyyyyyo#.', '#yYyyyyyo#.', '#yyyyyyyo#.', '#yyyyyooo#.', '.#yyoooo#..', '..#oooo#...', '...####....', '...........'],
  dash: ['...........', '....hhh....', '...h###h...', '..h#####h..', '.h###w###h.', '.h##www##h.', '.h###w###h.', '..h#####h..', '...h###h...', '....hhh....', '...........'],
};
const ICOL = { '#': [58, 52, 64], h: [138, 128, 146], y: [240, 196, 74], Y: [255, 238, 160], o: [206, 118, 40], r: [190, 52, 48], w: [236, 228, 218] };
const _ic = {};
function icon(name) {
  if (_ic[name]) return _ic[name];
  const rows = ICONS[name], h = rows.length, w = rows[0].length, c = cv(w + 2, h + 2), g = c.getContext('2d');
  const on = (x, y) => x >= 0 && y >= 0 && x < w && y < h && rows[y][x] !== '.';
  for (let y = -1; y <= h; y++) for (let x = -1; x <= w; x++) {
    if (on(x, y)) { g.fillStyle = css(ICOL[rows[y][x]]); g.fillRect(x + 1, y + 1, 1, 1); continue; }
    if (on(x - 1, y) || on(x + 1, y) || on(x, y - 1) || on(x, y + 1)) { g.fillStyle = css(PAL.ink2); g.fillRect(x + 1, y + 1, 1, 1); }
  }
  return (_ic[name] = c);
}
// плашка-счётчик: иконка + мелкие цифры
function chip(g, x, y, ic, txt, col) {
  const t = smallText(txt, col || PAL.txt), w = 4 + ic.width + 1 + t.width + 3, h = 15;
  g.drawImage(panel(w, h, { c: 3, ol: 1, bv: 2, seed: w }), x, y);
  g.drawImage(ic, x + 3, y + Math.floor((h - ic.height) / 2));
  g.drawImage(t, x + 3 + ic.width + 1, y + 3);
  return w;
}
const rr = (n) => Math.round(n * 10) / 10;

// ---------------------------------------------------------------- состояние перерисовки
const H = { lk: '', rk: '', xk: '', mk: '', bk: '', blink: 0, hitT: 0, kill: false, enemy: false, tagT: 0, gun: null };
function setCanvasSize(c, w, h) { if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } fit(c, w, h); const g = c.getContext('2d'); g.imageSmoothingEnabled = false; g.clearRect(0, 0, w, h); return g; }
onScaleChange(() => { H.lk = H.rk = H.xk = H.mk = H.bk = ''; hud.update(); hud.minimap(H.big); });

export const hud = {
  show(on) { $('hud').classList.toggle('on', on); },
  // ------------------------------------------------ левый блок: портрет, HP, STM, бомбы/ремкомплекты/монеты
  update() {
    const p = W.player; if (!p || !PIX.ready) return; const S = p.stats;
    const t = performance.now() / 1000, low = S.hp > 0 && S.hp < S.maxHp * 0.3, blink = low && Math.floor(t * 2.5) % 2;
    const nH = Math.max(8, Math.min(12, Math.round(S.maxHp / 12.5))), nSh = S.armorShieldMax > 0 ? Math.max(1, Math.round(S.armorShieldMax / 12.5)) : 0;
    const hpK = Math.max(0, S.hp / S.maxHp), shK = nSh ? Math.max(0, S.armorShield / S.armorShieldMax) : 0;
    const dashK = S.dashMax ? Math.min(1, (p.dashCharges + (p.dashCharges < S.dashMax ? Math.max(0, 1 - (p.dashT || 0) / 3) : 0)) / S.dashMax) : 0;
    const coins = W.run ? W.run.coins : 0;
    let bombs=0;
    for(const G of Object.values(W.run?.inv||{})) for(const it of G.items)
      if(it.id==='grenade' && !it.hid) bombs+=stackCount(it);
    if(W.run?.gear?.gadget?.id==='grenade') bombs+=stackCount(W.run.gear.gadget);
    const lk = [nH, nSh, rr(hpK * nH * 2), rr(shK * nSh * 2), Math.round(dashK * 16), bombs, S.repair, S.repairMax, coins, blink, PIX.S].join(':');
    if (lk !== H.lk) { H.lk = lk; drawLeft({ nH, nSh, hpK, shK, dashK, blink, bombs, kits: `${S.repair}/${S.repairMax}`, coins }); }
    // ------------------------------------------------ правый блок: оружие
    const g = p.gun();
    $('hudR').style.visibility = g ? '' : 'hidden';
    if (!g) { $('wtag').textContent=''; H.gun=null; return; }
    const d = GUNS[g.id], P = PROJ[d.proj], mag = d.mag > 0 ? effMag(S, g) : 0;
    const ic = gunIcon(g.id, iconURL({ id: 'gun', gun: g.id }), 50, 22, !!P.electro);
    // патроны — стеки в инвентаре (ammo.js): запас считаем в выстрелах этого ствола (ракета тратит больше патронов) и в полных магазинах
    const shotW = Math.max(1, P.weight || 1), res = Math.floor(S.ammo / shotW), mags = mag > 0 ? Math.floor(res / mag) : 0, resK = P.electro ? 1 : Math.min(1, res / Math.max(1, mag * 3 || 60));
    const practice=p.inRange;
    $('hud').classList.toggle('inrange',practice);
    const energy=g.id==='railgun' && !g.ammoMode;
    const rk = [practice,energy,!!g.alt,g.id, g.loaded, mag, res, mags, P.electro ? 1 : 0, g.reloading ? 1 : 0, !!ic, p.active, ['primary', 'secondary', 'electro'].map((k) => (p.slots[k] ? p.slots[k].id : '-')).join(','), PIX.S].join(':');
    if (rk !== H.rk) { H.rk = rk; drawRight({ energy, practice, g, d, P, mag, res, mags, resK, ic, p }); }
    if (H.gun !== g) {
      // имя ствола и модификации — над панелью, гаснет через пару секунд
      H.gun = g; H.tagT = t;
      const rc = d.rr ? RARITY[d.rr].col : PAL.txt;
      const mods = (g.affixes || []).map((a) => AFFIXES[a].nm).join(' · ') + ((g.defects || []).length ? ' <i>' + g.defects.map((x) => DEFECTS[x].nm).join(' · ') + '</i>' : '');
      $('wtag').innerHTML = `<b style="color:${rc}">${d.nm}</b>${mods ? `<span>${mods}</span>` : ''}`;
    }
    $('wtag').classList.toggle('on', t - H.tagT < 2.6);
  },
  buffs() {
    if (!W.run) return;
    const el = $('buffs'); el.innerHTML = '';
    for (const [id, n] of Object.entries(W.run.owned)) {
      const b = BUFF_BY_ID[id]; if (!b) continue;
      const c = cv(20, 20), g = c.getContext('2d');
      g.drawImage(panel(20, 20, { c: 4, ol: 1, bv: 2, seed: id.length }), 0, 0);
      g.drawImage(emojiIcon(b.ic, 14), 3, 3);
      if (n > 1) { const t = smallText(String(n), PAL.gold_); g.drawImage(t, 20 - t.width, 20 - t.height + 1); }
      fit(c); c.title = `${b.nm}: ${b.ds}`; el.appendChild(c);
    }
    // бонусы свежих напитков (fresh.js): иконка и секунды до конца
    for (const f of freshList()) {
      const c = cv(20, 20), g = c.getContext('2d');
      g.drawImage(panel(20, 20, { c: 4, ol: 1, bv: 2, seed: f.key.length + 3 }), 0, 0);
      g.drawImage(emojiIcon(f.ic, 14), 3, 3);
      const t = smallText(String(Math.ceil(f.left)), PAL.gold_); g.drawImage(t, 20 - t.width, 20 - t.height + 1);
      fit(c); c.title = `${f.nm}: ${f.ds}`; el.appendChild(c);
    }
  },
  zone() {
    const r = W.run; if (!r) return;
    // номер зоны в этом рейде и название
    $('zname').innerHTML = `<span>${r.route.length}</span> ${ZONES[r.route[r.route.length - 1]].nm.toUpperCase()}`;
    H.mk = ''; hud.minimap(H.big);
  },
  toggleMap() { H.big = !H.big; H.mk = ''; hud.minimap(H.big); },
  minimap(big = H.big) {
    H.big = !!big;
    const c = $('mini'), f = W.floor; if (!f || !PIX.ready) return;
    const cur = W.room?.cell; if (!cur) return;
    const key = [big, cur.x, cur.y, PIX.S, [...f.cells.values()].map((x) => (x.visited ? 1 : 0) + (x.cleared ? 2 : 0) + (x.mapped ? 4 : 0)).join(''), W.run ? W.run.zoneIdx : 0].join(':');
    if (key === H.mk) return; H.mk = key;
    const MW = big ? 168 : 76, MH = big ? 150 : 66, CS = big ? 12 : 7, r = W.run;
    const g = setCanvasSize(c, MW, MH + 9);
    g.drawImage(panel(MW, MH, { c: 5, seed: 9 }), 0, 0);
    g.save(); g.beginPath(); g.rect(5, 5, MW - 10, MH - 10); g.clip();
    const ox = Math.floor(MW / 2 - (cur.x + 0.5) * CS), oy = Math.floor(MH / 2 - (cur.y + 0.5) * CS);
    const col = { boss: '#c83a2a', shop: '#d8b030', treasure: '#ffd060', secret: '#8a6ac8', start: '#6a8a5a', wshop: '#d8a050', forge: '#d8a050', augment: '#60d0c0', vending: '#c8a040', mystery: '#c8a2ff', sacrifice: '#a02020', quiet: '#60a0d0', point: '#5affd0' };
    const cells = [...f.cells.values()];
    for (const c2 of cells) {
      const known = c2.visited || c2.mapped || (c2.type !== 'secret' && cells.some((n) => n.visited && Math.abs(n.x - c2.x) + Math.abs(n.y - c2.y) === 1 && n.doors[DIRS.findIndex((d) => d[0] === c2.x - n.x && d[1] === c2.y - n.y)]));
      if (!known) continue;
      const x = ox + c2.x * CS, y = oy + c2.y * CS;
      // двери-перемычки
      g.fillStyle = '#6a5e5a';
      if (c2.visited) for (let d = 0; d < 4; d++) if (c2.doors[d]) { const [dx, dy] = DIRS[d]; if (dx) g.fillRect(x + (dx > 0 ? CS - 1 : -1), y + Math.floor(CS / 2) - 1, 2, 2); else g.fillRect(x + Math.floor(CS / 2) - 1, y + (dy > 0 ? CS - 1 : -1), 2, 2); }
      g.fillStyle = css(PAL.ink2); g.fillRect(x, y, CS - 1, CS - 1);
      g.fillStyle = c2 === cur ? '#ece4da' : c2.visited ? (c2.cleared ? '#5e5450' : '#8a4a40') : '#2e2a2a';
      g.fillRect(x + 1, y + 1, CS - 3, CS - 3);
      if (c2.type === 'nest' || c2.type === 'hives') {
        const k = big ? 2 : 1;
        g.fillStyle = c2.cleared ? '#aa9990' : '#ff4433';
        [21,14,27,14,21].forEach((bits,j) => {
          for (let i=0;i<5;i++) if (bits & (1<<i)) g.fillRect(x+1+i*k,y+1+j*k,k,k);
        });
      }
      const mk = col[c2.type];
      if (mk && (c2.visited || c2.type === 'boss' || c2.type === 'shop' || c2.type === 'treasure')) { g.fillStyle = mk; const s = big ? 4 : 2; g.fillRect(x + Math.floor((CS - 1 - s) / 2), y + Math.floor((CS - 1 - s) / 2), s, s); }
    }
    g.restore();
    // маршрут забега: пройденные зоны плашками под картой (текущая — золотая)
    if (r) for (let i = 0; i < r.route.length; i++) {
      const x = MW - 4 - (r.route.length - i) * 9, y = MH + 2;
      g.fillStyle = css(PAL.ink2); g.fillRect(x, y, 8, 5);
      g.fillStyle = i < r.route.length - 1 ? '#6a8a5a' : PAL.gold_; g.fillRect(x + 1, y + 1, 6, 3);
    }
    $('minibox').classList.toggle('big', H.big);
  },
  boss(b) {
    const el = $('boss');
    if (!b || b.dead) { el.style.display = 'none'; return; }
    el.style.display = 'block';
    const nm = b.def.nm.toUpperCase() + (b.takano?.exposed?' · УЯЗВИМА':'') + (b.phase > 1 ? ` · ФАЗА ${b.phase}` : '');
    if ($('bossnm').textContent !== nm) $('bossnm').textContent = nm;
    const k = Math.max(0, b.hp / b.maxHp), n = 18, key = Math.round(k * n * 3) + ':' + PIX.S;
    if (key === H.bk) return; H.bk = key;
    const c = $('bossbar'), w = 14 + n * 11 + 8, h = 20, g = setCanvasSize(c, w, h);
    g.drawImage(panel(w, h, { c: 4, ol: 2, bv: 2, seed: 4 }), 0, 0);
    for (let i = 0; i < n; i++) g.drawImage(segment('red', Math.max(0, Math.min(1, k * n - i)), { w: 9, h: 7 }), 7 + i * 11, 4);
  },
  prompt(html) { const el = $('prompt'); if (!html) { el.style.display = 'none'; return; } el.style.display = 'block'; if (el._h !== html) { el.innerHTML = html; el._h = html; } },
  toast(t, ms = 2400) { const d = document.createElement('div'); d.className = 'pf'; d.textContent = t; $('toasts').appendChild(d); setTimeout(() => d.remove(), ms); while ($('toasts').children.length > 4) $('toasts').firstChild.remove(); },
  // поднятая вещь: «+ Название» над портретом; кружок — цвет редкости (itemColor)
  pickup(nm, col) {
    const box = $('pickups'), L = $('hudL'); if (!box || !L || !nm) return;
    const r = L.getBoundingClientRect(), B = $('buffs'), br = B && B.children.length ? B.getBoundingClientRect() : null;
    box.style.left = Math.round(r.left) + 'px';
    box.style.bottom = Math.round(innerHeight - (br && br.top < r.top ? br.top : r.top) + 8) + 'px';
    const d = document.createElement('div'); d.className = 'pk';
    const i = document.createElement('canvas'); i.width = 7; i.height = 7; i.className = 'pkd';
    const g = i.getContext('2d'); g.fillStyle = col || '#c8c0a8';
    DOT7.forEach(([x, w], y) => g.fillRect(x, y, w, 1));
    const s = document.createElement('span'); s.textContent = '+ ' + nm;
    d.append(i, s); box.appendChild(d);
    while (box.children.length > 5) box.firstChild.remove();
    setTimeout(() => d.classList.add('out'), 1500);
    setTimeout(() => d.remove(), 1900);
  },
  // ms — сколько висит (длинной реплике спутницы нужно больше времени на чтение)
  subtitle(who, line, ms = 2600) {
    const d = document.createElement('div'); d.innerHTML = `<b>${who}:</b> ${line}`; $('subs').appendChild(d);
    setTimeout(() => { d.style.opacity = 0; setTimeout(() => d.remove(), 450); }, ms);
    while ($('subs').children.length > 3) $('subs').firstChild.remove();
  },
  hit(kill) { H.hitT = performance.now(); H.kill = !!kill; },
  xhair(enemy) { H.enemy = !!enemy; },
  // ------------------------------------------------ прицел: четыре риски как на листе, расходятся по разбросу
  // st: { gun, mag, loaded, reserve, reserveMax, reloadK (0..1 | null), spread (рад), electro }
  reticle(st) {
    if (!PIX.ready) return;
    const now = performance.now(), ht = (now - H.hitT) / 1000, hitOn = ht < (H.kill ? 0.26 : 0.09);
    const gap = 3 + Math.min(12, Math.round(st.spread * 90));
    const empty = st.mag > 0 && st.loaded <= 0, blink = Math.floor(now / 250) % 2;
    const rel = st.reloadK != null ? Math.round(st.reloadK * 15) : -1;
    const key = [gap, H.enemy, hitOn ? (H.kill ? 2 : 1) : 0, rel, st.electro, empty ? blink : -1, PIX.S].join(':');
    if (key === H.xk) return; H.xk = key;
    const N = 41, c0 = 20, g = setCanvasSize($('hudX'), N, N);
    const col = H.enemy ? [232, 80, 66] : [236, 228, 218];
    const rect = (x, y, w, h, cc) => { g.fillStyle = css(PAL.ink2); g.fillRect(x - 1, y - 1, w + 2, h + 2); g.fillStyle = css(cc); g.fillRect(x, y, w, h); };
    const L = 5;
    rect(c0 - 1, c0 - gap - L, 2, L, col); rect(c0 - 1, c0 + gap + 1, 2, L, col);
    rect(c0 - gap - L, c0 - 1, L, 2, col); rect(c0 + gap + 1, c0 - 1, L, 2, col);
    if (hitOn) {
      // засечка попадания: четыре диагональные чёрточки, у убийства — красные
      const hc = H.kill ? [232, 60, 50] : [255, 255, 255];
      for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) for (let k = 4; k <= 7; k++) { g.fillStyle = css(PAL.ink2); g.fillRect(c0 + sx * k - 1, c0 + sy * k - 1, 3, 3); }
      for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) for (let k = 4; k <= 7; k++) { g.fillStyle = css(hc); g.fillRect(c0 + sx * k, c0 + sy * k, 1, 1); }
    }
    if (rel >= 0) { g.fillStyle = css(PAL.ink2); g.fillRect(c0 - 9, c0 + 12, 19, 5); g.fillStyle = '#3a3234'; g.fillRect(c0 - 8, c0 + 13, 17, 3); g.fillStyle = st.electro ? PAL.blue_ : PAL.gold_; g.fillRect(c0 - 8, c0 + 13, Math.round(17 * rel / 15), 3); }
    else if (empty && blink) { const t = smallText('R', PAL.red_); g.drawImage(t, c0 - Math.floor(t.width / 2), c0 + 11); }
  },

  dmgNum(pos, n, crit) {
    const cam = W.camera; const v = pos.clone().project(cam); if (v.z > 1) return;
    const c = crit ? bigText(String(Math.round(n)), '#f0c060') : smallText(String(Math.round(n)), PAL.txt);
    fit(c);
    const x = (v.x * 0.5 + 0.5) * innerWidth, y = (-v.y * 0.5 + 0.5) * innerHeight;
    c.style.left = x + 'px'; c.style.top = y + 'px'; $('dmg').appendChild(c);
    const dx = Math.round((Math.random() - 0.5) * 16) * PIX.S; let t = 0;
    // движение ступеньками по пикселям интерфейса — как в старых играх
    const tick = () => { t += 0.016; const s = PIX.S; c.style.transform = `translate(calc(-50% + ${Math.round(dx * t / s) * s}px), calc(-50% - ${Math.round(t * 30) * s}px))`; c.style.opacity = t < 0.5 ? 1 : 1 - (t - 0.5) / 0.25; if (t < 0.75) requestAnimationFrame(tick); else c.remove(); };
    requestAnimationFrame(tick);
    while ($('dmg').children.length > 24) $('dmg').firstChild.remove();
  },
  hurtDir(dir) {
    const cam = W.camera; const f = new THREE.Vector3(); cam.getWorldDirection(f); f.y = 0; f.normalize();
    const a = Math.atan2(-dir.x, -dir.z) - Math.atan2(f.x, f.z);
    const el = document.createElement('i'); el.style.transform = `rotate(${-a * 180 / Math.PI - 90}deg) translateX(-110px)`; $('hurtdir').appendChild(el);
    requestAnimationFrame(() => { el.style.opacity = 1; setTimeout(() => { el.style.opacity = 0; setTimeout(() => el.remove(), 500); }, 250); });
  },
  cards(title, ids, onPick) {
    $('cardTitle').textContent = title;
    const box = $('cards'); box.innerHTML = '';
    ids.forEach((id, i) => {
      const b = BUFF_BY_ID[id]; const r = RARITY[b.rr];
      const el = document.createElement('div'); el.className = 'card pf'; el.style.setProperty('--rc', r.col);
      const ic = emojiIcon(b.ic, 24); const icc = cv(32, 32); icc.getContext('2d').drawImage(ic, 4, 4); fit(icc); icc.className = 'ic';
      el.appendChild(icc);
      el.insertAdjacentHTML('beforeend', `<div class="nm" style="color:${b.cursed ? '#ff6a6a' : r.col}">${b.nm}</div><div class="ds">${b.ds}</div><div class="rr" style="color:${r.col}">${r.nm}${(W.run.owned[id] || 0) ? ' · есть ×' + W.run.owned[id] : ''}</div><div class="k">[${i + 1}]</div>`);
      el.onclick = () => onPick(id);
      box.appendChild(el);
    });
    $('cardScr').classList.add('on');
    const key = (e) => { const n = parseInt(e.key) - 1; if (n >= 0 && n < ids.length) { removeEventListener('keydown', key); onPick(ids[n]); } };
    addEventListener('keydown', key);
    hud._cardKey = key;
  },
  closeCards() { $('cardScr').classList.remove('on'); if (hud._cardKey) removeEventListener('keydown', hud._cardKey); },
};

// ---------------------------------------------------------------- рисование блоков
function drawLeft(s) {
  const sp = SP(), PX = 70, tab = 32, step = 8;
  const hpW = tab + 6 + (s.nH + s.nSh) * SEGP + 16, stW = tab + 6 + 8 * SEGP + 12;
  const Wc = PX + Math.max(hpW, stW) + 1, Hc = 96;
  const g = setCanvasSize($('hudL'), Wc, Hc);
  // полосы — под портретом (их левые края прячутся за рамкой, как на макете)
  g.drawImage(tabPanel(hpW, 30, tab, step, { seed: 1 }), PX, 6);
  g.drawImage(tabPanel(stW, 30, tab + 2, step, { seed: 2 }), PX, 38);
  if (sp.g_hp) g.drawImage(sp.g_hp, PX + 9, 6 + 9);
  if (sp.g_stm) g.drawImage(sp.g_stm, PX + 7, 38 + 9);
  for (let i = 0; i < s.nH; i++) {
    const f = Math.max(0, Math.min(1, s.hpK * s.nH - i));
    g.drawImage(segment(s.blink && f > 0 ? 'redlit' : 'red', f), PX + tab + 4 + i * SEGP, 6 + 12);
  }
  for (let i = 0; i < s.nSh; i++) g.drawImage(segment('blue', Math.max(0, Math.min(1, s.shK * s.nSh - i))), PX + tab + 4 + (s.nH + i) * SEGP, 6 + 12);
  for (let i = 0; i < 8; i++) g.drawImage(segment('green', Math.max(0, Math.min(1, s.dashK * 8 - i))), PX + tab + 6 + i * SEGP, 38 + 12);
  if (sp.portrait) g.drawImage(sp.portrait, 0, 0);
  // счётчики под полосами
  let x = PX + 4; const y = 76;
  x += chip(g, x, y, icon('bomb'), String(s.bombs)) + 2;
  x += chip(g, x, y, icon('kit'), s.kits) + 2;
  chip(g, x, y, icon('coin'), String(s.coins), PAL.gold_);
}
function drawRight(s) {
  const sp = SP(), PW = 106, PH = 58, split = 30, box = 30, Wc = PW, Hc = PH + 16;
  const g = setCanvasSize($('hudR'), Wc, Hc);
  g.drawImage(weaponPanel(PW, PH, split, box, { seed: 3 }), 0, 0);
  // ствол
  if (s.ic) g.drawImage(s.ic, Math.floor(26 + (PW - 30 - s.ic.width) / 2), Math.floor(4 + (split - 4 - s.ic.height) / 2));
  if(s.g.alt) g.drawImage(smallText('ALT',PAL.gold_),6,10);
  // патроны: в магазине крупно, запас мелко; при перезарядке — полоска
  const by = split + 2, bh = PH - split - 6;
  if (s.energy || ((s.P.electro || s.practice) && s.d.mag <= 0)) g.drawImage(smallText('∞', PAL.blue_), 24, by + 6);
  else if (s.d.mag > 0) {
    const low = s.g.loaded <= Math.max(1, Math.floor(s.mag * 0.25));
    const big = bigText(String(s.g.loaded), s.g.reloading ? '#7a6a6a' : low ? '#ff6a58' : null);
    const res = smallText('/' + (s.P.electro || s.practice ? '∞' : String(s.res).padStart(3, '0')), s.P.electro ? PAL.blue_ : PAL.dim);
    const tw = big.width + res.width, x0 = Math.max(16, Math.floor(16 + (PW - box - 22 - tw) / 2));
    g.drawImage(big, x0, by + Math.floor((bh - big.height) / 2) + 1);
    g.drawImage(res, x0 + big.width + 1, by + Math.floor((bh - big.height) / 2) + big.height - res.height + 1);
  } else g.drawImage(smallText(String(s.res), PAL.txt), 30, by + 6);
  // окошко с патронами: сколько полных магазинов в запасе (x3); у ствола без магазина — значок по запасу
  if (s.energy || s.P.electro || s.practice) { const am = sp.b_ammo3; if (am) g.drawImage(am, PW - box + Math.floor((box - 6 - am.width) / 2) + 2, by + Math.floor((bh - am.height) / 2) + 1); }
  else if (s.res <= 0) { const t = smallText('0', PAL.red_); g.drawImage(t, PW - box / 2 - 3, by + 6); }
  else if (s.d.mag > 0) {
    const am = sp.b_ammo1, t = smallText('x' + s.mags, s.mags ? PAL.txt : PAL.gold_);
    const tw = (am ? am.width - 2 : 0) + t.width, x0 = PW - box + Math.floor((box - 4 - tw) / 2) + 1;
    if (am) g.drawImage(am, x0, by + Math.floor((bh - am.height) / 2) + 1);
    g.drawImage(t, x0 + (am ? am.width - 2 : 0), by + Math.floor((bh - t.height) / 2) + 2);
  } else {
    const am = s.resK > 0.66 ? sp.b_ammo3 : s.resK > 0.33 ? sp.b_ammo2 : sp.b_ammo1;
    if (am) g.drawImage(am, PW - box + Math.floor((box - 6 - am.width) / 2) + 2, by + Math.floor((bh - am.height) / 2) + 1);
  }
  // слоты 1–3
  ['primary', 'secondary', 'electro'].forEach((k, i) => {
    const on = s.p.active === k, has = !!s.p.slots[k], x = PW - 3 * 19 + i * 19, y = PH + 1, w = 18, h = 14;
    g.drawImage(panel(w, h, { c: 3, ol: 1, bv: 2, seed: i + 11, ...(on ? { hi: PAL.goldHi, bev: PAL.gold, lo: PAL.goldLo } : {}) }), x, y);
    const t = smallText(String(i + 1), on ? PAL.gold_ : has ? PAL.txt : '#5a4e50'); g.drawImage(t, x + Math.floor((w - t.width) / 2), y + 3);
  });
}
