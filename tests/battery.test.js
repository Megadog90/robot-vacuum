import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ROOMS, roomAt, getRoom } from '../js/map.js';
import { sprinkle } from '../js/confetti.js';
import { createWorld, setClosedDoors } from '../js/grid.js';
import { createRobot, toggleRoom, startCleaning, stepRobot, togglePause, pressPlay, returnToCharge } from '../js/robot.js';
import { speechLines } from '../js/render.js';
import { batteryColor, BATTERY_LOW, CHARGE_RATE, CHARGE_SECONDS, DRIVE_SECONDS } from '../js/battery.js';

const DT = 0.05;

function runUntil(robot, pred, world, maxSeconds = 900) {
  const events = [];
  let t = 0;
  while (!pred(robot, t, events)) {
    if (t > maxSeconds) throw new Error(`timed out in state ${robot.state}`);
    for (const e of stepRobot(robot, [], DT, world)) events.push({ ...e, t, battery: robot.battery });
    t += DT;
  }
  return { events, t };
}
const run = (robot, seconds, world) => runUntil(robot, (r, t) => t >= seconds - 1e-9, world);

function roomCells(robot, world, roomId) {
  const k = ROOMS.findIndex(r => r.id === roomId);
  let n = 0;
  for (let i = 0; i < robot.cleaned.length; i++) if (robot.cleaned[i] && world.grid.room[i] === k) n++;
  return n;
}

// Every room picked in house order, run until it has said "battery low".
function untilLow() {
  const world = createWorld();
  const robot = createRobot();
  for (const r of ROOMS) toggleRoom(robot, r.id);
  startCleaning(robot, [], world);
  const { events } = runUntil(robot, (r, t, ev) => ev.some(e => e.type === 'lowBattery'), world);
  return { world, robot, events };
}

// ...and on until it has docked to charge.
function untilCharging() {
  const s = untilLow();
  const room = s.robot.queue[0];
  const cells = roomCells(s.robot, s.world, room);
  const edges = new Set(s.robot.edgeDone);
  const { events } = runUntil(s.robot, r => r.state === 'docked', s.world);
  return { ...s, room, cells, edges, homeEvents: events };
}

test('battery colours: green above 50, yellow above 15, red at 15 and below', () => {
  assert.equal(batteryColor(100), 'green');
  assert.equal(batteryColor(51), 'green');
  assert.equal(batteryColor(50), 'yellow');
  assert.equal(batteryColor(16), 'yellow');
  assert.equal(batteryColor(15), 'red');
  assert.equal(batteryColor(0), 'red');
});

test('the battery numbers are the agreed ones', () => {
  assert.equal(BATTERY_LOW, 15);
  assert.equal(DRIVE_SECONDS, 190);
  assert.equal(CHARGE_SECONDS, 7);
  assert.ok(Math.abs(CHARGE_RATE * 7 - 85) < 1e-9);
});

test('a new robot is full and the battery does not drain while docked, paused or asking for help', () => {
  const world = createWorld();
  const robot = createRobot();
  assert.equal(robot.battery, 100);
  run(robot, 5, world);
  assert.equal(robot.battery, 100);
  toggleRoom(robot, 'master');
  startCleaning(robot, [], world);
  run(robot, 1, world);
  togglePause(robot, [], world);
  const b = robot.battery;
  run(robot, 5, world);
  assert.equal(robot.battery, b);
  togglePause(robot, [], world);
  robot.help = true;
  run(robot, 5, world);
  assert.equal(robot.battery, b);
});

test('driving 19 seconds uses 10 %', () => {
  const world = createWorld();
  const robot = createRobot();
  toggleRoom(robot, 'master');
  startCleaning(robot, [], world);
  run(robot, 19, world);
  assert.ok(Math.abs(robot.battery - 90) < 0.3, String(robot.battery));
});

