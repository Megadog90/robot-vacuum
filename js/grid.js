// The house as a grid of small squares. A square is "open" if the robot's centre can sit
// there without its body touching a wall or a piece of furniture. Routes, reachability
// and shading are all worked out on this grid, and only when something changes.
import { ROOMS, DOORS, ROBOT_R, MAP_BOUNDS, roomAt } from './map.js';
import { PICKUP_R, EDGE } from './confetti.js';
import { pieceRect } from './furniture.js';
import { doorKey } from './doors.js';

export const CELL = 3;
export const MAP_ORIGIN = { x: MAP_BOUNDS.x, y: MAP_BOUNDS.y }; // top-left of cell 0
const EPS = 1e-9;
const REACH = PICKUP_R - 0.5; // a cell centre this close to a piece is close enough to suck it up
const NONE = new Set();


// Distance from a point to a rect; 0 inside it.
export function rectDistance(x, y, r) {
  const dx = Math.max(r.x - x, 0, x - (r.x + r.w));
  const dy = Math.max(r.y - y, 0, y - (r.y + r.h));
  return Math.hypot(dx, dy);
}

// Can the robot's centre be at (x, y)? Inside a room (kept ROBOT_R from its walls) or in
// a doorway that isn't closed, and never closer than ROBOT_R to furniture.
// closed: a Set of doorKey()s.
export function isFree(x, y, furniture = [], closed = NONE) {
  let ok = false;
  for (const r of ROOMS) {
    const { x: rx, y: ry, w, h } = r.rect;
    if (x >= rx + ROBOT_R - EPS && x <= rx + w - ROBOT_R + EPS && y >= ry + ROBOT_R - EPS && y <= ry + h - ROBOT_R + EPS) {
      ok = true;
      break;
    }
  }
  if (!ok) {
    for (const d of DOORS) {
      if (closed.size && closed.has(doorKey(d))) continue;
      const along = d.wall === 'v' ? y - d.y : x - d.x;
      const across = d.wall === 'v' ? x - d.x : y - d.y;
      if (Math.abs(along) <= d.half - ROBOT_R + EPS && Math.abs(across) <= ROBOT_R + EPS) {
        ok = true;
        break;
      }
    }
  }
  if (!ok) return false;
  for (const f of furniture) {
    if (rectDistance(x, y, pieceRect(f)) < ROBOT_R - EPS) return false;
  }
  return true;
}

function buildGrid(furniture, closed) {
  const cols = Math.ceil(MAP_BOUNDS.w / CELL), rows = Math.ceil(MAP_BOUNDS.h / CELL);
  const open = new Uint8Array(cols * rows);
  const room = new Int8Array(cols * rows).fill(-1);
  const grid = { cols, rows, open, room, furniture, closed };
  for (let i = 0; i < open.length; i++) {
    const { x, y } = cellCenter(grid, i);
    const r = roomAt(x, y);
    if (r) room[i] = ROOMS.indexOf(r);
    if (r && isFree(x, y, furniture, closed)) open[i] = 1;
  }
  return grid;
}

export function createWorld(furniture = [], closed = new Set()) {
  closed = new Set(closed);
  return { furniture, closed, grid: buildGrid(furniture, closed), version: 0 };
}

export function setFurniture(world, furniture) {
  world.furniture = furniture;
  world.grid = buildGrid(furniture, world.closed);
  world.version++;
}

// Close and open doors: a closed door is a wall to the robot.
export function setClosedDoors(world, closed) {
  world.closed = new Set(closed);
  world.grid = buildGrid(world.furniture, world.closed);
  world.version++;
}

export function cellOf(grid, x, y) {
  const c = Math.floor((x - MAP_BOUNDS.x) / CELL), r = Math.floor((y - MAP_BOUNDS.y) / CELL);
  if (c < 0 || r < 0 || c >= grid.cols || r >= grid.rows) return -1;
  return r * grid.cols + c;
}

