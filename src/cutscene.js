// Катсцена перехода между зонами: героиня идёт по «шву» между двумя локациями.
// Первая половина пути одета как зона, откуда уходим, вторая — как зона, куда идём;
// посередине — порог (люк, ворота, проём), туман перетекает из одного цвета в другой.
// Половина пути под потолком, только если сама зона подземная или в здании (не по словам в описании связи);
// у уличной половины — небо зоны (sky.js). Декор — вдоль дорожки, по своим габаритам, не заходя на путь.
// Три плана камеры, титр зоны, шаги. Пропуск — Space / E / Esc / Enter.
import * as THREE from 'three';
import { W } from './state.js';
import { ASSETS } from './assets.js';
import { Rig } from './character.js';
import { buildProp, PROPS } from './props.js';
import { mat } from './ps1.js';
import { audio } from './audio.js';
import { hud } from './hud.js';
import { ZONES, LINKS } from './zones.js';
import { labelTex } from './textures.js';
import { makeRng } from './util.js';
import { music } from './music.js';
import { skyTo, skyBack, updateSky } from './sky.js';

const $ = (id) => document.getElementById(id);
const ease = (x) => { x = Math.min(1, Math.max(0, x)); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };
const DRESS = {
  forest: ['tree_pine', 'tree_pine', 'tree_birch', 'bush', 'stump', 'rock', 'tree_dead'],
  town: ['lamp_post', 'car', 'dumpster', 'tree_birch', 'bus_stop', 'kiosk', 'car_burnt'],
  construction: ['scaffold', 'cblock', 'pallet', 'mixer', 'cone', 'rebar', 'bricks'],
  bunker: ['sandbags', 'mil_crate', 'barrel', 'gas_cyl', 'locker', 'generator'],
  office: ['partition', 'filing', 'plant', 'copier', 'water_cooler', 'locker'],
  skyscraper: ['rubble', 'cblock', 'ibeam', 'rebar', 'filing', 'partition'],
  metro: ['pillar', 'bench', 'trashcan', 'ticket_booth', 'turnstile', 'pillar'],
  highway: ['guardrail', 'car_burnt', 'cone', 'jersey', 'sign', 'truck', 'car'],
  port: ['container', 'bollard', 'rope_coil', 'fish_crate', 'forklift', 'barrel'],
  mall: ['mannequin', 'clothes_rack', 'planter', 'cart', 'gondola', 'pillar'],
  depot: ['locker', 'barrel', 'pallet', 'crate', 'generator', 'shelf_metal'],
};
// какой это порог: по словам из описания связи (форма проёма и рельсы; потолок решает сама зона)
function kindOf(text = '') {
  const t = text.toLowerCase();
  if (/люк|лестниц|подвал|бомбоубеж|спецхран|лифт|подъёмник|шахт/.test(t)) return 'shaft';
  if (/метро|тоннел|станци|гермоворот|подземк/.test(t)) return 'tunnel';
  if (/забор|проход|крыло|каркас|эстакад|бизнес-центр|этаж|котлован|переход/.test(t)) return 'gap';
  return 'road';
}
// героиня проходит порог примерно на 5-й секунде; A — участок старой зоны, B — новой
const MID = -4, A0 = 22, B1 = -46;
const LEN = A0 - B1;
const spanA = { c: (A0 + MID) / 2, l: A0 - MID }, spanB = { c: (MID + B1) / 2, l: MID - B1 };

