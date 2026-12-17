// Writes the app icons into public/. Run with `npm run icons` after changing scripts/png.mjs.
import { writeFileSync, mkdirSync } from 'node:fs';
import { encodePNG, iconPixels } from './png.mjs';

const out = new URL('../public/', import.meta.url);
mkdirSync(out, { recursive: true });
const files = [
  ['icon-192.png', 192, false],
  ['icon-512.png', 512, false],
  ['icon-maskable-512.png', 512, true],
  ['apple-touch-icon.png', 180, false],
];
for (const [name, size, maskable] of files) {
  writeFileSync(new URL(name, out), encodePNG(size, size, iconPixels(size, { maskable })));
  console.log(`public/${name}`);
}
