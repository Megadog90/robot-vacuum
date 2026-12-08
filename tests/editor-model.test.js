import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ROOMS, DOORS, DOCK } from '../js/map.js';
import { cloneMap, linkedEdges, moveEdge } from '../editor/model.js';

const fresh = () => cloneMap(ROOMS, DOORS, DOCK);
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
  assert.equal(doorOf(m, 'laundry', 'dining').y, 740);
  assert.equal(doorOf(m, 'kitchen', 'dining').x, 170);
});

test('single moves only the grabbed room', () => {
  const m = fresh();
  moveEdge(m, 'guest', 'left', 445, { single: true });
  assert.equal(getR(m, 'guest').rect.x, 445);
  assert.equal(getR(m, 'conrad').rect.x, 435);
});

test('cloneMap does not share objects with map.js', () => {
  const m = fresh();
  moveEdge(m, 'guest', 'left', 445);
  moveEdge(m, 'laundry', 'bottom', 740);
  assert.equal(ROOMS.find(r => r.id === 'guest').rect.x, 435);
  assert.equal(DOORS.find(d => d.a === 'guest').x, 435);
  assert.equal(DOCK.x, 300);
});
