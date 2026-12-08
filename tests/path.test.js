import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ROOMS, DOCK, ROBOT_R, getRoom } from '../js/map.js';
import { LANE, zigzag, edgeLoop, roomRoute, travelPath } from '../js/path.js';
import { pathIsLegal } from './helpers.js';

function distToSegment(px, py, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const l2 = dx * dx + dy * dy;
  const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - a.x) * dx + (py - a.y) * dy) / l2));
  return Math.hypot(px - (a.x + t * dx), py - (a.y + t * dy));
}

// Confetti is kept at least 2 units inside a room, so that is the area that must be covered.
function assertCovers(room, pts) {
  const { x, y, w, h } = room.rect;
  for (let sx = x + 2; sx <= x + w - 2; sx += 2) {
    for (let sy = y + 2; sy <= y + h - 2; sy += 2) {
      let best = Infinity;
      for (let i = 1; i < pts.length && best > ROBOT_R + 3; i++) {
        best = Math.min(best, distToSegment(sx, sy, pts[i - 1], pts[i]));
      }
      assert.ok(best <= ROBOT_R + 3, `${room.id}: (${sx},${sy}) is ${best.toFixed(1)} from the path`);
    }
  }
}

function assertInsideInset(room, pts) {
  const { x, y, w, h } = room.rect;
  for (const p of pts) {
    assert.ok(p.x >= x + ROBOT_R - 1e-9 && p.x <= x + w - ROBOT_R + 1e-9, `${room.id} x ${p.x}`);
    assert.ok(p.y >= y + ROBOT_R - 1e-9 && p.y <= y + h - ROBOT_R + 1e-9, `${room.id} y ${p.y}`);
  }
}

test('zigzag stays inside the room, away from the walls', () => {
  const room = getRoom('conrad');
  assertInsideInset(room, zigzag(room));
});

test('zigzag lanes are no more than LANE apart', () => {
  const pts = zigzag(getRoom('conrad'));
  // Each lane is two consecutive points sharing the cross coordinate.
  const lanes = [];
  for (let i = 0; i < pts.length; i += 2) lanes.push(pts[i].y);
  for (let i = 1; i < lanes.length; i++) assert.ok(Math.abs(lanes[i] - lanes[i - 1]) <= LANE + 1e-9);
});

for (const id of ['conrad', 'hallway', 'kitchen']) {
  test(`zigzag covers the whole floor of ${id}`, () => {
    const room = getRoom(id);
    assertCovers(room, zigzag(room));
  });
}

test('zigzag covers every room', () => {
  for (const room of ROOMS) assertCovers(room, zigzag(room));
});

test('zigzag starts at the corner nearest where the robot is', () => {
  const room = getRoom('conrad');
  const { x, y, w, h } = room.rect;
  const pts = zigzag(room, { x: x + w, y: y + h });
  assert.deepEqual(pts[0], { x: x + w - ROBOT_R, y: y + h - ROBOT_R });
  assertCovers(room, pts);
  assertInsideInset(room, pts);
});

test('roomRoute finds the shortest way through the house', () => {
  assert.deepEqual(roomRoute('living', 'conrad'), ['living', 'kitchen', 'dining', 'hallway', 'conrad']);
  assert.deepEqual(roomRoute('dining', 'dining'), ['dining']);
});

test('travelPath from the dock to every room never crosses a wall', () => {
  for (const room of ROOMS) {
    const pts = travelPath(DOCK, 'dining', room.id);
    const err = pathIsLegal([DOCK, ...pts]);
    assert.equal(err, null, `dock -> ${room.id}: ${err}`);
    assert.equal(pts.length ? pts.at(-1).roomId : 'dining', room.id);
  }
});

test('travelPath between rooms never crosses a wall', () => {
  for (const a of ROOMS) {
    for (const b of ROOMS) {
      const start = { x: a.rect.x + a.rect.w / 2, y: a.rect.y + a.rect.h / 2 };
      const err = pathIsLegal([start, ...travelPath(start, a.id, b.id)]);
      assert.equal(err, null, `${a.id} -> ${b.id}: ${err}`);
    }
  }
});

test('travelPath within the same room is empty', () => {
  assert.deepEqual(travelPath({ x: 300, y: 800 }, 'dining', 'dining'), []);
});

test('edgeLoop goes round all four corners, starting and ending at the one nearest the robot', () => {
  const room = getRoom('conrad');
  const { x, y, w, h } = room.rect;
  const x0 = x + ROBOT_R, x1 = x + w - ROBOT_R, y0 = y + ROBOT_R, y1 = y + h - ROBOT_R;
  const pts = edgeLoop(room, { x: x + w, y: y + h });
  assert.equal(pts.length, 5);
  assert.deepEqual(pts[0], { x: x1, y: y1 });
  assert.deepEqual(pts[4], pts[0]);
  const corners = new Set(pts.slice(0, 4).map(p => `${p.x},${p.y}`));
  assert.deepEqual(corners, new Set([`${x0},${y0}`, `${x1},${y0}`, `${x0},${y1}`, `${x1},${y1}`]));
  // Each step runs along a wall: only one coordinate changes.
  for (let i = 1; i < pts.length; i++) assert.ok(pts[i].x === pts[i - 1].x || pts[i].y === pts[i - 1].y);
});
