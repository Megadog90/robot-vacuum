import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DOORS, doorBetween, getRoom } from '../js/map.js';
import { doorKey, doorAt, DOOR_TAP, robotInDoor, loadClosed, saveClosed, clearClosed, STORAGE_KEY } from '../js/doors.js';

function fakeStorage(init = {}) {
  const m = new Map(Object.entries(init));
  return {
    getItem: k => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: k => m.delete(k),
    map: m,
  };
}
const throwing = { getItem() { throw new Error('no'); }, setItem() { throw new Error('no'); }, removeItem() { throw new Error('no'); } };

test('every door has its own key', () => {
  assert.equal(new Set(DOORS.map(doorKey)).size, DOORS.length);
  assert.equal(doorKey(doorBetween('living', 'dining')), 'dining|living');
});

test('the tap target is at least 22 map units', () => {
  assert.ok(DOOR_TAP >= 22);
});

test('a tap on a doorway finds that door, a tap in the middle of a room finds none', () => {
  const laundry = doorBetween('laundry', 'hallway');
  assert.equal(doorAt(388, 706), laundry);
  assert.equal(doorAt(388 + 20, 706), laundry);
  const m = getRoom('master').rect;
  assert.equal(doorAt(m.x + m.w / 2, m.y + m.h / 2), null);
});

test('a tap between two nearby doors picks the nearer one', () => {
  assert.equal(doorAt(420, 585), doorBetween('guest', 'hallway'));
});

test('the robot in the doorway blocks closing it', () => {
  const d = doorBetween('living', 'dining');
  assert.equal(robotInDoor(d, { x: d.x, y: d.y }), true);
  const r = getRoom('living').rect;
  assert.equal(robotInDoor(d, { x: r.x + r.w / 2, y: r.y + r.h / 2 }), false);
});

test('closed doors survive a save and load', () => {
  const s = fakeStorage();
  saveClosed(s, new Set(['dining|living']));
  assert.deepEqual(loadClosed(s), new Set(['dining|living']));
});

test('a saved pair that is not a door, or broken JSON, is ignored', () => {
  assert.deepEqual(loadClosed(fakeStorage({ [STORAGE_KEY]: '["dining|living","moon|sun"]' })), new Set(['dining|living']));
  assert.deepEqual(loadClosed(fakeStorage({ [STORAGE_KEY]: '{oops' })), new Set());
  assert.deepEqual(loadClosed(fakeStorage({ [STORAGE_KEY]: '{"a":1}' })), new Set());
  assert.deepEqual(loadClosed(throwing), new Set());
  assert.doesNotThrow(() => saveClosed(throwing, new Set(['dining|living'])));
  assert.doesNotThrow(() => clearClosed(throwing));
});

test('clearClosed forgets the closed doors', () => {
  const s = fakeStorage();
  saveClosed(s, new Set(['dining|living']));
  clearClosed(s);
  assert.deepEqual(loadClosed(s), new Set());
});
