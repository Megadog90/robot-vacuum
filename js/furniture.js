// Furniture Conrad can put on the floor: the pieces, where they may go, and keeping
// confetti off them.
import { DOCK, ROBOT_R, roomAt, getRoom, doorBetween } from './map.js';
import { rectDistance } from './grid.js';
import { EDGE } from './confetti.js';

export const PIECES = {
  sofa: { w: 62, h: 26, icon: '🛋️', color: '#c0714f' },
  table: { w: 60, h: 39, icon: '🍽️', color: '#b0814f' },
  chair: { w: 24, h: 24, icon: '🪑', color: '#c99a5b' },
  bed: { w: 36, h: 64, icon: '🛏️', color: '#8fa7d6' },
  toybox: { w: 26, h: 18, icon: '🧸', color: '#e0a03a' },
  plant: { w: 16, h: 16, icon: '🪴', color: '#7fa05a' },
};

let nextId = 1;

export function createPiece(kind, x, y) {
  return { id: nextId++, kind, x, y, turned: false };
}

export function pieceRect(p) {
  const k = PIECES[p.kind];
  const w = p.turned ? k.h : k.w, h = p.turned ? k.w : k.h;
  return { x: p.x - w / 2, y: p.y - h / 2, w, h };
}

export function turned(p) {
  return { ...p, turned: !p.turned };
}

// Is the rect all on the floor, crossing from room to room only through a doorway?
function fitsFloor(r) {
  const xs = steps(r.x + 0.01, r.x + r.w - 0.01), ys = steps(r.y + 0.01, r.y + r.h - 0.01);
  const rooms = ys.map(y => xs.map(x => roomAt(x, y)));
  for (let j = 0; j < ys.length; j++) {
    for (let i = 0; i < xs.length; i++) {
      const a = rooms[j][i];
      if (!a) return false;
      for (const [i2, j2] of [[i + 1, j], [i, j + 1]]) {
        const b = rooms[j2]?.[i2];
        if (!b || b === a) continue;
        const d = doorBetween(a.id, b.id);
        if (!d) return false;
        for (const [x, y] of [[xs[i], ys[j]], [xs[i2], ys[j2]]]) {
          if (Math.abs((d.wall === 'v' ? y - d.y : x - d.x)) > d.half - 1) return false;
        }
      }
    }
  }
  return true;
}

function steps(a, b) {
  const n = Math.max(1, Math.ceil((b - a) / 2));
  return Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);
}

function overlaps(a, b) {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

// Why the piece can't go here, or null if it can.
export function canPlace(piece, furniture, robot) {
  const r = pieceRect(piece);
  if (!fitsFloor(r)) return 'floor';
  if (furniture.some(f => f.id !== piece.id && overlaps(r, pieceRect(f)))) return 'overlap';
  if (rectDistance(robot.x, robot.y, r) < ROBOT_R) return 'robot';
  if (rectDistance(DOCK.x, DOCK.y, r) < ROBOT_R + 2) return 'dock';
  return null;
}

// A place a piece of confetti from roomId may sit: well inside that room and off furniture.
function goodSpot(x, y, roomId, rects) {
  const room = getRoom(roomId).rect;
  if (x < room.x + EDGE || x > room.x + room.w - EDGE || y < room.y + EDGE || y > room.y + room.h - EDGE) return false;
  if (roomAt(x, y)?.id !== roomId) return false;
  return rects.every(r => rectDistance(x, y, r) > 1);
}

// Confetti never sits on furniture: pieces[from..] that are on (or touching) a piece of
// furniture slide just off it, to the nearest good spot in their own room.
export function slideOff(pieces, furniture, from = 0) {
  if (furniture.length === 0) return;
  const rects = furniture.map(pieceRect);
  for (let k = pieces.length - 1; k >= from; k--) {
    const p = pieces[k];
    const under = rects.find(r => rectDistance(p.x, p.y, r) <= 1);
    if (!under) continue;
    const spot = nearestSpot(p, under, rects);
    if (spot) {
      p.x = spot.x;
      p.y = spot.y;
    } else {
      pieces.splice(k, 1);
    }
  }
}

function nearestSpot(p, r, rects) {
  const x0 = r.x - 2, x1 = r.x + r.w + 2, y0 = r.y - 2, y1 = r.y + r.h + 2;
  const cands = [
    { x: x0, y: p.y }, { x: x1, y: p.y }, { x: p.x, y: y0 }, { x: p.x, y: y1 },
    { x: x0, y: y0 }, { x: x1, y: y0 }, { x: x0, y: y1 }, { x: x1, y: y1 },
  ].sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y));
  for (const c of cands) if (goodSpot(c.x, c.y, p.roomId, rects)) return c;
  for (let rad = 2; rad <= 60; rad += 2) {
    const n = Math.max(8, Math.ceil((Math.PI * 2 * rad) / 2));
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const x = p.x + Math.cos(a) * rad, y = p.y + Math.sin(a) * rad;
      if (goodSpot(x, y, p.roomId, rects)) return { x, y };
    }
  }
  return null;
}
