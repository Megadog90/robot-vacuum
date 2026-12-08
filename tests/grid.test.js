import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ROOMS, DOCK, getRoom, doorBetween } from '../js/map.js';
import { sprinkle, PICKUP_R } from '../js/confetti.js';
import { isFree, rectDistance, createWorld, setFurniture, setClosedDoors, explore, reachable, pickupCell, cellCenter, cellOf, lineOfSight, connect, routeTo, shadeMask } from '../js/grid.js';
import { seededRand, pathIsLegal } from './helpers.js';
import { createPiece, pieceRect, canPlace, slideOff } from '../js/furniture.js';

// A chair in the middle of the conrad–hallway doorway, which blocks it.
const CONRAD_DOOR = doorBetween('conrad', 'hallway');
const DOOR_BLOCK = createPiece('chair', CONRAD_DOOR.x, CONRAD_DOOR.y);

function reachedRooms(grid, ex) {
  const seen = new Set();
  for (let i = 0; i < grid.open.length; i++) {
    if (reachable(ex, i) && grid.room[i] >= 0) seen.add(ROOMS[grid.room[i]].id);
  }
  return seen;
}

test("isFree is true at a room's inset corner and false closer to the wall", () => {
  const r = getRoom('master').rect; // a corner with no doorway near it
  assert.equal(isFree(r.x + 9, r.y + 9), true);
  assert.equal(isFree(r.x + 8, r.y + 9), false);
});

test('isFree lets the centre through a door only inside its corridor', () => {
  const d = CONRAD_DOOR;
  assert.equal(isFree(d.x, d.y), true);
  assert.equal(isFree(d.x, d.y + d.half - 9 + 1), false);
  assert.equal(isFree(d.x, 560), false); // on the wall, away from every door
});

test('furniture blocks the robot\'s centre within ROBOT_R of it', () => {
  const f = [createPiece('chair', 498, 698)];
  const left = pieceRect(f[0]).x;
  assert.equal(isFree(left - 8.5, 698, f), false);
  assert.equal(isFree(left - 9, 698, f), true);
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
  const sofa = createPiece('sofa', 226, 831);
  const { grid } = createWorld([sofa]);
  const ex = explore(grid, DOCK.x, DOCK.y);
  const route = routeTo(grid, ex, DOCK, nearestIn(grid, ex, 'kitchen'));
  assert.ok(route && route.length > 0);
  assert.equal(pathIsLegal([DOCK, ...route], [pieceRect(sofa)]), null);
});

test('lineOfSight is false through a wall and true across open floor', () => {
  const { grid } = createWorld();
  assert.equal(lineOfSight(grid, { x: 460, y: 620 }, { x: 460, y: 660 }), false); // guest/conrad wall
  assert.equal(lineOfSight(grid, { x: 460, y: 660 }, { x: 560, y: 750 }), true);
});

test('connect leaves visible pairs alone and detours round a blocked pair', () => {
  const table = createPiece('table', 506, 705);
  const { grid } = createWorld([table]);
  const a = { x: 460, y: 705 }, b = { x: 550, y: 705 }, c = { x: 550, y: 750 };
  const out = connect(grid, [a, b, c]);
  assert.deepEqual(out[0], a);
  assert.deepEqual(out.at(-1), c);
  assert.ok(out.length > 3);
  assert.equal(pathIsLegal(out, [pieceRect(table)]), null);
  const plain = connect(createWorld().grid, [a, b, c]);
  assert.deepEqual(plain, [a, b, c]);
});

test('explore from inside a doorway finds a start cell', () => {
  const { grid } = createWorld();
  assert.ok(explore(grid, CONRAD_DOOR.x, CONRAD_DOOR.y).start >= 0);
});

test('a robot boxed in by furniture reaches nothing', () => {
  const box = [
    createPiece('sofa', 300, 808), createPiece('sofa', 300, 856),
    createPiece('chair', 276, 832), createPiece('chair', 324, 832),
  ];
  const { grid } = createWorld(box);
  const ex = explore(grid, 300, 832);
  assert.ok(ex.start >= 0);
  for (let i = 0; i < grid.open.length; i++) {
    if (!reachable(ex, i)) continue;
    const p = cellCenter(grid, i);
    assert.ok(Math.hypot(p.x - 300, p.y - 832) <= 6, `reached (${p.x},${p.y})`);
  }
});

test('shadeMask is empty with no furniture', () => {
  const { grid } = createWorld();
  const mask = shadeMask(grid, explore(grid, DOCK.x, DOCK.y));
  assert.equal(mask.reduce((a, b) => a + b, 0), 0);
});

test('shadeMask covers a sealed room, and outside it only slivers tucked right beside the blocker', () => {
  const { grid } = createWorld([DOOR_BLOCK]);
  const mask = shadeMask(grid, explore(grid, DOCK.x, DOCK.y));
  const k = ROOMS.findIndex(r => r.id === 'conrad');
  const r = getRoom('conrad').rect;
  let inside = 0, shaded = 0;
  for (let i = 0; i < mask.length; i++) {
    const p = cellCenter(grid, i);
    if (mask[i] && grid.room[i] !== k) {
      assert.ok(rectDistance(p.x, p.y, pieceRect(DOOR_BLOCK)) < PICKUP_R, `shaded a ${ROOMS[grid.room[i]]?.id} cell at (${p.x},${p.y})`);
    }
    if (grid.room[i] === k && p.x >= r.x + 4 && p.x <= r.x + r.w - 4 && p.y >= r.y + 4 && p.y <= r.y + r.h - 4) {
      inside++;
      if (mask[i]) shaded++;
    }
  }
  assert.ok(shaded >= 0.9 * inside, `${shaded}/${inside}`);
});