let C = null;
export const cutActive = () => !!C;
// idx — подпись над названием зоны («ЗОНА 2», «КОНЕЦ ДОРОГИ», «ВЫСАДКА · КЛУБ») или номер зоны
export function playTransit(fromId, toId, idx, onDone) {
  const A = ZONES[fromId], Bz = ZONES[toId];
  const link = (LINKS[fromId] || {})[toId] || '';
  const kind = kindOf(link);
  const rng = makeRng(Math.floor(Math.random() * 1e9));
  const scene = new THREE.Scene();
  const fogA = new THREE.Color(A.fog), fogB = new THREE.Color(Bz.fog);
  scene.fog = new THREE.Fog(fogA.getHex(), 3, 30); scene.background = fogA.clone();
  // половина под потолком — только у подземной зоны или зоны-здания
  const inA = !A.outdoor, inB = !Bz.outdoor;
  const tun = (ind) => kind === 'tunnel' && ind;                 // тоннель с путями: проход сдвинут к правой стене
  const sx = (ind) => (tun(ind) ? -1.1 : 0);
  const hemi = new THREE.HemisphereLight(A.amb, 0x2a2620, (A.ambI || 1) * 2.2); scene.add(hemi);
  const sunOf = (z, ind) => (ind ? 0.3 : (z.sunI || 1) * 2.8);
  const sun = new THREE.DirectionalLight(A.sun || 0xffffff, sunOf(A, inA)); sun.position.set(8, 12, 6); scene.add(sun);
  const lamps = [];
  // пол: две половины — фактура каждой зоны
  const pathTex = (z, ind) => (tun(ind) ? 'ballast' : z.outdoor ? (z === ZONES.forest ? 'dirt' : 'asphalt') : z.floor);
  for (const [z, S, ind] of [[A, spanA, inA], [Bz, spanB, inB]]) {
    const g = new THREE.Mesh(new THREE.PlaneGeometry(40, S.l + 0.2), mat(z.floor || 'concrete', 0xffffff));
    g.rotation.x = -Math.PI / 2; g.position.set(0, 0, S.c); scene.add(g);
    const p = new THREE.Mesh(new THREE.PlaneGeometry(kind === 'road' && !ind ? 4.4 : 2.2, S.l + 0.2), mat(pathTex(z, ind) || 'concrete', 0xffffff));
    p.rotation.x = -Math.PI / 2; p.position.set(0, 0.02, S.c); scene.add(p);
    if (tun(ind)) for (const x of [-0.72, 0.72]) { const r = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.12, S.l), mat('metal', 0x8a8a8a)); r.position.set(x - 2.2, 0.06, S.c); scene.add(r); }
    // стены, потолок и лампы — у подземной / комнатной половины
    if (ind) {
      const wt = z.wall || 'concrete', w = tun(ind) ? 7 : 5;
      for (const s of [-1, 1]) { const m = new THREE.Mesh(new THREE.BoxGeometry(0.3, 4, S.l + 0.2), mat(wt, 0xd0d0d0)); m.position.set(s * w / 2 + sx(ind), 2, S.c); scene.add(m); }
      const c = new THREE.Mesh(new THREE.BoxGeometry(w, 0.3, S.l + 0.2), mat(z.ceil || 'concrete', 0x9a9a9a)); c.position.set(sx(ind), 4, S.c); scene.add(c);
      for (let q = S.c + S.l / 2 - 3; q > S.c - S.l / 2; q -= 7) { const l = new THREE.PointLight(z.lampCol || 0xffe0b0, 6, 9, 1.4); l.position.set(sx(ind), 3.6, q); scene.add(l); lamps.push(l); const f = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.06, 0.2), new THREE.MeshBasicMaterial({ color: 0xfff0c8 })); f.position.copy(l.position).setY(3.83); scene.add(f); }
    }
  }
  // декор вдоль пути: до порога — старая зона, после — новая. Длинной стороной вдоль дорожки, поворот кратен 90°
  // (мелочь — чуть вразнобой), ближний край не заходит на путь, вещи в одном ряду не налезают друг на друга
  const dress = (zid, z0, z1, ind) => {
    const list = DRESS[zid] || DRESS.town, rows = ind ? [0] : [0, 1, 2];
    const clear = (kind === 'road' && !ind ? 2.2 : 1.1) + 0.6;   // свободно от середины дорожки
    const occ = {};
    for (let z = z0; z > z1; z -= ind ? 4 : 2.4) for (const s of [-1, 1]) for (const row of rows) {
      if (rng() < (row ? 0.35 : 0.2)) continue;
      const id = list[Math.floor(rng() * list.length)], d = PROPS[id]; if (!d) continue;
      const dw = d.w || 1, dd = d.d || 1, along = dw > dd, small = dw < 1.2 && dd < 1.2;
      const rot = (along ? Math.PI / 2 : 0) + (rng() < 0.5 ? 0 : Math.PI) + (small ? (rng() - 0.5) * 0.6 : 0);
      const hx = (along ? dd : dw) / 2 + (small ? 0.15 : 0.05), hz = (along ? dw : dd) / 2 + (small ? 0.15 : 0.05);
      let off;
      if (ind) {
        // у стены: в тоннеле слева — за путями, справа — у прохода; в коридоре — по обе стороны
        const wall = tun(ind) ? (s < 0 ? -4.6 : 2.4) : s * 2.5;
        off = wall - s * (0.2 + hx);
        if (tun(ind) ? (s < 0 ? off + hx > -3.3 : off - hx < 0.75) : Math.abs(off) - hx < 0.75) continue;   // не влезло у стены — не ставим
      } else off = s * (clear + hx + row * 3.4 + rng() * 1.5);
      const zc = z + (rng() - 0.5) * 1.2, k = s + ':' + row;
      if (occ[k] != null && zc + hz > occ[k] - 0.3) continue;
      occ[k] = zc - hz;
      const o = buildProp(id); if (!o) continue;
      o.position.set(off, 0, zc); o.rotation.y = rot; scene.add(o);
    }
  };
  dress(fromId, A0 - 2, MID + 2.5, inA); dress(toId, MID - 2.5, B1 + 2, inB);
  // порог посередине
  const thrIn = inA || inB;
  const thr = new THREE.Group(); thr.position.set(kind === 'tunnel' && thrIn ? -1.1 : 0, 0, MID); scene.add(thr);
  const fr = mat('metal_dark', 0xffffff);
  const W2 = kind === 'road' ? 5.4 : kind === 'tunnel' && thrIn ? 6 : 3.4;
  for (const s of [-1, 1]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.3, 3.4, 0.3), fr); p.position.set(s * W2 / 2, 1.7, 0); thr.add(p); }
  const top = new THREE.Mesh(new THREE.BoxGeometry(W2 + 0.4, 0.35, 0.35), fr); top.position.y = 3.45; thr.add(top);
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(3, 0.55), new THREE.MeshBasicMaterial({ map: labelTex(Bz.nm.toUpperCase(), { w: 192, h: 36, size: 16, bg: '#1a3a22' }), side: THREE.DoubleSide }));
  sign.position.set(0, 3.95, 0.2); thr.add(sign);
  const glow = new THREE.PointLight(0xa0ffb0, 4, 8, 1.5); glow.position.set(0, 2.6, 0.6); thr.add(glow);
  // небо: у уличной половины (первой, иначе второй)
  const sky = A.outdoor ? skyTo(scene, fromId, fogA.getHex()) : Bz.outdoor ? skyTo(scene, toId, fogB.getHex()) : false;
  // героиня
  const rig = new Rig(ASSETS.girl, { cloak: true, ownMaterials: true, hero: true });
  const girl = new THREE.Group(); girl.add(rig.root); scene.add(girl);
  girl.position.set(0, 0, 6); girl.rotation.y = Math.PI;   // лицом к -Z
  girl.updateWorldMatrix(true, true); rig.update(0); rig.resetCloak();
  const key = new THREE.PointLight(0xffe2c8, 5, 7, 1.4); scene.add(key);   // мягкий ключевой свет с камеры — лицо не тонет в тени
  const torch = new THREE.SpotLight(0xfff2d8, inA ? 30 : 0, 16, 0.5, 0.5, 1.3); scene.add(torch); scene.add(torch.target);
  const cam = new THREE.PerspectiveCamera(58, W.post.aspect || innerWidth / innerHeight, 0.05, 120);
  C = { key, scene, cam, rig, girl, t: 0, dur: 9, kind, fogA, fogB, hemi, sun, A, Bz, inA, inB, torch, onDone, stepT: 0, done: false, lamps, sky, wind: new THREE.Vector3(), windy: !!(A.highrise || Bz.highrise) };
  W.cut = C; W.mode = 'cut'; hud.show(false);
  document.body.classList.add('letterbox');
  // титр
  const tc = $('cutTitle');
  $('cutZone').textContent = Bz.nm.toUpperCase(); $('cutNum').textContent = typeof idx === 'string' ? idx : `ЗОНА ${idx}`; $('cutSub').textContent = link ? link[0].toUpperCase() + link.slice(1) : Bz.sub;
  tc.classList.remove('on'); void tc.offsetWidth;
  // пропустили сцену раньше, чем титр показался (Space в первую секунду), — не показывать: убрать его потом было бы некому
  setTimeout(() => { if (C && !C.done) tc.classList.add('on'); }, 900);
  audio.setIntensity(0.05);
  music.play(toId);
  audio.play('slide', { vol: 0.25, rate: 0.5, rev: 0.9, jit: 0 });
  return C;
}
// титр «ЗОНА N / 5» — для своей катсцены перехода (game.js: zoneTransit); null — убрать
let titleT = 0;
export function transitTitle(toId, idx, link = '') {
  const tc = $('cutTitle'); clearTimeout(titleT);
  if (!toId) { tc.classList.remove('on'); return; }
  const Bz = ZONES[toId];
  $('cutZone').textContent = Bz.nm.toUpperCase(); $('cutNum').textContent = typeof idx === 'string' ? idx : `ЗОНА ${idx}`; $('cutSub').textContent = link ? link[0].toUpperCase() + link.slice(1) : Bz.sub;
  tc.classList.remove('on'); void tc.offsetWidth;
  titleT = setTimeout(() => { tc.classList.add('on'); titleT = setTimeout(() => tc.classList.remove('on'), 5200); }, 900);
}
const V = new THREE.Vector3(), V2 = new THREE.Vector3();
export function updateCut(dt) {
  if (!C) return;
  C.t += dt; const t = C.t, u = t / C.dur;
  // идёт по -Z со скоростью шага
  const sp = 1.75;
  const gz = 6 - t * sp * 1.02;
  C.girl.position.z = gz;
  C.girl.updateMatrixWorld(true);   // кости и плащ — от нового места, не от прошлого кадра
  C.rig.locomotion(dt, 0.45, 0, sp);
  C.rig.update(dt);
  // плащ: встречный поток от шага (как в игре — против движения); на высотке ещё и ветер сбоку
  C.wind.set(C.windy ? 9 + 4 * Math.sin(t * 0.9) + 2 * Math.sin(t * 2.3) : 0, 0, sp * 1.02 * 2);
  C.rig.simulateCloak(dt, C.wind);
  // шаги
  const inNow = gz > MID ? C.inA : C.inB;
  C.stepT -= dt; if (C.stepT <= 0) { C.stepT = 0.42; audio.syn('step', { surf: C.kind === 'tunnel' && inNow ? 'gravel' : gz > MID ? (C.A.surf || 'concrete') : (C.Bz.surf || 'concrete'), vol: 0.4 }); }
  // туман, свет и солнце перетекают у порога
  const k = Math.min(1, Math.max(0, (MID + 6 - gz) / 12));
  const fc = C.fogA.clone().lerp(C.fogB, k); C.scene.fog.color.copy(fc); C.scene.background.copy(fc);
  C.hemi.color.set(C.A.amb).lerp(new THREE.Color(C.Bz.amb), k);
  C.sun.intensity = (C.inA ? 0.3 : (C.A.sunI || 1) * 2.8) * (1 - k) + (C.inB ? 0.3 : (C.Bz.sunI || 1) * 2.8) * k;
  C.scene.fog.near = 3 - u * 1.5; C.scene.fog.far = 32 - Math.max(0, u - 0.75) * 70;
  // фонарик — под потолком
  const head = C.rig.bones.head ? C.rig.bones.head.getWorldPosition(V) : V.copy(C.girl.position).setY(1.5);
  C.torch.intensity += ((inNow ? 30 : 0) - C.torch.intensity) * Math.min(1, dt * 3);
  C.torch.position.copy(head).add(V2.set(0.15, 0.1, -0.3)); C.torch.target.position.set(0, 0.4, gz - 6);
  // три плана: сбоку снизу → спереди → со спины, уходит в туман
  const cam = C.cam;
  if (t < 3) { const a = ease(t / 3); cam.position.set(2.4 - a * 0.4, 0.55 + a * 0.3, gz + 1.2 - a * 0.6); cam.lookAt(0, 1.15, gz - 0.5); }
  else if (t < 6) { const a = (t - 3) / 3; cam.position.set(0.8 - a * 0.5, 1.45, gz - 3.2 + a * 0.6); cam.lookAt(0, 1.35, gz); }
  else { const z0 = 6 - 6 * sp * 1.02; cam.position.set(0.5, 1.7, z0 + 3.8); cam.lookAt(0, 1.2, gz - 2); }
  C.key.position.copy(cam.position).lerp(C.girl.position.clone().setY(1.5), 0.35).add(V2.set(0.4, 0.5, 0));
  if (cam.aspect !== W.post.aspect) { cam.aspect = W.post.aspect; cam.updateProjectionMatrix(); }
  if (C.sky) updateSky(dt, cam);
  if (t > C.dur - 3.2) $('cutTitle').classList.remove('on');
  if (t >= C.dur) finish();
}
export function skipCut() { if (C && C.t > 0.6) finish(); }
function finish() {
  if (!C || C.done) return; C.done = true;
  const cb = C.onDone;
  $('cutTitle').classList.remove('on');
  // сцену снимаем после затемнения — его делает вызывающий; небо — сначала обратно в игру
  cb && cb(() => {
    if (C) { if (C.sky) skyBack(); C.rig.dispose && C.rig.dispose(); C.scene.traverse((o) => { if (o.geometry) o.geometry.dispose(); }); }
    C = null; W.cut = null; W.mode = 'play'; document.body.classList.remove('letterbox'); hud.show(true);
  });
}
addEventListener('keydown', (e) => { if (!C) return; if (['Space', 'KeyE', 'Escape', 'Enter'].includes(e.code)) { e.preventDefault(); skipCut(); } });
