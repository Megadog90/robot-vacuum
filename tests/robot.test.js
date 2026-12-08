import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DOCK, getRoom, doorBetween } from '../js/map.js';
import { sprinkle, countIn } from '../js/confetti.js';
import { zigzag, edgeLoop } from '../js/path.js';
import { createRobot, toggleRoom, pickedOrder, startCleaning, returnToCharge, stepRobot, togglePause, isBusy } from '../js/robot.js';
import { pathIsLegal, seededRand } from './helpers.js';

const DT = 0.05;

// Step the robot until pred(robot, time) is true. Returns the events and every position visited.
function runUntil(robot, pieces, pred, maxSeconds = 600) {
  const events = [];
  const positions = [{ x: robot.x, y: robot.y }];
  let t = 0;
  while (!pred(robot, t)) {
    if (t > maxSeconds) throw new Error(`timed out in state ${robot.state}`);
    for (const e of stepRobot(robot, pieces, DT)) events.push({ ...e, t });
    positions.push({ x: robot.x, y: robot.y });
    t += DT;
  }
  return { events, positions, t };
}

const docked = r => r.state === 'docked';

function fill(pieces, roomId, count, seed) {
  const rand = seededRand(seed);
  const r = getRoom(roomId).rect;
  let n = 0;
  while (n < count) {
    const batch = [];
    sprinkle(batch, r.x + rand() * r.w, r.y + rand() * r.h, rand);
    for (const p of batch) {
      if (p.roomId === roomId && n < count) { pieces.push(p); n++; }
    }
  }
}

function assertNoWallCrossing(positions) {
  assert.equal(pathIsLegal(positions), null);
}

test('a new robot is docked at the dock', () => {
  const robot = createRobot();
  assert.equal(robot.state, 'docked');
  assert.equal(robot.x, DOCK.x);
  assert.equal(robot.y, DOCK.y);
});

test('cleans picked rooms in order, leaves them empty and returns to the dock', () => {
  const pieces = [];
  fill(pieces, 'conrad', 300, 1);
  fill(pieces, 'guest', 300, 2);
  const robot = createRobot();
  toggleRoom(robot, 'conrad');
  toggleRoom(robot, 'guest');
  assert.deepEqual(pickedOrder(robot), ['conrad', 'guest']);
  startCleaning(robot, pieces);
  const { events, positions } = runUntil(robot, pieces, docked);
  assert.equal(countIn(pieces, 'conrad'), 0);
  assert.equal(countIn(pieces, 'guest'), 0);
  assert.equal(robot.x, DOCK.x);
  assert.equal(robot.y, DOCK.y);
  assert.deepEqual(events.filter(e => e.type === 'roomDone').map(e => e.roomId), ['conrad', 'guest']);
  const done = events.find(e => e.type === 'docked');
  assert.ok(done.collected >= 600);
  assert.ok(events.some(e => e.type === 'pickup' && e.count > 0));
  assertNoWallCrossing(positions);
});

test('a medium room takes 15 to 30 seconds to clean', () => {
  const pieces = [];
  fill(pieces, 'conrad', 100, 3);
  const robot = createRobot();
  toggleRoom(robot, 'conrad');
  startCleaning(robot, pieces);
  let entered = null;
  const { events } = runUntil(robot, pieces, (r, t) => {
    if (entered === null && r.state === 'cleaning') entered = t;
    return docked(r);
  });
  const doneAt = events.find(e => e.type === 'roomDone').t;
  const seconds = doneAt - entered;
  assert.ok(seconds >= 15 && seconds <= 30, `took ${seconds.toFixed(1)} s`);
});

test('confetti dropped where the robot already cleaned is still picked up before it leaves', () => {
  const pieces = [];
  const robot = createRobot();
  toggleRoom(robot, 'conrad');
  fill(pieces, 'conrad', 20, 4);
  startCleaning(robot, pieces);
  let cleaningSince = null;
  runUntil(robot, pieces, (r, t) => {
    if (cleaningSince === null && r.state === 'cleaning') cleaningSince = t;
    return cleaningSince !== null && t - cleaningSince >= 8;
  });
  assert.equal(robot.state, 'cleaning');
  const door = doorBetween('conrad', 'hallway');
  const first = zigzag(getRoom('conrad'), { x: door.x + 12, y: door.y })[0];
  while (countIn(pieces, 'conrad') < 30) sprinkle(pieces, first.x, first.y, seededRand(countIn(pieces, 'conrad') + 50));
  const { events } = runUntil(robot, pieces, docked);
  assert.equal(countIn(pieces, 'conrad'), 0);
  assert.ok(events.some(e => e.type === 'roomDone' && e.roomId === 'conrad'));
});

