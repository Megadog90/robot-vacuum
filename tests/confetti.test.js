import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getRoom } from '../js/map.js';
import { MAX_CONFETTI, PICKUP_R, sprinkle, collect, countIn, nearestIn } from '../js/confetti.js';
import { seededRand } from './helpers.js';

test('sprinkling outside every room adds nothing', () => {
  const pieces = [];
  assert.equal(sprinkle(pieces, 30, 400, seededRand(1)), 0);
  assert.equal(pieces.length, 0);
});

test('sprinkling in a room adds up to 6 pieces, all inside that room', () => {
  const pieces = [];
  const added = sprinkle(pieces, 500, 570, seededRand(2));
  assert.ok(added > 0 && added <= 6);
  assert.equal(pieces.length, added);
  const r = getRoom('conrad').rect;
  for (const p of pieces) {
    assert.equal(p.roomId, 'conrad');
    assert.ok(p.x >= r.x + 2 && p.x <= r.x + r.w - 2 && p.y >= r.y + 2 && p.y <= r.y + r.h - 2);
    assert.equal(typeof p.color, 'string');
  }
});

test('sprinkling near a wall keeps pieces 2 units inside the room', () => {
  const pieces = [];
  const r = getRoom('conrad').rect;
  for (let i = 0; i < 20; i++) sprinkle(pieces, r.x + r.w - 1, r.y + 1, seededRand(i + 10));
  for (const p of pieces) {
    const pr = getRoom(p.roomId).rect;
    assert.ok(p.x >= pr.x + 2 && p.x <= pr.x + pr.w - 2 && p.y >= pr.y + 2 && p.y <= pr.y + pr.h - 2);
  }
});

test('sprinkling at MAX_CONFETTI still works, dropping the oldest pieces', () => {
  const pieces = Array.from({ length: MAX_CONFETTI }, (_, i) => ({ x: 100, y: 800, roomId: 'kitchen', color: '#f00', angle: 0, old: i }));
  const added = sprinkle(pieces, 500, 570, seededRand(3));
  assert.ok(added > 0);
  assert.equal(pieces.length, MAX_CONFETTI);
  assert.equal(countIn(pieces, 'conrad'), added);
  assert.equal(pieces[0].old, added); // the oldest ones went
});

test('collect removes exactly the pieces within reach', () => {
  const mk = (x, y) => ({ x, y, roomId: 'conrad', color: '#f00', angle: 0 });
  const pieces = [mk(500, 570), mk(500 + PICKUP_R, 570), mk(500 + PICKUP_R + 0.5, 570), mk(530, 600)];
  assert.equal(collect(pieces, 500, 570), 2);
  assert.deepEqual(pieces.map(p => p.x), [500 + PICKUP_R + 0.5, 530]);
});

test('countIn and nearestIn look only at one room', () => {
  const mk = (x, y, roomId) => ({ x, y, roomId, color: '#f00', angle: 0 });
  const pieces = [mk(500, 570, 'conrad'), mk(450, 520, 'conrad'), mk(500, 700, 'guest')];
  assert.equal(countIn(pieces, 'conrad'), 2);
  assert.equal(countIn(pieces, 'office'), 0);
  assert.equal(nearestIn(pieces, 'conrad', 455, 525), pieces[1]);
  assert.equal(nearestIn(pieces, 'office', 455, 525), null);
});

test('collect with a room only picks up pieces in that room, never through a wall', () => {
  const mk = (x, y, roomId) => ({ x, y, roomId, color: '#f00', angle: 0 });
  const pieces = [mk(500, 636, 'conrad'), mk(500, 642, 'guest')];
  assert.equal(collect(pieces, 500, 631, PICKUP_R, 'conrad'), 1);
  assert.deepEqual(pieces.map(p => p.roomId), ['guest']);
});
