// ИИ-инфраструктура: навсетка комнаты (A*, поле потоков), укрытия, директор отряда, реплики.
import * as THREE from 'three';
import { W, emit } from './state.js';
import { CELL } from './room.js';
import { GROUPS } from './physics.js';
import { audio } from './audio.js';
import { pick, rand, clamp } from './util.js';

export class Nav {
  constructor(room) {
    this.room = room; this.gx = room.gx; this.gz = room.gz; this.hw = room.hw; this.hd = room.hd;
    // раздуваем препятствия на одну клетку — чтобы пути не тёрлись о мебель
    const b = room.block, g = new Uint8Array(b.length);
    for (let i = 0; i < this.gx; i++) for (let j = 0; j < this.gz; j++) {
      if (i === 0 || j === 0 || i === this.gx - 1 || j === this.gz - 1) { g[i + j * this.gx] = 1; continue; }
      if (b[i + j * this.gx]) { g[i + j * this.gx] = 1; continue; }
    }
    this.hard = g;
    const soft = new Uint8Array(b.length);
    for (let i = 1; i < this.gx - 1; i++) for (let j = 1; j < this.gz - 1; j++) {
      let n = 0; for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) n += g[(i + di) + (j + dj) * this.gx];
      soft[i + j * this.gx] = n > 0 ? 1 : 0;
    }
    this.soft = soft;
    this.flow = null; this.flowT = -1; this.flowTarget = null;
  }
  cell(x, z) { return [clamp(Math.floor((x + this.hw) / CELL), 0, this.gx - 1), clamp(Math.floor((z + this.hd) / CELL), 0, this.gz - 1)]; }
  center(i, j) { return new THREE.Vector3(-this.hw + (i + 0.5) * CELL, 0, -this.hd + (j + 0.5) * CELL); }
  ok(i, j, soft = true) { if (i < 0 || j < 0 || i >= this.gx || j >= this.gz) return false; return !(soft ? this.soft : this.hard)[i + j * this.gx]; }
  nearestFree(i, j) {
    if (this.ok(i, j)) return [i, j];
    for (let r = 1; r < 8; r++) for (let di = -r; di <= r; di++) for (let dj = -r; dj <= r; dj++) if (Math.abs(di) === r || Math.abs(dj) === r) if (this.ok(i + di, j + dj)) return [i + di, j + dj];
    return [i, j];
  }
  lineFree(a, b) { // Брезенхэм по сетке
    let [x0, y0] = a, [x1, y1] = b; const dx = Math.abs(x1 - x0), dy = Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1; let e = dx - dy;
    for (let k = 0, K = this.gx + this.gz + 4; k < K; k++) { if (!this.ok(x0, y0)) return false; if (x0 === x1 && y0 === y1) return true; const e2 = 2 * e; if (e2 > -dy) { e -= dy; x0 += sx; } if (e2 < dx) { e += dx; y0 += sy; } }
    return true;
  }
  // буферы поиска — на всю сетку один раз; «посещено» отмечается номером поиска, без заливки массивов
  bufs() {
    const N = this.gx * this.gz;
    if (!this._G || this._G.length !== N) { this._G = new Float32Array(N); this._F = new Float32Array(N); this._P = new Int32Array(N); this._seen = new Uint32Array(N); this._closed = new Uint32Array(N); this._heap = new Int32Array(N * 2 + 16); this._gen = 0; }
    if (++this._gen > 4e9) { this._seen.fill(0); this._closed.fill(0); this._gen = 1; }
    return this._gen;
  }
  // A* с двоичной кучей: годится и для больших карт (лимит шагов растёт с сеткой);
  // cost(i,j) — доп. стоимость клетки (например, «видно игроку» для фланга)
  path(from, to, cost = null) {
    const s = this.nearestFree(...this.cell(from.x, from.z)), t = this.nearestFree(...this.cell(to.x, to.z));
    const gen = this.bufs(), G = this._G, F = this._F, P = this._P, seen = this._seen, closed = this._closed, H = this._heap, gx = this.gx;
    const si = s[0] + s[1] * gx, ti = t[0] + t[1] * gx;
    let hn = 0;
    const push = (n) => { let i = hn++; H[i] = n; while (i > 0) { const p = (i - 1) >> 1; if (F[H[p]] <= F[n]) break; H[i] = H[p]; i = p; } H[i] = n; };
    const pop = () => { const top = H[0], last = H[--hn]; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= hn) break; if (c + 1 < hn && F[H[c + 1]] < F[H[c]]) c++; if (F[H[c]] >= F[last]) break; H[i] = H[c]; i = c; } H[i] = last; return top; };
    seen[si] = gen; G[si] = 0; P[si] = -1; F[si] = this.h(s, t); push(si);
    const maxIt = Math.min(gx * this.gz, 6000 + gx * this.gz / 4);
    let it = 0, found = si === ti;
    while (hn && it++ < maxIt) {
      const cur = pop();
      if (closed[cur] === gen) continue;
      if (cur === ti) { found = true; break; }
      closed[cur] = gen;
      const ci = cur % gx, cj = (cur / gx) | 0;
      for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
        if (!di && !dj) continue; const ni = ci + di, nj = cj + dj;
        if (!this.ok(ni, nj)) continue;
        if (di && dj && (!this.ok(ci + di, cj) || !this.ok(ci, cj + dj))) continue;
        const n = ni + nj * gx; if (closed[n] === gen) continue;
        const g = G[cur] + (di && dj ? 1.414 : 1) + (cost ? cost(ni, nj) : 0);
        if (seen[n] !== gen || g < G[n]) { seen[n] = gen; G[n] = g; P[n] = cur; F[n] = g + this.h([ni, nj], t); if (hn < H.length) push(n); }
      }
    }
    if (!found) return null;
    const cells = []; let c = ti; while (c !== -1 && cells.length < gx * this.gz) { cells.push([c % gx, (c / gx) | 0]); if (c === si) break; c = P[c]; }
    cells.reverse();
    // сглаживание: тянем нить
    const out = []; let a = 0;
    while (a < cells.length - 1) { let b = cells.length - 1; while (b > a + 1 && !this.lineFree(cells[a], cells[b])) b--; out.push(this.center(...cells[b])); a = b; }
    return out;
  }
  h(a, b) { const dx = Math.abs(a[0] - b[0]), dy = Math.abs(a[1] - b[1]); return Math.max(dx, dy) + 0.414 * Math.min(dx, dy); }
  // поле потоков к цели (для стай ближнего боя); на больших картах — в радиусе FLOW_R клеток от цели
  flowTo(target) {
    if (this.flow && W.time - this.flowT < 0.25) return this.flow;
    const N = this.gx * this.gz, FLOW_R = 220;
    const D = this.flow && this.flow.length === N ? this.flow : new Float32Array(N); D.fill(1e9);
    const [ti, tj] = this.nearestFree(...this.cell(target.x, target.z)); const t = ti + tj * this.gx;
    const q = this._q && this._q.length >= N ? this._q : (this._q = new Int32Array(N));
    D[t] = 0; q[0] = t; let h = 0, tl = 1;
    while (h < tl) {
      const cur = q[h++]; if (D[cur] >= FLOW_R) continue; const ci = cur % this.gx, cj = (cur / this.gx) | 0;
      for (let k = 0; k < 4; k++) { const ni = ci + (k === 0 ? 1 : k === 1 ? -1 : 0), nj = cj + (k === 2 ? 1 : k === 3 ? -1 : 0); if (!this.ok(ni, nj)) continue; const n = ni + nj * this.gx; if (D[n] > D[cur] + 1) { D[n] = D[cur] + 1; q[tl++] = n; } }
    }
    this.flow = D; this.flowT = W.time; return D;
  }
  flowDir(pos, target) {
    const D = this.flowTo(target); const [i, j] = this.cell(pos.x, pos.z);
    let best = null, bv = D[i + j * this.gx];
    for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) { const ni = i + di, nj = j + dj; if (!this.ok(ni, nj)) continue; const v = D[ni + nj * this.gx] + (di && dj ? 0.41 : 0); if (v < bv) { bv = v; best = [ni, nj]; } }
    // вне радиуса поля — прямо к цели
    if (!best) return bv >= 1e9 ? new THREE.Vector3(target.x - pos.x, 0, target.z - pos.z).normalize() : null;
    return this.center(...best).sub(new THREE.Vector3(pos.x, 0, pos.z)).setY(0).normalize();
  }
  randomFree(minDistFrom = null, minD = 0) {
    for (let k = 0; k < 200; k++) { const i = 1 + Math.floor(Math.random() * (this.gx - 2)), j = 1 + Math.floor(Math.random() * (this.gz - 2)); if (!this.ok(i, j)) continue; const c = this.center(i, j); if (minDistFrom && c.distanceTo(minDistFrom) < minD) continue; return c; }
    return new THREE.Vector3();
  }
}

