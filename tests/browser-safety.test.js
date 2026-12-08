import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = f => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');

test('drawing avoids canvas features older iPads (iOS 15) lack', () => {
  assert.ok(!/\.roundRect\(/.test(src('js/render.js')), 'roundRect needs Safari 16');
});

test('the game loop schedules the next frame before drawing, so one error cannot freeze it', () => {
  const body = src('js/main.js').split('function frame(now) {')[1];
  assert.ok(body.indexOf('requestAnimationFrame(frame)') < body.indexOf('drawFrame('));
});

test('the offline cache bypasses the browser HTTP cache when installing a new version', () => {
  assert.match(src('sw.js'), /cache: 'reload'/);
});

test('sound wakes back up after iOS interrupts it', async () => {
  let resumed = 0;
  globalThis.window = {
    AudioContext: class { constructor() { this.state = 'interrupted'; } resume() { resumed++; } },
  };
  const { unlockAudio } = await import('../js/sound.js');
  unlockAudio();
  assert.equal(resumed, 1);
});

test('speaking for help is safe where speech is missing', async () => {
  globalThis.window = {};
  const { speakHelp } = await import('../js/sound.js');
  assert.doesNotThrow(() => speakHelp());
});

test('furniture is never dropped or turned while the robot is moving', () => {
  const body = src('js/main.js').split('function endDrag(e) {')[1];
  const gate = body.indexOf('canEditFurniture(robot)');
  assert.ok(gate >= 0 && gate < body.indexOf('commitFurniture('), 'endDrag must check canEditFurniture before changing furniture');
});

test('the low-battery voice says the agreed words, and is safe where speech is missing', async () => {
  globalThis.window = {};
  const { LOW_BATTERY_TEXT, speakLowBattery } = await import('../js/sound.js');
  assert.equal(LOW_BATTERY_TEXT, 'Low battery, returning to charge');
  assert.doesNotThrow(() => speakLowBattery());
});

test('this release has its own offline cache version', () => {
  assert.match(src('sw.js'), /const CACHE = 'vacuum-v11';/);
});

test('doors only open or close while the robot is still', () => {
  const body = src('js/main.js').split('function tapDoor(p) {')[1];
  assert.ok(body, 'main.js has tapDoor(p)');
  const gate = body.indexOf('canEditFurniture(robot)');
  assert.ok(gate >= 0 && gate < body.indexOf('setClosedDoors('), 'tapDoor must check canEditFurniture before changing doors');
});

test('the game still starts when Safari will not even let it look at saved data', () => {
  const main = src('js/main.js');
  const bare = main.split('\n').filter(l => /\blocalStorage\b/.test(l) && !/window\.localStorage/.test(l));
  assert.deepEqual(bare, [], 'reach localStorage only through a guarded helper');
});

test('the turn hint is drawn only with the furniture tool', () => {
  assert.match(src('js/main.js'), /showTurn: tool === 'furniture'/);
  assert.match(src('js/render.js'), /state\.showTurn/);
});
