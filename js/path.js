import { ROOMS, ROBOT_R, MAP_BOUNDS, getRoom } from './map.js';
import { CELL, reachable, cellCenter, connect } from './grid.js';

export const LANE = 15;

// Positions from a to b, LANE apart, always ending exactly at b.
function lanePositions(a, b) {
  const out = [];
  for (let v = a; v < b - 1e-9; v += LANE) out.push(v);
  out.push(b);
  return out;
}

// ---- Planning on the grid (goes round furniture) ----

// Cells the robot can clean in a room: reachable, in the room, and inside its inset
// (doorway cells belong to travelling, not cleaning).
function roomRegion(grid, ex, roomId) {
  const k = ROOMS.findIndex(r => r.id === roomId);
  const { x, y, w, h } = ROOMS[k].rect;
  const x0 = x + ROBOT_R - 1e-9, x1 = x + w - ROBOT_R + 1e-9, y0 = y + ROBOT_R - 1e-9, y1 = y + h - ROBOT_R + 1e-9;
  const inRegion = new Uint8Array(grid.open.length);
  let any = false;
  for (let i = 0; i < inRegion.length; i++) {
    if (grid.room[i] !== k || !reachable(ex, i)) continue;
    const p = cellCenter(grid, i);
    if (p.x < x0 || p.x > x1 || p.y < y0 || p.y > y1) continue;
    inRegion[i] = 1;
    any = true;
  }
  return any ? inRegion : null;
}

// Moore-neighbour directions, clockwise from west.
const DIRS = [[-1, 0], [-1, -1], [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1]];

// The connected part of the region nearest `from`, as a 0/1 array.
function component(grid, inRegion, from) {
  let seed = -1, best = Infinity;
  for (let i = 0; i < inRegion.length; i++) {
    if (!inRegion[i]) continue;
    const p = cellCenter(grid, i);
    const d = Math.hypot(p.x - from.x, p.y - from.y);
    if (d < best) { best = d; seed = i; }
  }
  const comp = new Uint8Array(inRegion.length);
  const stack = [seed];
  comp[seed] = 1;
  while (stack.length) {
    const i = stack.pop();
    const c = i % grid.cols, r = (i - c) / grid.cols;
    for (const [dc, dr] of DIRS) {
      const nc = c + dc, nr = r + dr;
      if (nc < 0 || nr < 0 || nc >= grid.cols || nr >= grid.rows) continue;
      const j = nr * grid.cols + nc;
      if (inRegion[j] && !comp[j]) { comp[j] = 1; stack.push(j); }
    }
  }
  return comp;
}

// Outer boundary of a blob of cells, in order (Moore-neighbour tracing, Jacob's stop).
function trace(grid, comp) {
  const { cols, rows } = grid;
  const has = (c, r) => c >= 0 && r >= 0 && c < cols && r < rows && comp[r * cols + c] === 1;
  let s = comp.indexOf(1);
  const sc = s % cols, sr = (s - sc) / cols;
  const out = [[sc, sr]];
  let pc = sc, pr = sr, bc = sc - 1, br = sr;
  const startB = [bc, br];
  const seen = new Set(); // Jacob's rule can miss on very thin blobs: also stop on any repeat
  const size = comp.reduce((a, b) => a + b, 0);
  for (let guard = 0; guard < size * 8 + 8; guard++) {
    const d = DIRS.findIndex(([dc, dr]) => dc === bc - pc && dr === br - pr);
    let found = null;
    for (let k = 1; k <= 8; k++) {
      const i = (d + k) % 8;
      const qc = pc + DIRS[i][0], qr = pr + DIRS[i][1];
      if (has(qc, qr)) {
        const prev = DIRS[(i + 7) % 8];
        found = [qc, qr, pc + prev[0], pr + prev[1]];
        break;
      }
    }
    if (!found) break; // a single cell
    [pc, pr, bc, br] = found;
    if (pc === sc && pr === sr && bc === startB[0] && br === startB[1]) break;
    const state = `${pc},${pr},${bc},${br}`;
    if (seen.has(state)) break;
    seen.add(state);
    out.push([pc, pr]);
  }
  return out.map(([c, r]) => r * cols + c);
}

