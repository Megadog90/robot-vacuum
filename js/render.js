import { ROOMS, DOORS, DOCK, ROBOT_R, MAP_BOUNDS, getRoom } from './map.js';
import { doorKey } from './doors.js';
import { PIECES, pieceRect } from './furniture.js';
import { CELL, cellCenter } from './grid.js';

const WALL = '#4f5d8a';
const WALL_W = 4;
const LABEL = 'rgba(60, 75, 110, .75)';

export const TRAIL_RES = 2; // trail canvas pixels per map unit

export function createTrail(doc = document) {
  const c = doc.createElement('canvas');
  c.width = MAP_BOUNDS.w * TRAIL_RES;
  c.height = MAP_BOUNDS.h * TRAIL_RES;
  return c;
}

export function clearTrail(trail) {
  trail.getContext('2d').clearRect(0, 0, trail.width, trail.height);
}

export function stampTrail(trail, x, y) {
  const g = trail.getContext('2d');
  g.fillStyle = '#ffffff';
  g.beginPath();
  g.arc((x - MAP_BOUNDS.x) * TRAIL_RES, (y - MAP_BOUNDS.y) * TRAIL_RES, ROBOT_R * TRAIL_RES, 0, Math.PI * 2);
  g.fill();
}

// Grey stripes over floor the robot can't get to. Painted once per change, drawn every frame.
export function createShade(doc = document) {
  return createTrail(doc);
}

export function paintShade(shade, grid, mask) {
  const g = shade.getContext('2d');
  g.save();
  g.clearRect(0, 0, shade.width, shade.height);
  g.fillStyle = '#000';
  const s = CELL * TRAIL_RES;
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i]) continue;
    const p = cellCenter(grid, i);
    g.fillRect((p.x - CELL / 2 - MAP_BOUNDS.x) * TRAIL_RES, (p.y - CELL / 2 - MAP_BOUNDS.y) * TRAIL_RES, s + 0.5, s + 0.5);
  }
  // Keep only diagonal stripes of the filled area: 3 units wide every 8 units.
  g.globalCompositeOperation = 'destination-in';
  g.strokeStyle = 'rgba(90, 100, 120, .35)';
  g.lineWidth = 3 * TRAIL_RES;
  g.beginPath();
  const step = 8 * TRAIL_RES;
  for (let d = -shade.height; d < shade.width; d += step) {
    g.moveTo(d, shade.height);
    g.lineTo(d + shade.height, 0);
  }
  g.stroke();
  g.restore();
}

// A rounded rectangle path (arcTo: older iPads have no roundRect).
function roundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// A sofa seen from above, in its own unturned frame centred on (0, 0): a backrest along
// the top, an arm at each end, three seat cushions.
function drawSofa(ctx, w, h, color) {
  const x = -w / 2, y = -h / 2, back = h * 0.3, arm = w * 0.15;
  ctx.fillStyle = color;
  roundedRect(ctx, x, y, w, h, 4);
  ctx.fill();
  ctx.fillStyle = 'rgba(70, 30, 10, .35)';
  roundedRect(ctx, x, y, w, back, 3);
  ctx.fill();
  roundedRect(ctx, x, y, arm, h, 3);
  ctx.fill();
  roundedRect(ctx, x + w - arm, y, arm, h, 3);
  ctx.fill();
  ctx.strokeStyle = 'rgba(70, 30, 10, .45)';
  ctx.lineWidth = 0.8;
  const seat = w - 2 * arm;
  ctx.beginPath();
  for (const k of [1, 2]) {
    ctx.moveTo(x + arm + (seat * k) / 3, y + back + 1);
    ctx.lineTo(x + arm + (seat * k) / 3, y + h - 1.5);
  }
  ctx.stroke();
}

// A single bed seen from above, unturned frame: a pillow at the top, a blanket over the rest.
function drawBed(ctx, w, h, color) {
  const x = -w / 2, y = -h / 2;
  ctx.fillStyle = color;
  roundedRect(ctx, x, y, w, h, 4);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  roundedRect(ctx, x + 4, y + 3, w - 8, h * 0.17, 4);
  ctx.fill();
  ctx.fillStyle = '#cfdcf5';
  roundedRect(ctx, x + 1.5, y + h * 0.27, w - 3, h * 0.73 - 1.5, 3);
  ctx.fill();
  ctx.strokeStyle = 'rgba(40, 60, 110, .4)';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(x + 2, y + h * 0.35);
  ctx.lineTo(x + w - 2, y + h * 0.35);
  ctx.stroke();
}

