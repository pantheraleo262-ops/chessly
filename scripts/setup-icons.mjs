#!/usr/bin/env node
/**
 * Generates crisp PNG icons (192, 512, maskable 512) and icon.svg in public/icons/
 * using only Node built-in zlib (zero external image dependencies).
 */
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

const OUT_DIR = path.join(process.cwd(), "public", "icons");
fs.mkdirSync(OUT_DIR, { recursive: true });

// CRC32 table for valid PNG chunks
const crcTable = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  crcTable[i] = c >>> 0;
}
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, "ascii");
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}
function encodePng(width, height, rgba) {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0;
    rgba.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("IDAT", zlib.deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

function insideRoundedRect(x, y, s, r) {
  const cx = Math.max(r, Math.min(s - r, x));
  const cy = Math.max(r, Math.min(s - r, y));
  return Math.hypot(x - cx, y - cy) <= r;
}

// Simple crisp geometric crown/rook-inspired chess emblem + subtle board grid accent
function renderIcon(size, maskable = false) {
  const buf = Buffer.alloc(size * size * 4);
  const pad = maskable ? size * 0.14 : 0;
  const inner = size - pad * 2;
  const radius = maskable ? 0 : size * 0.22;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      if (!maskable && !insideRoundedRect(x, y, size, radius)) {
        buf[idx + 3] = 0;
        continue;
      }

      // Smooth slate-indigo gradient background
      const t = (x + y) / (size * 2);
      let r = Math.round(15 + (30 - 15) * t);
      let g = Math.round(23 + (41 - 23) * t);
      let b = Math.round(42 + (59 - 42) * t);

      // Subtle teal/blue glow top-right
      const glow = Math.max(0, 1 - Math.hypot(x - size * 0.82, y - size * 0.18) / (size * 0.72));
      r = Math.min(255, Math.round(r + glow * 16));
      g = Math.min(255, Math.round(g + glow * 64));
      b = Math.min(255, Math.round(b + glow * 72));

      // Normalized coords inside emblem box [0..1]
      const nx = (x - pad) / inner;
      const ny = (y - pad) / inner;

      // Subtle 2x2 chessboard tile behind emblem
      const inTile = nx >= 0.2 && nx <= 0.8 && ny >= 0.2 && ny <= 0.8;
      if (inTile) {
        const tx = Math.floor((nx - 0.2) / 0.3);
        const ty = Math.floor((ny - 0.2) / 0.3);
        if ((tx + ty) % 2 === 0) {
          r = Math.min(255, r + 14);
          g = Math.min(255, g + 18);
          b = Math.min(255, b + 24);
        }
      }

      // Stylized clean chess rook/crown silhouette in crisp white
      const inBase = ny >= 0.72 && ny <= 0.80 && nx >= 0.28 && nx <= 0.72;
      const inPedestal = ny >= 0.65 && ny < 0.72 && nx >= 0.33 && nx <= 0.67;
      const inBody = ny >= 0.37 && ny < 0.65 && nx >= 0.37 && nx <= 0.63;
      const inNeck = ny >= 0.31 && ny < 0.37 && nx >= 0.31 && nx <= 0.69;
      const inBattlements =
        ny >= 0.21 &&
        ny < 0.31 &&
        ((nx >= 0.31 && nx <= 0.40) ||
          (nx >= 0.455 && nx <= 0.545) ||
          (nx >= 0.60 && nx <= 0.69));

      // Teal brilliant dot accent at top right
      const inAccent = Math.hypot(nx - 0.74, ny - 0.25) <= 0.065;

      if (inBase || inPedestal || inBody || inNeck || inBattlements) {
        r = 248;
        g = 250;
        b = 252;
      }
      if (inAccent) {
        r = 20;
        g = 184;
        b = 166;
      }

      buf[idx] = r;
      buf[idx + 1] = g;
      buf[idx + 2] = b;
      buf[idx + 3] = 255;
    }
  }
  return encodePng(size, size, buf);
}

fs.writeFileSync(path.join(OUT_DIR, "icon-192.png"), renderIcon(192, false));
fs.writeFileSync(path.join(OUT_DIR, "icon-512.png"), renderIcon(512, false));
fs.writeFileSync(path.join(OUT_DIR, "icon-maskable-512.png"), renderIcon(512, true));

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#0f172a"/>
      <stop offset="100%" stop-color="#1e293b"/>
    </linearGradient>
  </defs>
  <rect width="512" height="512" rx="112" fill="url(#bg)"/>
  <circle cx="420" cy="96" r="140" fill="#14b8a6" opacity="0.22"/>
  <g fill="#f8fafc">
    <rect x="158" y="108" width="46" height="54" rx="6"/>
    <rect x="233" y="108" width="46" height="54" rx="6"/>
    <rect x="308" y="108" width="46" height="54" rx="6"/>
    <rect x="158" y="158" width="196" height="32" rx="6"/>
    <rect x="190" y="188" width="132" height="148" rx="6"/>
    <rect x="168" y="332" width="176" height="36" rx="8"/>
    <rect x="142" y="368" width="228" height="40" rx="12"/>
  </g>
  <circle cx="380" cy="128" r="32" fill="#14b8a6"/>
</svg>`;
fs.writeFileSync(path.join(OUT_DIR, "icon.svg"), svg, "utf8");
console.log("[icons] Generated icon-192.png, icon-512.png, icon-maskable-512.png, and icon.svg");
