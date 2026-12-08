// The family's floor plan, in "map units" (pixels of the phone screenshot).

export const ROBOT_R = 9;
export const DOOR_HALF = 15;
export const MAP_BOUNDS = { x: 60, y: 355, w: 530, h: 715 };

const PINK = '#f2a9a9', BLUE = '#9ccfee', YELLOW = '#f7d68a', GREEN = '#9edcbf';

const room = (id, name, color, icon, x, y, w, h) => ({ id, name, color, icon, rect: { x, y, w, h } });

export const ROOMS = [
  room('master', 'Master', PINK, '🛏️', 268, 365, 164, 140),
  room('office', 'Office', BLUE, '📚', 432, 365, 105, 140),
  room('bathroom', 'Bathroom', BLUE, '🛁', 283, 505, 105, 174),
  room('laundry', 'Laundry', YELLOW, '🧺', 283, 679, 105, 58),
  room('hallway', 'Hallway', GREEN, '🚪', 388, 505, 44, 232),
  room('guest', 'Guest', YELLOW, '🛏️', 432, 505, 146, 135),
  room('conrad', 'Conrad', PINK, '🧒', 432, 640, 146, 130),
  room('playroom', 'Playroom', GREEN, '🧸', 432, 770, 146, 137),
  room('kitchen', 'Kitchen', BLUE, '🍳', 104, 762, 64, 145),
  room('dining', 'Dining', PINK, '🍽️', 168, 737, 264, 170),
  room('living', 'Living', GREEN, '🛋️', 81, 907, 124, 112),
  room('entry', 'Entry', YELLOW, '🚪', 205, 907, 103, 113),
];

// half = half the width of the opening.
const door = (a, b, x, y, wall, half = DOOR_HALF) => ({ a, b, x, y, wall, half });

export const DOORS = [
  door('office', 'master', 432, 435.5, 'v', 35.5),
  door('master', 'hallway', 410, 505, 'h', 22),
  door('bathroom', 'hallway', 388, 655.5, 'v', 23.5),
  door('laundry', 'hallway', 388, 705.5, 'v'),
  door('hallway', 'dining', 410, 737, 'h', 22),
  door('guest', 'hallway', 432, 620, 'v', 20),
  door('conrad', 'hallway', 432, 663, 'v', 23),
  door('playroom', 'dining', 432, 804.5, 'v', 22.5),
  door('kitchen', 'dining', 168, 880.5, 'v', 26.5), // bottom right of the kitchen
  door('living', 'dining', 186, 907, 'h', 18),      // the living room's only way in, top right, into dining
  door('entry', 'dining', 256.5, 907, 'h', 51.5),   // entry is wide open along its top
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
