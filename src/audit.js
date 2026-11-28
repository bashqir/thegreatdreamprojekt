// Автоаудит планировки (только для разработки): пересечения, стены, проходы, повороты, мерцание слоёв, плотность.
// Правила — .claude/skills/room-design/SKILL.md. Запуск: T.audit(zone, n), T.sheet(zone, n) в devtest.js.
const NATURE = /^(tree_|bush|stump|rock|log$|haystack|tent$)/;
const isNature = (p) => NATURE.test(p.id) || p.o.nature;
const solidOf = (p) => { const d = p.def; return d.solid !== false && !d.flat && !d.hang && !d.ceil && !p.o.on && !p.o.litter && !d.small && !d.low; };
function aabb(p) {
  const r = p.rot, c = Math.abs(Math.cos(r)), s = Math.abs(Math.sin(r));
  const k = isNature(p) ? 0.45 : 1;   // у деревьев сталкиваются стволы, а не кроны
  const w = p.def.w * p.s * k, d = p.def.d * p.s * k;
  const hx = (w * c + d * s) / 2, hz = (w * s + d * c) / 2;
  return { x0: p.x - hx, x1: p.x + hx, z0: p.z - hz, z1: p.z + hz, y0: p.y, y1: p.y + p.def.h * p.s };
}
const inter = (a, b) => Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) * Math.max(0, Math.min(a.z1, b.z1) - Math.max(a.z0, b.z0));
const yover = (a, b) => Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);

export function auditRoom(B) {
  const R = { overlap: [], wall: [], oob: [], blocked: [], rot: [], zfight: 0, density: 0, solids: 0 };
  const sol = B.props.filter(solidOf);
  const boxes = sol.map((p) => ({ p, b: aabb(p) }));
  R.solids = sol.length;
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
    const A = boxes[i], C = boxes[j];
    if (isNature(A.p) && isNature(C.p)) { if (inter(A.b, C.b) > 0.05) R.overlap.push(`${A.p.id}×${C.p.id}`); continue; }
    if (inter(A.b, C.b) > 0.04 && yover(A.b, C.b) > 0.05) R.overlap.push(`${A.p.id}×${C.p.id}@${A.p.x.toFixed(1)},${A.p.z.toFixed(1)}`);
  }
  // стены и постройки: статические коллайдеры выше ступеньки
  const walls = (B.colliders || []).filter((c) => c[4] * 2 > 0.35 && c[1] > 0 && !(c[3] > B.hw + 5 && c[5] > B.hd + 5));
  for (const { p, b } of boxes) {
    if (isNature(p)) continue;
    for (const c of walls) {
      const w = { x0: c[0] - c[3], x1: c[0] + c[3], z0: c[2] - c[5], z1: c[2] + c[5], y0: c[1] - c[4], y1: c[1] + c[4] };
      if (inter(b, w) > 0.03 && yover(b, w) > 0.05) { R.wall.push(`${p.id}@${p.x.toFixed(1)},${p.z.toFixed(1)}`); break; }
    }
    if (B.indoor && (b.x0 < -B.hw - 0.05 || b.x1 > B.hw + 0.05 || b.z0 < -B.hd - 0.05 || b.z1 > B.hd + 0.05)) R.oob.push(p.id);
    if (!p.o.free && !p.o.messy && !isNature(p)) { const m = ((p.rot % (Math.PI / 2)) + Math.PI / 2) % (Math.PI / 2); if (m > 0.03 && m < Math.PI / 2 - 0.03) R.rot.push(p.id); }
  }
  // проходы: от каждой двери до центра по навигационной сетке
  const gx = B.gx, gz = B.gz, blk = B.block, CELL = B.w / gx;
  const cellOf = (x, z) => [Math.min(gx - 1, Math.max(0, Math.floor((x + B.hw) / CELL))), Math.min(gz - 1, Math.max(0, Math.floor((z + B.hd) / CELL)))];
  const near = ([i, j]) => { if (!blk[i + j * gx]) return [i, j]; for (let r = 1; r < 6; r++) for (let a = -r; a <= r; a++) for (const [di, dj] of [[a, -r], [a, r], [-r, a], [r, a]]) { const ii = i + di, jj = j + dj; if (ii >= 0 && jj >= 0 && ii < gx && jj < gz && !blk[ii + jj * gx]) return [ii, jj]; } return null; };
  const start = near(cellOf(0, 0));
  if (start) {
    const seen = new Uint8Array(gx * gz), q = [start]; seen[start[0] + start[1] * gx] = 1;
    while (q.length) { const [i, j] = q.pop(); for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const ii = i + di, jj = j + dj; if (ii < 0 || jj < 0 || ii >= gx || jj >= gz) continue; const k = ii + jj * gx; if (seen[k] || blk[k]) continue; seen[k] = 1; q.push([ii, jj]); } }
    const dO = (s) => (B.doorCfg && B.doorCfg[s] && +B.doorCfg[s].off) || 0;
    const doorPt = [[dO(0), -B.hd + 0.6], [B.hw - 0.6, dO(1)], [dO(2), B.hd - 0.6], [-B.hw + 0.6, dO(3)]];
    for (let s = 0; s < 4; s++) { if (!B.doors[s]) continue; const c = near(cellOf(...doorPt[s])); if (!c || !seen[c[0] + c[1] * gx]) R.blocked.push(['N', 'E', 'S', 'W'][s]); }
  } else R.blocked.push('центр');
  // слои пола на одной высоте
  const fp = B.floorPatches || [];
  for (let i = 0; i < fp.length; i++) for (let j = i + 1; j < fp.length; j++) {
    const a = fp[i], b = fp[j];
    if (Math.abs((a.y ?? 0.01) - (b.y ?? 0.01)) > 0.0015) continue;
    const A = { x0: a.x - a.w / 2, x1: a.x + a.w / 2, z0: a.z - a.d / 2, z1: a.z + a.d / 2 }, C = { x0: b.x - b.w / 2, x1: b.x + b.w / 2, z0: b.z - b.d / 2, z1: b.z + b.d / 2 };
    if (inter(A, C) > 0.05 && a.tex !== b.tex) R.zfight++;
  }
  R.density = Math.round(sol.filter((p) => !isNature(p)).length / (B.w * B.d) * 1000) / 10;
  R.errors = R.overlap.length + R.wall.length + R.oob.length + R.blocked.length;
  return R;
}
