# Memory: Downtown Dunk '89

## 2026-12-17: first version
Built:
- Original 16-bit style basketball game, 5-on-5, full court, 4 quarters + overtime, 24 s shot clock.
- Six fictional teams with rated players; roster editor for names/numbers (saved in localStorage).
- Smarter movement: delayed defender reactions, cushion, help defence, off-ball cuts, steering around players, crossover move.
- Online head-to-head via PeerJS (host code / join), host-authoritative with snapshots.
- CI (lint, typecheck, tests + coverage, build, audit) and GitHub Pages deploy workflow.

Decisions:
- Started from a request to recreate a 1989 licensed NBA game; kept it an original game instead (no real teams, players or look). User accepted fictional teams with editable names.
- GitHub Pages instead of GitLab Pages (user corrected). PeerJS over Supabase Realtime (user choice): no backend.
- Game logic isolated in `sim.js` for testing; coverage gate covers sim/teams/protocol only.

Open items:
- Fouls and free throws are not modelled.
- Halftime side switch not modelled.
- Online play has no latency compensation for the guest; fine on normal connections.
- PeerJS public broker is a third-party dependency; self-host a PeerServer if it becomes unreliable.
- No TURN server: some strict networks can't connect directly.

## 2026-12-17: steal button and difficulty
- C on defence is now a dedicated steal (reach). Works on the dribbler and on passes going by; misses leave the defender off balance. A on defence is jump/block only.
- Easy / Medium / Hard difficulty: changes CPU shooting, steals, blocks, reaction and speed, and human shooting/steals on easy/hard. Saved in prefs. Online always Medium.
- 34 tests.

Migrations not yet run: none (no database).
