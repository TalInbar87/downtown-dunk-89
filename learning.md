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
| `src/controls.js` | Pure, tested. Keyboard layouts as data (`web`, `duo`, `arcade`), `keyAction(layout, code)`, gamepad `padState` / `padEdges` / `padOrder`. |
| `src/arcade.js` | Pure, tested. Arcade cabinet flow (`?arcade`): attract -> select -> game -> pause / over -> attract. `arcadeInput(A, p, ev)` / `arcadeTick(A, dt)` return a command (`play`, `pause`, `resume`, `attract`) that `main.js` carries out. |
| `src/input.js` | Two players: keyboard through a layout, gamepads polled each frame (`inp.poll()` from the main loop), touch stick + A/B/C for P1 only. `onAct(p, k)`, `onStart(p)`, `onMenu(p, ev)`. |
| `src/main.js` | Menus, roster editor, game loop, host/guest wiring, sound (WebAudio beeps), mobile play mode. |
| `scripts/png.mjs` | Dependency-free PNG writer and the pixel-art app icon. `npm run icons` regenerates `public/*.png`. |
| `public/` | Web app manifest and icons, copied as-is by Vite (paths get the `/downtown-dunk-89/` base). |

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

## Arcade mode on a regular computer
- Player 1 has J/K/L next to the MAME keys because Ctrl + arrows switches desktops on a Mac. Enter and a click act as 1P start. Keyboard help shows until a gamepad is connected (`padsOn` in `src/main.js`).

## Offline
- Fonts come from `@fontsource/press-start-2p` and `@fontsource/rubik` (latin subsets, imported at the top of `src/main.js`), not Google Fonts.
- `vite.config.js` has a small plugin that, after `vite build`, writes `dist/sw.js` from `scripts/sw.mjs` (tested): every built file is precached under a cache named after a hash of the build. Pages: network first, falling back to the cached copy (any query, e.g. `?arcade`, matches). Assets: cache first. Other origins (PeerJS) are never touched, so online play needs the internet.
- Registration uses `import.meta.env.PROD` / `BASE_URL` as plain text: wrapping `import.meta` in a cast stops Vite from replacing it. `jsconfig.json` loads `vite/client` types for this.
- Check it with the "preview" launch config: load once, stop the server, reload.

## Invite links
- `inviteUrl` / `parseInvite` / `inviteText` in `src/protocol.js` (tested). The code in the link is untrusted: `parseInvite` only accepts a valid 4-character code.
- Auto-join is deliberately not automatic: the guest taps Join, so they can pick a team first.

## Mobile
- `body.touch` is set in JS (coarse pointer, or touch points with no hover). All phone CSS keys off `body.touch.play`, not `@media (pointer:coarse)`, so tablets with keyboards still get it.
- `body.play` is on while a game is running. Portrait: column layout with a "turn sideways" tip. Landscape: grid with stick left, A/B/C right, court sized from the remaining height.
- Starting a game from a tap calls `requestFullscreen` + `screen.orientation.lock('landscape')` (Android only; failures are ignored). iPhone gets full screen through Add to Home Screen (`apple-mobile-web-app-capable`).
- Local games pause on `visibilitychange`. Vibration only after `navigator.userActivation.hasBeenActive` (Chrome logs errors otherwise).
- To test landscape in the browser pane: custom sizes don't emulate touch, so add the `touch` class by hand.

## Controls and arcade mode
- Website single player uses the `web` layout (unchanged keys). "2 players, same screen" switches to `duo` (P1 WASD + F/G/H, P2 arrows + J/K/L); back to `web` on the menu. `?arcade` uses `arcade` for the page's lifetime.
- Gamepads: a pad claims the first free player slot when it first presses a button (`claimSlot`, remembered by `gamepad.index`, freed on disconnect). Connection order is not trusted: two identical DragonRise (0079:0006) encoders can swap after a reboot.
- Zero-delay encoders report `mapping === ''`: stick on axes 0/1 as ±1, no d-pad buttons, buttons 0..9 in wiring order. `padState` reads axes first, d-pad 12-15 only as a fallback, buttons through a mapping (`PAD_DEFAULT` 0=a, 1=b, 2/3=c, 9=start, 8=select).
- Button setup (arcade only): hold one pad button 3 s on attract/select, or F2. Steps SHOOT/PASS/SPECIAL/START (`setupPress`), saved in localStorage `dd89-pads` keyed by `gamepad.id`, read back through `loadPadMaps` (validated). Identical encoders share an id, so one mapping covers both; F2 asks once per distinct id and binds to whichever pad presses first.
- Sticks are read digitally (dead zone 0.35) since arcade sticks are switches. Pad direction wins over keys.
- `press()` in input.js reads `active()` *before* calling `onMenu`, so the A press that starts or resumes a game does not also make the player jump.
- Online modes only take P1's controls (`onAct` ignores p = 1 unless the game is local).
- `render.draw` takes `meter` as one object or an array (one per human team).
- Arcade layout: Left Ctrl / Left Alt are game buttons, so input.js calls `preventDefault` on them outside the web layout.

## Gotchas
- In this sandbox npm can't write `~/.npm`: use `npm_config_cache="$TMPDIR/npm-cache"`.
- The sandbox keeps `.git/config` read-only: create branches with `git switch --no-track -c`, push with `git -c credential.helper='!gh auth git-credential' push origin <branch>`.
- The deny rules block writing `.env.example`; the project needs no env vars, so it is omitted.
- ESLint flags the control-character regex in `protocol.js` on purpose; it is disabled on that line with a reason.
- `tsc` sees `TEAMS` as a mixed array unless the JSDoc type on it stays.
- In a sandboxed session the Vite file watcher can miss edits made from the shell: restart `vite --force` if the page serves an old module.
- The browser pane, when hidden, stops `requestAnimationFrame`. To fast-forward a game in testing, replace `requestAnimationFrame` with a `setTimeout` that passes a timestamp growing 50 ms each call. The main loop clamps `dt` to 0..0.05 s.
- Tests that teleport players must remember AI defenders chase a lagging target, and `humans:[true,true]` makes one defender human-controlled (it then stands still).