function drawPiece(ctx, p, { alpha = 1, bad = false, wiggle = 0 } = {}) {
  const k = PIECES[p.kind];
  const r = pieceRect(p);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(p.x, p.y);
  ctx.rotate(wiggle);
  ctx.translate(-p.x, -p.y);
  ctx.fillStyle = 'rgba(40, 30, 20, .25)';
  roundedRect(ctx, r.x + 2, r.y + 2, r.w, r.h, 4);
  ctx.fill();
  if (p.kind === 'sofa' || p.kind === 'bed') {
    // Drawn unturned around the centre, then turned with the piece.
    ctx.save();
    ctx.translate(p.x, p.y);
    if (p.turned) ctx.rotate(Math.PI / 2);
    (p.kind === 'sofa' ? drawSofa : drawBed)(ctx, k.w, k.h, k.color);
    ctx.restore();
    roundedRect(ctx, r.x, r.y, r.w, r.h, 4);
  } else {
    ctx.fillStyle = k.color;
    roundedRect(ctx, r.x, r.y, r.w, r.h, 4);
    ctx.fill();
  }
  ctx.lineWidth = bad ? 2.5 : 1.2;
  ctx.strokeStyle = bad ? '#e63946' : 'rgba(60, 40, 20, .45)';
  ctx.stroke();
  if (p.kind !== 'sofa' && p.kind !== 'bed') {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '13px system-ui, sans-serif';
    ctx.fillText(k.icon, p.x, p.y + 0.5);
  }
  ctx.restore();
}

// "Tap me to turn": a little ↻ in the piece's top-right corner.
function drawTurnHint(ctx, p) {
  const r = pieceRect(p);
  const cx = r.x + r.w - 4, cy = r.y + 4;
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, 5.5, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.lineWidth = 1;
  ctx.strokeStyle = '#3a86ff';
  ctx.stroke();
  ctx.fillStyle = '#3a86ff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 8px system-ui, sans-serif';
  ctx.fillText('↻', cx, cy + 0.5);
  ctx.restore();
}

function drawFurniture(ctx, furniture, held, wiggle, time, showTurn) {
  for (const p of furniture) {
    if (held && held.piece.id === p.id) continue;
    const w = wiggle && wiggle.id === p.id ? Math.sin((time - wiggle.t) * 40) * (3 * Math.PI / 180) : 0;
    drawPiece(ctx, p, { wiggle: w });
    if (showTurn) drawTurnHint(ctx, p);
  }
  if (held) drawPiece(ctx, held.piece, { alpha: 0.8, bad: !held.ok });
}

// What the robot is saying in its speech bubble, or null.
export function speechLines(robot) {
  if (robot.help) return ['No route to destination.', 'Please help'];
  // A low-battery trip home (one it will set off again from once charged).
  if (robot.state === 'returning' && robot.resumeAfterCharge) return ['Low battery,', 'returning to charge'];
  return null;
}

// A speech bubble over the robot.
function drawBubble(ctx, robot, lines) {
  ctx.font = 'bold 10px system-ui, sans-serif';
  const w = Math.max(...lines.map(l => ctx.measureText(l).width)) + 14, h = 32;
  let x = robot.x - w / 2, y = robot.y - ROBOT_R - 12 - h;
  x = Math.min(Math.max(x, MAP_BOUNDS.x + 2), MAP_BOUNDS.x + MAP_BOUNDS.w - w - 2);
  y = Math.max(y, MAP_BOUNDS.y + 2);
  ctx.save();
  roundedRect(ctx, x, y, w, h, 8);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#e63946';
  ctx.stroke();
  // Tail pointing at the robot.
  const tx = Math.min(Math.max(robot.x, x + 10), x + w - 10);
  if (y + h < robot.y) {
    ctx.beginPath();
    ctx.moveTo(tx - 5, y + h);
    ctx.lineTo(robot.x, robot.y - ROBOT_R - 2);
    ctx.lineTo(tx + 5, y + h);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.stroke();
    ctx.fillRect(tx - 4, y + h - 2, 8, 3);
  }
  ctx.fillStyle = '#2b2d42';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(lines[0], x + w / 2, y + 10);
  ctx.fillText(lines[1], x + w / 2, y + 22);
  ctx.restore();
}

