import { MAP_BOUNDS, DOCK, roomAt } from './map.js';
import { sprinkle } from './confetti.js';
import { createRobot, toggleRoom, pickedOrder, startCleaning, returnToCharge, stepRobot, togglePause, isBusy } from './robot.js';
import { fitTransform, screenToMap } from './view.js';
import { drawFrame, createTrail, clearTrail, stampTrail } from './render.js';
import { unlockAudio, playPickup, playTap, playChime } from './sound.js';

const canvas = document.getElementById('map');
const ctx = canvas.getContext('2d');
const buttons = {
  confetti: document.getElementById('tool-confetti'),
  pick: document.getElementById('tool-pick'),
  charge: document.getElementById('charge'),
  clean: document.getElementById('clean'),
};

const pieces = [];
const robot = createRobot();
const trail = createTrail();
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
}
buttons.confetti.addEventListener('click', () => { setTool('confetti'); playTap(); });
buttons.pick.addEventListener('click', () => { setTool('pick'); playTap(); });
// ▶ starts cleaning; while the robot is out it becomes ⏸ (pause) and ▶ (resume).
buttons.clean.addEventListener('click', () => {
  if (isBusy(robot)) {
    togglePause(robot);
  } else {
    startCleaning(robot, pieces);
    if (isBusy(robot)) {
      clearTrail(trail);
      celebrate = null;
    }
  }
  playTap();
  updatePlayButton();
});

let playLabel = '';
function updatePlayButton() {
  const pausable = isBusy(robot) && !robot.paused;
  const label = pausable ? 'Pause' : robot.paused ? 'Resume' : 'Clean';
  if (label === playLabel) return;
  playLabel = label;
  buttons.clean.textContent = pausable ? '⏸️' : '▶️';
  buttons.clean.setAttribute('aria-label', label);
  buttons.clean.title = label;
}
buttons.charge.addEventListener('click', () => { returnToCharge(robot); playTap(); updatePlayButton(); });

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
  if (tool === 'confetti') {
    sprinkle(pieces, p.x, p.y);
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
  const p = toMap(e);
  sprinkle(pieces, p.x, p.y);
});

const endPointer = e => lastSprinkle.delete(e.pointerId);
canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);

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
    for (const ev of stepRobot(robot, pieces, Math.min(0.05, left))) {
      if (ev.type === 'pickup') playPickup();
      if (ev.type === 'docked') {
        playChime();
        startCelebration(ev.collected);
      }
    }
    if (robot.state === 'cleaning' || robot.state === 'tidying') stampTrail(trail, robot.x, robot.y);
  }
  heading = turnToward(heading, robot.heading, dt * 10);
  updatePlayButton();
  updateCelebration(dt);

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, cssW, cssH);
  drawFrame(ctx, view, {
    robot, heading, pieces, trail, celebrate, time,
    order: pickedOrder(robot),
  });
}
requestAnimationFrame(frame);
