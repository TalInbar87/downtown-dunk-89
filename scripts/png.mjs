// Minimal PNG writer and the game's pixel-art app icon (no image libraries needed).
import { deflateSync } from 'node:zlib';

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}

/** Encode RGBA pixels (Uint8Array, w*h*4) as a PNG file. */
export function encodePNG(w, h, rgba) {
  if (rgba.length !== w * h * 4) throw new Error(`expected ${w * h * 4} bytes, got ${rgba.length}`);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 6; // 8-bit RGBA
  const row = w * 4 + 1, raw = Buffer.alloc(row * h);
  for (let y = 0; y < h; y++) raw.set(rgba.subarray(y * w * 4, (y + 1) * w * 4), y * row + 1);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0)),
  ]);
}

const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16), 255];
const BG = hex('#1a0c12'), BALL = hex('#e8661e'), SHADE = hex('#b8480f'), SEAM = hex('#3a1405'), SHINE = hex('#ffb27a');

/** The icon on a 32x32 pixel grid: a chunky basketball. Maskable icons shrink it into the safe zone. */
function cell(gx, gy, maskable) {
  const c = 15.5, r = maskable ? 8.5 : 12, dx = gx - c, dy = gy - c, d = Math.hypot(dx, dy);
  if (d > r) return BG;
  const u = dx / r, v = dy / r;
  if (Math.abs(u) < 0.09 || Math.abs(v) < 0.09) return SEAM; // cross seams
  if (Math.abs(Math.hypot(u + 1.25, v) - 0.95) < 0.09 || Math.abs(Math.hypot(u - 1.25, v) - 0.95) < 0.09) return SEAM; // side curves
  if (Math.hypot(u + 0.45, v + 0.5) < 0.22) return SHINE;
  return u + v > 0.75 ? SHADE : BALL;
}

/** RGBA pixels for a size x size icon, scaled up from the 32x32 grid with nearest neighbour. */
export function iconPixels(size, { maskable = false } = {}) {
  const out = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++)
      out.set(cell(Math.floor((x * 32) / size), Math.floor((y * 32) / size), maskable), (y * size + x) * 4);
  return out;
}
