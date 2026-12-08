import { DOORS, ROBOT_R, getRoom, doorBetween } from './map.js';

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
