// Writes icon-180.png and icon-512.png: a little robot vacuum on a pale blue tile.
// Run: node tools/make-icon.mjs
import { deflateSync, crc32 } from 'node:zlib';
import { writeFileSync } from 'node:fs';

const hex = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];

// Shapes in unit coordinates (0..1), painted in order.
const shapes = [
  { c: hex('#eef3fb'), hit: () => true },
  { c: hex('#9edcbf'), hit: (x, y) => y > 0.78 },                                      // floor stripe
  { c: hex('#1fb46b'), hit: (x, y) => Math.abs(x - 0.5) < 0.16 && Math.abs(y - 0.17) < 0.04 }, // dock
  { c: hex('#9aa3b5'), hit: (x, y) => Math.hypot(x - 0.5, y - 0.5) < 0.33 },            // rim
  { c: hex('#454b57'), hit: (x, y) => Math.hypot(x - 0.5, y - 0.5) < 0.3 },             // body
  { c: hex('#d7dce6'), hit: (x, y) => { const d = Math.hypot(x - 0.5, y - 0.5); return d < 0.28 && d > 0.24 && y < 0.36; } }, // bumper
  { c: hex('#ffffff'), hit: (x, y) => Math.hypot(x - 0.41, y - 0.42) < 0.07 || Math.hypot(x - 0.59, y - 0.42) < 0.07 }, // eyes
  { c: hex('#111111'), hit: (x, y) => Math.hypot(x - 0.41, y - 0.4) < 0.032 || Math.hypot(x - 0.59, y - 0.4) < 0.032 }, // pupils
];

function render(size) {
  const SS = 4;
  const rows = [];
  for (let py = 0; py < size; py++) {
    const row = Buffer.alloc(1 + size * 3); // filter byte 0, then RGB
    for (let px = 0; px < size; px++) {
      let r = 0, g = 0, b = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const x = (px + (sx + 0.5) / SS) / size, y = (py + (sy + 0.5) / SS) / size;
          let col = shapes[0].c;
          for (const s of shapes) if (s.hit(x, y)) col = s.c;
          r += col[0]; g += col[1]; b += col[2];
        }
      }
      const n = SS * SS;
      row[1 + px * 3] = Math.round(r / n);
      row[2 + px * 3] = Math.round(g / n);
      row[3 + px * 3] = Math.round(b / n);
    }
    rows.push(row);
  }
  return Buffer.concat(rows);
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td) >>> 0);
  return Buffer.concat([len, td, crc]);
}

function png(size) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(render(size))),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

for (const size of [180, 512]) {
  writeFileSync(new URL(`../icon-${size}.png`, import.meta.url), png(size));
  console.log(`wrote icon-${size}.png`);
}