export function cellCenter(grid, i) {
  const c = i % grid.cols, r = (i - c) / grid.cols;
  return { x: MAP_BOUNDS.x + (c + 0.5) * CELL, y: MAP_BOUNDS.y + (r + 0.5) * CELL };
}

// Every 0.5 units from a to b the robot's centre is free.
export function lineOfSight(grid, a, b) {
  const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 0.5));
  for (let i = 0; i <= n; i++) {
    if (!isFree(a.x + ((b.x - a.x) * i) / n, a.y + ((b.y - a.y) * i) / n, grid.furniture, grid.closed)) return false;
  }
  return true;
}

// Calls fn(next, cost) for each cell the robot can step to from i: 8 directions, but a
// diagonal step only when both squares beside it are open, so it never clips a corner.
export function forNeighbors(grid, i, fn) {
  const { cols, rows, open } = grid;
  const c = i % cols, r = (i - c) / cols;
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (!dr && !dc) continue;
      const nc = c + dc, nr = r + dr;
      if (nc < 0 || nr < 0 || nc >= cols || nr >= rows) continue;
      const j = nr * cols + nc;
      if (!open[j]) continue;
      if (dr && dc && (!open[r * cols + nc] || !open[nr * cols + c])) continue;
      fn(j, dr && dc ? Math.SQRT2 : 1);
    }
  }
}

// A tiny binary min-heap of [priority, value].
export class Heap {
  constructor() { this.a = []; }
  get size() { return this.a.length; }
  push(p, v) {
    const a = this.a;
    a.push([p, v]);
    let i = a.length - 1;
    while (i > 0) {
      const j = (i - 1) >> 1;
      if (a[j][0] <= a[i][0]) break;
      [a[i], a[j]] = [a[j], a[i]];
      i = j;
    }
  }
  pop() {
    const a = this.a;
    const top = a[0];
    const last = a.pop();
    if (a.length) {
      a[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1, r = l + 1;
        let m = i;
        if (l < a.length && a[l][0] < a[m][0]) m = l;
        if (r < a.length && a[r][0] < a[m][0]) m = r;
        if (m === i) break;
        [a[i], a[m]] = [a[m], a[i]];
        i = m;
      }
    }
    return top;
  }
}

// The open cell nearest (x, y), within 2 cells, that the robot can drive to in a straight line.
export function startCell(grid, x, y) {
  const c0 = Math.floor((x - MAP_BOUNDS.x) / CELL), r0 = Math.floor((y - MAP_BOUNDS.y) / CELL);
  const cands = [];
  for (let r = r0 - 2; r <= r0 + 2; r++) {
    for (let c = c0 - 2; c <= c0 + 2; c++) {
      if (c < 0 || r < 0 || c >= grid.cols || r >= grid.rows) continue;
      const i = r * grid.cols + c;
      if (!grid.open[i]) continue;
      const p = cellCenter(grid, i);
      cands.push([Math.hypot(p.x - x, p.y - y), i, p]);
    }
  }
  cands.sort((a, b) => a[0] - b[0]);
  for (const [, i, p] of cands) if (lineOfSight(grid, { x, y }, p)) return i;
  return -1;
}

// How far every cell is from the robot at (x, y) (Infinity = can't get there), and the
// way back from each one.
export function explore(grid, x, y) {
  const n = grid.open.length;
  const dist = new Float64Array(n).fill(Infinity);
  const prev = new Int32Array(n).fill(-1);
  const start = startCell(grid, x, y);
  if (start < 0) return { start, dist, prev };
  dist[start] = 0;
  const heap = new Heap();
  heap.push(0, start);
  while (heap.size) {
    const [d, i] = heap.pop();
    if (d > dist[i]) continue;
    forNeighbors(grid, i, (j, cost) => {
      const nd = d + cost;
      if (nd < dist[j]) {
        dist[j] = nd;
        prev[j] = i;
        heap.push(nd, j);
      }
    });
  }
  return { start, dist, prev };
}

