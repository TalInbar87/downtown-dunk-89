# Learning: Downtown Dunk '89

## Stack
- Vanilla JS (ES modules), Vite 5 build, Vitest 2 + v8 coverage, ESLint 9 flat config, `tsc --noEmit` over JSDoc (`jsconfig.json`, checkJs).
- PeerJS 1.5 for online play. No backend, no env vars, no database.
- Hosting: GitHub Pages via `.github/workflows/deploy.yml` (Actions artifact deploy). Vite `base` is `/downtown-dunk-89/`.

## Architecture
| File | Role |
|---|---|
| `src/sim.js` | Whole game simulation. `createGame`, `step(G, dt)`, `act(G, team, key)`, `setInput`, `setup`, `togglePause`. Units: feet, seconds. Court 94x50, team 0 attacks right rim. |
| `src/teams.js` | Six fictional teams, 5 players each, ratings `[speed, shooting, defence, height]`. `rosterFor(tid, saved)` merges custom names/numbers. |
| `src/protocol.js` | Online message format: `encodeSnapshot`/`applySnapshot`, `sanitizeInput`, `sanitizeRoster`, match codes. |
| `src/net.js` | PeerJS wrapper: `hostMatch(code)` / `joinMatch(code)`. Peer id = `downtown-dunk-89-v1-<code>`. |
| `src/render.js` | Canvas drawing (960x540 logical, pixelated). Read-only on state. |
| `src/input.js` | Keyboard + touch stick + A/B/C buttons. |
| `src/main.js` | Menus, roster editor, game loop, host/guest wiring, sound (WebAudio beeps). |

## Online model
- Host is authoritative: runs `step`, sends `{k:'st', s: snapshot}` every 50 ms.
- Guest sends `{k:'hello', team, r}` once, then `{k:'in', x, y, a, au, b, c}` where a/au/b/c are press counters (absolute state, so a dropped message loses nothing).
- Guest keeps a view copy of the game, sets `tx/ty` from snapshots and interpolates locally.
- Peer errors: `unavailable-id` (code taken, host retries), `peer-unavailable` (wrong code).

## Gameplay patterns
- Defenders chase a lagging target (`gx/gy`, rate depends on defence rating) so quick moves beat them; on-ball cushion 3.6 ft, help defence sags 25% toward the ball.
- `moveTo` steers around bodies; `separate` keeps 2 ft between players.
- Crossover (`c`): 0.45 s burst at 1.6x speed, chance to stun nearby defenders for 0.7 s.
- Shot % = distance band x contest x release timing x shooting rating x difficulty.
- Difficulty: `DIFF` table in `sim.js`, applied through `dm(G, p, kind)`. `cpu*` multipliers apply to teams with `humans[t] === false`, `hum*` to human teams. Online forces `medium` so both sides are equal.
- Steal (`c` on defence, `reach()`): 0.8 s cooldown, range 4.2 ft for the dribbler, 3.5 ft for a pass in flight; a miss stuns the defender for 0.3 s. `a` on defence is jump/block only. AI steal range is 4.2 ft (just past the 3.6 ft cushion).

## Gotchas
- In this sandbox npm can't write `~/.npm`: use `npm_config_cache="$TMPDIR/npm-cache"`.
- The deny rules block writing `.env.example`; the project needs no env vars, so it is omitted.
- ESLint flags the control-character regex in `protocol.js` on purpose; it is disabled on that line with a reason.
- `tsc` sees `TEAMS` as a mixed array unless the JSDoc type on it stays.
- Tests that teleport players must remember AI defenders chase a lagging target, and `humans:[true,true]` makes one defender human-controlled (it then stands still).
