// Zero-dependency RGBA PNG generator for PhaseEcho PWA icons
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const crcTable = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  crcTable[i] = c >>> 0;
}

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = crcTable[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function writePng(size, outPath) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  const cx1 = size * 0.36;
  const cx2 = size * 0.64;
  const cy = size * 0.5;
  const rMain = size * 0.255;
  const rInner = size * 0.145;
  const strokeMain = Math.max(2, size * 0.032);
  const strokeInner = Math.max(1.2, size * 0.014);

  // Two exact intersection points of circles centered at (cx1, cy) and (cx2, cy) with radius rMain
  const dx = (cx2 - cx1) / 2;
  const iyOffset = Math.sqrt(Math.max(0, rMain * rMain - dx * dx));
  const ix = size * 0.5;
  const iy1 = cy - iyOffset;
  const iy2 = cy + iyOffset;

  const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
  const ringGlow = (d, r, w) => {
    const diff = Math.abs(d - r);
    const core = Math.exp(-Math.pow(diff / (w * 0.55), 2));
    const halo = Math.exp(-Math.pow(diff / (w * 2.4), 2)) * 0.42;
    return core + halo;
  };

  for (let y = 0; y < size; y++) {
    const rowStart = y * (size * 4 + 1);
    raw[rowStart] = 0; // filter type 0
    for (let x = 0; x < size; x++) {
      // Base Abyssal Sonar radial background
      const dCenter = Math.hypot(x - size * 0.5, y - size * 0.5) / (size * 0.68);
      const t = clamp01(dCenter);
      let r = 10 * (1 - t) + 3 * t;
      let g = 24 * (1 - t) + 7 * t;
      let b = 42 * (1 - t) + 18 * t;

      // Subtle oscilloscope grid
      const gridStep = size / 8;
      const gx = Math.min(x % gridStep, gridStep - (x % gridStep));
      const gy = Math.min(y % gridStep, gridStep - (y % gridStep));
      if (gx < 0.7 || gy < 0.7) {
        const gm = 0.045 * (1 - t * 0.8);
        r += 56 * gm;
        g += 189 * gm;
        b += 248 * gm;
      }

      // Cyan positive wave (#38BDF8)
      const d1 = Math.hypot(x - cx1, y - cy);
      const c1 = ringGlow(d1, rMain, strokeMain) + ringGlow(d1, rInner, strokeInner) * 0.52;
      r += 56 * c1 * 0.95;
      g += 189 * c1 * 0.95;
      b += 248 * c1 * 0.95;

      // Magenta negative wave (#F43F5E)
      const d2 = Math.hypot(x - cx2, y - cy);
      const c2 = ringGlow(d2, rMain, strokeMain) + ringGlow(d2, rInner, strokeInner) * 0.52;
      r += 244 * c2 * 0.95;
      g += 63 * c2 * 0.95;
      b += 94 * c2 * 0.95;

      // Constructive white-gold intersection sparks (#FFFBEB / #FDE047)
      const ds1 = Math.hypot(x - ix, y - iy1);
      const ds2 = Math.hypot(x - ix, y - iy2);
      const ds = Math.min(ds1, ds2);
      const sparkCore = Math.exp(-Math.pow(ds / (size * 0.03), 2));
      const sparkGlow = Math.exp(-Math.pow(ds / (size * 0.11), 2)) * 0.78;
      r += 255 * sparkCore + 253 * sparkGlow;
      g += 251 * sparkCore + 224 * sparkGlow;
      b += 235 * sparkCore + 71 * sparkGlow;

      const idx = rowStart + 1 + x * 4;
      raw[idx] = Math.min(255, Math.round(r));
      raw[idx + 1] = Math.min(255, Math.round(g));
      raw[idx + 2] = Math.min(255, Math.round(b));
      raw[idx + 3] = 255;
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const png = Buffer.concat([
    signature,
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);

  fs.writeFileSync(outPath, png);
  console.log(`Generated ${outPath} (${size}x${size}, ${png.length} bytes)`);
}

const outDir = path.resolve(process.cwd(), 'public/icons');
fs.mkdirSync(outDir, { recursive: true });
writePng(180, path.join(outDir, 'icon-180.png'));
writePng(192, path.join(outDir, 'icon-192.png'));
writePng(512, path.join(outDir, 'icon-512.png'));