test('building the world, exploring and shading takes under 150 ms', () => {
  const pieces = [
    createPiece('sofa', 326, 391), createPiece('table', 490, 553), DOOR_BLOCK,
    createPiece('toybox', 213, 809), createPiece('plant', 128, 988), createPiece('sofa', 526, 861),
  ];
  const t0 = performance.now();
  const { grid } = createWorld(pieces);
  shadeMask(grid, explore(grid, DOCK.x, DOCK.y));
  const ms = performance.now() - t0;
  assert.ok(ms < 150, `took ${ms.toFixed(0)} ms`);
});

test('confetti squeezed between furniture and a wall is shaded', () => {
  const bottom = getRoom('playroom').rect.y + getRoom('playroom').rect.h;
  const plant = createPiece('plant', 470, bottom - 14); // 6 units from the playroom's bottom wall
  const pieces = [{ x: 470, y: bottom - 10, roomId: 'playroom' }];
  slideOff(pieces, [plant]);
  assert.ok(pieces[0].y > bottom - 6, 'slid into the gap behind the plant');
  const { grid } = createWorld([plant]);
  const ex = explore(grid, DOCK.x, DOCK.y);
  const mask = shadeMask(grid, ex);
  for (const p of pieces) {
    assert.equal(pickupCell(grid, ex, p), -1);
    assert.equal(mask[cellOf(grid, p.x, p.y)], 1, `(${p.x},${p.y}) unreachable but not shaded`);
  }
});

test('every piece of confetti the robot cannot reach lies on shaded floor', () => {
  const kinds = ['sofa', 'table', 'chair', 'toybox', 'plant'];
  let unreachable = 0;
  for (let seed = 1; seed <= 25; seed++) {
    const rand = seededRand(seed * 31);
    const furniture = [];
    for (let tries = 0; furniture.length < 8 && tries < 200; tries++) {
      const room = ROOMS[Math.floor(rand() * ROOMS.length)].rect;
      const p = createPiece(kinds[Math.floor(rand() * kinds.length)], room.x + rand() * room.w, room.y + rand() * room.h);
      if (rand() < 0.5) p.turned = true;
      if (canPlace(p, furniture, DOCK) === null) furniture.push(p);
    }
    const pieces = [];
    for (let i = 0; i < 150; i++) {
      const room = ROOMS[Math.floor(rand() * ROOMS.length)].rect;
      sprinkle(pieces, room.x + rand() * room.w, room.y + rand() * room.h, rand);
    }
    slideOff(pieces, furniture);
    const { grid } = createWorld(furniture);
    const ex = explore(grid, DOCK.x, DOCK.y);
    const mask = shadeMask(grid, ex);
    for (const p of pieces) {
      if (pickupCell(grid, ex, p) >= 0) continue;
      unreachable++;
      assert.equal(mask[cellOf(grid, p.x, p.y)], 1, `seed ${seed}: ${p.roomId} (${p.x.toFixed(1)},${p.y.toFixed(1)}) unreachable but not shaded`);
    }
  }
  assert.ok(unreachable > 0, 'the layouts should leave some confetti out of reach');
});

// ---- Closed doors ----
const LIVING_SHUT = () => new Set(['dining|living']);

test('a closed door is a wall', () => {
  const d = doorBetween('living', 'dining');
  assert.equal(isFree(d.x, d.y, [], LIVING_SHUT()), false);
  assert.equal(isFree(d.x, d.y), true);
});

test("closing the living room's only door cuts it off, and opening it lets it back in", () => {
  const world = createWorld([], LIVING_SHUT());
  assert.equal(reachedRooms(world.grid, explore(world.grid, DOCK.x, DOCK.y)).has('living'), false);
  setClosedDoors(world, new Set());
  assert.equal(world.version, 1);
  assert.equal(reachedRooms(world.grid, explore(world.grid, DOCK.x, DOCK.y)).has('living'), true);
});

test('setFurniture keeps the closed doors', () => {
  const world = createWorld([], LIVING_SHUT());
  setFurniture(world, [DOOR_BLOCK]);
  assert.deepEqual(world.closed, LIVING_SHUT());
  const rooms = reachedRooms(world.grid, explore(world.grid, DOCK.x, DOCK.y));
  assert.equal(rooms.has('living'), false);
  assert.equal(rooms.has('conrad'), false);
});

test("closing the hallway's door into dining cuts off the whole bedroom wing", () => {
  const world = createWorld([], new Set(['dining|hallway']));
  const rooms = reachedRooms(world.grid, explore(world.grid, DOCK.x, DOCK.y));
  for (const id of ['hallway', 'master', 'office', 'bathroom', 'laundry', 'guest', 'conrad']) assert.equal(rooms.has(id), false, id);
  for (const id of ['dining', 'playroom', 'kitchen', 'living', 'entry']) assert.equal(rooms.has(id), true, id);
});

test('lineOfSight does not pass through a closed door', () => {
  const world = createWorld([], LIVING_SHUT());
  const d = doorBetween('living', 'dining');
  const a = { x: d.x, y: d.y - 20 }, b = { x: d.x, y: d.y + 20 };
  assert.equal(lineOfSight(world.grid, a, b), false);
  const open = createWorld();
  assert.equal(lineOfSight(open.grid, a, b), true);
});
