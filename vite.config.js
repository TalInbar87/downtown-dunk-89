import { defineConfig, configDefaults } from 'vitest/config';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { precacheList, swSource } from './scripts/sw.mjs';

/** After the build, write dist/sw.js listing every built file so the game works offline. */
function offlineWorker() {
  let outDir = 'dist';
  return {
    name: 'dd89-offline-worker',
    apply: 'build',
    configResolved(c) { outDir = c.build.outDir; },
    closeBundle() {
      const walk = (d) => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]));
      const files = walk(outDir).map((f) => relative(outDir, f));
      const list = precacheList(files);
      const hash = createHash('sha256');
      for (const f of list.slice(1)) hash.update(f).update(readFileSync(join(outDir, f)));
      writeFileSync(join(outDir, 'sw.js'), swSource(list, hash.digest('hex').slice(0, 12)));
    },
  };
}

// GitHub Pages serves the site from /<repo>/, so assets need that base path.
export default defineConfig({
  base: '/downtown-dunk-89/',
  plugins: [offlineWorker()],
  test: {
    environment: 'node',
    exclude: [...configDefaults.exclude, '.claude/**'], // other sessions' worktrees
    coverage: {
      provider: 'v8',
      // Game logic and the network protocol are pure modules and fully tested.
      // render.js, input.js, net.js and main.js are canvas/DOM/WebRTC glue,
      // checked by playing the game in a browser.
      include: ['src/sim.js', 'src/teams.js', 'src/protocol.js', 'src/controls.js', 'src/arcade.js'],
      thresholds: { lines: 80, functions: 80, branches: 70, statements: 80 },
    },
  },
});
