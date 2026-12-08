import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

test('the offline cache lists every file the game needs', () => {
  const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
  const needed = [
    'index.html', 'manifest.webmanifest', 'icon-180.png', 'icon-512.png',
    ...readdirSync(new URL('../js/', import.meta.url)).filter(f => f.endsWith('.js')).map(f => `js/${f}`),
  ];
  for (const f of needed) assert.ok(sw.includes(`'${f}'`), `sw.js does not cache ${f}`);
});