function drawRooms(ctx) {
  for (const r of ROOMS) {
    const { x, y, w, h } = r.rect;
    ctx.fillStyle = r.color;
    ctx.fillRect(x, y, w, h);
  }
  ctx.lineWidth = WALL_W;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = WALL;
  for (const r of ROOMS) {
    const { x, y, w, h } = r.rect;
    ctx.strokeRect(x, y, w, h);
  }
  // Doorways: paint over the wall with each room's floor color, stopping short of the
  // corners so the walls on either side stay crisp.
  const t = WALL_W / 2 + 0.2;
  for (const d of DOORS) {
    const half = d.half - WALL_W / 2;
    for (const id of [d.a, d.b]) {
      const r = getRoom(id);
      ctx.fillStyle = r.color;
      if (d.wall === 'v') {
        const left = r.rect.x < d.x;
        ctx.fillRect(left ? d.x - t : d.x, d.y - half, t, half * 2);
      } else {
        const above = r.rect.y < d.y;
        ctx.fillRect(d.x - half, above ? d.y - t : d.y, half * 2, t);
      }
    }
  }
}

// A closed door: a wooden slab filling the opening, with a darker edge and a knob.
function drawClosedDoors(ctx, closed) {
  if (!closed || closed.size === 0) return;
  const T = 7; // thickness
  for (const d of DOORS) {
    if (!closed.has(doorKey(d))) continue;
    const len = d.half * 2;
    const r = d.wall === 'v'
      ? { x: d.x - T / 2, y: d.y - d.half, w: T, h: len }
      : { x: d.x - d.half, y: d.y - T / 2, w: len, h: T };
    ctx.fillStyle = '#a8713f';
    ctx.fillRect(r.x, r.y, r.w, r.h);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = '#6b4423';
    ctx.strokeRect(r.x, r.y, r.w, r.h);
    // Wood grain: one line down the middle.
    ctx.beginPath();
    if (d.wall === 'v') { ctx.moveTo(d.x, r.y + 3); ctx.lineTo(d.x, r.y + r.h - 3); }
    else { ctx.moveTo(r.x + 3, d.y); ctx.lineTo(r.x + r.w - 3, d.y); }
    ctx.lineWidth = 0.8;
    ctx.stroke();
    // The knob, near one end.
    const k = d.half - 5;
    ctx.beginPath();
    ctx.arc(d.wall === 'v' ? d.x : d.x + k, d.wall === 'v' ? d.y + k : d.y, 2.6, 0, Math.PI * 2);
    ctx.fillStyle = '#f2c14e';
    ctx.fill();
    ctx.lineWidth = 0.8;
    ctx.stroke();
  }
}

function drawLabels(ctx) {
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const r of ROOMS) {
    const cx = r.rect.x + r.rect.w / 2, cy = r.rect.y + r.rect.h / 2;
    ctx.globalAlpha = 0.85;
    ctx.font = '26px system-ui, sans-serif';
    ctx.fillText(r.icon, cx, cy - 8);
    ctx.globalAlpha = 1;
    ctx.fillStyle = LABEL;
    ctx.font = '700 11px system-ui, sans-serif';
    ctx.fillText(r.name, cx, cy + 16);
  }
}

function drawConfetti(ctx, pieces) {
  for (const p of pieces) {
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.angle);
    ctx.fillStyle = p.color;
    ctx.fillRect(-3.5, -1.75, 7, 3.5);
    ctx.restore();
  }
}

function drawBadges(ctx, order, current, blocked = new Set()) {
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  order.forEach((id, i) => {
    const r = getRoom(id).rect;
    const x = r.x + 13, y = r.y + 13;
    const active = id === current;
    ctx.beginPath();
    ctx.arc(x, y, 10, 0, Math.PI * 2);
    ctx.fillStyle = active ? '#3a86ff' : '#ffffff';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#3a86ff';
    ctx.stroke();
    ctx.fillStyle = active ? '#ffffff' : '#3a86ff';
    ctx.font = 'bold 12px system-ui, sans-serif';
    ctx.fillText(String(i + 1), x, y + 0.5);
    if (blocked.has(id)) {
      ctx.font = '10px system-ui, sans-serif';
      ctx.fillText('⛔', x + 12, y + 0.5);
    }
  });
}