// One lap round the edge of the floor the robot can reach in this room: along the walls
// and round furniture pushed against them. Starts and ends at the point nearest `from`.
export function edgeLap(grid, ex, roomId, from) {
  const inRegion = roomRegion(grid, ex, roomId);
  if (!inRegion) return [];
  const cells = trace(grid, component(grid, inRegion, from));
  let start = 0, best = Infinity;
  cells.forEach((i, k) => {
    const p = cellCenter(grid, i);
    const d = Math.hypot(p.x - from.x, p.y - from.y);
    if (d < best) { best = d; start = k; }
  });
  const ring = [...cells.slice(start), ...cells.slice(0, start), cells[start]];
  // Keep only the corners: drop points in the middle of a straight run.
  const pts = ring.map(i => cellCenter(grid, i));
  const kept = pts.filter((p, k) => {
    if (k === 0 || k === pts.length - 1) return true;
    const a = pts[k - 1], b = pts[k + 1];
    return Math.sign(p.x - a.x) !== Math.sign(b.x - p.x) || Math.sign(p.y - a.y) !== Math.sign(b.y - p.y);
  });
  return connect(grid, kept);
}

// Back-and-forth lanes over the reachable floor of the room not yet cleaned, LANE apart
// along its longer side, split where furniture cuts a lane. Starts at the corner nearest `from`.
export function coverLanes(grid, ex, roomId, from, cleaned = null) {
  const inRegion = roomRegion(grid, ex, roomId);
  if (!inRegion) return [];
  const { x, y, w, h } = getRoom(roomId).rect;
  const x0 = x + ROBOT_R, x1 = x + w - ROBOT_R, y0 = y + ROBOT_R, y1 = y + h - ROBOT_R;
  const across = w >= h; // lanes run left-right
  const [a0, a1, b0, b1] = across ? [y0, y1, x0, x1] : [x0, x1, y0, y1];
  const origin = across ? MAP_BOUNDS.y : MAP_BOUNDS.x;
  const fromA = across ? from.y : from.x, fromB = across ? from.x : from.y;
  // Grid line (row or column) nearest each lane, kept inside the inset.
  const first = Math.ceil((a0 - origin) / CELL - 0.5 - 1e-9), last = Math.floor((a1 - origin) / CELL - 0.5 + 1e-9);
  let lines = [];
  for (const v of lanePositions(a0, a1)) {
    const k = Math.min(last, Math.max(first, Math.round((v - origin) / CELL - 0.5)));
    if (lines.at(-1) !== k) lines.push(k);
  }
  if (Math.abs(fromA - a1) < Math.abs(fromA - a0)) lines.reverse();
  const bFirst = Math.ceil((b0 - (across ? MAP_BOUNDS.x : MAP_BOUNDS.y)) / CELL - 0.5 - 1e-9);
  const bLast = Math.floor((b1 - (across ? MAP_BOUNDS.x : MAP_BOUNDS.y)) / CELL - 0.5 + 1e-9);
  const idx = (line, k) => (across ? line * grid.cols + k : k * grid.cols + line);
  let forward = Math.abs(fromB - b0) <= Math.abs(fromB - b1);
  const pts = [];
  for (const line of lines) {
    const runs = [];
    let run = null;
    for (let k = bFirst; k <= bLast + 1; k++) {
      const i = k <= bLast ? idx(line, k) : -1;
      if (i >= 0 && inRegion[i]) {
        if (!run) run = { s: k, e: k, fresh: false };
        run.e = k;
        if (!cleaned || !cleaned[i]) run.fresh = true;
      } else if (run) {
        if (run.fresh) runs.push(run);
        run = null;
      }
    }
    if (!forward) runs.reverse();
    for (const r of runs) {
      const [s, e] = forward ? [r.s, r.e] : [r.e, r.s];
      pts.push(cellCenter(grid, idx(line, s)), cellCenter(grid, idx(line, e)));
    }
    forward = !forward;
  }
  return connect(grid, pts);
}
