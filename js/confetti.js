import { roomAt } from './map.js';

export const MAX_CONFETTI = 3000;
export const PICKUP_R = 12;

const COLORS = ['#ff4d6d', '#ffb703', '#3a86ff', '#8338ec', '#06d6a0', '#fb5607', '#ff006e'];
const PER_SPRINKLE = 6;
const SPREAD = 14;
export const EDGE = 4; // confetti stays this far inside its room

// Drop a small handful of confetti around (x, y). Pieces that would land outside the
// house are skipped; the rest are kept EDGE units inside their room.
export function sprinkle(pieces, x, y, rand = Math.random) {
  let added = 0;
  for (let i = 0; i < PER_SPRINKLE; i++) {
    const a = rand() * Math.PI * 2;
    const d = Math.sqrt(rand()) * SPREAD;
    const px = x + Math.cos(a) * d, py = y + Math.sin(a) * d;
    const room = roomAt(px, py);
    if (!room) continue;
    const r = room.rect;
    pieces.push({
      x: Math.min(Math.max(px, r.x + EDGE), r.x + r.w - EDGE),
      y: Math.min(Math.max(py, r.y + EDGE), r.y + r.h - EDGE),
      roomId: room.id,
      color: COLORS[Math.floor(rand() * COLORS.length)],
      angle: rand() * Math.PI,
    });
    added++;
  }
  // At the cap, the oldest pieces make room so sprinkling never stops working.
  if (pieces.length > MAX_CONFETTI) pieces.splice(0, pieces.length - MAX_CONFETTI);
  return added;
}

// Remove every piece within r of (x, y), only from roomId when given (so the robot
// never sucks confetti through a wall). Returns how many were picked up.
export function collect(pieces, x, y, r = PICKUP_R, roomId = null) {
  const r2 = r * r;
  let kept = 0;
  for (const p of pieces) {
    const dx = p.x - x, dy = p.y - y;
    if (dx * dx + dy * dy > r2 || (roomId && p.roomId !== roomId)) pieces[kept++] = p;
  }
  const removed = pieces.length - kept;
  pieces.length = kept;
  return removed;
}

export function countIn(pieces, roomId) {
  let n = 0;
  for (const p of pieces) if (p.roomId === roomId) n++;
  return n;
}

export function nearestIn(pieces, roomId, x, y) {
  let best = null, bestD = Infinity;
  for (const p of pieces) {
    if (p.roomId !== roomId) continue;
    const d = (p.x - x) ** 2 + (p.y - y) ** 2;
    if (d < bestD) { bestD = d; best = p; }
  }
  return best;
}
