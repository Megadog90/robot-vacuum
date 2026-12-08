import { DOORS, ROOMS, ROBOT_R, MAP_BOUNDS, getRoom, doorBetween } from './map.js';
import { CELL, reachable, cellCenter, connect } from './grid.js';

export const LANE = 15;
const DOOR_STEP = 12;

// Positions from a to b, LANE apart, always ending exactly at b.
function lanePositions(a, b) {
  const out = [];
  for (let v = a; v < b - 1e-9; v += LANE) out.push(v);
  out.push(b);
  return out;
}

// Back-and-forth coverage of a room, kept ROBOT_R away from the walls.
export function zigzag(room, from = null) {
  const { x, y, w, h } = room.rect;
  const x0 = x + ROBOT_R, x1 = x + w - ROBOT_R;
  const y0 = y + ROBOT_R, y1 = y + h - ROBOT_R;

  // Start at the inset corner nearest `from`.
  const startRight = from ? Math.abs(from.x - x1) < Math.abs(from.x - x0) : false;
  const startBottom = from ? Math.abs(from.y - y1) < Math.abs(from.y - y0) : false;

  const pts = [];
  if (w >= h) {
    // Lanes run left-right, stepping down (or up).
    let lanes = lanePositions(y0, y1);
    if (startBottom) lanes = lanes.map(v => y0 + y1 - v);
    let goRight = !startRight;
    for (const ly of lanes) {
      pts.push({ x: goRight ? x0 : x1, y: ly }, { x: goRight ? x1 : x0, y: ly });
      goRight = !goRight;
    }
  } else {
    // Lanes run top-bottom, stepping right (or left).
    let lanes = lanePositions(x0, x1);
    if (startRight) lanes = lanes.map(v => x0 + x1 - v);
    let goDown = !startBottom;
    for (const lx of lanes) {
      pts.push({ x: lx, y: goDown ? y0 : y1 }, { x: lx, y: goDown ? y1 : y0 });
      goDown = !goDown;
    }
  }
  return pts;
}

// One lap round the room along the walls, starting and ending at the inset corner
// nearest `from`, like a real robot vacuum's edge pass.
export function edgeLoop(room, from = null) {
  const { x, y, w, h } = room.rect;
  const x0 = x + ROBOT_R, x1 = x + w - ROBOT_R;
  const y0 = y + ROBOT_R, y1 = y + h - ROBOT_R;
  const corners = [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
  let start = 0;
  if (from) {
    let best = Infinity;
    corners.forEach((c, i) => {
      const d = Math.hypot(c.x - from.x, c.y - from.y);
      if (d < best) { best = d; start = i; }
    });
  }
  const loop = [0, 1, 2, 3, 4].map(i => ({ ...corners[(start + i) % 4] }));
  return loop;
}

// Shortest sequence of rooms from one room to another, through doors.
export function roomRoute(fromId, toId) {
  const prev = new Map([[fromId, null]]);
  const queue = [fromId];
  while (queue.length) {
    const cur = queue.shift();
    if (cur === toId) break;
    for (const d of DOORS) {
      const next = d.a === cur ? d.b : d.b === cur ? d.a : null;
      if (next && !prev.has(next)) {
        prev.set(next, cur);
        queue.push(next);
      }
    }
  }
  const route = [];
  for (let r = toId; r !== null; r = prev.get(r)) route.unshift(r);
  return route;
}

// Waypoints from a point in one room to the inside of another, straight through each door.
export function travelPath(from, fromId, toId) {
  if (fromId === toId) return [];
  const route = roomRoute(fromId, toId);
  const pts = [];
  for (let i = 0; i < route.length - 1; i++) {
    const cur = route[i], next = route[i + 1];
    const d = doorBetween(cur, next);
    const nr = getRoom(next).rect;
    if (d.wall === 'v') {
      const s = nr.x + nr.w / 2 > d.x ? 1 : -1;
      pts.push({ x: d.x - s * DOOR_STEP, y: d.y, roomId: cur });
      pts.push({ x: d.x, y: d.y, roomId: next });
      pts.push({ x: d.x + s * DOOR_STEP, y: d.y, roomId: next });
    } else {
      const s = nr.y + nr.h / 2 > d.y ? 1 : -1;
      pts.push({ x: d.x, y: d.y - s * DOOR_STEP, roomId: cur });
      pts.push({ x: d.x, y: d.y, roomId: next });
      pts.push({ x: d.x, y: d.y + s * DOOR_STEP, roomId: next });
    }
  }
  return pts;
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
  for (let guard = 0; guard < comp.length * 4; guard++) {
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
