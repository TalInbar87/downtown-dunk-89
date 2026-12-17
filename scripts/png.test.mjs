import { describe, it, expect } from 'vitest';
import { encodePNG, crc32, iconPixels } from './png.mjs';

describe('png encoder', () => {
  it('computes the standard CRC-32', () => {
    expect(crc32(Buffer.from('IEND', 'ascii'))).toBe(0xae426082);
  });

  it('writes a PNG with the right signature and size', () => {
    const png = encodePNG(2, 1, new Uint8Array([255, 0, 0, 255, 0, 0, 255, 255]));
    expect([...png.subarray(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
    expect(png.toString('ascii', 12, 16)).toBe('IHDR');
    expect(png.readUInt32BE(16)).toBe(2);
    expect(png.readUInt32BE(20)).toBe(1);
    expect(png.toString('ascii', png.length - 8, png.length - 4)).toBe('IEND');
  });

  it('rejects pixel data of the wrong length', () => {
    expect(() => encodePNG(2, 2, new Uint8Array(4))).toThrow();
  });
});

describe('icon', () => {
  const px = (buf, size, x, y) => [...buf.subarray((y * size + x) * 4, (y * size + x) * 4 + 4)];

  it('draws the ball on the dark background at any size', () => {
    for (const size of [180, 192, 512]) {
      const p = iconPixels(size);
      expect(p.length).toBe(size * size * 4);
      expect(px(p, size, 0, 0)).toEqual([0x1a, 0x0c, 0x12, 255]);
      const [r, g, b] = px(p, size, Math.round(size * 0.42), Math.round(size * 0.62)); // plain orange, away from the seams
      expect(r).toBeGreaterThan(150);
      expect(g).toBeLessThan(150);
      expect(b).toBeLessThan(100);
    }
  });

  it('keeps the maskable icon inside the safe zone', () => {
    const size = 512, p = iconPixels(size, { maskable: true });
    // 10% in from the edge is outside the 80% safe circle: still background
    expect(px(p, size, Math.round(size * 0.12), Math.round(size / 2))).toEqual([0x1a, 0x0c, 0x12, 255]);
  });
});