// ---------------------------------------------------------------- укрытия
const EYE = new THREE.Vector3();
export function findCover(e, threat, o = {}) {
  const nav = W.nav; if (!nav) return null;
  const [ci, cj] = nav.cell(e.pos.x, e.pos.z);
  const R = o.radius ?? 12;
  let best = null, bs = -1e9;
  EYE.copy(threat).setY(1.45);
  for (let k = 0; k < (o.samples ?? 22); k++) {
    const a = Math.random() * Math.PI * 2, r = Math.random() * R;
    const i = Math.round(ci + Math.cos(a) * r / CELL), j = Math.round(cj + Math.sin(a) * r / CELL);
    if (!nav.ok(i, j)) continue;
    // рядом с препятствием?
    let adj = false; for (let di = -2; di <= 2 && !adj; di++) for (let dj = -2; dj <= 2; dj++) if (i + di >= 0 && j + dj >= 0 && i + di < nav.gx && j + dj < nav.gz && nav.hard[(i + di) + (j + dj) * nav.gx]) { adj = true; break; }
    if (!adj) continue;
    const c = nav.center(i, j);
    const dT = c.distanceTo(threat);
    if (dT < (o.minRange ?? 4)) continue;
    const low = c.clone().setY(0.9);
    const hidden = !W.phys.los(EYE, low, GROUPS.rayWorld);
    if (!hidden && !o.allowOpen) continue;
    // можно ли высунуться и стрелять
    const side = new THREE.Vector3().subVectors(threat, c).setY(0).normalize();
    const perp = new THREE.Vector3(-side.z, 0, side.x);
    let peek = false;
    for (const s of [-1, 1]) { const q = c.clone().addScaledVector(perp, s * 0.8).setY(1.3); if (W.phys.los(EYE, q, GROUPS.rayWorld)) { peek = true; break; } }
    if (!peek) { const q = c.clone().setY(1.5); if (W.phys.los(EYE, q, GROUPS.rayWorld)) peek = true; }
    let s = (hidden ? 8 : 0) + (peek ? 5 : -2) - c.distanceTo(e.pos) * 0.35 - Math.abs(dT - (o.pref ?? 10)) * 0.4;
    // разносим отряд
    for (const a2 of W.enemies) if (a2 !== e && !a2.dead && a2.goal) { const dd = a2.goal.distanceTo(c); if (dd < 2.5) s -= (2.5 - dd) * 4; }
    // фланг: угол относительно взгляда игрока
    if (o.flank && W.player) { const pf = W.player.forward(); const to = c.clone().sub(threat).setY(0).normalize(); s += (1 - to.dot(pf)) * 4; }
    // в прицеле игрока — плохо
    if (W.player) { const pf = W.player.aimDir; const to = c.clone().sub(W.player.pos).setY(0).normalize(); if (to.dot(pf) > 0.95) s -= 4; }
    if (s > bs) { bs = s; best = c; }
  }
  return best;
}

