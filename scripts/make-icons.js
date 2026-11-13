#!/usr/bin/env node
// Renders the app icon (a small table with one flagged cell) to PNG and SVG with no dependencies.
// Run after changing the design: node scripts/make-icons.js
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { deflateSync } from 'node:zlib';

const OUT = resolve(import.meta.dirname, '../site/icons');
const BG = [0x0e, 0x7c, 0x86];
const PAPER = [0xfa, 0xf7, 0xf0];
const HEADER = [0xd5, 0xec, 0xee];
const FLAG = [0xe0, 0x6a, 0x2b];

// Layout in unit coordinates; the table stays inside the maskable safe zone (center 80% circle).
const GRID = { x0: 0.22, y0: 0.24, x1: 0.78, y1: 0.76, cols: 3, rows: 4, gap: 0.028 };
const FLAGGED = { row: 2, col: 1 };

function cells() {
  const out = [];
  const w = (GRID.x1 - GRID.x0 - GRID.gap * (GRID.cols - 1)) / GRID.cols;
  const h = (GRID.y1 - GRID.y0 - GRID.gap * (GRID.rows - 1)) / GRID.rows;
  for (let r = 0; r < GRID.rows; r++) {
    for (let c = 0; c < GRID.cols; c++) {
      const color = r === FLAGGED.row && c === FLAGGED.col ? FLAG : r === 0 ? HEADER : PAPER;
      out.push({ x: GRID.x0 + c * (w + GRID.gap), y: GRID.y0 + r * (h + GRID.gap), w, h, color });
    }
  }
  return out;
}

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

function png(size) {
  const px = Buffer.alloc(size * size * 3);
  for (let i = 0; i < size * size; i++) px.set(BG, i * 3);
  // 4x4 supersampling keeps the cell edges crisp at small sizes.
  const ss = 4;
  for (const cell of cells()) {
    const x0 = Math.floor(cell.x * size);
    const y0 = Math.floor(cell.y * size);
    const x1 = Math.ceil((cell.x + cell.w) * size);
    const y1 = Math.ceil((cell.y + cell.h) * size);
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        let hits = 0;
        for (let sy = 0; sy < ss; sy++) {
          for (let sx = 0; sx < ss; sx++) {
            const u = (x + (sx + 0.5) / ss) / size;
            const v = (y + (sy + 0.5) / ss) / size;
            if (u >= cell.x && u < cell.x + cell.w && v >= cell.y && v < cell.y + cell.h) hits++;
          }
        }
        const a = hits / (ss * ss);
        const i = (y * size + x) * 3;
        for (let k = 0; k < 3; k++) px[i + k] = Math.round(px[i + k] * (1 - a) + cell.color[k] * a);
      }
    }
  }
  const raw = Buffer.alloc(size * (size * 3 + 1));
  for (let y = 0; y < size; y++) px.copy(raw, y * (size * 3 + 1) + 1, y * size * 3, (y + 1) * size * 3);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // truecolor RGB
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function svg() {
  const hex = (c) => `#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
  const rects = cells().map((c) =>
    `<rect x="${(c.x * 100).toFixed(2)}" y="${(c.y * 100).toFixed(2)}" width="${(c.w * 100).toFixed(2)}" height="${(c.h * 100).toFixed(2)}" rx="1.5" fill="${hex(c.color)}"/>`);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" rx="22" fill="${hex(BG)}"/>${rects.join('')}</svg>\n`;
}

mkdirSync(OUT, { recursive: true });
for (const [name, size] of [['icon-192.png', 192], ['icon-512.png', 512], ['apple-touch-icon.png', 180]]) {
  writeFileSync(join(OUT, name), png(size));
}
writeFileSync(join(OUT, 'icon.svg'), svg());
console.log(`Icons written to ${OUT}`);
