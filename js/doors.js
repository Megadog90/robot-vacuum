// Doors the player can close: naming them, finding the one under a finger, and
// remembering which are closed on this iPad.
import { DOORS, ROBOT_R } from './map.js';

export const DOOR_TAP = 24; // map units: a finger-sized target around each opening
export const STORAGE_KEY = 'vacuum-closed-doors';

// Every doorway joins a different pair of rooms, so the pair names the door.
export function doorKey(d) {
  return [d.a, d.b].sort().join('|');
}

// Offsets of (x, y) from a door's centre, along its wall and across it.
function offsets(d, x, y) {
  return d.wall === 'v' ? { along: y - d.y, across: x - d.x } : { along: x - d.x, across: y - d.y };
}

// The door whose opening is nearest (x, y), within DOOR_TAP; null if none.
export function doorAt(x, y) {
  let best = null, bestDist = DOOR_TAP;
  for (const d of DOORS) {
    const { along, across } = offsets(d, x, y);
    const past = Math.max(0, Math.abs(along) - d.half);
    const dist = Math.hypot(past, across);
    if (dist <= bestDist) {
      best = d;
      bestDist = dist;
    }
  }
  return best;
}

// Is the robot's body in the opening (so the door can't be shut on it)?
export function robotInDoor(d, robot) {
  const { along, across } = offsets(d, robot.x, robot.y);
  return Math.abs(across) < ROBOT_R + 2 && Math.abs(along) < d.half + ROBOT_R;
}

export function loadClosed(storage) {
  try {
    const list = JSON.parse(storage.getItem(STORAGE_KEY));
    if (!Array.isArray(list)) return new Set();
    const known = new Set(DOORS.map(doorKey));
    return new Set(list.filter(k => known.has(k)));
  } catch {
    return new Set();
  }
}

export function saveClosed(storage, closed) {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify([...closed]));
  } catch { /* private browsing: doors just won't be remembered */ }
}

export function clearClosed(storage) {
  try {
    storage.removeItem(STORAGE_KEY);
  } catch { /* nothing to forget */ }
}