test('confetti in a room that was not picked stays there', () => {
  const pieces = [];
  fill(pieces, 'conrad', 50, 5);
  fill(pieces, 'playroom', 50, 6);
  const robot = createRobot();
  toggleRoom(robot, 'conrad');
  startCleaning(robot, pieces);
  runUntil(robot, pieces, docked);
  assert.equal(countIn(pieces, 'playroom'), 50);
});

test('Clean with nothing picked and no confetti does nothing', () => {
  const robot = createRobot();
  startCleaning(robot, []);
  assert.equal(robot.state, 'docked');
  assert.deepEqual(stepRobot(robot, [], DT), []);
  assert.equal(robot.x, DOCK.x);
});

test('Clean with nothing picked cleans every room that has confetti', () => {
  const pieces = [];
  fill(pieces, 'living', 40, 7);
  fill(pieces, 'kitchen', 40, 8);
  const robot = createRobot();
  startCleaning(robot, pieces);
  const { events, positions } = runUntil(robot, pieces, docked);
  assert.deepEqual(events.filter(e => e.type === 'roomDone').map(e => e.roomId), ['kitchen', 'living']);
  assert.equal(pieces.length, 0);
  assertNoWallCrossing(positions);
});

test('Return to charge mid-room, then Clean again, still finishes the room', () => {
  const pieces = [];
  fill(pieces, 'master', 200, 9);
  const robot = createRobot();
  toggleRoom(robot, 'master');
  startCleaning(robot, pieces);
  const a = runUntil(robot, pieces, (r, t) => t >= 10);
  returnToCharge(robot);
  assert.equal(robot.state, 'returning');
  assert.deepEqual(pickedOrder(robot), ['master']); // the job is kept, badges stay
  const b = runUntil(robot, pieces, (r, t) => t >= 3);
  startCleaning(robot, pieces);
  const c = runUntil(robot, pieces, docked);
  assert.equal(countIn(pieces, 'master'), 0);
  assertNoWallCrossing([...a.positions, ...b.positions, ...c.positions]);
});

test('Return to charge brings it back to the dock', () => {
  const pieces = [];
  fill(pieces, 'office', 50, 10);
  const robot = createRobot();
  toggleRoom(robot, 'office');
  startCleaning(robot, pieces);
  runUntil(robot, pieces, (r, t) => t >= 20);
  returnToCharge(robot);
  const { events, positions } = runUntil(robot, pieces, docked);
  assert.equal(robot.x, DOCK.x);
  assert.equal(robot.y, DOCK.y);
  assert.ok(events.some(e => e.type === 'docked'));
  assertNoWallCrossing(positions);
});

test('un-picking the current room finishes it; un-picking a waiting room drops it', () => {
  const pieces = [];
  for (const [i, id] of ['conrad', 'guest', 'playroom'].entries()) fill(pieces, id, 30, 20 + i);
  const robot = createRobot();
  toggleRoom(robot, 'conrad');
  toggleRoom(robot, 'guest');
  toggleRoom(robot, 'playroom');
  startCleaning(robot, pieces);
  const a = runUntil(robot, pieces, r => r.state === 'cleaning' && r.current === 'conrad');
  toggleRoom(robot, 'conrad');
  toggleRoom(robot, 'guest');
  assert.deepEqual(pickedOrder(robot), ['conrad', 'playroom']);
  const b = runUntil(robot, pieces, docked);
  const done = [...a.events, ...b.events].filter(e => e.type === 'roomDone').map(e => e.roomId);
  assert.deepEqual(done, ['conrad', 'playroom']);
  assert.equal(countIn(pieces, 'guest'), 30);
});

