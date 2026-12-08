// Grown-up map editor page. Not part of the game or its offline cache.
import { ROOMS, DOORS, DOCK, MAP_BOUNDS as B, ROBOT_R } from '../js/map.js';
import { cloneMap, linkedEdges, moveEdge, edgeOf, moveDoor, resizeDoor, moveDock, problems, exportText } from './model.js';

const KEY = 'vacuum-map-editor';
const PAD = 40;
const WALL = '#5a6b8c', HOT = '#ff8a1f';

const canvas = document.getElementById('map');
const ctx = canvas.getContext('2d');
const $ = id => document.getElementById(id);

const base = exportText(cloneMap(ROOMS, DOORS, DOCK));
let map = cloneMap(ROOMS, DOORS, DOCK);
const pic = { img: null, dataUrl: null, x: B.x, y: B.y, scale: 1, opacity: 0.5 };
let view = { s: 1, ox: 0, oy: 0 };
let hover = null, drag = null, shift = false;

// ---------- saving ----------
function save() {
  const state = { base, map, pic: { dataUrl: pic.dataUrl, x: pic.x, y: pic.y, scale: pic.scale, opacity: pic.opacity } };
  try { localStorage.setItem(KEY, JSON.stringify(state)); }
  catch {
    state.pic.dataUrl = null;
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* nothing more to do */ }
  }
}

function load() {
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(KEY)); } catch { /* ignore */ }
  if (!saved || saved.base !== base) return;
  map = saved.map;
  Object.assign(pic, saved.pic, { img: null });
  if (pic.dataUrl) setPicture(pic.dataUrl, false);
}

// ---------- picture ----------
function setPicture(dataUrl, fit) {
  const img = new Image();
  img.onload = () => {
    pic.img = img;
    pic.dataUrl = dataUrl;
    if (fit) {
      pic.scale = Math.min(B.w / img.width, B.h / img.height);
      pic.x = B.x; pic.y = B.y;
    }
    save(); draw();
  };
  img.src = dataUrl;
}

$('picFile').addEventListener('change', e => {
  const f = e.target.files[0];
  if (!f) return;
  const r = new FileReader();
  r.onload = () => setPicture(r.result, true);
  r.readAsDataURL(f);
});
$('picAlpha').addEventListener('input', e => { pic.opacity = 1 - e.target.value / 100; save(); draw(); });
$('picMode').addEventListener('change', () => { hover = null; draw(); });

// ---------- view ----------
function resize() {
  const r = canvas.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
  canvas.width = Math.round(r.width * dpr);
  canvas.height = Math.round(r.height * dpr);
  const s = Math.min(r.width / (B.w + 2 * PAD), r.height / (B.h + 2 * PAD));
  view = { s, ox: (r.width - B.w * s) / 2 - B.x * s, oy: (r.height - B.h * s) / 2 - B.y * s, dpr };
  draw();
}
const toMap = e => {
  const r = canvas.getBoundingClientRect();
  return { x: (e.clientX - r.left - view.ox) / view.s, y: (e.clientY - r.top - view.oy) / view.s };
};

// ---------- hit testing ----------
const doorEnds = d => d.wall === 'v'
  ? [{ x: d.x, y: d.y - d.half }, { x: d.x, y: d.y + d.half }]
  : [{ x: d.x - d.half, y: d.y }, { x: d.x + d.half, y: d.y }];

