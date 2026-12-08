import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DOCK, getRoom, roomAt, doorBetween } from '../js/map.js';
const CONRAD_DOOR = doorBetween('conrad', 'hallway');
import { sprinkle } from '../js/confetti.js';
import { createWorld, explore, pickupCell, rectDistance } from '../js/grid.js';
import { PIECES, createPiece, pieceRect, turned, canPlace, slideOff } from '../js/furniture.js';
import { seededRand } from './helpers.js';

const docked = { x: DOCK.x, y: DOCK.y };
const away = { x: 500, y: 700 };

test('pieces have the sizes from the design', () => {
  const size = k => [PIECES[k].w, PIECES[k].h];
  assert.deepEqual(size('sofa'), [62, 26]);
  assert.deepEqual(size('table'), [60, 39]);
  assert.deepEqual(size('chair'), [24, 24]);
  assert.deepEqual(size('bed'), [36, 64]);
  assert.deepEqual(size('toybox'), [26, 18]);
  assert.deepEqual(size('plant'), [16, 16]);
});

test('turning swaps width and height', () => {
  const s = createPiece('sofa', 300, 800);
  assert.deepEqual(pieceRect(s), { x: 269, y: 787, w: 62, h: 26 });
  const t = turned(s);
  assert.equal(t.id, s.id);
  assert.equal(s.turned, false);
  assert.deepEqual(pieceRect(t), { x: 287, y: 769, w: 26, h: 62 });
});

test('a piece on open floor is allowed', () => {
  assert.equal(canPlace(createPiece('chair', 506, 572), [], docked), null);
});

test('a piece sticking outside the floor is refused', () => {
  assert.equal(canPlace(createPiece('chair', 275, 400), [], docked), 'floor');
});

test('a piece across a wall is refused', () => {
  assert.equal(canPlace(createPiece('sofa', 432, 380), [], docked), 'floor');
});

test('a piece across a doorway is allowed', () => {
  assert.equal(canPlace(createPiece('chair', CONRAD_DOOR.x, CONRAD_DOOR.y), [], docked), null);
});

test('overlapping another piece is refused; touching is fine', () => {
  const a = createPiece('chair', 500, 580);
  assert.equal(canPlace(createPiece('chair', 515, 580), [a], docked), 'overlap');
  assert.equal(canPlace(createPiece('chair', 524, 580), [a], docked), null);
  assert.equal(canPlace({ ...a, x: 502 }, [a], docked), null); // moving a piece ignores itself
});

test('a piece on the robot is refused', () => {
  assert.equal(canPlace(createPiece('chair', 505, 700), [], away), 'robot');
});

test('a piece covering the dock is refused', () => {
  assert.equal(canPlace(createPiece('chair', DOCK.x, DOCK.y + 6), [], away), 'dock');
});

test('turning into a wall is refused', () => {
  const sofa = createPiece('sofa', 500, 660);
  assert.equal(canPlace(sofa, [], docked), null);
  assert.equal(canPlace(turned(sofa), [], docked), 'floor');
});

test('confetti under a dropped piece slides off, stays in its room, and stays reachable', () => {
  const r = getRoom('conrad').rect;
  const rand = seededRand(3);
  const pieces = [];
  for (let i = 0; i < 80; i++) sprinkle(pieces, r.x + 40 + rand() * 60, r.y + 40 + rand() * 50, rand);
  const before = pieces.map(p => p.roomId);
  const table = createPiece('table', 506, 705);
  slideOff(pieces, [table]);
  const tr = pieceRect(table);
  const { grid } = createWorld([table]);
  const ex = explore(grid, DOCK.x, DOCK.y);
  assert.ok(pieces.length > 0);
  pieces.forEach((p, i) => {
    assert.ok(rectDistance(p.x, p.y, tr) > 1, `(${p.x},${p.y}) still on the table`);
    assert.equal(p.roomId, before[i]);
    assert.ok(pickupCell(grid, ex, p) >= 0, `(${p.x},${p.y}) unreachable`);
  });
});

test('confetti between a piece and the wall stays in its own room', () => {
  const r = getRoom('conrad').rect;
  const chair = createPiece('chair', 470, r.y + 8); // pushed against the guest/conrad wall
  const pieces = [];
  for (let k = 0; k < 20; k++) pieces.push({ x: 463 + (k % 5) * 3.5, y: r.y + 4 + Math.floor(k / 5) * 3, roomId: 'conrad', color: '#f00', angle: 0 });
  slideOff(pieces, [chair]);
  assert.equal(pieces.length, 20);
  for (const p of pieces) {
    assert.equal(p.roomId, 'conrad');
    assert.equal(roomAt(p.x, p.y).id, 'conrad');
    assert.ok(p.y >= r.y + 4 && p.x >= r.x + 4 && p.x <= r.x + r.w - 4);
    assert.ok(rectDistance(p.x, p.y, pieceRect(chair)) > 1);
  }
});

test("a bed fits in Conrad's room, and in the laundry only turned", () => {
  const c = getRoom('conrad').rect, l = getRoom('laundry').rect;
  assert.equal(canPlace(createPiece('bed', c.x + c.w / 2, c.y + c.h / 2), [], docked), null);
  const bed = createPiece('bed', l.x + l.w / 2, l.y + l.h / 2);
  assert.equal(canPlace(bed, [], docked), 'floor');
  assert.equal(canPlace(turned(bed), [], docked), null);
});

test('every tray button is a piece', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const kinds = [...html.matchAll(/data-kind="([^"]+)"/g)].map(m => m[1]);
  assert.ok(kinds.includes('bed'), kinds.join());
  for (const k of kinds) assert.ok(PIECES[k], `tray button ${k} has no piece`);
});
