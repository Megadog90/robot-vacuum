import { MAP_BOUNDS, DOCK, roomAt } from './map.js';
import { sprinkle } from './confetti.js';
import { createRobot, toggleRoom, pickedOrder, returnToCharge, stepRobot, isBusy, pressPlay, canEditFurniture } from './robot.js';
import { batteryColor } from './battery.js';
import { doorAt, doorKey, robotInDoor, loadClosed, saveClosed, clearClosed } from './doors.js';
import { fitTransform, screenToMap } from './view.js';
import { drawFrame, createTrail, clearTrail, stampTrail, createShade, paintShade } from './render.js';
import { unlockAudio, playPickup, playTap, playChime, playBoop, playUhOh, playThunk, speakHelp, speakLowBattery } from './sound.js';
import { createWorld, setFurniture, setClosedDoors, explore, shadeMask } from './grid.js';
import { createPiece, pieceRect, turned, canPlace, slideOff } from './furniture.js';

const canvas = document.getElementById('map');
const ctx = canvas.getContext('2d');
const buttons = {
  confetti: document.getElementById('tool-confetti'),
  pick: document.getElementById('tool-pick'),
  furniture: document.getElementById('tool-furniture'),
  door: document.getElementById('tool-door'),
  reset: document.getElementById('reset'),
  charge: document.getElementById('charge'),
  clean: document.getElementById('clean'),
};

const tray = document.getElementById('tray');

const pieces = [];
const robot = createRobot();
// Saved data, or null where Safari won't even let the page look (cookies blocked).
function store() {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}
const world = createWorld([], loadClosed(store())); // closed doors stay closed across reloads
const trail = createTrail();
const shade = createShade();
let heading = robot.heading;
let tool = 'confetti';
let celebrate = null;
let view = fitTransform(MAP_BOUNDS, 1, 1);
let cssW = 1, cssH = 1, dpr = 1;

// ---- Layout ----
function resize() {
  const r = canvas.getBoundingClientRect();
  dpr = window.devicePixelRatio || 1;
  cssW = Math.max(1, r.width);
  cssH = Math.max(1, r.height);
  canvas.width = Math.round(cssW * dpr);
  canvas.height = Math.round(cssH * dpr);
  view = fitTransform(MAP_BOUNDS, cssW, cssH);
}
new ResizeObserver(resize).observe(canvas);
window.addEventListener('orientationchange', () => setTimeout(resize, 150));
resize();

// ---- Toolbar ----
function setTool(name) {
  tool = name;
  buttons.confetti.classList.toggle('active', name === 'confetti');
  buttons.pick.classList.toggle('active', name === 'pick');
  buttons.furniture.classList.toggle('active', name === 'furniture');
  buttons.door.classList.toggle('active', name === 'door');
  tray.classList.toggle('off', name !== 'furniture');
}
buttons.confetti.addEventListener('click', () => { setTool('confetti'); playTap(); });
buttons.pick.addEventListener('click', () => { setTool('pick'); playTap(); });
buttons.furniture.addEventListener('click', () => { setTool('furniture'); playTap(); });
buttons.door.addEventListener('click', () => { setTool('door'); playTap(); });

// ↺: a fresh start, exactly like a new page, with every door open.
buttons.reset.addEventListener('click', () => {
  clearClosed(store());
  location.reload();
});

// What the robot says and does that the player should hear about.
function handleEvents(events) {
  for (const ev of events) {
    if (ev.type === 'pickup') playPickup();
    if (ev.type === 'docked') {
      // Home only to charge: the party waits until the whole job is done.
      if (!ev.charging) {
        playChime();
        startCelebration(ev.collected);
      }
      refreshShade();
    }
    if (ev.type === 'lowBattery') speakLowBattery();
    if (ev.type === 'help') {
      playUhOh();
      speakHelp();
      refreshShade();
    }
  }
}

// ▶ starts cleaning; while the robot is out it becomes ⏸ (pause) and ▶ (resume).
// When the robot is stuck, ▶ tries again.
buttons.clean.addEventListener('click', () => {
  const wasOut = isBusy(robot);
  const events = pressPlay(robot, pieces, world);
  if (!wasOut && isBusy(robot)) {
    clearTrail(trail);
    celebrate = null;
  }
  playTap();
  handleEvents(events);
  refreshShade();
  updatePlayButton();
});

// "Pause me first": a little bounce on ⏸.
function pulsePlay() {
  buttons.clean.classList.remove('pulse');
  void buttons.clean.offsetWidth; // restart the animation
  buttons.clean.classList.add('pulse');
}
buttons.clean.addEventListener('animationend', () => buttons.clean.classList.remove('pulse'));

let playLabel = '';
function updatePlayButton() {
  const pausable = isBusy(robot) && !robot.paused && !robot.help;
  const label = pausable ? 'Pause' : robot.paused || robot.help ? 'Resume' : 'Clean';
  if (label === playLabel) return;
  playLabel = label;
  buttons.clean.textContent = pausable ? '⏸️' : '▶️';
  buttons.clean.setAttribute('aria-label', label);
  buttons.clean.title = label;
}
buttons.charge.addEventListener('click', () => {
  const events = returnToCharge(robot, world);
  playTap();
  handleEvents(events);
  updatePlayButton();
});

