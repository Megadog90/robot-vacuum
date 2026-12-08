import { ROOMS, DOCK, ROBOT_R, roomAt } from './map.js';
import { edgeLap, coverLanes } from './path.js';
import { createWorld, explore, reachable, routeTo, pickupCell, startCell, connect, cellCenter, CELL, MAP_ORIGIN } from './grid.js';
import { collect, countIn, PICKUP_R } from './confetti.js';
import { BATTERY_LOW, DRAIN_RATE, CHARGE_RATE } from './battery.js';

export const SPEED = 60; // map units per second; Conrad's edge lap + zigzag ≈ 1730 units ≈ 29 s

export function createRobot() {
  return {
    x: DOCK.x,
    y: DOCK.y,
    heading: -Math.PI / 2,
    state: 'docked', // docked | traveling | cleaning | tidying | returning
    roomId: DOCK.roomId,
    current: null,
    queue: [],
    waypoints: [],
    collected: 0,
    paused: false,
    cleaned: null, // grid cells its body has covered while cleaning, this run
    edgeDone: new Set(), // rooms whose edge lap is done, this run
    planWorld: null,
    planVersion: -1,
    help: false, // stuck: "No route to destination. Please help"
    blocked: new Set(), // picked rooms it could not get to when it last planned
    unfinished: null, // the room just finished with confetti left out of reach
    battery: 100, // %
    charging: false,
    resumeAfterCharge: false, // came home on low battery: set off again once full
    keepProgress: false, // the job was cut short by low battery: the next start carries on
  };
}

let fallbackWorld = null;
function defaultWorld() {
  return (fallbackWorld ??= createWorld());
}

function planned(robot, world) {
  robot.planWorld = world;
  robot.planVersion = world.version;
}

// Out of the dock and on a job (cleaning or heading home).
export function isBusy(robot) {
  return robot.state !== 'docked';
}

// Furniture may only move while the robot is still.
export function canEditFurniture(robot) {
  return robot.state === 'docked' || robot.paused || robot.help;
}

// Pause or resume. Only means something while the robot is out. Resuming after the
// furniture changed works out a new way from where it is.
export function togglePause(robot, pieces = [], world = defaultWorld()) {
  const events = [];
  if (!isBusy(robot) || robot.help) {
    robot.paused = false;
    return events;
  }
  robot.paused = !robot.paused;
  if (!robot.paused && (robot.planWorld !== world || robot.planVersion !== world.version)) {
    replan(robot, pieces, world, events);
  }
  return events;
}

function replan(robot, pieces, world, events) {
  switch (robot.state) {
    case 'traveling':
      robot.queue.unshift(robot.current);
      robot.current = null;
      nextLeg(robot, world, events, false);
      return;
    case 'cleaning':
      planRoom(robot, world);
      return;
    case 'tidying':
      robot.waypoints = [];
      planned(robot, world);
      return;
    case 'returning':
      planReturn(robot, world, events);
      return;
  }
}

// ▶: start, pause, resume, or (when stuck) try again.
export function pressPlay(robot, pieces, world = defaultWorld()) {
  if (robot.help) {
    robot.help = false;
    if (robot.state === 'docked') return startCleaning(robot, pieces, world);
    const events = [];
    if (robot.battery <= BATTERY_LOW) {
      // Low on battery: the way is open again, so go and charge first. (Only a
      // low-battery trip sets off again by itself; goHomeLow already said so.)
      planReturn(robot, world, events);
      return events;
    }
    nextLeg(robot, world, events, false);
    return events;
  }
  if (robot.state === 'docked' && robot.resumeAfterCharge) return []; // it sets off by itself when full
  if (isBusy(robot)) return togglePause(robot, pieces, world);
  return startCleaning(robot, pieces, world);
}

// Stop and say "No route to destination. Please help". The job is kept.
function enterHelp(robot, events) {
  if (robot.current) robot.queue.unshift(robot.current);
  if (robot.unfinished && !robot.queue.includes(robot.unfinished)) robot.queue.unshift(robot.unfinished);
  robot.unfinished = null;
  robot.current = null;
  robot.help = true;
  robot.paused = false;
  robot.waypoints = [];
  events.push({ type: 'help' });
}

// Pick or un-pick a room. The room being cleaned right now is always finished.
export function toggleRoom(robot, roomId) {
  if (roomId === robot.current) return;
  const i = robot.queue.indexOf(roomId);
  if (i >= 0) robot.queue.splice(i, 1);
  else robot.queue.push(roomId);
}

export function pickedOrder(robot) {
  return robot.current ? [robot.current, ...robot.queue] : [...robot.queue];
}

