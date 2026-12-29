# Raspberry Pi arcade cabinet

Turn a Raspberry Pi 4 into a Downtown Dunk '89 cabinet: it boots straight into the game, full screen, with two arcade joysticks, and needs no internet.

How it works: the game is a static web page. The installer copies it onto the Pi, runs a tiny local web server for it (`127.0.0.1:8089`, only the Pi itself can reach it) and opens it in Chromium in kiosk mode (full screen, no browser bars) every time the desktop starts. If the browser closes, it opens again.

## The hardware this guide is for
- **Raspberry Pi 4 Model B, 4 GB.** (A Pi 5 works the same way; a Pi 3 may run it, but slowly.)
- The **official Raspberry Pi 5 V 3 A USB-C power supply**. Phone chargers often give too little power: the game then stutters and a lightning bolt icon appears.
- A microSD card of 16 GB or more.
- A screen on **HDMI 0** (the micro-HDMI port next to the USB-C power port).
- Sound: the screen's speakers over HDMI, or powered speakers / a small amplifier on the Pi's **3.5 mm audio jack**.
- A **SANWA-style DIY arcade kit**: two American-style (bat-top) joysticks, LED push buttons, and two **zero-delay USB encoders**, one per player (sold as "USB encoder for MAME / Pandora"). Each encoder shows up on the Pi as a game controller (USB ID `0079:0006`, "DragonRise Generic USB Joystick"), so no drivers or setup are needed.
- For setup only: a USB keyboard and mouse.

## 1. Wire the controls
Do this for each player; each player gets their own encoder board.

- **Joystick**: plug the joystick's 5-wire harness (4 directions + ground) into the encoder's **joystick port**. If the directions come out turned (up acts as left, and so on), turn the joystick in the panel until up is up; most have the harness plug on the side that faces you.
- **Buttons**: each button's 2-wire cable goes to one of the **K1…K10** ports. A sensible order, left to right on the panel:

  | Encoder port | Button | In the game |
  |---|---|---|
  | K1 | Button 1 | A: jump / shoot (dunk up close), block on defence |
  | K2 | Button 2 | B: pass, switch player on defence |
  | K3 | Button 3 | C: crossover burst, steal on defence |
  | START (or K10) | Start | Start / pause |
  | SELECT (or K9) | Coin | Insert coin |

  The exact order doesn't matter much: the game has a button-setup screen (below) that learns whatever you wired.