// ---- Furniture ----
let held = null; // { piece, ok } drawn under the finger, or gliding back
let wiggle = null; // { id, t }
let drag = null; // the piece being dragged from the tray or the floor
let glide = null; // a refused move sliding back

// The shaded floor follows what the robot can reach from where it is now.
function refreshShade() {
  paintShade(shade, world.grid, shadeMask(world.grid, explore(world.grid, robot.x, robot.y)));
}

function commitFurniture(list) {
  setFurniture(world, list);
  slideOff(pieces, list);
  refreshShade();
}

function pieceAt(p) {
  for (let i = world.furniture.length - 1; i >= 0; i--) {
    const f = world.furniture[i], r = pieceRect(f);
    if (p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h) return f;
  }
  return null;
}

function startDrag(e, piece, origin, grab) {
  drag = { pointerId: e.pointerId, piece: { ...piece }, origin, from: { x: piece.x, y: piece.y }, grab, sx: e.clientX, sy: e.clientY, moved: false };
}

function moveDrag(e) {
  if (!drag || drag.pointerId !== e.pointerId) return;
  if (Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) > 6) drag.moved = true;
  if (!drag.moved) return;
  const p = toMap(e);
  drag.piece.x = p.x + drag.grab.dx;
  drag.piece.y = p.y + drag.grab.dy;
  held = { piece: drag.piece, ok: canPlace(drag.piece, world.furniture, robot) === null };
}

function endDrag(e) {
  if (!drag || drag.pointerId !== e.pointerId) return;
  const d = drag;
  drag = null;
  held = null;
  if (e.type === 'pointercancel') return;
  // The robot may have set off while the piece was held (another finger on ▶).
  if (!canEditFurniture(robot)) {
    if (d.moved) {
      playBoop();
      if (d.origin === 'floor') glide = { piece: { ...d.piece }, from: { x: d.piece.x, y: d.piece.y }, to: d.from, t: time };
    } else {
      pulsePlay();
    }
    return;
  }
  if (d.origin === 'floor' && !d.moved) {
    // A tap turns the piece.
    const t = turned(world.furniture.find(f => f.id === d.piece.id));
    if (canPlace(t, world.furniture, robot) === null) {
      commitFurniture(world.furniture.map(f => (f.id === t.id ? t : f)));
      playTap();
    } else {
      playBoop();
      wiggle = { id: t.id, t: time };
    }
    return;
  }
  if (!d.moved) return; // a tap on the tray does nothing
  const overBar = e.clientY >= canvas.getBoundingClientRect().bottom;
  if (overBar || !roomAt(d.piece.x, d.piece.y)) {
    // Dropped on the toolbar or off the map: take it away.
    if (d.origin === 'floor') {
      commitFurniture(world.furniture.filter(f => f.id !== d.piece.id));
      playTap();
    }
    return;
  }
  if (canPlace(d.piece, world.furniture, robot) === null) {
    commitFurniture(d.origin === 'floor'
      ? world.furniture.map(f => (f.id === d.piece.id ? d.piece : f))
      : [...world.furniture, d.piece]);
    playTap();
    return;
  }
  playBoop();
  if (d.origin === 'floor') glide = { piece: { ...d.piece }, from: { x: d.piece.x, y: d.piece.y }, to: d.from, t: time };
}

window.addEventListener('pointermove', moveDrag);
window.addEventListener('pointerup', endDrag);
window.addEventListener('pointercancel', endDrag);

for (const b of tray.querySelectorAll('[data-kind]')) {
  b.addEventListener('pointerdown', e => {
    e.preventDefault();
    if (!canEditFurniture(robot)) {
      pulsePlay();
      return;
    }
    try { b.setPointerCapture(e.pointerId); } catch { /* fine without */ }
    startDrag(e, createPiece(b.dataset.kind, -1000, -1000), 'tray', { dx: 0, dy: 0 });
  });
}

// iOS needs a touch before it will play sound.
window.addEventListener('pointerdown', unlockAudio, { capture: true });
// Stop long-press menus and double-tap zoom on the toolbar.
document.addEventListener('contextmenu', e => e.preventDefault());
document.addEventListener('dblclick', e => e.preventDefault());

// ---- Touching the map ----
const lastSprinkle = new Map(); // pointerId -> time

function toMap(e) {
  const r = canvas.getBoundingClientRect();
  return screenToMap(view, e.clientX - r.left, e.clientY - r.top);
}

canvas.addEventListener('pointerdown', e => {
  e.preventDefault();
  try { canvas.setPointerCapture(e.pointerId); } catch { /* capture is a nicety, never block play */ }
  const p = toMap(e);
  if (tool === 'furniture') {
    const hit = pieceAt(p);
    if (!hit) return;
    if (!canEditFurniture(robot)) {
      pulsePlay();
      return;
    }
    startDrag(e, hit, 'floor', { dx: hit.x - p.x, dy: hit.y - p.y });
  } else if (tool === 'door') {
    tapDoor(p);
  } else if (tool === 'confetti') {
    sprinkleAt(p);
    lastSprinkle.set(e.pointerId, performance.now());
  } else {
    const room = roomAt(p.x, p.y);
    if (room) {
      toggleRoom(robot, room.id);
      playTap();
    }
  }
});