export function reachable(ex, i) {
  return i >= 0 && ex.dist[i] < Infinity;
}

// The reachable cell, in the piece's own room, close enough to pick the piece up from
// (the robot only collects in the room it is in). -1 if there is none.
export function pickupCell(grid, ex, piece) {
  const roomIndex = ROOMS.findIndex(r => r.id === piece.roomId);
  const span = Math.ceil(REACH / CELL) + 1;
  const c0 = Math.floor((piece.x - MAP_BOUNDS.x) / CELL), r0 = Math.floor((piece.y - MAP_BOUNDS.y) / CELL);
  let best = -1;
  for (let r = r0 - span; r <= r0 + span; r++) {
    for (let c = c0 - span; c <= c0 + span; c++) {
      if (c < 0 || r < 0 || c >= grid.cols || r >= grid.rows) continue;
      const i = r * grid.cols + c;
      if (!reachable(ex, i) || grid.room[i] !== roomIndex) continue;
      const p = cellCenter(grid, i);
      if (Math.hypot(p.x - piece.x, p.y - piece.y) > REACH) continue;
      if (best < 0 || ex.dist[i] < ex.dist[best]) best = i;
    }
  }
  return best;
}

function cellPoint(grid, i) {
  const p = cellCenter(grid, i);
  p.roomId = grid.room[i] >= 0 ? ROOMS[grid.room[i]].id : undefined;
  return p;
}

// Shortest cell path between two cells (A*), or null if there is none.
export function findPath(grid, from, to) {
  if (from < 0 || to < 0) return null;
  const cols = grid.cols;
  const tc = to % cols, tr = (to - tc) / cols;
  const h = i => {
    const c = i % cols, r = (i - c) / cols;
    const dx = Math.abs(c - tc), dy = Math.abs(r - tr);
    return Math.max(dx, dy) + (Math.SQRT2 - 1) * Math.min(dx, dy);
  };
  const g = new Map([[from, 0]]);
  const prev = new Map([[from, -1]]);
  const heap = new Heap();
  heap.push(h(from), from);
  while (heap.size) {
    const [, i] = heap.pop();
    if (i === to) {
      const path = [];
      for (let k = to; k !== -1; k = prev.get(k)) path.push(k);
      return path.reverse();
    }
    const gi = g.get(i);
    forNeighbors(grid, i, (j, cost) => {
      const nd = gi + cost;
      if (nd < (g.get(j) ?? Infinity)) {
        g.set(j, nd);
        prev.set(j, i);
        heap.push(nd + h(j), j);
      }
    });
  }
  return null;
}

// Drop the points the robot can drive straight past. Returns the points after pts[0].
function straighten(grid, pts) {
  const out = [];
  let i = 0;
  while (i < pts.length - 1) {
    let j = i + 1;
    while (j + 1 < pts.length && lineOfSight(grid, pts[i], pts[j + 1])) j++;
    out.push(pts[j]);
    i = j;
  }
  return out;
}

// The same points, with a detour inserted wherever the robot can't drive straight from one
// to the next. A point that can't be reached at all is left out.
export function connect(grid, points) {
  if (points.length === 0) return [];
  const out = [points[0]];
  for (let k = 1; k < points.length; k++) {
    const last = out[out.length - 1], q = points[k];
    if (lineOfSight(grid, last, q)) {
      out.push(q);
      continue;
    }
    const cells = findPath(grid, startCell(grid, last.x, last.y), startCell(grid, q.x, q.y));
    if (!cells) continue;
    out.push(...straighten(grid, [last, ...cells.map(i => cellPoint(grid, i)), q]));
  }
  return out;
}