// resume: carrying on after charging, so keep the floor and edge laps already done.
export function startCleaning(robot, pieces, world = defaultWorld(), { resume = false } = {}) {
  const events = [];
  if (robot.state !== 'docked' && robot.state !== 'returning') return events;
  robot.help = false;
  if (robot.queue.length === 0) {
    if (pieces.length === 0) return events;
    // Only rooms with confetti it can actually get to.
    const ex = explore(world.grid, robot.x, robot.y);
    const ok = new Set();
    for (const p of pieces) if (!ok.has(p.roomId) && pickupCell(world.grid, ex, p) >= 0) ok.add(p.roomId);
    robot.queue = ROOMS.filter(r => ok.has(r.id)).map(r => r.id);
    if (robot.queue.length === 0) {
      enterHelp(robot, events);
      return events;
    }
  }
  const keep = (resume || robot.keepProgress) && robot.cleaned;
  if (!keep && (robot.state === 'docked' || !robot.cleaned)) {
    robot.cleaned = new Uint8Array(world.grid.open.length);
    robot.edgeDone = new Set();
  }
  if (!keep) robot.collected = 0;
  nextLeg(robot, world, events, robot.state === 'docked');
  robot.keepProgress = Boolean(keep && robot.help); // still stuck: the next try carries on too
  return events;
}

// Stop and drive back to the dock. The picked rooms are kept, so ▶ carries on with them.
export function returnToCharge(robot, world = defaultWorld()) {
  const events = [];
  robot.resumeAfterCharge = false;
  if (robot.state === 'docked') {
    robot.help = false;
    return events;
  }
  robot.paused = false;
  robot.help = false;
  if (robot.current) robot.queue.unshift(robot.current);
  robot.current = null;
  planReturn(robot, world, events);
  return events;
}

// Head for the dock, or ask for help if there is no way there.
function planReturn(robot, world, events, ex = explore(world.grid, robot.x, robot.y)) {
  const route = routeTo(world.grid, ex, robot, startCell(world.grid, DOCK.x, DOCK.y));
  planned(robot, world);
  if (!route) {
    enterHelp(robot, events);
    return;
  }
  robot.waypoints = [...route, { x: DOCK.x, y: DOCK.y, roomId: DOCK.roomId }];
  robot.state = 'returning';
}

// The reachable cell of a room with the shortest drive, or -1.
function nearestCellIn(grid, ex, roomId) {
  const k = ROOMS.findIndex(r => r.id === roomId);
  let best = -1;
  for (let i = 0; i < grid.room.length; i++) {
    if (grid.room[i] === k && reachable(ex, i) && (best < 0 || ex.dist[i] < ex.dist[best])) best = i;
  }
  return best;
}

// Go to the first picked room it can get to. Rooms it can't are kept (and badged ⛔).
// Nothing left to reach: home, or, if it was only just setting off or can't get home,
// ask for help.
function nextLeg(robot, world, events, starting) {
  const { grid } = world;
  const ex = explore(grid, robot.x, robot.y);
  robot.blocked = new Set();
  for (let i = 0; i < robot.queue.length; i++) {
    const id = robot.queue[i];
    const goal = nearestCellIn(grid, ex, id);
    if (goal < 0) {
      robot.blocked.add(id);
      continue;
    }
    for (const rest of robot.queue.slice(i + 1)) if (nearestCellIn(grid, ex, rest) < 0) robot.blocked.add(rest);
    robot.queue.splice(i, 1);
    robot.current = id;
    robot.waypoints = routeTo(grid, ex, robot, goal) ?? [];
    robot.state = 'traveling';
    planned(robot, world);
    return;
  }
  if (starting) {
    planned(robot, world);
    enterHelp(robot, events);
    return;
  }
  planReturn(robot, world, events, ex);
}

// Edge lap (unless done already this run), then lanes over the floor not yet cleaned.
function planRoom(robot, world) {
  const { grid } = world;
  const ex = explore(grid, robot.x, robot.y);
  const here = { x: robot.x, y: robot.y };
  const lap = robot.edgeDone.has(robot.current) ? [] : edgeLap(grid, ex, robot.current, here).map(p => ({ ...p }));
  if (lap.length) lap[lap.length - 1].mark = 'edge';
  const lanes = coverLanes(grid, ex, robot.current, lap.length ? lap[0] : here, robot.cleaned);
  robot.waypoints = connect(grid, [here, ...lap, ...lanes]).slice(1);
  robot.state = 'cleaning';
  planned(robot, world);
}

// Drive to the nearest piece in this room that can be reached. False if there is none.
function planTidy(robot, pieces, world) {
  const { grid } = world;
  const mine = pieces.filter(p => p.roomId === robot.current);
  if (mine.length === 0) return false;
  mine.sort((a, b) => Math.hypot(a.x - robot.x, a.y - robot.y) - Math.hypot(b.x - robot.x, b.y - robot.y));
  const ex = explore(grid, robot.x, robot.y);
  for (const p of mine) {
    const cell = pickupCell(grid, ex, p);
    if (cell < 0) continue;
    const route = routeTo(grid, ex, robot, cell);
    if (!route) continue;
    robot.waypoints = route.length ? route : [cellCenter(grid, cell)];
    robot.state = 'tidying';
    planned(robot, world);
    return true;
  }
  return false;
}

