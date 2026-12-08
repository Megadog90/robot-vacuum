import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ROOMS, DOCK, ROBOT_R, getRoom } from '../js/map.js';
import { LANE, zigzag, edgeLoop, roomRoute, travelPath, edgeLap, coverLanes } from '../js/path.js';
import { createWorld, explore, cellCenter, CELL } from '../js/grid.js';
import { createPiece, pieceRect } from '../js/furniture.js';
import { pathIsLegal } from './helpers.js';

function distToSegment(px, py, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const l2 = dx * dx + dy * dy;
  const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - a.x) * dx + (py - a.y) * dy) / l2));
  return Math.hypot(px - (a.x + t * dx), py - (a.y + t * dy));
}

// Confetti is kept at least 4 units inside a room, so that is the area that must be covered.
function assertCovers(room, pts, skip = () => false) {
  const { x, y, w, h } = room.rect;
  for (let sx = x + 4; sx <= x + w - 4; sx += 2) {
    for (let sy = y + 4; sy <= y + h - 4; sy += 2) {
      if (skip(sx, sy)) continue;
      let best = Infinity;
      for (let i = 1; i < pts.length && best > ROBOT_R + 3; i++) {
        best = Math.min(best, distToSegment(sx, sy, pts[i - 1], pts[i]));
      }
      assert.ok(best <= ROBOT_R + 3, `${room.id}: (${sx},${sy}) is ${best.toFixed(1)} from the path`);
    }
  }
}

function assertInsideInset(room, pts, tol = 1e-9) {
  const { x, y, w, h } = room.rect;
  for (const p of pts) {
    assert.ok(p.x >= x + ROBOT_R - tol && p.x <= x + w - ROBOT_R + tol, `${room.id} x ${p.x}`);
    assert.ok(p.y >= y + ROBOT_R - tol && p.y <= y + h - ROBOT_R + tol, `${room.id} y ${p.y}`);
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

// ---- On the grid ----
const NEAR = 4.5; // a grid point can sit up to CELL·√2 from an exact corner

function plan(roomId, furniture = [], from = null) {
  const { grid } = createWorld(furniture);
  const ex = explore(grid, DOCK.x, DOCK.y);
  const room = getRoom(roomId);
  const f = from ?? { x: room.rect.x, y: room.rect.y };
  return { grid, ex, room, lap: edgeLap(grid, ex, roomId, f), lanes: coverLanes(grid, ex, roomId, f) };
}

function insetCorners(room) {
  const { x, y, w, h } = room.rect;
  const x0 = x + ROBOT_R, x1 = x + w - ROBOT_R, y0 = y + ROBOT_R, y1 = y + h - ROBOT_R;
  return [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
}

const near = (p, q, d = NEAR) => Math.hypot(p.x - q.x, p.y - q.y) <= d;

test('edge lap goes round all four inset corners of every empty room, starting and ending nearest the robot', () => {
  for (const room of ROOMS) {
    const { lap } = plan(room.id);
    for (const c of insetCorners(room)) assert.ok(lap.some(p => near(p, c)), `${room.id} misses corner (${c.x},${c.y})`);
    assert.deepEqual(lap[0], lap.at(-1));
  }
  const room = getRoom('conrad');
  const { x, y, w, h } = room.rect;
  const { lap } = plan('conrad', [], { x: x + w, y: y + h });
  assert.ok(near(lap[0], { x: x + w - ROBOT_R, y: y + h - ROBOT_R }), `starts at (${lap[0].x},${lap[0].y})`);
});

test('edge lap and lanes stay inside the room, away from the walls', () => {
  for (const room of ROOMS) {
    const { lap, lanes } = plan(room.id);
    assertInsideInset(room, [...lap, ...lanes], 1.5);
  }
});

test('lanes are no more than LANE + CELL apart', () => {
  const { lanes } = plan('conrad');
  const ys = [...new Set(lanes.map(p => p.y))];
  for (let i = 1; i < ys.length; i++) assert.ok(Math.abs(ys[i] - ys[i - 1]) <= LANE + CELL, `${ys[i - 1]} -> ${ys[i]}`);
});

test('lanes cover every empty room', () => {
  for (const room of ROOMS) {
    const { lap, lanes } = plan(room.id);
    assertCovers(room, [...lap, ...lanes]);
  }
});

test('lanes start at the corner nearest the robot', () => {
  const room = getRoom('conrad');
  const { x, y, w, h } = room.rect;
  const { lanes } = plan('conrad', [], { x: x + w, y: y + h });
  assert.ok(near(lanes[0], { x: x + w - ROBOT_R, y: y + h - ROBOT_R }), `starts at (${lanes[0].x},${lanes[0].y})`);
});

test('lanes split round a piece in the middle of the room and never touch it', () => {
  const table = createPiece('table', 506, 705);
  const r = pieceRect(table);
  const { room, lap, lanes } = plan('conrad', [table]);
  assert.equal(pathIsLegal(lanes, [r]), null);
  assert.equal(pathIsLegal(lap, [r]), null);
  const dist = (px, py) => Math.hypot(Math.max(r.x - px, 0, px - r.x - r.w), Math.max(r.y - py, 0, py - r.y - r.h));
  assertCovers(room, [...lap, ...lanes], (sx, sy) => dist(sx, sy) < ROBOT_R + 4);
});

test('the edge lap goes round a piece pushed against a wall', () => {
  const sofa = createPiece('sofa', 500, 652);
  const { lap } = plan('conrad', [sofa]);
  const under = Math.min(...lap.slice(1).map((p, i) => distToSegment(500, 663 + ROBOT_R, lap[i], p)));
  assert.ok(under <= 3, `passes ${under.toFixed(1)} from the spot under the sofa`);
  // and it really goes round it: some of the lap is lower than the sofa's bottom edge near it
  assert.ok(lap.some(p => p.y >= 663 + ROBOT_R - 1.5 && p.y <= 663 + ROBOT_R + 3 && p.x > 470 && p.x < 530) ||
    lap.slice(1).some((p, i) => Math.abs(p.y - lap[i].y) < 1e-9 && Math.abs(p.y - 663 - ROBOT_R) <= 3));
  assert.equal(pathIsLegal(lap, [pieceRect(sofa)]), null);
});

test('lanes skip floor already cleaned', () => {
  const room = getRoom('conrad');
  const mid = room.rect.y + room.rect.h / 2;
  const { grid, ex } = plan('conrad');
  const cleaned = new Uint8Array(grid.open.length);
  for (let i = 0; i < cleaned.length; i++) if (cellCenter(grid, i).y < mid) cleaned[i] = 1;
  const lanes = coverLanes(grid, ex, 'conrad', { x: room.rect.x, y: room.rect.y }, cleaned);
  assert.ok(lanes.length > 0);
  for (const p of lanes) assert.ok(p.y >= mid - LANE, `lane point at y ${p.y}`);
});

test('a sealed room has no lap and no lanes', () => {
  const { lap, lanes } = plan('conrad', [createPiece('chair', 435, 700)]);
  assert.deepEqual(lap, []);
  assert.deepEqual(lanes, []);
});