- **LED buttons** have two more wires for the light. Plug them into the encoder's **LED / 5 V leads** (on boards with LED support, the LED plug sits next to each K port; some kits use a separate LED cable per button). If a button works but does not light, its LED plug is missing or reversed: turn it around (LEDs only work one way round).
- If the encoder has a **mode or turbo switch**, leave it in its normal position (no turbo, no "auto-fire").
- Plug the encoders into any of the Pi's USB ports; the order doesn't matter (see [Which board is player 1](#which-board-is-player-1)).

Keyboard-style encoders (I-PAC and similar) also work: they use the MAME default keys.

## 2. Put Raspberry Pi OS on the card
1. On any computer, install **Raspberry Pi Imager** from raspberrypi.com/software.
2. Choose **Raspberry Pi 4**, then **Raspberry Pi OS (64-bit)**, the version *with desktop* (not "Lite").
3. Click **Edit settings** before writing: set a user name and password, your Wi-Fi (only needed for setup), and turn on SSH if you want to work from another computer.
4. Write the card, put it in the Pi and start it. Finish the first-boot questions.

Current images use the **Wayland** desktop with **labwc**; older Bookworm images used **wayfire**; you can also switch to **X11** in `raspi-config`. The installer handles all three.

## 3. Log in automatically
The game starts when the desktop starts, so the Pi must log in by itself:

```bash
sudo raspi-config
```

Choose **System Options → Boot / Auto Login → Desktop Autologin**. While you are there, turn off **Display Options → Screen Blanking** so the screen never goes dark between games. Finish and reboot.

## 4. Get the game onto the Pi
Pick one:

- **Copy the whole project folder** (with its `dist/` folder already built) to the Pi, for example on a USB stick, into your home folder.
- **Build on the Pi** (needs internet once): install Node.js (`sudo apt install nodejs npm`), copy or `git clone` the project, and the installer builds it for you.
- **Copy only what is needed**: on another computer run `npm ci && npm run build`, then copy the `pi/` folder and the `dist/` folder to the Pi side by side, like this:

  ```
  downtown-dunk-89/
    pi/
    dist/
  ```

## 5. Run the installer
Open a terminal on the Pi (Ctrl+Alt+T), go to the project folder and run:

```bash
cd ~/downtown-dunk-89
```

```bash
./pi/install.sh
```

Run it as your normal user, **not** with `sudo`. It asks for your password once, to let the game server start at boot (`loginctl enable-linger`); that is the only thing it does with `sudo`. It is safe to run again. At the end it tells you how many game controllers it can see: with both encoders plugged in, that should be 2.

Then reboot:

```bash
sudo reboot
```

The game should open full screen after the desktop appears.

Options:
- `./pi/install.sh --no-autostart`: install the game and server, but do not open the game at login.
- `./pi/install.sh --dist /path/to/dist`: use a built site from somewhere else.

## 6. Check the controls
**Does the Pi see both boards?** In a terminal:

```bash
ls /dev/input/by-path/ | grep joystick
```

You should see two lines, one per encoder. (`ls /dev/input/by-id` may show only one: both boards have the same name, so they share one entry there. That is normal.)

**Do the buttons and joystick work?** Install the test tool once (needs internet) and try each board:

```bash
sudo apt install joystick
```

```bash
jstest /dev/input/js0
```

Move the stick and press each button: the numbers change. Use `/dev/input/js1` for the second board. Press Ctrl+C to quit. Button 0 in `jstest` is K1, button 1 is K2, and so on.

**Map the buttons in the game.** In arcade mode, on the attract screen (the demo that plays when nobody is playing) or the team-select screen, **hold any button on a stick for about 3 seconds**, or press **F2** on a keyboard, to open the button-setup screen. It asks you to press SHOOT, PASS, SPECIAL and START in turn and remembers the result. Esc cancels. Two identical encoders share one saved mapping, so wire both panels the same way.

### Which board is player 1
The USB order doesn't matter: **the first stick to press a button becomes player 1**, and the other stick becomes player 2 when it presses Start. The game remembers this until the page reloads (or a board is unplugged), so after a reboot just press a button on player 1's stick first.

## Screen and sound
- **No sound**: right-click the speaker icon on the desktop's top bar and choose **HDMI** or **AV Jack** (the 3.5 mm jack), or run `sudo raspi-config` → **System Options → Audio**. Check the screen's or speakers' own volume too.
- **Picture too big or with black borders**: in `sudo raspi-config` → **Display Options**, try **Underscan**; or set the resolution in **Screen Configuration** on the desktop. 1920×1080 or 1280×720 works best on a Pi 4; avoid 4K.
- **Rotated (vertical) screen**: set the rotation in **Screen Configuration** on the desktop.
- The game plays sound on its own (the kiosk lets it start without a click).

## Getting out of the game
- With a keyboard plugged in: **Alt+F4** closes the game, but it **reopens after 2 seconds**. Press **Ctrl+Alt+T** to open a terminal (you may have to close the game with Alt+F4 first so the terminal is in front).
- To stop the game until the next reboot, in that terminal run:

  ```bash
  ~/.local/share/downtown-dunk-89/kiosk.sh --stop
  ```

- Or log in from another computer with SSH and run the same command.

## Updating the game
Build the new version (or copy a new `dist/` folder over the old one), then:

```bash
./pi/update.sh
```

It copies the new files, restarts the game server and reopens the game screen. If you still see the old version (the game keeps an offline copy), close it once more with Alt+F4: it reopens with the new one.

## Uninstalling

```bash
./pi/install.sh --uninstall
```

This removes the game server, the autostart lines and the copied game files. It does not delete the project folder, and it leaves Chromium and other programs installed.

## Troubleshooting
- **Black or blank screen after boot**: wait a minute (the first start is slow). Then check that the server runs:

  ```bash
  systemctl --user status downtown-dunk-89
  ```

  and open `http://127.0.0.1:8089/` in Chromium by hand.
- **Desktop shows but the game never opens**: check that auto-login is on (step 3), then look at the kiosk log:

  ```bash
  cat ~/.local/share/downtown-dunk-89/kiosk.log
  ```

  If it says Chromium is missing, install it with `sudo apt install chromium-browser` (on newer Raspberry Pi OS: `sudo apt install chromium`).
- **"No built game found"**: there is no `dist/` folder next to `pi/`. Build on another computer and copy it over (step 4).
- **"Cannot reach your user systemd"**: run the installer from a terminal on the Pi's desktop or over SSH as your own user, not through `sudo` or `su`.
- **Controls do nothing in the game, but `jstest` works**: browsers only report a controller after its first button press, so press a button once. Then use the button-setup screen (hold any button ~3 s on the attract screen, or press F2).
- **Only one board shows up**: try another USB cable or port; check `ls /dev/input/by-path/ | grep joystick` again. Plug the boards straight into the Pi, not through an unpowered hub.
- **A button does nothing in `jstest`**: its wire is loose or on a port you did not expect; check the plug on the encoder and on the button (the two switch tabs, not the LED tabs).
- **Game runs slowly**: use the official power supply, a 1080p or 720p screen mode, and make sure the Pi is not overheating (a small fan or heatsink case helps inside a closed cabinet).
- **Changed desktop type** (for example switched between Wayland and X11 in `raspi-config` → **Advanced Options**): run `./pi/install.sh` again.

## What the installer changes
- `~/.local/share/downtown-dunk-89/`: the game files (`www/`), the kiosk launcher, a separate Chromium profile and a log.
- `~/.config/systemd/user/downtown-dunk-89.service`: the local web server.
- One line in your desktop's autostart file, depending on the desktop: `~/.config/labwc/autostart` (Wayland, labwc), `~/.config/wayfire.ini` (Wayland, wayfire) or `~/.config/lxsession/LXDE-pi/autostart` (X11). If that file did not exist, it is created as a copy of the system one, so the rest of the desktop keeps working.
- `~/.config/downtown-dunk-89/install-state`: notes for the uninstaller.
