// При создании комнаты физика ещё не сделала первый шаг. Берём плиты из RoomBuilder.
// Отметка редактора задаёт этаж, короткий поиск по высоте не цепляет потолок.
export function npcFloor(room, x, z, y = 0, walking = false) {
  let best = -Infinity;
  for (const [cx, cy, cz, hx, hy, hz, yaw] of room.npcSlabs || []) {
    const top = cy + hy;
    if (top <= best || top > y + (walking ? 0.36 : 0.65) || top < y - (walking ? 0.65 : 0.018)) continue;
    const dx = x - cx, dz = z - cz, c = yaw ? Math.cos(yaw) : 1, s = yaw ? Math.sin(yaw) : 0;
    if (Math.abs(dx*c - dz*s) <= hx && Math.abs(dx*s + dz*c) <= hz) best = top;
  }
  return Number.isFinite(best) ? best : y;
}
