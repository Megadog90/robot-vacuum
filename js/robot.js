import { ROOMS, DOCK, ROBOT_R, roomAt } from './map.js';
import { edgeLap, coverLanes } from './path.js';
import { createWorld, explore, reachable, routeTo, pickupCell, startCell, connect, cellCenter, CELL, MAP_ORIGIN } from './grid.js';
import { collect, countIn, PICKUP_R } from './confetti.js';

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

// Pause or resume. Only means something while the robot is out.
export function togglePause(robot) {
  robot.paused = isBusy(robot) ? !robot.paused : false;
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

export function startCleaning(robot, pieces, world = defaultWorld()) {
  const events = [];
  if (robot.state !== 'docked' && robot.state !== 'returning') return events;
  if (robot.queue.length === 0) {
    robot.queue = ROOMS.filter(r => countIn(pieces, r.id) > 0).map(r => r.id);
  }
  if (robot.queue.length === 0) return events;
  if (robot.state === 'docked' || !robot.cleaned) {
    robot.cleaned = new Uint8Array(world.grid.open.length);
    robot.edgeDone = new Set();
  }
  robot.collected = 0;
  goToNextRoom(robot, world, events);
  return events;
}

// Stop and drive back to the dock. The picked rooms are kept, so ▶ carries on with them.
export function returnToCharge(robot, world = defaultWorld()) {
  const events = [];
  if (robot.state === 'docked') return events;
  robot.paused = false;
  if (robot.current) robot.queue.unshift(robot.current);
  robot.current = null;
  planReturn(robot, world);
  return events;
}

function planReturn(robot, world) {
  const { grid } = world;
  const ex = explore(grid, robot.x, robot.y);
  const route = routeTo(grid, ex, robot, startCell(grid, DOCK.x, DOCK.y)) ?? [];
  robot.waypoints = [...route, { x: DOCK.x, y: DOCK.y, roomId: DOCK.roomId }];
  robot.state = 'returning';
  planned(robot, world);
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

function goToNextRoom(robot, world, events) {
  if (robot.queue.length === 0) {
    planReturn(robot, world);
    return;
  }
  robot.current = robot.queue.shift();
  planTravel(robot, world);
}

function planTravel(robot, world) {
  const { grid } = world;
  const ex = explore(grid, robot.x, robot.y);
  robot.waypoints = routeTo(grid, ex, robot, nearestCellIn(grid, ex, robot.current)) ?? [];
  robot.state = 'traveling';
  planned(robot, world);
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
      robot.current = null;
      goToNextRoom(robot, world, events);
      return;
    case 'returning':
      robot.state = 'docked';
      robot.waypoints = [];
      robot.heading = -Math.PI / 2;
      events.push({ type: 'docked', collected: robot.collected });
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

// Advance the robot by dt seconds. Returns the events that happened.
export function stepRobot(robot, pieces, dt, world = defaultWorld()) {
  const events = [];
  if (robot.state === 'docked' || robot.paused) return events;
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