canvas.addEventListener('pointermove', e => {
  if (tool !== 'confetti' || !lastSprinkle.has(e.pointerId)) return;
  const now = performance.now();
  if (now - lastSprinkle.get(e.pointerId) < 40) return;
  lastSprinkle.set(e.pointerId, now);
  sprinkleAt(toMap(e));
});

// Close or open the door under the finger. Only while the robot is still, and never
// shut on the robot.
function tapDoor(p) {
  const d = doorAt(p.x, p.y);
  if (!d) return;
  if (!canEditFurniture(robot)) {
    pulsePlay();
    playUhOh();
    return;
  }
  const key = doorKey(d);
  const closed = new Set(world.closed);
  if (closed.has(key)) {
    closed.delete(key);
  } else {
    if (robotInDoor(d, robot)) {
      playUhOh();
      return;
    }
    closed.add(key);
  }
  setClosedDoors(world, closed);
  saveClosed(store(), closed);
  playThunk();
  refreshShade();
}

// Confetti that lands on furniture slides off it.
function sprinkleAt(p) {
  const added = sprinkle(pieces, p.x, p.y);
  slideOff(pieces, world.furniture, pieces.length - added);
}

const endPointer = e => lastSprinkle.delete(e.pointerId);
canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);

// ---- Battery bar ----
const batteryEl = document.getElementById('battery');
const batteryFill = batteryEl.querySelector('.fill');
const batteryPct = batteryEl.querySelector('.pct');
let batteryShown = '';
function updateBattery() {
  const pct = Math.round(robot.battery);
  const look = `${pct}|${robot.charging}`;
  if (look === batteryShown) return;
  batteryShown = look;
  batteryFill.style.width = `${pct}%`;
  batteryPct.textContent = `${pct}%`;
  batteryEl.className = `${batteryColor(pct)}${robot.charging ? ' charging' : ''}`;
  batteryEl.setAttribute('aria-label', `Battery ${pct}%${robot.charging ? ', charging' : ''}`);
}
updateBattery();
refreshShade(); // doors remembered from last time may already shut rooms off

// ---- Celebration ----
const SPARK_COLORS = ['#ff4d6d', '#ffb703', '#3a86ff', '#8338ec', '#06d6a0'];

function startCelebration(collected) {
  const sparks = [];
  for (let i = 0; i < 50; i++) {
    const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.2;
    const v = 40 + Math.random() * 80;
    sparks.push({
      x: DOCK.x, y: DOCK.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v,
      life: 1, color: SPARK_COLORS[i % SPARK_COLORS.length],
    });
  }
  celebrate = { sparks, collected, timeLeft: 2.5 };
}

function updateCelebration(dt) {
  if (!celebrate) return;
  celebrate.timeLeft -= dt;
  for (const s of celebrate.sparks) {
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    s.vy += 120 * dt;
    s.life -= dt / 2.5;
  }
  if (celebrate.timeLeft <= 0) celebrate = null;
}

// ---- Game loop ----
function turnToward(current, target, maxStep) {
  let d = target - current;
  d = Math.atan2(Math.sin(d), Math.cos(d));
  return current + Math.max(-maxStep, Math.min(maxStep, d));
}

let last = performance.now();
let time = 0;

function frame(now) {
  requestAnimationFrame(frame); // first, so one bad frame can never freeze the game
  // Catch up in small steps so a slow frame rate doesn't slow the robot down.
  const dt = Math.min(0.25, (now - last) / 1000);
  last = now;
  time += dt;

  for (let left = dt; left > 1e-6; left -= 0.05) {
    handleEvents(stepRobot(robot, pieces, Math.min(0.05, left), world));
    if (robot.state === 'cleaning' || robot.state === 'tidying') stampTrail(trail, robot.x, robot.y);
  }
  heading = turnToward(heading, robot.heading, dt * 10);
  updatePlayButton();
  updateBattery();
  updateCelebration(dt);
  if (wiggle && time - wiggle.t > 0.3) wiggle = null;
  if (glide) {
    const k = Math.min(1, (time - glide.t) / 0.2);
    glide.piece.x = glide.from.x + (glide.to.x - glide.from.x) * k;
    glide.piece.y = glide.from.y + (glide.to.y - glide.from.y) * k;
    if (k >= 1) glide = null;
  }

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, cssW, cssH);
  drawFrame(ctx, view, {
    robot, heading, pieces, trail, celebrate, time, shade, wiggle,
    furniture: world.furniture,
    closed: world.closed,
    showTurn: tool === 'furniture',
    held: held || (glide && { piece: glide.piece, ok: false }),
    order: pickedOrder(robot),
  });
}
requestAnimationFrame(frame);
