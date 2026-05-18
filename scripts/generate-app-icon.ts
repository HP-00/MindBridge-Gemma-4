#!/usr/bin/env tsx
/**
 * Generate the MindBridge app icon PNG from the canonical SVG spec.
 *
 * Usage (from project root):
 *   npx tsx scripts/generate-app-icon.ts
 *
 * Or from app/ via npm script:
 *   cd app && npm run generate-app-icon
 *
 * Output:
 *   app/ios/MindBridge/Images.xcassets/AppIcon.appiconset/Icon-1024.png
 *
 * Design source-of-truth:
 *   app/assets/branding/app-icon.svg
 *
 * The SVG is the canonical design document; this script encodes the
 * same geometry numerically so we don't need an SVG renderer (no
 * librsvg / sharp / external graphics dependency — pure Node stdlib).
 * If the SVG ever changes, update the constants below to match — they
 * intentionally mirror its rect + circle parameters by hand.
 *
 * Output format: 1024×1024, 8-bit RGB, no alpha channel (App Store
 * rejects icons with transparency).
 *
 * Compression: zlib level 9 — the 2-color flat-region image deflates
 * to <10 KB even at maximum quality.
 *
 * Anti-aliasing: 16-sample supersampling at the disc edge band only
 * (the ~6000 pixels within ±1.5 px of the radius). Interior + exterior
 * pixels short-circuit to pure colors. Produces a clean edge without
 * the cost of full-image supersampling.
 */

import { writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync, crc32 } from 'node:zlib';

// ---------------------------------------------------------------------
// Design constants — keep in sync with app/assets/branding/app-icon.svg
// ---------------------------------------------------------------------

const WIDTH = 1024;
const HEIGHT = 1024;
const CENTER_X = 512;
const CENTER_Y = 512;
const RADIUS = 308;

// Cream warm off-white — colors.surface.bg in app/theme.ts
const CREAM: readonly [number, number, number] = [0xf7, 0xf3, 0xec];

// Deep teal primary — colors.primary.base in app/theme.ts (#0f4c5c)
const TEAL: readonly [number, number, number] = [0x0f, 0x4c, 0x5c];

// ---------------------------------------------------------------------
// PNG chunk helpers
// ---------------------------------------------------------------------

function chunk(type: string, payload: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(payload.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, payload])), 0);
  return Buffer.concat([len, typeBuf, payload, crc]);
}

// ---------------------------------------------------------------------
// Rasterize disc onto an 8-bit RGB row-major buffer with PNG filter
// bytes (filter type 0 = none) prepended per row.
// ---------------------------------------------------------------------

function rasterize(): Buffer {
  // 1 filter byte + WIDTH * 3 RGB bytes per row.
  const stride = 1 + WIDTH * 3;
  const buf = Buffer.alloc(stride * HEIGHT);

  const r2 = RADIUS * RADIUS;
  // ±1.5px band around the radius gets the AA treatment; everything
  // else short-circuits to a pure color.
  const innerR2 = (RADIUS - 1.5) ** 2;
  const outerR2 = (RADIUS + 1.5) ** 2;

  for (let y = 0; y < HEIGHT; y++) {
    const rowStart = y * stride;
    buf[rowStart] = 0; // PNG filter: none

    const dyCenter = y + 0.5 - CENTER_Y;
    const dy2Center = dyCenter * dyCenter;

    for (let x = 0; x < WIDTH; x++) {
      const dxCenter = x + 0.5 - CENTER_X;
      const d2 = dxCenter * dxCenter + dy2Center;

      let coverage: number;
      if (d2 < innerR2) {
        coverage = 1;
      } else if (d2 > outerR2) {
        coverage = 0;
      } else {
        // 4x4 = 16-sample supersampling at this edge pixel
        let n = 0;
        for (let sy = 0; sy < 4; sy++) {
          const py = y + (sy + 0.5) / 4 - CENTER_Y;
          const py2 = py * py;
          for (let sx = 0; sx < 4; sx++) {
            const px = x + (sx + 0.5) / 4 - CENTER_X;
            if (px * px + py2 <= r2) n++;
          }
        }
        coverage = n / 16;
      }

      const r = Math.round(CREAM[0] * (1 - coverage) + TEAL[0] * coverage);
      const g = Math.round(CREAM[1] * (1 - coverage) + TEAL[1] * coverage);
      const b = Math.round(CREAM[2] * (1 - coverage) + TEAL[2] * coverage);
      const offset = rowStart + 1 + x * 3;
      buf[offset] = r;
      buf[offset + 1] = g;
      buf[offset + 2] = b;
    }
  }
  return buf;
}

// ---------------------------------------------------------------------
// Assemble PNG: signature + IHDR + IDAT + IEND
// ---------------------------------------------------------------------

function buildPng(rawPixels: Buffer): Buffer {
  // Signature
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

  // IHDR: 13-byte payload
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(WIDTH, 0);
  ihdr.writeUInt32BE(HEIGHT, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // color type: truecolor RGB (no alpha)
  ihdr[10] = 0; // compression: deflate
  ihdr[11] = 0; // filter: PNG standard
  ihdr[12] = 0; // interlace: none

  // IDAT: zlib-compressed pixel data
  const idat = deflateSync(rawPixels, { level: 9 });

  return Buffer.concat([
    signature,
    chunk('IHDR', ihdr),
    chunk('IDAT', idat),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// ---------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------

function main() {
  const start = Date.now();

  const __dirname = dirname(fileURLToPath(import.meta.url));
  const outputPath = resolve(
    __dirname,
    '..',
    'app/ios/MindBridge/Images.xcassets/AppIcon.appiconset/Icon-1024.png',
  );

  console.log('Rasterizing ' + WIDTH + '×' + HEIGHT + ' canvas...');
  const raw = rasterize();
  console.log('  raw pixel buffer: ' + raw.length + ' bytes');

  console.log('Compressing + assembling PNG...');
  const png = buildPng(raw);
  console.log('  output PNG: ' + png.length + ' bytes');

  writeFileSync(outputPath, png);
  console.log('Wrote ' + outputPath);
  console.log('Done in ' + (Date.now() - start) + ' ms');
}

main();
