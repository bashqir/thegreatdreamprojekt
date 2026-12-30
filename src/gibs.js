// Разлёт на куски: убитый враг распадается на детали — по костям скина (у андроидов, Бастиона и собак детали жёстко
// висят на своих костях), у собранных из коробок (дрон, турель) — по деталям модели, ствол в руках — отдельной деталью.
// Каждая деталь — тело Rapier в группе «обломки»: бьётся о стены, ящики и другие обломки, сквозь персонажей проходит;
// живёт 12–18 с и тает. Сила разлёта — от того, чем убили: взрыв раскидывает по комнате, дробь и толчок — по направлению
// выстрела, обычная пуля — детали осыпаются рядом. Выстрел в голову отрывает голову вверх.
import * as THREE from 'three';
import { W } from './state.js';
import { GROUPS } from './physics.js';
import { rand, clamp } from './util.js';

const MAX = 160;   // деталей одновременно; старые тают раньше
let live = [], liveRoom = null;
// кости, которые не отлетают отдельно, а остаются с родителем (имена в three — без точек):
// пальцы и кисть — с предплечьем, стопа — с голенью, шея и ключицы — с корпусом, уши — с головой, хвост — одним куском
const MERGE = /^(fingers|thumb|hand|foot|toe|neck|clavicle|shoulder|spine|ear|tail[2-9]|front[LR]foot|hind[LR]foot)/i;
function partBone(b) {
  let x = b;
  while (x && x.parent && x.parent.isBone && MERGE.test(x.name)) x = x.parent;
  // root без своей формы — к первому ребёнку (таз, корпус собаки)
  if (x && /^root$/i.test(x.name)) { const k = x.children.find((c) => c.isBone); if (k) x = k; }
  return x;
}
const V = new THREE.Vector3(), V2 = new THREE.Vector3(), Q = new THREE.Quaternion(), S = new THREE.Vector3();

// деталь из списка вершин (мир): геометрия вокруг центра, меш в комнате
function piece(Pw, uvs, mat, name) {
  const n = Pw.length / 3; if (n < 6) return null;
  const c = new THREE.Vector3(); for (let i = 0; i < n; i++) { c.x += Pw[i * 3]; c.y += Pw[i * 3 + 1]; c.z += Pw[i * 3 + 2]; } c.divideScalar(n);
  const P = new Float32Array(Pw.length); for (let i = 0; i < n; i++) { P[i * 3] = Pw[i * 3] - c.x; P[i * 3 + 1] = Pw[i * 3 + 1] - c.y; P[i * 3 + 2] = Pw[i * 3 + 2] - c.z; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3));
  if (uvs) g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  g.computeVertexNormals(); g.computeBoundingBox();
  const m = new THREE.Mesh(g, mat); m.position.copy(c); m.name = name || ''; m.frustumCulled = true;
  return m;
}
// скин → детали по костям: вершины в текущей позе (скиннинг на процессоре), треугольник — к кости своей первой вершины
function bakeSkinned(mesh, out, guardian = false) {
  const geo = mesh.geometry, pos = geo.attributes.position, uv = geo.attributes.uv, si = geo.attributes.skinIndex, sw = geo.attributes.skinWeight;
  if (!pos || !si || !sw || !mesh.skeleton) return;
  mesh.skeleton.update();
  const n = pos.count, W3 = new Float32Array(n * 3), part = new Array(n), bones = mesh.skeleton.bones;
  for (let i = 0; i < n; i++) {
    mesh.getVertexPosition(i, V).applyMatrix4(mesh.matrixWorld); W3[i * 3] = V.x; W3[i * 3 + 1] = V.y; W3[i * 3 + 2] = V.z;
    let bi = 0, bw = -1; for (let k = 0; k < 4; k++) { const w = sw.getComponent(i, k); if (w > bw) { bw = w; bi = si.getComponent(i, k); } }
    // Клинок Гвардейца привязан к hand. Отделяем его от предплечья.
    part[i] = guardian && bones[bi].name==='hand' ? bones[bi] : partBone(bones[bi]) || bones[bi];
  }
  const idx = geo.index ? geo.index.array : null, tri = (idx ? idx.length : n) / 3, groups = new Map();
  for (let t = 0; t < tri; t++) {
    const a = idx ? idx[t * 3] : t * 3, key = part[a];
    let g = groups.get(key); if (!g) groups.set(key, (g = [])); g.push(a, idx ? idx[t * 3 + 1] : t * 3 + 1, idx ? idx[t * 3 + 2] : t * 3 + 2);
  }
  const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
  for (const [bone, list] of groups) {
    const P = new Float32Array(list.length * 3), U = uv ? new Float32Array(list.length * 2) : null;
    list.forEach((vi, j) => { P[j * 3] = W3[vi * 3]; P[j * 3 + 1] = W3[vi * 3 + 1]; P[j * 3 + 2] = W3[vi * 3 + 2]; if (U) { U[j * 2] = uv.getX(vi); U[j * 2 + 1] = uv.getY(vi); } });
    const m = piece(P, U, mat, bone ? bone.name : ''); if (m) out.push(m);
  }
}
// обычный меш (коробки дрона и турели, ствол): копия с той же геометрией в мировом положении
function bakeRigid(mesh, out) {
  mesh.matrixWorld.decompose(V2, Q, S);
  const m = new THREE.Mesh(mesh.geometry, mesh.material); m.position.copy(V2); m.quaternion.copy(Q); m.scale.copy(S); m.userData.shared = true;
  if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
  out.push(m);
}