test('picking a room during a run adds it to the end', () => {
  const pieces = [];
  fill(pieces, 'conrad', 30, 30);
  fill(pieces, 'office', 30, 31);
  const robot = createRobot();
  toggleRoom(robot, 'conrad');
  startCleaning(robot, pieces);
  const a = runUntil(robot, pieces, (r, t) => t >= 5);
  toggleRoom(robot, 'office');
  assert.deepEqual(pickedOrder(robot), ['conrad', 'office']);
  const b = runUntil(robot, pieces, docked);
  const done = [...a.events, ...b.events].filter(e => e.type === 'roomDone').map(e => e.roomId);
  assert.deepEqual(done, ['conrad', 'office']);
  assert.equal(countIn(pieces, 'office'), 0);
  assertNoWallCrossing([...a.positions, ...b.positions]);
});

test('after Return to charge, Clean resumes the picked rooms and leaves unpicked mess alone', () => {
  const pieces = [];
  fill(pieces, 'conrad', 40, 40);
  fill(pieces, 'guest', 40, 41);
  fill(pieces, 'playroom', 40, 42);
  const robot = createRobot();
  toggleRoom(robot, 'conrad');
  toggleRoom(robot, 'guest');
  startCleaning(robot, pieces);
  runUntil(robot, pieces, (r, t) => t >= 8);
  returnToCharge(robot);
  runUntil(robot, pieces, docked);
  assert.deepEqual(pickedOrder(robot), ['conrad', 'guest']);
  startCleaning(robot, pieces);
  runUntil(robot, pieces, docked);
  assert.equal(countIn(pieces, 'conrad'), 0);
  assert.equal(countIn(pieces, 'guest'), 0);
  assert.equal(countIn(pieces, 'playroom'), 40);
  assert.deepEqual(pickedOrder(robot), []);
});

test('in each room it goes round the edges first, then zigzags', () => {
  const pieces = [];
  fill(pieces, 'conrad', 30, 50);
  const robot = createRobot();
  toggleRoom(robot, 'conrad');
  startCleaning(robot, pieces);
  let at = null;
  runUntil(robot, pieces, r => {
    if (r.state === 'cleaning') at = { x: r.x, y: r.y, wps: r.waypoints.map(p => ({ x: p.x, y: p.y })) };
    return at !== null;
  });
  const room = getRoom('conrad');
  const loop = edgeLoop(room, at.wps[0]);
  assert.deepEqual(at.wps.slice(0, 5), loop);
  assert.deepEqual(at.wps.slice(5), zigzag(room, loop[0]));
});

test('pause freezes the robot where it is, and resuming carries on to a clean room', () => {
  const pieces = [];
  fill(pieces, 'conrad', 60, 60);
  const robot = createRobot();
  toggleRoom(robot, 'conrad');
  startCleaning(robot, pieces);
  const a = runUntil(robot, pieces, (r, t) => t >= 6);
  togglePause(robot);
  assert.equal(robot.paused, true);
  const before = { x: robot.x, y: robot.y, left: pieces.length };
  for (let i = 0; i < 100; i++) assert.deepEqual(stepRobot(robot, pieces, DT), []);
  assert.deepEqual({ x: robot.x, y: robot.y, left: pieces.length }, before);
  togglePause(robot);
  assert.equal(robot.paused, false);
  const b = runUntil(robot, pieces, docked);
  assert.equal(countIn(pieces, 'conrad'), 0);
  assertNoWallCrossing([...a.positions, ...b.positions]);
});

test('pause does nothing while docked', () => {
  const robot = createRobot();
  togglePause(robot);
  assert.equal(robot.paused, false);
  assert.equal(isBusy(robot), false);
});

test('Return to charge while paused un-pauses and heads home', () => {
  const pieces = [];
  fill(pieces, 'office', 30, 61);
  const robot = createRobot();
  toggleRoom(robot, 'office');
  startCleaning(robot, pieces);
  runUntil(robot, pieces, (r, t) => t >= 6);
  assert.equal(isBusy(robot), true);
  togglePause(robot);
  returnToCharge(robot);
  assert.equal(robot.paused, false);
  runUntil(robot, pieces, docked);
  assert.equal(robot.x, DOCK.x);
});