test('with every room picked in house order it cleans five rooms, then says battery low and goes home', () => {
  const { world, robot, events } = untilLow();
  assert.equal(events.filter(e => e.type === 'roomDone').length, 5);
  assert.equal(robot.state, 'returning');
  assert.equal(robot.queue[0], ROOMS[5].id);
  assert.equal(robot.resumeAfterCharge, true);
  const home = runUntil(robot, r => r.state === 'docked', world);
  assert.ok(!home.events.some(e => e.type === 'help'));
  const docked = home.events.find(e => e.type === 'docked');
  assert.equal(docked.charging, true);
  assert.ok(robot.battery > 0);
});

test('it charges to full in 7 seconds from 15 % and carries on where it left off', () => {
  const { world, robot, room, cells, edges } = untilCharging();
  const startLevel = robot.battery;
  const { t } = runUntil(robot, r => r.state !== 'docked', world);
  assert.ok(Math.abs(t - (100 - startLevel) / CHARGE_RATE) <= 0.15, `charged for ${t} s from ${startLevel}`);
  assert.equal(robot.current, room);
  assert.ok(robot.battery > 99);
  assert.ok(roomCells(robot, world, room) >= cells && cells > 0);
  for (const id of edges) assert.ok(robot.edgeDone.has(id), id);
});

test('all twelve rooms get cleaned in the end, going home to charge on the way', () => {
  const world = createWorld();
  const robot = createRobot();
  for (const r of ROOMS) toggleRoom(robot, r.id);
  startCleaning(robot, [], world);
  const { events } = runUntil(robot, r => r.state === 'docked' && !r.resumeAfterCharge && r.queue.length === 0 && !r.current, world, 1200);
  const done = new Set(events.filter(e => e.type === 'roomDone').map(e => e.roomId));
  assert.deepEqual(done, new Set(ROOMS.map(r => r.id)));
  assert.equal(events.filter(e => e.type === 'lowBattery').length, 2);
  assert.ok(!events.some(e => e.type === 'help'));
  assert.ok(events.every(e => e.battery >= 0));
});

test('pressing ▶ while it waits to resume does nothing', () => {
  const { world, robot } = untilCharging();
  run(robot, 1, world);
  assert.deepEqual(pressPlay(robot, [], world), []);
  assert.equal(robot.state, 'docked');
  assert.equal(robot.resumeAfterCharge, true);
});

test('🔌 while it charges cancels the automatic restart', () => {
  const { world, robot } = untilCharging();
  const queue = [...robot.queue];
  returnToCharge(robot, world);
  run(robot, 10, world);
  assert.equal(robot.state, 'docked');
  assert.equal(robot.battery, 100);
  assert.equal(robot.charging, false);
  assert.deepEqual(robot.queue, queue);
});

test('un-picking every room while it charges leaves it docked', () => {
  const { world, robot } = untilCharging();
  for (const id of [...robot.queue]) toggleRoom(robot, id);
  run(robot, 10, world);
  assert.equal(robot.state, 'docked');
  assert.equal(robot.battery, 100);
});

test('low battery with the way home shut asks for help, does not drain while waiting, and heads home after the door opens', () => {
  const world = createWorld();
  const robot = createRobot();
  toggleRoom(robot, 'living');
  startCleaning(robot, [], world);
  let since = null;
  runUntil(robot, (r, t) => {
    if (r.state === 'cleaning' && since === null) since = t;
    return since !== null && t - since > 3;
  }, world);
  robot.battery = 16;
  setClosedDoors(world, new Set(['dining|living']));
  const stuck = runUntil(robot, r => r.help, world);
  assert.ok(stuck.events.some(e => e.type === 'lowBattery'));
  assert.ok(stuck.events.some(e => e.type === 'help'));
  assert.equal(roomAt(robot.x, robot.y).id, 'living');
  const b = robot.battery;
  run(robot, 5, world);
  assert.equal(robot.battery, b);
  setClosedDoors(world, new Set());
  pressPlay(robot, [], world);
  assert.equal(robot.state, 'returning');
  assert.equal(robot.help, false);
  runUntil(robot, r => r.state === 'docked', world);
  assert.equal(robot.resumeAfterCharge, true);
});