function hit(p) {
  const t = 1 / view.s;
  for (let i = 0; i < map.doors.length; i++) {
    const ends = doorEnds(map.doors[i]);
    for (let k = 0; k < 2; k++) if (Math.hypot(p.x - ends[k].x, p.y - ends[k].y) <= 8 * t) return { kind: 'doorEnd', i, end: k ? 1 : -1 };
  }
  for (let i = 0; i < map.doors.length; i++) {
    const d = map.doors[i];
    const [along, across] = d.wall === 'v' ? [p.y - d.y, p.x - d.x] : [p.x - d.x, p.y - d.y];
    if (Math.abs(across) <= 6 * t && Math.abs(along) <= d.half) return { kind: 'door', i };
  }
  if (Math.hypot(p.x - map.dock.x, p.y - map.dock.y) <= 12 * t) return { kind: 'dock' };
  // On a shared wall, prefer the room the pointer is inside, so Shift-drag moves that room.
  let best = null;
  for (const r of map.rooms) for (const side of ['left', 'right', 'top', 'bottom']) {
    const e = edgeOf(r, side);
    const [along, across] = e.axis === 'v' ? [p.y, p.x] : [p.x, p.y];
    const dist = Math.abs(across - e.at);
    if (dist > 6 * t || along < e.from || along > e.to) continue;
    const { x, y, w, h } = r.rect;
    const inside = p.x >= x && p.x <= x + w && p.y >= y && p.y <= y + h;
    const score = dist - (inside ? 6 * t : 0);
    if (!best || score < best.score) best = { kind: 'edge', roomId: r.id, side, axis: e.axis, score };
  }
  return best;
}

const CURSORS = { door: 'move', dock: 'move' };
function cursorFor(h) {
  if ($('picMode').checked) return pic.img ? 'grab' : 'default';
  if (!h) return 'default';
  if (h.kind === 'edge') return h.axis === 'v' ? 'ew-resize' : 'ns-resize';
  if (h.kind === 'doorEnd') return map.doors[h.i].wall === 'v' ? 'row-resize' : 'col-resize';
  return CURSORS[h.kind];
}

// ---------- mouse ----------
canvas.addEventListener('mousedown', e => {
  const p = toMap(e);
  if ($('picMode').checked) {
    if (pic.img) drag = { kind: 'pic', sx: p.x, sy: p.y, px: pic.x, py: pic.y };
    return;
  }
  const h = hit(p);
  if (!h) return;
  if (h.kind === 'edge') drag = { ...h, single: e.shiftKey };
  else if (h.kind === 'door') {
    const d = map.doors[h.i];
    drag = { ...h, off: (d.wall === 'v' ? p.y - d.y : p.x - d.x) };
  } else if (h.kind === 'dock') drag = { ...h, dx: p.x - map.dock.x, dy: p.y - map.dock.y };
  else drag = h;
  e.preventDefault();
});

window.addEventListener('mousemove', e => {
  shift = e.shiftKey;
  const p = toMap(e);
  if (!drag) {
    hover = $('picMode').checked ? null : hit(p);
    canvas.style.cursor = cursorFor(hover);
    draw();
    return;
  }
  if (drag.kind === 'pic') { pic.x = drag.px + p.x - drag.sx; pic.y = drag.py + p.y - drag.sy; }
  else if (drag.kind === 'edge') moveEdge(map, drag.roomId, drag.side, drag.axis === 'v' ? p.x : p.y, { single: drag.single });
  else if (drag.kind === 'door') {
    const d = map.doors[drag.i];
    moveDoor(map, drag.i, (d.wall === 'v' ? p.y : p.x) - drag.off);
  } else if (drag.kind === 'doorEnd') {
    const d = map.doors[drag.i];
    resizeDoor(map, drag.i, drag.end, d.wall === 'v' ? p.y : p.x);
  } else if (drag.kind === 'dock') moveDock(map, p.x - drag.dx, p.y - drag.dy);
  refresh();
});

window.addEventListener('mouseup', () => {
  if (!drag) return;
  drag = null;
  save();
  refresh();
});

window.addEventListener('keydown', e => { if (e.key === 'Shift') { shift = true; draw(); } });
window.addEventListener('keyup', e => { if (e.key === 'Shift') { shift = false; draw(); } });

canvas.addEventListener('wheel', e => {
  if (!$('picMode').checked || !pic.img) return;
  e.preventDefault();
  const p = toMap(e), f = e.deltaY < 0 ? 1.05 : 1 / 1.05;
  pic.x = p.x - (p.x - pic.x) * f;
  pic.y = p.y - (p.y - pic.y) * f;
  pic.scale *= f;
  save(); draw();
}, { passive: false });

// ---------- buttons ----------
$('copy').addEventListener('click', async () => {
  const text = exportText(map);
  try {
    await navigator.clipboard.writeText(text);
    $('status').textContent = 'Copied! Paste it to Claude.';
  } catch {
    $('out').focus(); $('out').select();
    $('status').textContent = 'Select the text below and copy it';
  }
});

