'use strict';
// Generates assets/icon.png (512x512): a dark rounded tile with a progress ring.
// No dependencies. Run with: npm run icon

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const N = 512;
const pixels = Buffer.alloc(N * N * 4); // RGBA, starts fully transparent

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const clamp01 = (v) => Math.min(1, Math.max(0, v));

function blend(i, [r, g, b], a) {
  if (a <= 0) return;
  const da = pixels[i + 3] / 255;
  const oa = a + da * (1 - a);
  pixels[i] = Math.round((r * a + pixels[i] * da * (1 - a)) / oa);
  pixels[i + 1] = Math.round((g * a + pixels[i + 1] * da * (1 - a)) / oa);
  pixels[i + 2] = Math.round((b * a + pixels[i + 2] * da * (1 - a)) / oa);
  pixels[i + 3] = Math.round(oa * 255);
}

const BG = hex('#15171c');
const TRACK = hex('#2b2f38');
const ACCENT = hex('#ff6b5e');
const RING_R = 170;
const RING_HALF = 14;
const ARC_END = 1.5 * Math.PI; // 75% of the circle, clockwise from the top

for (let y = 0; y < N; y += 1) {
  for (let x = 0; x < N; x += 1) {
    const px = x + 0.5 - N / 2;
    const py = y + 0.5 - N / 2;
    const i = (y * N + x) * 4;

    // rounded square
    const half = N / 2 - 8;
    const rad = 112;
    const qx = Math.abs(px) - (half - rad);
    const qy = Math.abs(py) - (half - rad);
    const dBox = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - rad;
    blend(i, BG, clamp01(0.5 - dBox));

    // track ring
    const len = Math.hypot(px, py);
    const dRing = Math.abs(len - RING_R) - RING_HALF;
    blend(i, TRACK, clamp01(0.5 - dRing));

    // progress arc with round caps
    let theta = Math.atan2(px, -py); // 0 at top, clockwise
    if (theta < 0) theta += 2 * Math.PI;
    let dArc = theta <= ARC_END ? dRing : Infinity;
    [0, ARC_END].forEach((a) => {
      const ex = RING_R * Math.sin(a);
      const ey = -RING_R * Math.cos(a);
      dArc = Math.min(dArc, Math.hypot(px - ex, py - ey) - RING_HALF);
    });
    blend(i, ACCENT, clamp01(0.5 - dArc));
  }
}

function chunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(zlib.crc32(Buffer.concat([typeBuf, data])) >>> 0);
  return Buffer.concat([len, typeBuf, data, crc]);
}

const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(N, 0);
ihdr.writeUInt32BE(N, 4);
ihdr[8] = 8; // bit depth
ihdr[9] = 6; // RGBA

const raw = Buffer.alloc((N * 4 + 1) * N);
for (let y = 0; y < N; y += 1) {
  raw[y * (N * 4 + 1)] = 0; // filter: none
  pixels.copy(raw, y * (N * 4 + 1) + 1, y * N * 4, (y + 1) * N * 4);
}

const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  chunk('IHDR', ihdr),
  chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
  chunk('IEND', Buffer.alloc(0)),
]);

const out = path.join(__dirname, '..', 'assets', 'icon.png');
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, png);
console.log(`Wrote ${out} (${png.length} bytes)`);
