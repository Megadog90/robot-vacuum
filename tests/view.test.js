import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MAP_BOUNDS, roomAt } from '../js/map.js';
import { fitTransform, screenToMap, mapToScreen } from '../js/view.js';

for (const [w, h] of [[1024, 768], [768, 1024], [1366, 1024]]) {
  test(`a tap lands in the room under the finger at ${w}x${h}`, () => {
    const t = fitTransform(MAP_BOUNDS, w, h);
    const s = mapToScreen(t, 500, 700);
    const m = screenToMap(t, s.x, s.y);
    assert.ok(Math.abs(m.x - 500) < 1e-9 && Math.abs(m.y - 700) < 1e-9);
    assert.equal(roomAt(m.x, m.y).id, 'conrad');
  });

  test(`the whole map fits on screen at ${w}x${h}`, () => {
    const pad = 12;
    const t = fitTransform(MAP_BOUNDS, w, h, pad);
    const tl = mapToScreen(t, MAP_BOUNDS.x, MAP_BOUNDS.y);
    const br = mapToScreen(t, MAP_BOUNDS.x + MAP_BOUNDS.w, MAP_BOUNDS.y + MAP_BOUNDS.h);
    assert.ok(tl.x >= pad - 1e-9 && tl.y >= pad - 1e-9);
    assert.ok(br.x <= w - pad + 1e-9 && br.y <= h - pad + 1e-9);
    // Centered, and touching the padding on at least one axis.
    assert.ok(Math.abs(tl.x - (w - br.x)) < 1e-6 && Math.abs(tl.y - (h - br.y)) < 1e-6);
    assert.ok(Math.abs(tl.x - pad) < 1e-6 || Math.abs(tl.y - pad) < 1e-6);
  });
}
