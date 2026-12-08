// Map editor logic (no DOM). Grown-up tool only — not part of the game or its offline cache.

import { ROBOT_R, DOOR_HALF, MAP_BOUNDS } from '../js/map.js';

export const MIN_ROOM = 30;
export const MIN_HALF = DOOR_HALF; // the game's map tests require every doorway at least this wide

const SAME = 0.5;

export function cloneMap(rooms, doors, dock) {
  return {
    rooms: rooms.map(r => ({ ...r, rect: { ...r.rect } })),
    doors: doors.map(d => ({ ...d })),
    dock: { ...dock },
  };
}

export function edgeOf(room, side) {
  const { x, y, w, h } = room.rect;
  switch (side) {
    case 'left': return { axis: 'v', at: x, from: y, to: y + h };
    case 'right': return { axis: 'v', at: x + w, from: y, to: y + h };
    case 'top': return { axis: 'h', at: y, from: x, to: x + w };
    case 'bottom': return { axis: 'h', at: y + h, from: x, to: x + w };
  }
  throw new Error(`bad side ${side}`);
}

const SIDES = ['left', 'right', 'top', 'bottom'];
const overlap = (a, b) => Math.min(a.to, b.to) - Math.max(a.from, b.from);

export function linkedEdges(rooms, roomId, side) {
  const start = edgeOf(rooms.find(r => r.id === roomId), side);
  const group = [{ roomId, side, e: start }];
  const has = (id, s) => group.some(g => g.roomId === id && g.side === s);
  let grew = true;
  while (grew) {
    grew = false;
    for (const r of rooms) {
      for (const s of SIDES) {
        if (has(r.id, s)) continue;
        const e = edgeOf(r, s);
        if (e.axis !== start.axis || Math.abs(e.at - start.at) >= SAME) continue;
        if (group.some(g => overlap(g.e, e) > 0)) {
          group.push({ roomId: r.id, side: s, e });
          grew = true;
        }
      }
    }
  }
  return group.map(({ roomId, side }) => ({ roomId, side }));
}

export function moveEdge(map, roomId, side, newAt, { single = false } = {}) {
  const group = single ? [{ roomId, side }] : linkedEdges(map.rooms, roomId, side);
  const old = edgeOf(map.rooms.find(r => r.id === roomId), side);
  let lo = -Infinity, hi = Infinity;
  for (const g of group) {
    const { x, y, w, h } = map.rooms.find(r => r.id === g.roomId).rect;
    if (g.side === 'left') hi = Math.min(hi, x + w - MIN_ROOM);
    if (g.side === 'top') hi = Math.min(hi, y + h - MIN_ROOM);
    if (g.side === 'right') lo = Math.max(lo, x + MIN_ROOM);
    if (g.side === 'bottom') lo = Math.max(lo, y + MIN_ROOM);
  }
  const at = Math.min(hi, Math.max(lo, Math.round(newAt)));
  const ids = new Set(group.map(g => g.roomId));
  for (const g of group) {
    const r = map.rooms.find(rr => rr.id === g.roomId).rect;
    if (g.side === 'left') { r.w += r.x - at; r.x = at; }
    if (g.side === 'top') { r.h += r.y - at; r.y = at; }
    if (g.side === 'right') r.w = at - r.x;
    if (g.side === 'bottom') r.h = at - r.y;
  }
  const key = old.axis === 'v' ? 'x' : 'y';
  for (const d of map.doors) {
    if (d.wall !== old.axis || Math.abs(d[key] - old.at) >= SAME) continue;
    if (ids.has(d.a) || ids.has(d.b)) d[key] = at;
  }
}

const alongKey = d => (d.wall === 'v' ? 'y' : 'x');
const acrossKey = d => (d.wall === 'v' ? 'x' : 'y');
const roomById = (map, id) => map.rooms.find(r => r.id === id);
const sidesOf = axis => (axis === 'v' ? ['left', 'right'] : ['top', 'bottom']);

// The stretch of wall rooms a and b share on the door's axis, nearest the door: {at, from, to} or null.
export function sharedSpan(rooms, door) {
  const a = rooms.find(r => r.id === door.a), b = rooms.find(r => r.id === door.b);
  if (!a || !b) return null;
  let best = null;
  for (const sa of sidesOf(door.wall)) for (const sb of sidesOf(door.wall)) {
    const ea = edgeOf(a, sa), eb = edgeOf(b, sb);
    if (Math.abs(ea.at - eb.at) >= SAME || overlap(ea, eb) <= 0) continue;
    const span = { at: ea.at, from: Math.max(ea.from, eb.from), to: Math.min(ea.to, eb.to) };
    if (!best || Math.abs(span.at - door[acrossKey(door)]) < Math.abs(best.at - door[acrossKey(door)])) best = span;
  }
  return best;
}