function drawDock(ctx, charging, time) {
  const x = DOCK.x, y = getRoom(DOCK.roomId).rect.y;
  ctx.fillStyle = '#1fb46b';
  ctx.fillRect(x - 13, y + 1, 26, 7);
  if (charging) {
    ctx.globalAlpha = 0.25 + 0.2 * Math.sin(time * 3);
    ctx.beginPath();
    ctx.arc(DOCK.x, DOCK.y, ROBOT_R + 5, 0, Math.PI * 2);
    ctx.fillStyle = '#1fb46b';
    ctx.fill();
    ctx.globalAlpha = 1;
  }
}

function drawRobot(ctx, robot, heading) {
  ctx.save();
  ctx.translate(robot.x, robot.y);
  ctx.rotate(heading);
  ctx.beginPath();
  ctx.arc(0, 0, ROBOT_R, 0, Math.PI * 2);
  ctx.fillStyle = '#454b57';
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = '#9aa3b5';
  ctx.stroke();
  // Front bumper.
  ctx.beginPath();
  ctx.arc(0, 0, ROBOT_R - 0.8, -0.9, 0.9);
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#d7dce6';
  ctx.stroke();
  // Eyes.
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(3.2, s * 3, 1.9, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(3.8, s * 3, 0.9, 0, Math.PI * 2);
    ctx.fillStyle = '#111';
    ctx.fill();
  }
  ctx.restore();
}

// A little pause sign floating above the robot.
function drawPaused(ctx, robot) {
  const x = robot.x, y = robot.y - ROBOT_R - 10;
  ctx.beginPath();
  ctx.arc(x, y, 8, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = '#3a86ff';
  ctx.stroke();
  ctx.fillStyle = '#3a86ff';
  ctx.fillRect(x - 3.5, y - 4, 2.5, 8);
  ctx.fillRect(x + 1, y - 4, 2.5, 8);
}

function drawCelebration(ctx, c) {
  for (const s of c.sparks) {
    ctx.globalAlpha = Math.max(0, s.life);
    ctx.fillStyle = s.color;
    ctx.beginPath();
    ctx.arc(s.x, s.y, 2.2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = Math.min(1, c.timeLeft);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 26px system-ui, sans-serif';
  const text = `✨ ${c.collected} ✨`;
  const y = DOCK.y + 45;
  ctx.lineWidth = 5;
  ctx.strokeStyle = '#ffffff';
  ctx.strokeText(text, DOCK.x, y);
  ctx.fillStyle = '#3a86ff';
  ctx.fillText(text, DOCK.x, y);
  ctx.globalAlpha = 1;
}

// state: { robot, heading, pieces, trail, order, celebrate, time,
//          furniture, held, shade, wiggle, closed, showTurn }
export function drawFrame(ctx, t, state) {
  ctx.save();
  ctx.translate(t.ox, t.oy);
  ctx.scale(t.scale, t.scale);
  drawRooms(ctx);
  ctx.globalAlpha = 0.4;
  ctx.drawImage(state.trail, MAP_BOUNDS.x, MAP_BOUNDS.y, MAP_BOUNDS.w, MAP_BOUNDS.h);
  ctx.globalAlpha = 1;
  if (state.shade) ctx.drawImage(state.shade, MAP_BOUNDS.x, MAP_BOUNDS.y, MAP_BOUNDS.w, MAP_BOUNDS.h);
  drawClosedDoors(ctx, state.closed);
  drawLabels(ctx);
  drawConfetti(ctx, state.pieces);
  drawFurniture(ctx, state.furniture || [], state.held || null, state.wiggle || null, state.time, state.showTurn);
  drawBadges(ctx, state.order, state.robot.current, state.robot.blocked);
  drawDock(ctx, state.robot.state === 'docked', state.time);
  drawRobot(ctx, state.robot, state.heading);
  if (state.robot.paused) drawPaused(ctx, state.robot);
  const said = speechLines(state.robot);
  if (said) drawBubble(ctx, state.robot, said);
  if (state.celebrate) drawCelebration(ctx, state.celebrate);
  ctx.restore();
}
