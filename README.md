# Downtown Dunk '89

An original 16-bit style arcade basketball game: full-court 5-on-5, six made-up teams, and online head-to-head play in the browser.

Play: https://talinbar87.github.io/downtown-dunk-89/

## Controls
| Button | Keys | With the ball | On defence |
|---|---|---|---|
| Move | Arrows / WASD | Dribble | Guard |
| A | Space / J | Hold to jump, release at the top to shoot (dunk up close) | Jump to block |
| B | K / X | Pass where you steer | Switch to the player nearest the ball |
| C | L / C / Shift | Crossover burst | Steal: reach for the ball or a passing ball |

Touch screens get a stick and A/B/C buttons. On a phone the game goes full screen while you play: turn it sideways for the biggest court. Add the page to your Home Screen to play it like an app (full screen on iPhone too).

Difficulty (Easy / Medium / Hard) changes the computer's shooting, steals, blocks, reaction time and speed, and on Easy/Hard also helps or hinders your own shots and steals. Online matches always play on Medium.

## Online
One player clicks **Host a match** and sends the invite link (Copy link, Share, or WhatsApp) or the 4-character code. The other opens the link, which fills in the code, picks a team and clicks **Join**. The browsers connect directly (WebRTC); the public PeerJS service only introduces them.

## Develop
```bash
npm ci
npm run dev
npm test
```

## Raspberry Pi arcade cabinet
Run the game offline on a Raspberry Pi in a home-built cabinet with two arcade joysticks, booting straight into full screen: see [pi/README.md](pi/README.md).
