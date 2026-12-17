import { defineConfig } from 'vite';

// GitHub Pages serves the site from /<repo>/, so assets need that base path.
export default defineConfig({
  base: '/downtown-dunk-89/',
  test: {
    environment: 'node',
    coverage: {
      provider: 'v8',
      // Game logic and the network protocol are pure modules and fully tested.
      // render.js, input.js, net.js and main.js are canvas/DOM/WebRTC glue,
      // checked by playing the game in a browser.
      include: ['src/sim.js', 'src/teams.js', 'src/protocol.js'],
      thresholds: { lines: 80, functions: 80, branches: 70, statements: 80 },
    },
  },
});
