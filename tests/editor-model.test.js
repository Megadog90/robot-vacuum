import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as house from '../js/map.js';
import { ROOMS, DOORS, DOCK } from './editor-fixture-map.js';
import { cloneMap, linkedEdges, moveEdge } from '../editor/model.js';

// The editor's behaviour is tested on a fixed sample layout; the real house is only
// used where a test is about the real house (no problems, round trip, not mutated).
const fresh = () => cloneMap(ROOMS, DOORS, DOCK);
const freshHouse = () => cloneMap(house.ROOMS, house.DOORS, house.DOCK);
const getR = (m, id) => m.rooms.find(r => r.id === id);
const doorOf = (m, a, b) => m.doors.find(d => (d.a === a && d.b === b) || (d.a === b && d.b === a));

test('the x=435 line links hallway, guest, conrad, playroom and dining', () => {
  const m = fresh();
  const ids = linkedEdges(m.rooms, 'guest', 'left').map(e => `${e.roomId}:${e.side}`).sort();
  assert.deepEqual(ids, ['conrad:left', 'dining:right', 'guest:left', 'hallway:right', 'playroom:left']);
});

test('edges that only touch at a corner are not linked', () => {
  // y=748 line: laundry bottom 283..388, hallway bottom 388..435, dining top 170..435 overlap;
  // kitchen top 98..170 meets dining top only at x=170
  const m = fresh();
  const ids = linkedEdges(m.rooms, 'laundry', 'bottom').map(e => e.roomId).sort();
  assert.deepEqual(ids, ['dining', 'hallway', 'laundry']);
});

test('moving a linked wall moves every room on it and keeps far sides fixed', () => {
  const m = fresh();
  moveEdge(m, 'guest', 'left', 440.4);
  const g = getR(m, 'guest').rect;
  assert.equal(g.x, 440);
  assert.equal(g.x + g.w, 578);
  assert.equal(getR(m, 'hallway').rect.w, 52);
  assert.equal(getR(m, 'dining').rect.w, 270);
  assert.equal(getR(m, 'playroom').rect.x, 440);
});

test('a wall stops where a room on it would go under 30', () => {
  const m = fresh();
  moveEdge(m, 'hallway', 'right', 300);
  assert.equal(getR(m, 'hallway').rect.w, 30);
  assert.equal(getR(m, 'guest').rect.x, 418);
});

test('doors on a moved wall move with it, others stay', () => {
  const m = fresh();
  moveEdge(m, 'guest', 'left', 445);
  assert.equal(doorOf(m, 'guest', 'hallway').x, 445);
  assert.equal(doorOf(m, 'conrad', 'hallway').x, 445);
  assert.equal(doorOf(m, 'playroom', 'dining').x, 445);
  assert.equal(doorOf(m, 'office', 'master').x, 432);
});

test('a horizontal wall moves and carries its doors', () => {
  const m = fresh();
  moveEdge(m, 'laundry', 'bottom', 740);
  assert.equal(getR(m, 'laundry').rect.h, 75);
  assert.equal(getR(m, 'dining').rect.y, 740);
  assert.equal(getR(m, 'dining').rect.y + getR(m, 'dining').rect.h, 910);
  assert.equal(doorOf(m, 'hallway', 'dining').y, 740);
  assert.equal(doorOf(m, 'kitchen', 'dining').x, 170);
});

test('single moves only the grabbed room', () => {
  const m = fresh();
  moveEdge(m, 'guest', 'left', 445, { single: true });
  assert.equal(getR(m, 'guest').rect.x, 445);
  assert.equal(getR(m, 'conrad').rect.x, 435);
});

test('cloneMap does not share objects with map.js', () => {
  const before = JSON.stringify([house.ROOMS, house.DOORS, house.DOCK]);
  const m = freshHouse();
  moveEdge(m, 'guest', 'left', m.rooms.find(r => r.id === 'guest').rect.x + 10);
  moveEdge(m, 'laundry', 'bottom', m.rooms.find(r => r.id === 'laundry').rect.y + 20);
  moveDock(m, 310, 770);
  assert.equal(JSON.stringify([house.ROOMS, house.DOORS, house.DOCK]), before);
});

import { moveDoor, resizeDoor, moveDock, problems, exportText, MIN_HALF } from '../editor/model.js';
import { readFileSync, writeFileSync, unlinkSync } from 'node:fs';

const doorIndex = (m, a, b) => m.doors.indexOf(doorOf(m, a, b));

