// Fit the map into the screen (uniform scale, centered) and convert between the two.

export function fitTransform(bounds, viewW, viewH, pad = 12) {
  const scale = Math.min((viewW - 2 * pad) / bounds.w, (viewH - 2 * pad) / bounds.h);
  const ox = (viewW - bounds.w * scale) / 2 - bounds.x * scale;
  const oy = (viewH - bounds.h * scale) / 2 - bounds.y * scale;
  return { scale, ox, oy };
}

export function mapToScreen(t, x, y) {
  return { x: x * t.scale + t.ox, y: y * t.scale + t.oy };
}

export function screenToMap(t, sx, sy) {
  return { x: (sx - t.ox) / t.scale, y: (sy - t.oy) / t.scale };
}
