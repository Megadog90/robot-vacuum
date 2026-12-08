import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ROOMS, DOORS, DOCK, MAP_BOUNDS, ROBOT_R, DOOR_HALF, roomAt, getRoom, doorBetween } from '../js/map.js';

test('roomAt finds the room under a point', () => {
  assert.equal(roomAt(500, 570).id, 'guest');
  assert.equal(roomAt(500, 700).id, 'conrad');
  assert.equal(roomAt(300, 762).id, 'dining');
  assert.equal(roomAt(20, 20), null);
});

test('no two rooms overlap', () => {
  for (let i = 0; i < ROOMS.length; i++) {
    for (let j = i + 1; j < ROOMS.length; j++) {
      const a = ROOMS[i].rect, b = ROOMS[j].rect;
      const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
      const oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
      assert.ok(ox <= 0 || oy <= 0, `${ROOMS[i].id} overlaps ${ROOMS[j].id}`);
    }
  }
});

test('every room lies inside the map bounds', () => {
  for (const r of ROOMS) {
    assert.ok(r.rect.x >= MAP_BOUNDS.x && r.rect.y >= MAP_BOUNDS.y, r.id);
    assert.ok(r.rect.x + r.rect.w <= MAP_BOUNDS.x + MAP_BOUNDS.w, r.id);
    assert.ok(r.rect.y + r.rect.h <= MAP_BOUNDS.y + MAP_BOUNDS.h, r.id);
  }
});

test('every door sits on the shared wall of its two rooms with room to pass', () => {
  for (const d of DOORS) {
    const A = getRoom(d.a).rect, B = getRoom(d.b).rect;
    const label = `${d.a}-${d.b}`;
    if (d.wall === 'v') {
      const [L, R] = A.x < B.x ? [A, B] : [B, A];
      assert.equal(L.x + L.w, d.x, label);
      assert.equal(R.x, d.x, label);
      for (const r of [A, B]) assert.ok(d.y - DOOR_HALF >= r.y && d.y + DOOR_HALF <= r.y + r.h, label);
    } else {
      const [T, Bt] = A.y < B.y ? [A, B] : [B, A];
      assert.equal(T.y + T.h, d.y, label);
      assert.equal(Bt.y, d.y, label);
      for (const r of [A, B]) assert.ok(d.x - DOOR_HALF >= r.x && d.x + DOOR_HALF <= r.x + r.w, label);
    }
  }
});

test('every room is reachable from dining', () => {
  const seen = new Set(['dining']);
  const todo = ['dining'];
  while (todo.length) {
    const cur = todo.pop();
    for (const d of DOORS) {
      const next = d.a === cur ? d.b : d.b === cur ? d.a : null;
      if (next && !seen.has(next)) { seen.add(next); todo.push(next); }
    }
  }
  assert.equal(seen.size, ROOMS.length);
});

test('dock is in dining, clear of every wall', () => {
  assert.equal(DOCK.roomId, 'dining');
  const r = getRoom('dining').rect;
  assert.ok(DOCK.x - ROBOT_R >= r.x && DOCK.x + ROBOT_R <= r.x + r.w);
  assert.ok(DOCK.y - ROBOT_R >= r.y && DOCK.y + ROBOT_R <= r.y + r.h);
});

test('doorBetween works in either order', () => {
  const d = doorBetween('hallway', 'conrad');
  assert.ok(d);
  assert.equal(doorBetween('conrad', 'hallway'), d);
  assert.equal(doorBetween('conrad', 'kitchen'), null);
});