// ---------------------------------------------------------------- директор отряда
export const director = {
  tokens: 0, maxTokens: 2, holders: new Set(), lastBark: 0, playerStillT: 0, playerLastPos: new THREE.Vector3(), playerHiddenT: 0, alert: false, flanker: null, commanderAlive: false,
  reset(zoneIdx) { this.holders.clear(); this.maxTokens = 2 + Math.floor(zoneIdx / 2); this.lastBark = 0; this.alert = false; this.flanker = null; this.playerStillT = 0; this.playerHiddenT = 0; },
  update(dt) {
    const p = W.player; if (!p) return;
    const moved = p.pos.distanceTo(this.playerLastPos);
    this.playerStillT = moved < 0.6 * dt * 10 ? this.playerStillT + dt : 0;
    this.playerLastPos.copy(p.pos);
    // токены освобождаются у мёртвых
    for (const h of [...this.holders]) if (h.dead || !W.enemies.includes(h)) this.holders.delete(h);
    this.commanderAlive = W.enemies.some((e) => !e.dead && e.def.role === 'commander');
    const max = this.maxTokens + (this.commanderAlive ? 1 : 0);
    this.cap = max;
    // фланкер — один, лучше всего «Эхо» или стрелок
    if (!this.flanker || this.flanker.dead) {
      const c = W.enemies.filter((e) => !e.dead && e.aware && (e.def.role === 'rifleman' || e.def.role === 'blade'));
      this.flanker = c.length > 1 ? c[1] : null;
      if (this.flanker) this.bark(this.flanker, 'flank');
    }
    // все ли потеряли игрока
    const seeing = W.enemies.some((e) => !e.dead && e.seesPlayer);
    this.playerHiddenT = seeing ? 0 : this.playerHiddenT + dt;
  },
  request(e) { if (this.holders.has(e)) return true; if (this.holders.size < this.cap) { this.holders.add(e); return true; } return false; },
  release(e) { this.holders.delete(e); },
  alertAll(pos) {
    if (!this.alert) { this.alert = true; emit('combatStart'); }
    for (const e of W.enemies) if (!e.dead) e.notice(pos, true);
  },
  bark(e, kind, force = false) {
    if (!e || e.dead) return;
    if (!force && W.time - this.lastBark < 1.6) return;
    const lines = BARKS[kind]; if (!lines) return;
    this.lastBark = W.time;
    const voice = e.def.voice || 'mil';
    const smp = { spot: `rb_spot_${voice}`, lost: `rb_lost_${voice}`, hurt: `rb_hurt_${voice}`, flank: `rb_move_sec3`, reload: 'rb_dry', grenade: 'rb_boom_mil', ally: 'rb_secure_sec2', heal: 'rb_move_med', pushReload: `rb_spot_${voice}`, scream: 'rb_alarm', suppress: 'rb_scan_mil', search: `rb_srch_${voice === 'sec3' ? 'sec2' : voice}`, retreat: 'rb_move_spy' }[kind];
    void smp;   // голоса роботов убраны (были мужские) — реплика только субтитром
    emit('subtitle', e.def.nm, pick(lines));
  },
};
const BARKS = {
  spot: ['Цель обнаружена!', 'Вон она!', 'Контакт!', 'Объект в зоне!', 'Нарушитель!'],
  lost: ['Потеряли цель.', 'Где она?', 'Ушла с радаров.', 'Проверить сектор.'],
  search: ['Прочёсываем.', 'Она где-то рядом.', 'Слышу шаги...'],
  reload: ['Перезаряжаюсь!', 'Прикройте, меняю магазин!', 'Пусто!'],
  pushReload: ['Она перезаряжается — давим!', 'Пустая! Вперёд!', 'Сейчас!'],
  flank: ['Обхожу слева!', 'Захожу с фланга!', 'Держите её, я обойду!'],
  grenade: ['Граната!', 'Выкуриваю!', 'Лови подарок!'],
  hurt: ['Меня задели!', 'Повреждение корпуса!', 'Ай!', 'Охладитель течёт!'],
  ally: ['Минус один!', 'Юнит потерян!', 'Её не взять в лоб!', 'Отходим!'],
  heal: ['Ремонтирую!', 'Держись, латаю!', 'Восстанавливаю контур!'],
  suppress: ['Прижимаю огнём!', 'Не давайте ей высунуться!'],
  scream: ['ААААААА!', 'ТРЕВОГА!'],
  retreat: ['Отступаю!', 'Нужен ремонт!'],
  hiding: ['Она засела за укрытием.', 'Не высовывается...'],
};
