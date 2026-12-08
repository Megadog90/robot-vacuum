import { roomAt, doorBetween, ROBOT_R } from '../js/map.js';

// A move from p to q is legal if every point on it is inside some room, and it only
// changes rooms inside the opening of a door that connects those two rooms.
// Distance from a point to a rect, 0 inside (worked out here so tests don't trust the game's maths).
function distToRect(x, y, r) {
  const dx = Math.max(r.x - x, 0, x - (r.x + r.w));
  const dy = Math.max(r.y - y, 0, y - (r.y + r.h));
  return Math.hypot(dx, dy);
}

// Rects of furniture: pieces carry kind/turned and are converted by the caller, plain rects pass through.
export function segmentIsLegal(p, q, rects = []) {
  const len = Math.hypot(q.x - p.x, q.y - p.y);
  const n = Math.max(1, Math.ceil(len));
  let prev = roomAt(p.x, p.y);
  if (!prev) return `start (${p.x},${p.y}) is outside every room`;
  for (let i = 1; i <= n; i++) {
    const x = p.x + ((q.x - p.x) * i) / n, y = p.y + ((q.y - p.y) * i) / n;
    for (const f of rects) {
      if (distToRect(x, y, f) < ROBOT_R - 1) return `(${x.toFixed(1)},${y.toFixed(1)}) runs into furniture at (${f.x},${f.y})`;
    }
    const r = roomAt(x, y);
    if (!r) return `(${x.toFixed(1)},${y.toFixed(1)}) is outside every room`;
    if (r.id !== prev.id) {
      const d = doorBetween(prev.id, r.id);
      if (!d || Math.abs(d.wall === 'v' ? y - d.y : x - d.x) > d.half || Math.abs(d.wall === 'v' ? x - d.x : y - d.y) > 1.5) {
        return `crossed a wall from ${prev.id} to ${r.id} at (${x.toFixed(1)},${y.toFixed(1)})`;
      }
    }
    prev = r;
  }
  return null;
}

export function pathIsLegal(points, rects = []) {
  for (let i = 1; i < points.length; i++) {
    const err = segmentIsLegal(points[i - 1], points[i], rects);
    if (err) return err;
  }
  return null;
}

// Deterministic random numbers for repeatable tests.
export function seededRand(seed = 1) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}
