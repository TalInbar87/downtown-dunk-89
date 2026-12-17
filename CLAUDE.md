# Downtown Dunk '89

Original 16-bit style 5-on-5 arcade basketball game. Static site on GitHub Pages, online play over PeerJS (WebRTC).

Read before working:
- `learning.md`: stack, architecture, key patterns, gotchas
- `memory.md`: session log, decisions, open items

## Project rules
- Game logic stays in `src/sim.js`: pure functions, no DOM, deterministic with an injected `rng`. New gameplay = tests in `src/sim.test.js` first.
- Anything received from the other player goes through `src/protocol.js` sanitisers. Never trust a field from the network; never put it in `innerHTML`.
- Keep the game original: no real leagues, teams, players, logos or another game's look. Fictional teams live in `src/teams.js`.
- No backend, no Supabase, no secrets. If that changes, follow the global stack and security rules.
- `npm run lint && npm run typecheck && npm test && npm run build` must pass before every commit.
- Work on a branch, open a PR, merge after CI is green. `main` deploys to Pages automatically.

## Commands
- `npm run dev`: local dev server (http://localhost:5173/downtown-dunk-89/)
- `npm test`: Vitest with coverage (thresholds in `vite.config.js`)
- `npm run build`: production build into `dist/`