// Called when the robot has reached its last waypoint: decide what to do next.
function arrive(robot, pieces, events, world) {
  switch (robot.state) {
    case 'traveling':
      robot.roomId = robot.current;
      planRoom(robot, world);
      return;
    case 'cleaning':
    case 'tidying':
      if (planTidy(robot, pieces, world)) return;
      events.push({ type: 'roomDone', roomId: robot.current });
      // Confetti it couldn't reach: if it turns out to be trapped, this room is kept
      // picked so ▶ finishes it once a way is opened.
      robot.unfinished = countIn(pieces, robot.current) > 0 ? robot.current : null;
      robot.current = null;
      nextLeg(robot, world, events, false);
      robot.unfinished = null;
      return;
    case 'returning':
      robot.state = 'docked';
      robot.waypoints = [];
      robot.heading = -Math.PI / 2;
      events.push({ type: 'docked', collected: robot.collected, charging: robot.resumeAfterCharge });
      return;
  }
}

// Remember the floor under the robot as cleaned (cells of this room within its body).
function markCleaned(robot, grid) {
  if (!robot.cleaned || !robot.current) return;
  const k = ROOMS.findIndex(r => r.id === robot.current);
  const span = Math.ceil(ROBOT_R / CELL);
  const c0 = Math.floor((robot.x - MAP_ORIGIN.x) / CELL), r0 = Math.floor((robot.y - MAP_ORIGIN.y) / CELL);
  for (let r = r0 - span; r <= r0 + span; r++) {
    for (let c = c0 - span; c <= c0 + span; c++) {
      if (c < 0 || r < 0 || c >= grid.cols || r >= grid.rows) continue;
      const i = r * grid.cols + c;
      if (grid.room[i] !== k) continue;
      const p = cellCenter(grid, i);
      if (Math.hypot(p.x - robot.x, p.y - robot.y) <= ROBOT_R) robot.cleaned[i] = 1;
    }
  }
}

function pickUp(robot, pieces, events) {
  const here = roomAt(robot.x, robot.y);
  const n = collect(pieces, robot.x, robot.y, PICKUP_R, here ? here.id : null);
  if (n > 0) {
    robot.collected += n;
    events.push({ type: 'pickup', count: n });
  }
}

// On the dock: charge, and after a low-battery trip set off again once full.
function charge(robot, pieces, dt, world) {
  robot.battery = Math.min(100, robot.battery + CHARGE_RATE * dt);
  robot.charging = robot.battery < 100;
  if (robot.charging || !robot.resumeAfterCharge) return [];
  robot.resumeAfterCharge = false;
  if (robot.queue.length === 0) return []; // every room un-picked while it charged: stay home
  return startCleaning(robot, pieces, world, { resume: true });
}

// "Low battery, returning to charge": keep the job and the floor done, and go home.
function goHomeLow(robot, world, events) {
  events.push({ type: 'lowBattery' });
  robot.resumeAfterCharge = true;
  robot.keepProgress = true;
  if (robot.current) robot.queue.unshift(robot.current);
  robot.current = null;
  planReturn(robot, world, events);
}

const OUT_CLEANING = new Set(['traveling', 'cleaning', 'tidying']);

// Advance the robot by dt seconds. Returns the events that happened.
export function stepRobot(robot, pieces, dt, world = defaultWorld()) {
  if (robot.state === 'docked') return charge(robot, pieces, dt, world);
  const events = [];
  robot.charging = false;
  if (robot.paused || robot.help) return events;
  robot.battery = Math.max(0, robot.battery - DRAIN_RATE * dt);
  if (robot.battery <= BATTERY_LOW && OUT_CLEANING.has(robot.state)) {
    goHomeLow(robot, world, events);
    if (robot.help) return events;
  }
  let budget = SPEED * dt;
  for (let guard = 0; guard < 50; guard++) {
    if (robot.waypoints.length === 0) {
      arrive(robot, pieces, events, world);
      if (robot.state === 'docked') break;
      continue;
    }
    if (budget <= 0) break;
    const wp = robot.waypoints[0];
    const dx = wp.x - robot.x, dy = wp.y - robot.y;
    const dist = Math.hypot(dx, dy);
    if (dist > 1e-9) robot.heading = Math.atan2(dy, dx);
    if (dist <= budget) {
      robot.x = wp.x;
      robot.y = wp.y;
      budget -= dist;
      robot.waypoints.shift();
      if (wp.roomId) robot.roomId = wp.roomId;
      if (wp.mark === 'edge' && robot.current) robot.edgeDone.add(robot.current);
    } else {
      robot.x += (dx / dist) * budget;
      robot.y += (dy / dist) * budget;
      budget = 0;
    }
    pickUp(robot, pieces, events);
    if (robot.state === 'cleaning' || robot.state === 'tidying') markCleaned(robot, world.grid);
  }
  return events;
}
