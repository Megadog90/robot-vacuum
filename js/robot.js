import { ROOMS, DOCK, ROBOT_R, getRoom, roomAt } from './map.js';
import { zigzag, edgeLoop, travelPath } from './path.js';
import { collect, countIn, nearestIn, PICKUP_R } from './confetti.js';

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
  };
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

export function startCleaning(robot, pieces) {
  if (robot.state !== 'docked' && robot.state !== 'returning') return;
  if (robot.queue.length === 0) {
    robot.queue = ROOMS.filter(r => countIn(pieces, r.id) > 0).map(r => r.id);
  }
  if (robot.queue.length === 0) return;
  robot.collected = 0;
  goToNextRoom(robot);
}

// Stop and drive back to the dock. The picked rooms are kept, so ▶ carries on with them.
export function returnToCharge(robot) {
  if (robot.state === 'docked') return;
  robot.paused = false;
  if (robot.current) robot.queue.unshift(robot.current);
  robot.current = null;
  robot.waypoints = [
    ...travelPath(robot, robot.roomId, DOCK.roomId),
    { x: DOCK.x, y: DOCK.y, roomId: DOCK.roomId },
  ];
  robot.state = 'returning';
}

function goToNextRoom(robot) {
  if (robot.queue.length === 0) {
    returnToCharge(robot);
    return;
  }
  robot.current = robot.queue.shift();
  robot.waypoints = travelPath(robot, robot.roomId, robot.current);
  robot.state = 'traveling';
}

// Called when the robot has reached its last waypoint: decide what to do next.
function arrive(robot, pieces, events) {
  switch (robot.state) {
    case 'traveling':
      robot.roomId = robot.current;
      {
        // Edges first, then the zigzag, both from the corner nearest the door.
        const room = getRoom(robot.current);
        const loop = edgeLoop(room, robot);
        robot.waypoints = [...loop, ...zigzag(room, loop[0])];
      }
      robot.state = 'cleaning';
      return;
    case 'cleaning':
    case 'tidying': {
      const p = nearestIn(pieces, robot.current, robot.x, robot.y);
      if (p) {
        const r = getRoom(robot.current).rect;
        robot.waypoints = [{
          x: Math.min(Math.max(p.x, r.x + ROBOT_R), r.x + r.w - ROBOT_R),
          y: Math.min(Math.max(p.y, r.y + ROBOT_R), r.y + r.h - ROBOT_R),
        }];
        robot.state = 'tidying';
        return;
      }
      events.push({ type: 'roomDone', roomId: robot.current });
      robot.current = null;
      goToNextRoom(robot);
      return;
    }
    case 'returning':
      robot.state = 'docked';
      robot.waypoints = [];
      robot.heading = -Math.PI / 2;
      events.push({ type: 'docked', collected: robot.collected });
      return;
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
export function stepRobot(robot, pieces, dt) {
  const events = [];
  if (robot.state === 'docked' || robot.paused) return events;
  let budget = SPEED * dt;
  for (let guard = 0; guard < 50; guard++) {
    if (robot.waypoints.length === 0) {
      arrive(robot, pieces, events);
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
    } else {
      robot.x += (dx / dist) * budget;
      robot.y += (dy / dist) * budget;
      budget = 0;
    }
    pickUp(robot, pieces, events);
  }
  return events;
}
