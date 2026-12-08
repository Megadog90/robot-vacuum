import { ROOMS, DOORS, DOCK, ROBOT_R, MAP_BOUNDS, getRoom } from './map.js';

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

function drawBadges(ctx, order, current) {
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

// state: { robot, heading, pieces, trail, order, celebrate, time }
export function drawFrame(ctx, t, state) {
  ctx.save();
  ctx.translate(t.ox, t.oy);
  ctx.scale(t.scale, t.scale);
  drawRooms(ctx);
  ctx.globalAlpha = 0.4;
  ctx.drawImage(state.trail, MAP_BOUNDS.x, MAP_BOUNDS.y, MAP_BOUNDS.w, MAP_BOUNDS.h);
  ctx.globalAlpha = 1;
  drawLabels(ctx);
  drawConfetti(ctx, state.pieces);
  drawBadges(ctx, state.order, state.robot.current);
  drawDock(ctx, state.robot.state === 'docked', state.time);
  drawRobot(ctx, state.robot, state.heading);
  if (state.robot.paused) drawPaused(ctx, state.robot);
  if (state.celebrate) drawCelebration(ctx, state.celebrate);
  ctx.restore();
}
