# Downtown Dunk '89

An original 16-bit style arcade basketball game: full-court 5-on-5, six made-up teams, and online head-to-head play in the browser.

Play: https://talinbar87.github.io/downtown-dunk-89/

## Controls
| Button | Keys | With the ball | On defence |
|---|---|---|---|
| Move | Arrows / WASD | Dribble | Guard |
| A | Space / J | Hold to jump, release at the top to shoot (dunk up close) | Jump to block or swipe |
| B | K / X | Pass where you steer | Switch to the player nearest the ball |
| C | L / C / Shift | Crossover burst | |

Touch screens get a stick and A/B/C buttons.

## Online
One player clicks **Host a match** and shares the 4-character code; the other types it and clicks **Join**. The browsers connect directly (WebRTC); the public PeerJS service only introduces them.

## Develop
```bash
npm ci
npm run dev
npm test
```
