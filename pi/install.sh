#!/usr/bin/env bash
# Sets up a Raspberry Pi as a Downtown Dunk '89 arcade cabinet:
#   - copies the built game (dist/) to ~/.local/share/downtown-dunk-89/www/downtown-dunk-89/
#   - runs a local web server for it on 127.0.0.1:8089 (systemd user service, starts at boot)
#   - opens the game full screen in Chromium when the desktop starts
#
# Run as your normal desktop user (not with sudo):
#   ./pi/install.sh                 install or reinstall (safe to run again)
#   ./pi/install.sh --no-autostart  install the game and server, but do not open it at login
#   ./pi/install.sh --dist DIR      use a built site from DIR instead of ./dist
#   ./pi/install.sh --uninstall     remove everything this script added
set -euo pipefail

HERE=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
REPO=$(cd "$HERE/.." && pwd)
# shellcheck source=pi/lib.sh
source "$HERE/lib.sh"

MARK="$APP/kiosk.sh" # every autostart line we add contains this text

LABWC_USER="$HOME/.config/labwc/autostart"
LABWC_SYSTEM=/etc/xdg/labwc/autostart
LXDE_USER="$HOME/.config/lxsession/LXDE-pi/autostart"
LXDE_SYSTEM=/etc/xdg/lxsession/LXDE-pi/autostart
WAYFIRE_USER="$HOME/.config/wayfire.ini"

usage() {
  sed -n '2,11p' "$0" | sed 's/^# \{0,1\}//'
}

# ---------- autostart helpers ----------

remove_marked_lines() { # $1 = file, $2 = "quiet" to say nothing
  local f=$1 quiet=${2:-}
  [[ -f $f ]] || return 0
  if grep -qF "$MARK" "$f"; then
    local tmp="$f.dd89.tmp"
    grep -vF "$MARK" "$f" >"$tmp" || true
    cat "$tmp" >"$f" # keeps the file's permissions
    rm -f "$tmp"
    [[ $quiet == quiet ]] || say "Removed the kiosk line from $f"
  fi
}

# A user autostart file replaces the system one, so start from a copy of it
# to keep the desktop (panel, file manager) working behind the game.
seed_user_file() { # $1 = user file, $2 = system file, $3 = state key
  local user=$1 system=$2 key=$3
  [[ -f $user ]] && return 0
  mkdir -p "$(dirname "$user")"
  if [[ -f $system ]]; then
    cp "$system" "$user"
  else
    : >"$user"
  fi
  state_set "$key" 1
  say "Created $user"
}

setup_labwc() {
  seed_user_file "$LABWC_USER" "$LABWC_SYSTEM" created_labwc
  remove_marked_lines "$LABWC_USER" quiet
  printf '"%s" &\n' "$KIOSK" >>"$LABWC_USER"
  chmod +x "$LABWC_USER" 2>/dev/null || true
  say "labwc (Wayland): the game opens at login via $LABWC_USER"
}

setup_lxde() {
  seed_user_file "$LXDE_USER" "$LXDE_SYSTEM" created_lxde
  remove_marked_lines "$LXDE_USER" quiet
  printf '@%s\n' "$KIOSK" >>"$LXDE_USER"
  say "LXDE (X11): the game opens at login via $LXDE_USER"
}

setup_wayfire() {
  if [[ ! -f $WAYFIRE_USER ]]; then
    warn "wayfire is installed but $WAYFIRE_USER does not exist; skipping wayfire. Log in to the wayfire desktop once and run this again if you use it."
    return 0
  fi
  remove_marked_lines "$WAYFIRE_USER" quiet
  local tmp="$WAYFIRE_USER.dd89.tmp" line="downtown_dunk_89 = $KIOSK"
  if grep -q '^\[autostart\][[:space:]]*$' "$WAYFIRE_USER"; then
    awk -v add="$line" '{ print } /^\[autostart\][[:space:]]*$/ && !done { print add; done = 1 }' \
      "$WAYFIRE_USER" >"$tmp"
  else
    { cat "$WAYFIRE_USER"; printf '\n[autostart]\n%s\n' "$line"; } >"$tmp"
  fi
  cat "$tmp" >"$WAYFIRE_USER"
  rm -f "$tmp"
  say "wayfire (Wayland): the game opens at login via $WAYFIRE_USER"
}

remove_autostart() {
  remove_marked_lines "$LABWC_USER"
  remove_marked_lines "$LXDE_USER"
  remove_marked_lines "$WAYFIRE_USER"
}

# Deletes a user autostart file we created, if it is now just the system copy again.
drop_seeded_file() { # $1 = user file, $2 = system file, $3 = state key
  local user=$1 system=$2 key=$3
  [[ $(state_get "$key") == 1 && -f $user ]] || return 0
  if { [[ -f $system ]] && cmp -s "$user" "$system"; } || [[ ! -s $user ]]; then
    rm -f "$user"
    say "Removed $user (it was created by the installer)"
  fi
}

