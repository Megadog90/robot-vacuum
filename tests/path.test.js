import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ROOMS, DOCK, ROBOT_R, getRoom, doorBetween } from '../js/map.js';
const CONRAD_DOOR = doorBetween('conrad', 'hallway');
import { LANE, edgeLap, coverLanes } from '../js/path.js';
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
  const { lap, lanes } = plan('conrad', [createPiece('chair', CONRAD_DOOR.x, CONRAD_DOOR.y)]);
  assert.deepEqual(lap, []);
  assert.deepEqual(lanes, []);
});
