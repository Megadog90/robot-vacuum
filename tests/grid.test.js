import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ROOMS, DOCK, getRoom } from '../js/map.js';
import { sprinkle } from '../js/confetti.js';
import { isFree, createWorld, setFurniture, explore, reachable, pickupCell, cellCenter, cellOf, lineOfSight, connect, routeTo, shadeMask } from '../js/grid.js';
import { seededRand, pathIsLegal } from './helpers.js';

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

// The reachable cell in a room with the shortest drive.
function nearestIn(grid, ex, roomId) {
  const k = ROOMS.findIndex(r => r.id === roomId);
  let best = -1;
  for (let i = 0; i < grid.open.length; i++) {
    if (grid.room[i] === k && reachable(ex, i) && (best < 0 || ex.dist[i] < ex.dist[best])) best = i;
  }
  return best;
}

test('routeTo from the dock to every room never crosses a wall', () => {
  const { grid } = createWorld();
  const ex = explore(grid, DOCK.x, DOCK.y);
  for (const room of ROOMS) {
    const route = routeTo(grid, ex, DOCK, nearestIn(grid, ex, room.id));
    const err = pathIsLegal([DOCK, ...route]);
    assert.equal(err, null, `dock -> ${room.id}: ${err}`);
    if (route.length) assert.equal(route.at(-1).roomId, room.id);
    for (const p of route) assert.equal(typeof p.roomId, 'string');
  }
});

test('routes go round furniture', () => {
  const sofa = { x: 200, y: 820, w: 52, h: 22 };
  const { grid } = createWorld([sofa]);
  const ex = explore(grid, DOCK.x, DOCK.y);
  const route = routeTo(grid, ex, DOCK, nearestIn(grid, ex, 'kitchen'));
  assert.ok(route && route.length > 0);
  assert.equal(pathIsLegal([DOCK, ...route], [sofa]), null);
});

test('lineOfSight is false through a wall and true across open floor', () => {
  const { grid } = createWorld();
  assert.equal(lineOfSight(grid, { x: 460, y: 620 }, { x: 460, y: 660 }), false); // guest/conrad wall
  assert.equal(lineOfSight(grid, { x: 460, y: 660 }, { x: 560, y: 750 }), true);
});

test('connect leaves visible pairs alone and detours round a blocked pair', () => {
  const table = { x: 486, y: 692, w: 40, h: 26 };
  const { grid } = createWorld([table]);
  const a = { x: 460, y: 705 }, b = { x: 550, y: 705 }, c = { x: 550, y: 750 };
  const out = connect(grid, [a, b, c]);
  assert.deepEqual(out[0], a);
  assert.deepEqual(out.at(-1), c);
  assert.ok(out.length > 3);
  assert.equal(pathIsLegal(out, [table]), null);
  const plain = connect(createWorld().grid, [a, b, c]);
  assert.deepEqual(plain, [a, b, c]);
});

test('explore from inside a doorway finds a start cell', () => {
  const { grid } = createWorld();
  assert.ok(explore(grid, 435, 700).start >= 0);
});

test('a robot boxed in by furniture reaches nothing', () => {
  const box = [
    { x: 280, y: 810, w: 8, h: 40 }, { x: 312, y: 810, w: 8, h: 40 },
    { x: 280, y: 810, w: 40, h: 8 }, { x: 280, y: 842, w: 40, h: 8 },
  ];
  const { grid } = createWorld(box);
  const ex = explore(grid, 300, 830);
  assert.ok(ex.start >= 0);
  for (let i = 0; i < grid.open.length; i++) {
    if (!reachable(ex, i)) continue;
    const p = cellCenter(grid, i);
    assert.ok(Math.hypot(p.x - 300, p.y - 830) <= 6, `reached (${p.x},${p.y})`);
  }
});

test('shadeMask is empty with no furniture', () => {
  const { grid } = createWorld();
  const mask = shadeMask(grid, explore(grid, DOCK.x, DOCK.y));
  assert.equal(mask.reduce((a, b) => a + b, 0), 0);
});

test('shadeMask covers a sealed room and nothing else', () => {
  const { grid } = createWorld([DOOR_BLOCK]);
  const mask = shadeMask(grid, explore(grid, DOCK.x, DOCK.y));
  const k = ROOMS.findIndex(r => r.id === 'conrad');
  const r = getRoom('conrad').rect;
  let inside = 0, shaded = 0;
  for (let i = 0; i < mask.length; i++) {
    if (mask[i]) assert.equal(grid.room[i], k, `shaded a ${ROOMS[grid.room[i]]?.id} cell`);
    const p = cellCenter(grid, i);
    if (grid.room[i] === k && p.x >= r.x + 4 && p.x <= r.x + r.w - 4 && p.y >= r.y + 4 && p.y <= r.y + r.h - 4) {
      inside++;
      if (mask[i]) shaded++;
    }
  }
  assert.ok(shaded >= 0.9 * inside, `${shaded}/${inside}`);
});

test('building the world, exploring and shading takes under 150 ms', () => {
  const pieces = [
    { x: 300, y: 380, w: 52, h: 22 }, { x: 470, y: 540, w: 40, h: 26 }, DOOR_BLOCK,
    { x: 200, y: 800, w: 26, h: 18 }, { x: 120, y: 980, w: 16, h: 16 }, { x: 500, y: 850, w: 52, h: 22 },
  ];
  const t0 = performance.now();
  const { grid } = createWorld(pieces);
  shadeMask(grid, explore(grid, DOCK.x, DOCK.y));
  const ms = performance.now() - t0;
  assert.ok(ms < 150, `took ${ms.toFixed(0)} ms`);
});
