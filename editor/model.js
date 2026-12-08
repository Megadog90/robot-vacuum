// Map editor logic (no DOM). Grown-up tool only — not part of the game or its offline cache.

export const MIN_ROOM = 30;
export const MIN_HALF = 12;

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
