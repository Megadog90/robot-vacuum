// A frozen copy of the house layout from before it was retraced, for the map editor's tests,
// so they check the editor's behaviour without breaking whenever js/map.js is retraced.
// The family's floor plan, in "map units" (pixels of the phone screenshot).

export const ROBOT_R = 9;
export const DOOR_HALF = 15;
export const MAP_BOUNDS = { x: 60, y: 355, w: 530, h: 715 };

const PINK = '#f2a9a9', BLUE = '#9ccfee', YELLOW = '#f7d68a', GREEN = '#9edcbf';

const room = (id, name, color, icon, x, y, w, h) => ({ id, name, color, icon, rect: { x, y, w, h } });

export const ROOMS = [
  room('master', 'Master', PINK, '🛏️', 268, 365, 164, 140),
  room('office', 'Office', BLUE, '📚', 432, 365, 105, 140),
  room('bathroom', 'Bathroom', BLUE, '🛁', 283, 505, 105, 160),
  room('laundry', 'Laundry', YELLOW, '🧺', 283, 665, 105, 83),
  room('hallway', 'Hallway', GREEN, '🚪', 388, 505, 47, 243),
  room('guest', 'Guest', YELLOW, '🛏️', 435, 505, 143, 135),
  room('conrad', 'Conrad', PINK, '🧒', 435, 640, 143, 130),
  room('playroom', 'Playroom', GREEN, '🧸', 435, 770, 143, 145),
  room('kitchen', 'Kitchen', BLUE, '🍳', 98, 748, 72, 162),
  room('dining', 'Dining', PINK, '🍽️', 170, 748, 265, 162),
  room('living', 'Living', GREEN, '🛋️', 70, 910, 135, 150),
  room('entry', 'Entry', YELLOW, '🚪', 205, 910, 103, 150),
];

// half = half the width of the opening.
const door = (a, b, x, y, wall, half = DOOR_HALF) => ({ a, b, x, y, wall, half });

export const DOORS = [
  door('office', 'master', 432, 470, 'v'),
  door('master', 'hallway', 411, 505, 'h'),
  door('bathroom', 'hallway', 388, 600, 'v'),
  door('laundry', 'hallway', 388, 706, 'v'),
  door('hallway', 'dining', 411, 748, 'h'),
  door('guest', 'hallway', 435, 580, 'v'),
  door('conrad', 'hallway', 435, 700, 'v'),
  door('playroom', 'dining', 435, 840, 'v'),
  door('kitchen', 'dining', 170, 893, 'v'),     // bottom right of the kitchen
  door('living', 'dining', 187.5, 910, 'h'),   // the living room's only way in, top right, into dining
  door('entry', 'dining', 256.5, 910, 'h', 51.5), // entry is wide open along its top
];

export const DOCK = { x: 300, y: 762, roomId: 'dining' };

const byId = new Map(ROOMS.map(r => [r.id, r]));

export function getRoom(id) {
  return byId.get(id);
}

export function roomAt(x, y) {
  for (const r of ROOMS) {
    const { x: rx, y: ry, w, h } = r.rect;
    if (x >= rx && x <= rx + w && y >= ry && y <= ry + h) return r;
  }
  return null;
}

export function doorBetween(aId, bId) {
  return DOORS.find(d => (d.a === aId && d.b === bId) || (d.a === bId && d.b === aId)) ?? null;
}
