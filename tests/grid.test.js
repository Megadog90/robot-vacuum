import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ROOMS, DOCK, getRoom } from '../js/map.js';
import { sprinkle } from '../js/confetti.js';
import { isFree, createWorld, setFurniture, explore, reachable, pickupCell, cellCenter } from '../js/grid.js';
import { seededRand } from './helpers.js';

// A rect covering the conrad–hallway doorway (door at 435,700).
const DOOR_BLOCK = { x: 427, y: 692, w: 16, h: 16 };

function reachedRooms(grid, ex) {
  const seen = new Set();
  for (let i = 0; i < grid.open.length; i++) {
    if (reachable(ex, i) && grid.room[i] >= 0) seen.add(ROOMS[grid.room[i]].id);
  }
  return seen;
}

test("isFree is true at a room's inset corner and false closer to the wall", () => {
  const r = getRoom('conrad').rect;
  assert.equal(isFree(r.x + 9, r.y + 9), true);
  assert.equal(isFree(r.x + 8, r.y + 9), false);
});

test('isFree lets the centre through a door only inside its corridor', () => {
  assert.equal(isFree(435, 700), true);
  assert.equal(isFree(435, 700 + 15 - 9 + 1), false);
  assert.equal(isFree(435, 600), false);
});

test('furniture blocks the robot\'s centre within ROBOT_R of it', () => {
  const f = [{ x: 490, y: 690, w: 16, h: 16 }];
  assert.equal(isFree(490 - 8.5, 698, f), false);
  assert.equal(isFree(490 - 9, 698, f), true);
  assert.equal(isFree(498, 698, f), false);
});

test('with no furniture every room is reachable from the dock', () => {
  const { grid } = createWorld();
  const ex = explore(grid, DOCK.x, DOCK.y);
  assert.ok(ex.start >= 0);
  assert.deepEqual(reachedRooms(grid, ex), new Set(ROOMS.map(r => r.id)));
});

test('with no furniture every sprinkled piece has a pickup cell', () => {
  const { grid } = createWorld();
  const ex = explore(grid, DOCK.x, DOCK.y);
  const rand = seededRand(7);
  const pieces = [];
  for (let i = 0; i < 400; i++) {
    const r = ROOMS[Math.floor(rand() * ROOMS.length)].rect;
    sprinkle(pieces, r.x + rand() * r.w, r.y + rand() * r.h, rand);
  }
  for (const room of ROOMS) {
    const { x, y, w, h } = room.rect;
    for (const [cx, cy] of [[x + 1, y + 1], [x + w - 1, y + 1], [x + 1, y + h - 1], [x + w - 1, y + h - 1]]) {
      for (let k = 0; k < 10; k++) sprinkle(pieces, cx, cy, rand);
    }
  }
  assert.ok(pieces.length > 1000);
  for (const p of pieces) {
    const c = pickupCell(grid, ex, p);
    assert.ok(c >= 0, `no pickup cell for ${p.roomId} piece at (${p.x.toFixed(1)},${p.y.toFixed(1)})`);
    const cc = cellCenter(grid, c);
    assert.ok(Math.hypot(cc.x - p.x, cc.y - p.y) <= 11.5);
    assert.equal(ROOMS[grid.room[c]].id, p.roomId);
  }
});

test('a chair in a doorway cuts the room off', () => {
  const { grid } = createWorld([DOOR_BLOCK]);
  const rooms = reachedRooms(grid, explore(grid, DOCK.x, DOCK.y));
  assert.equal(rooms.has('conrad'), false);
  assert.equal(rooms.has('guest'), true);
});

test('setFurniture bumps the version and rebuilds the grid', () => {
  const world = createWorld();
  const before = world.grid;
  assert.equal(world.version, 0);
  setFurniture(world, [DOOR_BLOCK]);
  assert.equal(world.version, 1);
  assert.notEqual(world.grid, before);
  assert.deepEqual(world.furniture, [DOOR_BLOCK]);
  assert.equal(reachedRooms(world.grid, explore(world.grid, DOCK.x, DOCK.y)).has('conrad'), false);
});