test('the battery never goes below 0', () => {
  const world = createWorld();
  const robot = createRobot();
  toggleRoom(robot, 'master');
  startCleaning(robot, [], world);
  runUntil(robot, r => r.state === 'cleaning', world);
  run(robot, 5, world);
  returnToCharge(robot, world);
  robot.battery = 1;
  runUntil(robot, r => r.state === 'docked', world);
  assert.equal(robot.battery, 0);
  assert.equal(robot.resumeAfterCharge, false);
});

test('after 🔌 cancels the restart, ▶ still carries on where it left off', () => {
  const { world, robot, room, cells, edges } = untilCharging();
  returnToCharge(robot, world);
  run(robot, 10, world);
  pressPlay(robot, [], world);
  assert.equal(robot.current, room);
  assert.ok(roomCells(robot, world, room) >= cells && cells > 0);
  for (const id of edges) assert.ok(robot.edgeDone.has(id), id);
});

test('if a door shut while it charged blocks every room, it asks for help and ▶ after opening it carries on where it left off', () => {
  const { world, robot, room, cells } = untilCharging();
  toggleRoom(robot, 'dining'); // the dock's own room stays reachable
  setClosedDoors(world, new Set(['dining|hallway', 'dining|playroom', 'dining|kitchen', 'dining|living', 'dining|entry']));
  const { events } = runUntil(robot, r => r.help, world);
  assert.ok(events.some(e => e.type === 'help'));
  assert.equal(robot.state, 'docked');
  setClosedDoors(world, new Set());
  pressPlay(robot, [], world);
  assert.equal(robot.current, room);
  assert.ok(roomCells(robot, world, room) >= cells && cells > 0);
});

test('un-picking every room while it charges leaves it docked, even with confetti on the floor', () => {
  const { world, robot } = untilCharging();
  const pieces = [];
  const k = getRoom('kitchen').rect;
  sprinkle(pieces, k.x + k.w / 2, k.y + k.h / 2);
  for (const id of [...robot.queue]) toggleRoom(robot, id);
  const events = [];
  for (let t = 0; t < 10; t += DT) events.push(...stepRobot(robot, pieces, DT, world));
  assert.equal(robot.state, 'docked');
  assert.equal(robot.help, false);
  assert.ok(!events.some(e => e.type === 'help'));
});

test('a trip home from 🔌 that gets stuck on the way never sets off again by itself', () => {
  const world = createWorld();
  const robot = createRobot();
  toggleRoom(robot, 'living');
  startCleaning(robot, [], world);
  let since = null;
  runUntil(robot, (r, t) => {
    if (r.state === 'cleaning' && since === null) since = t;
    return since !== null && t - since > 3;
  }, world);
  returnToCharge(robot, world);
  togglePause(robot, [], world);
  robot.battery = 10;
  setClosedDoors(world, new Set(['dining|living']));
  pressPlay(robot, [], world);
  assert.equal(robot.help, true);
  setClosedDoors(world, new Set());
  pressPlay(robot, [], world);
  assert.equal(robot.state, 'returning');
  const { events } = runUntil(robot, r => r.state === 'docked', world);
  assert.equal(events.find(e => e.type === 'docked').charging, false);
  run(robot, 10, world);
  assert.equal(robot.state, 'docked');
});

test('the robot shows "Low battery, returning to charge" in a bubble all the way home, and only then', () => {
  const { world, robot } = untilLow();
  assert.deepEqual(speechLines(robot), ['Low battery,', 'returning to charge']);
  togglePause(robot, [], world);
  assert.deepEqual(speechLines(robot), ['Low battery,', 'returning to charge']);
  togglePause(robot, [], world);
  runUntil(robot, r => r.state === 'docked', world);
  assert.equal(speechLines(robot), null);
});

test('a trip home from 🔌 shows no bubble; being stuck shows the help bubble', () => {
  const world = createWorld();
  const robot = createRobot();
  toggleRoom(robot, 'master');
  startCleaning(robot, [], world);
  run(robot, 5, world);
  assert.equal(speechLines(robot), null);
  returnToCharge(robot, world);
  assert.equal(speechLines(robot), null);
  robot.help = true;
  assert.deepEqual(speechLines(robot), ['No route to destination.', 'Please help']);
});