test('a door slides along its wall and stops at the end of the shared stretch', () => {
  const m = fresh();
  const i = doorIndex(m, 'guest', 'hallway');
  moveDoor(m, i, 600);
  assert.equal(m.doors[i].y, 600);
  moveDoor(m, i, 999);
  assert.equal(m.doors[i].y, 625);
  assert.equal(m.doors[i].x, 435);
});

test('dragging a door end resizes it and keeps the other end still', () => {
  const m = fresh();
  const i = doorIndex(m, 'guest', 'hallway');
  resizeDoor(m, i, +1, 610);
  assert.equal(m.doors[i].half, 22.5);
  assert.equal(m.doors[i].y, 587.5);
});

test('a door cannot be made narrower than the robot needs', () => {
  const m = fresh();
  const i = doorIndex(m, 'guest', 'hallway');
  resizeDoor(m, i, +1, 560);
  assert.equal(m.doors[i].half, MIN_HALF);
  assert.equal(m.doors[i].y - m.doors[i].half, 565);
});

test('the current map has no problems', () => {
  assert.deepEqual(problems(freshHouse()), []);
  assert.deepEqual(problems(fresh()), []);
});

test('moving one room off a shared wall warns about its doorway', () => {
  const m = fresh();
  moveEdge(m, 'guest', 'left', 445, { single: true });
  assert.ok(problems(m).includes('Doorway Guest–Hallway is not on a wall they share'), problems(m).join('; '));
});

test('overlapping rooms are reported', () => {
  const m = fresh();
  moveEdge(m, 'hallway', 'right', 460, { single: true });
  assert.ok(problems(m).includes('Hallway and Guest overlap'), problems(m).join('; '));
});

test('a charger outside dining is reported', () => {
  const m = fresh();
  moveDock(m, 600.2, 600.4);
  assert.deepEqual([m.dock.x, m.dock.y, m.dock.roomId], [600, 600, 'dining']);
  assert.ok(problems(m).includes('The charger is not inside Dining'));
});

test('export writes map.js lines', () => {
  const t = exportText(fresh());
  assert.ok(t.includes("  room('master', 'Master', PINK, '🛏️', 268, 365, 164, 140),\n"));
  assert.ok(t.includes("  door('office', 'master', 432, 470, 'v'),\n"));
  assert.ok(t.includes("  door('entry', 'dining', 256.5, 910, 'h', 51.5),\n"));
  assert.ok(t.endsWith("export const DOCK = { x: 300, y: 762, roomId: 'dining' };\n"));
});

test('export pasted into map.js gives back the same map', async () => {
  // Replace each of the three blocks on its own (the door() helper sits between them).
  let out = readFileSync(new URL('../js/map.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  const parts = exportText(fresh()).split('\n\n');
  for (const part of parts) {
    const head = part.slice(0, part.indexOf('=') + 1);
    const at = out.indexOf(head);
    const end = head.includes('DOCK') ? out.indexOf('\n', at) + 1 : out.indexOf('\n];\n', at) + 4;
    out = out.slice(0, at) + part.trimEnd() + '\n' + out.slice(end);
  }
  const tmp = new URL('../js/.map-roundtrip.tmp.mjs', import.meta.url);
  writeFileSync(tmp, out);
  try {
    const m = await import(tmp.href);
    assert.deepEqual(m.ROOMS, ROOMS);
    assert.deepEqual(m.DOORS, DOORS);
    assert.deepEqual(m.DOCK, DOCK);
  } finally {
    unlinkSync(tmp);
  }
});

import { DOOR_HALF } from '../js/map.js';

test('a doorway can never be dragged narrower than the game allows', () => {
  const m = fresh();
  moveEdge(m, 'guest', 'top', 580);              // shared guest–hallway wall is now y 580..640
  const i = doorIndex(m, 'guest', 'hallway');    // door still 565..595
  resizeDoor(m, i, -1, 500);
  assert.ok(m.doors[i].half >= MIN_HALF, `half ${m.doors[i].half}`);
});

test('a doorway narrower than the game allows is reported', () => {
  const m = fresh();
  m.doors[doorIndex(m, 'guest', 'hallway')].half = 7.5;
  assert.ok(problems(m).includes('Doorway Guest–Hallway is too narrow for the robot'), problems(m).join('; '));
});

test('the editor minimum doorway matches the game\'s', () => {
  assert.equal(MIN_HALF, DOOR_HALF);
});
