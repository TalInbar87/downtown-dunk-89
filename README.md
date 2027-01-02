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

### Two players, same screen
Click **2 players, same screen**. Player 1 (left team) and player 2 (right team) share the keyboard, or each use a gamepad:

| Button | Player 1 | Player 2 |
|---|---|---|
| Move | WASD | Arrows |
| A | F | J |
| B | G | K |
| C | H | L |
| Pause | P / Esc | P / Esc |

### Gamepads
Any gamepad the browser sees works, including USB "zero delay" arcade encoders (two identical encoders, one per player, are fine). The first pad to press a button becomes player 1, the next player 2, so it doesn't matter which encoder the system lists first after a reboot. The joystick is read from the first two axes (the d-pad buttons are only a fallback).

| Pad | Does |
|---|---|
| Stick or d-pad | Move |
| Button 0 (A / cross) | A |
| Button 1 (B / circle) | B |
| Buttons 2 and 3 | C |
| Start (9) / Select (8) | Pause on the website; start / coin in arcade mode |

Those are the defaults. Encoder buttons can be wired in any order, so arcade mode has a **button setup**: on the attract or team-select screen, hold any button on a controller for 3 seconds (or press F2 on a keyboard), then press SHOOT, PASS, SPECIAL and START when asked. The mapping is saved in the browser for that kind of controller (identical encoders share one mapping, so set up one of them). Esc cancels.

Gamepad support is covered by unit tests and simulated pads in the browser, but has not been tried on real hardware yet.

Touch screens get a stick and A/B/C buttons. On a phone the game goes full screen while you play: turn it sideways for the biggest court. Add the page to your Home Screen to play it like an app (full screen on iPhone too).

Difficulty (Easy / Medium / Hard) changes the computer's shooting, steals, blocks, reaction time and speed, and on Easy/Hard also helps or hinders your own shots and steals. Online matches always play on Medium.

## Arcade cabinet mode
Open the game with `?arcade` on the address, for example `https://talinbar87.github.io/downtown-dunk-89/?arcade` or `http://localhost:8080/index.html?arcade` from a local server (`#arcade` works too, for a page opened as a file). The page shows only the court, fills the screen, hides the mouse pointer and drops online play. Everything works with joysticks and buttons:

- **Attract:** the computer plays itself behind "PRESS 1P OR 2P START" (free play).
- **1P start:** pick your team (stick left/right, A to confirm), then the computer's team; stick up/down changes the difficulty. Player 2 can press start here to join.
- **2P start:** both players pick a team and press A; the game starts when both are ready (always Medium).
- **In game:** start pauses. Paused: A resumes, B quits to the attract screen.
- **Game over:** the final score shows, start plays again with the same teams, otherwise it goes back to attract after 8 seconds. A select screen left alone for 60 seconds also goes back.

Arcade keys (the MAME / I-PAC defaults that keyboard encoders send):

| | Player 1 | Player 2 |
|---|---|---|
| Move | Arrows | R (up) F (down) D (left) G (right) |
| A: shoot / jump | Left Ctrl | A |
| B: pass / switch | Left Alt | S |
| C: crossover / steal | Space | Q |
| Start | 1 | 2 |
| Coin (= start, free play) | 5 | 6 |
| Pause | P / Esc | P / Esc |

On a regular computer, Enter also works as 1P start (and confirms, pauses and resumes) and J / K / L as player 1's A / B / C; a mouse click works as start on the menus. The keys are shown on screen until a gamepad is connected.

Gamepads work the same way in arcade mode (Start or Select = start for that player). F2 opens the gamepad button setup.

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