// убрать все детали в комнате (катсцена после боя): тают за полсекунды
export function clearGibs() { for (const r of live) if (!r.removed) r.life = Math.min(r.life, 0.4); live = []; }
// разобрать врага на детали; true — разобран (модель спрятана), false — нечем (тогда обычная смерть)
export function gibEnemy(e, o = {}) {
  const guardian=e.guardian?.rig?.mesh;
  const root = guardian || e.cityWing?.root || (e.rig ? e.rig.root : e.model); if (!root || !W.phys || !W.room) return false;
  if (liveRoom !== W.room) { live = []; liveRoom = W.room; }
  if(e.cityWing){
    e.group.updateMatrixWorld(true);
    e.cityWing.light.visible=false;
  }
  if(guardian){
    e.group.updateMatrixWorld(true);
    guardian.material.emissive.setHex(0);
  }
  root.updateMatrixWorld(true); if (e.gun) e.gun.updateMatrixWorld(true);
  const parts = [];
  root.traverse((m) => { if (!m.isMesh || !m.visible || m.material===e.cityWing?.light || m.material?.transparent && m.material.opacity < 0.5) return; if (m.isSkinnedMesh) bakeSkinned(m, parts, !!guardian); else bakeRigid(m, parts); });
  if(e.cityWing)e.cityWing.sword.traverse(m=>{if(m.isMesh)bakeRigid(m,parts);});
  if (e.gun && e.gun.visible) e.gun.traverse((m) => { if (m.isMesh) bakeRigid(m, parts); });
  if (!parts.length) return false;
  if(guardian){
    e.guardian.trail.clear();
    e.guardian.action=null;
    e.group.visible=false;
  }
  root.visible = false; if (e.gun) e.gun.visible = false; if (e.shadow) e.shadow.visible = false;
  const c = e.chestPos ? e.chestPos() : e.pos.clone().setY(1);
  const blast = !!guardian || o.kind === 'blast' || !!o.blast, hard = blast ? 1 : clamp((o.push || 0) / 5, 0.1, 1);
  const dir = o.dir ? V2.copy(o.dir).setY(0).normalize().clone() : null;
  for (const m of parts) {
    W.room.group.add(m);
    const bb = m.geometry.boundingBox, sz = bb.getSize(V).multiply(m.scale);
    const half = { type: 'box', hx: Math.max(0.035, sz.x / 2), hy: Math.max(0.035, sz.y / 2), hz: Math.max(0.035, sz.z / 2) };
    if (m.userData.shared) { const ctr = bb.getCenter(new THREE.Vector3()).multiply(m.scale).applyQuaternion(m.quaternion); m.position.add(ctr); m.geometry = m.geometry.clone(); m.geometry.translate(-bb.getCenter(V).x, -bb.getCenter(V).y, -bb.getCenter(V).z); m.userData.shared = false; }
    const rec = W.phys.dynamic(m, half, { groups: GROUPS.debris, life: rand(12, 18), density: 260, rest: 0.22, friction: 0.8, ldamp: 0.12, adamp: 0.35, ccd: blast });
    if(guardian||e.cityWing) rec.onExpire=()=>m.geometry.dispose();
    rec.baseScale = 1; m.userData.s = [m.scale.x, m.scale.y, m.scale.z];
    // скорость: от центра наружу + по выстрелу + вверх
    const outV = m.position.clone().sub(c); outV.y = Math.max(outV.y, 0) + 0.25; outV.normalize();
    const v = outV.multiplyScalar(blast ? rand(4.5, 8.5) : rand(0.8, 1.8) + hard * 3.5);
    if (dir) v.addScaledVector(dir, (blast ? 2.5 : 1 + hard * 3.5) * rand(0.6, 1.2));
    v.y += blast ? rand(3, 6.5) : rand(0.6, 2) + hard * 1.5;
    if(guardian && o.kind==='train' && dir)v.addScaledVector(dir,6);
    if (o.head && /head/i.test(m.name)) { v.y += rand(4, 6); if (dir) v.addScaledVector(dir, 2); }
    rec.body.setLinvel({ x: v.x, y: v.y, z: v.z }, true);
    const sp = blast ? 14 : 4 + hard * 8; rec.body.setAngvel({ x: rand(-sp, sp), y: rand(-sp, sp), z: rand(-sp, sp) }, true);
    live.push(rec);
  }
  // лишние детали — старые тают
  live = live.filter((r) => !r.removed);
  for (let i = 0; i < live.length - MAX; i++) live[i].life = Math.min(live[i].life, 0.8);
  if (W.fx) { W.fx.sparks(c, blast ? 40 : 24, dir, 0xffd080); if(!guardian&&!e.cityWing) W.fx.blood(c, dir, blast ? 22 : 12); W.fx.smoke(c, blast ? 6 : 3); }
  return true;
}