$('reset').addEventListener('click', () => {
  if (!confirm('Put every wall, doorway and the charger back to the game\'s map?')) return;
  map = cloneMap(ROOMS, DOORS, DOCK);
  save(); refresh();
  $('status').textContent = 'Back to the game\'s map.';
});

// ---------- drawing ----------
function refresh() {
  const list = problems(map);
  const ul = $('warnings');
  ul.replaceChildren(...(list.length ? list : ['No problems ✓']).map(t => Object.assign(document.createElement('li'), { textContent: t })));
  ul.className = list.length ? '' : 'ok';
  $('out').value = exportText(map);
  draw();
}

function line(x1, y1, x2, y2, color, width) {
  ctx.strokeStyle = color; ctx.lineWidth = width / view.s;
  ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
}

function edgeLine(r, side, color, width) {
  const e = edgeOf(r, side);
  if (e.axis === 'v') line(e.at, e.from, e.at, e.to, color, width);
  else line(e.from, e.at, e.to, e.at, color, width);
}

function draw() {
  const { s, ox, oy, dpr = 1 } = view;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.setTransform(dpr * s, 0, 0, dpr * s, dpr * ox, dpr * oy);

  ctx.fillStyle = '#fff';
  ctx.fillRect(B.x, B.y, B.w, B.h);
  if (pic.img) {
    ctx.globalAlpha = pic.opacity;
    ctx.drawImage(pic.img, pic.x, pic.y, pic.img.width * pic.scale, pic.img.height * pic.scale);
    ctx.globalAlpha = 1;
  }
  line(B.x, B.y, B.x + B.w, B.y, '#c9d1e0', 1); line(B.x, B.y + B.h, B.x + B.w, B.y + B.h, '#c9d1e0', 1);
  line(B.x, B.y, B.x, B.y + B.h, '#c9d1e0', 1); line(B.x + B.w, B.y, B.x + B.w, B.y + B.h, '#c9d1e0', 1);

  for (const r of map.rooms) {
    const { x, y, w, h } = r.rect;
    ctx.globalAlpha = 0.45; ctx.fillStyle = r.color; ctx.fillRect(x, y, w, h); ctx.globalAlpha = 1;
    ctx.fillStyle = '#2c3550'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = '14px system-ui, sans-serif';
    ctx.fillText(r.icon, x + w / 2, y + h / 2 - 8);
    ctx.font = '11px system-ui, sans-serif';
    ctx.fillText(r.name, x + w / 2, y + h / 2 + 9);
  }
  for (const r of map.rooms) for (const side of ['left', 'right', 'top', 'bottom']) edgeLine(r, side, WALL, 2);

  const active = drag && drag.kind !== 'pic' ? drag : hover;
  if (active?.kind === 'edge') {
    const group = (active.single ?? shift) ? [{ roomId: active.roomId, side: active.side }] : linkedEdges(map.rooms, active.roomId, active.side);
    for (const g of group) edgeLine(map.rooms.find(r => r.id === g.roomId), g.side, HOT, 4);
  }

  map.doors.forEach((d, i) => {
    const [a, b] = doorEnds(d);
    const hot = (active?.kind === 'door' || active?.kind === 'doorEnd') && active.i === i;
    line(a.x, a.y, b.x, b.y, '#fff', 4);
    if (hot) line(a.x, a.y, b.x, b.y, HOT, 2);
    for (const p of [a, b]) {
      ctx.fillStyle = hot ? HOT : WALL;
      ctx.beginPath(); ctx.arc(p.x, p.y, 3.5 / s, 0, Math.PI * 2); ctx.fill();
    }
  });

  ctx.fillStyle = active?.kind === 'dock' ? HOT : '#2b8a57';
  ctx.beginPath(); ctx.arc(map.dock.x, map.dock.y, ROBOT_R, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.font = '11px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('⚡', map.dock.x, map.dock.y + 0.5);
}

load();
$('picAlpha').value = Math.round((1 - pic.opacity) * 100);
window.addEventListener('resize', resize);
resize();
refresh();