// Waypoints from `from` to the centre of goal cell, along the explored shortest way,
// straightened. null if the goal can't be reached.
export function routeTo(grid, ex, from, goal) {
  if (!reachable(ex, goal)) return null;
  const cells = [];
  for (let k = goal; k !== -1; k = ex.prev[k]) cells.push(k);
  cells.reverse();
  const end = cellCenter(grid, goal);
  if (Math.abs(end.x - from.x) < 1e-9 && Math.abs(end.y - from.y) < 1e-9) return [];
  return straighten(grid, [from, ...cells.map(i => cellPoint(grid, i))]);
}

// The nearest point to (x, y) that is `gap` outside rect r, moving straight off one side.
function offEdge(x, y, r, gap) {
  const cands = [
    { x: r.x - gap, y }, { x: r.x + r.w + gap, y },
    { x, y: r.y - gap }, { x, y: r.y + r.h + gap },
  ];
  return cands.reduce((best, c) => (Math.hypot(c.x - x, c.y - y) < Math.hypot(best.x - x, best.y - y) ? c : best));
}

// 1 for floor the robot can never get close enough to clean: any spot in the cell where
// confetti can sit (inside the room by EDGE, off furniture) that no reachable cell of the
// same room is within pickup reach of.
export function shadeMask(grid, ex) {
  const { cols, rows, room } = grid;
  const n = room.length;
  // Cells every point of which is in reach of some reachable cell (the quick, sure case).
  const sure = REACH - CELL * Math.SQRT1_2;
  const covered = new Uint8Array(n);
  const span = Math.ceil(sure / CELL);
  for (let i = 0; i < n; i++) {
    if (!reachable(ex, i)) continue;
    const c = i % cols, r = (i - c) / cols;
    for (let dr = -span; dr <= span; dr++) {
      for (let dc = -span; dc <= span; dc++) {
        if ((dr * dr + dc * dc) * CELL * CELL > sure * sure) continue;
        const nc = c + dc, nr = r + dr;
        if (nc < 0 || nr < 0 || nc >= cols || nr >= rows) continue;
        const j = nr * cols + nc;
        if (room[j] === room[i]) covered[j] = 1;
      }
    }
  }
  const rects = grid.furniture.map(pieceRect);
  const mask = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    if (covered[i] || room[i] < 0) continue;
    const p = cellCenter(grid, i);
    const { x, y, w, h } = ROOMS[room[i]].rect;
    const x0 = x + EDGE, x1 = x + w - EDGE, y0 = y + EDGE, y1 = y + h - EDGE;
    // Does the cell's square reach the area confetti can land on at all?
    if (p.x + CELL / 2 < x0 || p.x - CELL / 2 > x1 || p.y + CELL / 2 < y0 || p.y - CELL / 2 > y1) continue;
    // Sample the square (3 × 3), clamped to that area. Confetti can sit anywhere more
    // than 1 unit from furniture, so a spot on (or touching) furniture is moved just off
    // its nearest edge; skipped only if that leaves the square or lands on furniture.
    for (let a = -1; a <= 1 && !mask[i]; a++) {
      for (let b = -1; b <= 1; b++) {
        let sx = Math.min(x1, Math.max(x0, p.x + (a * CELL) / 2));
        let sy = Math.min(y1, Math.max(y0, p.y + (b * CELL) / 2));
        const under = rects.find(r => rectDistance(sx, sy, r) <= 1);
        if (under) {
          ({ x: sx, y: sy } = offEdge(sx, sy, under, 1.01));
          if (Math.abs(sx - p.x) > CELL / 2 || Math.abs(sy - p.y) > CELL / 2) continue;
          if (sx < x0 || sx > x1 || sy < y0 || sy > y1) continue;
          if (rects.some(r => rectDistance(sx, sy, r) <= 1)) continue;
        }
        if (pickupCell(grid, ex, { x: sx, y: sy, roomId: ROOMS[room[i]].id }) < 0) {
          mask[i] = 1;
          break;
        }
      }
    }
  }
  return mask;
}