setup_autostart() {
  local found=0
  if command -v labwc >/dev/null 2>&1 || [[ -d /etc/xdg/labwc ]]; then
    setup_labwc
    found=1
  fi
  if command -v wayfire >/dev/null 2>&1; then
    setup_wayfire
    found=1
  fi
  if command -v lxsession >/dev/null 2>&1 || [[ -d /etc/xdg/lxsession/LXDE-pi ]]; then
    setup_lxde
    found=1
  fi
  if [[ $found -eq 0 ]]; then
    warn "No supported desktop found (labwc, wayfire or LXDE). Install Raspberry Pi OS *with desktop*, or start the game yourself with: $KIOSK"
  fi
  if ! command -v chromium-browser >/dev/null 2>&1 && ! command -v chromium >/dev/null 2>&1; then
    warn "Chromium is not installed. Install it with: sudo apt install chromium-browser   (or: sudo apt install chromium)"
  fi
}

# ---------- server ----------

install_service() {
  local py
  py=$(command -v python3) || die "python3 not found (it comes with Raspberry Pi OS). Install it with: sudo apt install python3"
  mkdir -p "$UNIT_DIR"
  cat >"$UNIT_FILE" <<EOF
[Unit]
Description=Downtown Dunk '89 local game server (127.0.0.1:$PORT)

[Service]
ExecStart=$py -m http.server $PORT --bind 127.0.0.1 --directory $WWW_DIR
Restart=always
RestartSec=2

[Install]
WantedBy=default.target
EOF
  systemctl --user daemon-reload
  systemctl --user enable "$UNIT_NAME" >/dev/null 2>&1
  systemctl --user restart "$UNIT_NAME"
  say "Game server running: $URL (service $UNIT_NAME)"

  if loginctl show-user "$USER" -p Linger 2>/dev/null | grep -q '=yes'; then
    say "Linger already on for $USER"
  else
    say "Using sudo once to let your user services start at boot: sudo loginctl enable-linger $USER"
    sudo loginctl enable-linger "$USER"
    state_set linger_added 1
  fi
}

# ---------- controllers ----------

# Counts game controllers (zero-delay USB encoders show up as joysticks).
# by-path, not by-id: two identical encoders share one by-id name.
report_controllers() {
  local n=0 dev
  for dev in /dev/input/by-path/*-joystick; do
    [[ -e $dev ]] && n=$((n + 1))
  done
  if [[ $n -ge 2 ]]; then
    say "Found $n game controllers. The first one the Pi finds is player 1."
  elif [[ $n -eq 1 ]]; then
    warn "Found only 1 game controller. Plug in both encoders (player 1 first) and check: ls /dev/input/by-path/ | grep joystick"
  else
    say "No game controllers found right now. Plug in the USB encoders (player 1 first). Keyboard-style encoders work too and are not counted here."
  fi
  if command -v lsusb >/dev/null 2>&1 && lsusb 2>/dev/null | grep -qi '0079:0006'; then
    say "Zero-delay (DragonRise 0079:0006) encoder detected."
  fi
}

# ---------- main actions ----------

do_install() {
  local dist_arg=$1 autostart=$2
  require_normal_user
  require_user_systemd
  resolve_dist "$REPO" "$dist_arg"
  copy_site
  install -m 0755 "$HERE/kiosk.sh" "$KIOSK"
  install_service
  if [[ $autostart -eq 1 ]]; then
    setup_autostart
  else
    remove_autostart
    say "Autostart skipped (--no-autostart). Start the game yourself with: $KIOSK"
  fi
  state_set installed 1
  report_controllers
  echo
  say "Done. Reboot to start the cabinet:  sudo reboot"
  say "To try it now without rebooting:     $KIOSK &"
}

do_uninstall() {
  require_normal_user
  if [[ -x $KIOSK ]]; then
    "$KIOSK" --stop >/dev/null 2>&1 || true
  fi
  remove_autostart
  drop_seeded_file "$LABWC_USER" "$LABWC_SYSTEM" created_labwc
  drop_seeded_file "$LXDE_USER" "$LXDE_SYSTEM" created_lxde

  if command -v systemctl >/dev/null 2>&1 && systemctl --user show-environment >/dev/null 2>&1; then
    systemctl --user disable --now "$UNIT_NAME" >/dev/null 2>&1 || true
  fi
  if [[ -f $UNIT_FILE ]]; then
    rm -f "$UNIT_FILE"
    systemctl --user daemon-reload 2>/dev/null || true
    say "Removed the $UNIT_NAME service"
  fi

  if [[ $(state_get linger_added) == 1 ]]; then
    say "Using sudo to turn linger back off (the installer turned it on): sudo loginctl disable-linger $USER"
    sudo loginctl disable-linger "$USER" || warn "Could not turn linger off; it is harmless to leave on."
  fi

  rm -rf "$DATA_DIR" "$STATE_DIR"
  say "Removed $DATA_DIR (game files, Chromium kiosk profile, log)"
  say "Uninstalled. The project folder itself was left alone."
}

main() {
  local mode=install autostart=1 dist_arg=""
  while [[ $# -gt 0 ]]; do
    case $1 in
      --uninstall) mode=uninstall ;;
      --no-autostart) autostart=0 ;;
      --dist)
        [[ $# -ge 2 ]] || die "--dist needs a folder"
        dist_arg=$2
        shift
        ;;
      -h | --help)
        usage
        exit 0
        ;;
      *) die "Unknown option: $1 (try --help)" ;;
    esac
    shift
  done
  if [[ $mode == uninstall ]]; then
    do_uninstall
  else
    do_install "$dist_arg" "$autostart"
  fi
}

main "$@"