const half5 = v => Math.round(v * 2) / 2;

export function moveDoor(map, index, along) {
  const d = map.doors[index];
  const s = sharedSpan(map.rooms, d);
  if (!s) return;
  const lo = s.from + d.half, hi = s.to - d.half;
  d[alongKey(d)] = half5(Math.min(hi, Math.max(lo, along)));
}

export function resizeDoor(map, index, end, along) {
  const d = map.doors[index];
  const s = sharedSpan(map.rooms, d);
  if (!s) return;
  const k = alongKey(d);
  const fixed = d[k] - end * d.half;
  let moved = Math.round(along);
  if (end > 0) moved = Math.min(s.to, Math.max(fixed + 2 * MIN_HALF, moved));
  else moved = Math.max(s.from, Math.min(fixed - 2 * MIN_HALF, moved));
  if (Math.abs(moved - fixed) < 2 * MIN_HALF) return; // the wall is too short here: slide the door first
  d.half = Math.abs(moved - fixed) / 2;
  d[k] = (moved + fixed) / 2;
}

export function moveDock(map, x, y) {
  map.dock.x = Math.round(x);
  map.dock.y = Math.round(y);
}

export function problems(map) {
  const out = [];
  const rs = map.rooms;
  for (let i = 0; i < rs.length; i++) for (let j = i + 1; j < rs.length; j++) {
    const a = rs[i].rect, b = rs[j].rect;
    const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
    const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
    if (w > 0 && h > 0) out.push(`${rs[i].name} and ${rs[j].name} overlap`);
  }
  for (const d of map.doors) {
    const s = sharedSpan(rs, d);
    const c = d[alongKey(d)];
    const ok = s && Math.abs(d[acrossKey(d)] - s.at) < SAME && c - d.half >= s.from - 1e-9 && c + d.half <= s.to + 1e-9;
    const label = `Doorway ${roomById(map, d.a)?.name ?? d.a}–${roomById(map, d.b)?.name ?? d.b}`;
    if (!ok) out.push(`${label} is not on a wall they share`);
    if (d.half < MIN_HALF) out.push(`${label} is too narrow for the robot`);
  }
  const dining = roomById(map, map.dock.roomId);
  if (dining) {
    const { x, y, w, h } = dining.rect, R = ROBOT_R;
    const { x: px, y: py } = map.dock;
    if (!(px >= x + R && px <= x + w - R && py >= y + R && py <= y + h - R)) out.push(`The charger is not inside ${dining.name}`);
  }
  const B = MAP_BOUNDS;
  for (const r of rs) {
    const { x, y, w, h } = r.rect;
    if (x < B.x || y < B.y || x + w > B.x + B.w || y + h > B.y + B.h) out.push(`${r.name} goes outside the map area`);
  }
  return out;
}

const COLOR_NAMES = { '#f2a9a9': 'PINK', '#9ccfee': 'BLUE', '#f7d68a': 'YELLOW', '#9edcbf': 'GREEN' };
const q = s => JSON.stringify(String(s)).replace(/^"|"$/g, "'").replace(/\\"/g, '"');

export function exportText(map) {
  const rooms = map.rooms.map(r => {
    const { x, y, w, h } = r.rect;
    const color = COLOR_NAMES[r.color] ?? q(r.color);
    return `  room(${q(r.id)}, ${q(r.name)}, ${color}, ${q(r.icon)}, ${x}, ${y}, ${w}, ${h}),\n`;
  }).join('');
  const doors = map.doors.map(d => {
    const tail = d.half === DOOR_HALF ? '' : `, ${d.half}`;
    return `  door(${q(d.a)}, ${q(d.b)}, ${d.x}, ${d.y}, ${q(d.wall)}${tail}),\n`;
  }).join('');
  const k = map.dock;
  return `export const ROOMS = [\n${rooms}];\n\nexport const DOORS = [\n${doors}];\n\n` +
    `export const DOCK = { x: ${k.x}, y: ${k.y}, roomId: ${q(k.roomId)} };\n`;
}
