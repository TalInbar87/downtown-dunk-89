# shellcheck shell=bash
# Shared settings and helpers for pi/install.sh and pi/update.sh.
# Sourced, not run on its own.

APP=downtown-dunk-89
PORT=8089
DATA_DIR="${XDG_DATA_HOME:-$HOME/.local/share}/$APP"
WWW_DIR="$DATA_DIR/www"
# The extra folder level matches Vite's base path (/downtown-dunk-89/).
SITE_DIR="$WWW_DIR/$APP"
STATE_DIR="${XDG_CONFIG_HOME:-$HOME/.config}/$APP"
STATE_FILE="$STATE_DIR/install-state"
UNIT_NAME="$APP.service"
UNIT_DIR="${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user"
UNIT_FILE="$UNIT_DIR/$UNIT_NAME"
KIOSK="$DATA_DIR/kiosk.sh"
URL="http://127.0.0.1:$PORT/$APP/?arcade"

say()  { printf '==> %s\n' "$*"; }
warn() { printf 'WARNING: %s\n' "$*" >&2; }
die()  { printf 'ERROR: %s\n' "$*" >&2; exit 1; }

require_normal_user() {
  if [[ ${EUID:-$(id -u)} -eq 0 ]]; then
    die "Run this as your normal desktop user, not as root or with sudo. It asks for sudo itself when it needs it."
  fi
}

require_user_systemd() {
  command -v systemctl >/dev/null 2>&1 || die "systemctl not found. This needs Raspberry Pi OS (Bookworm or newer)."
  if ! systemctl --user show-environment >/dev/null 2>&1; then
    die "Cannot reach your user systemd. Run this from a terminal on the Pi's desktop, or over SSH logged in as that user (not via 'sudo -u' or 'su')."
  fi
}

# Sets DIST to a folder holding the built site.
# $1 = project root, $2 = optional folder given with --dist.
resolve_dist() {
  local repo=$1 given=${2:-}
  if [[ -n $given ]]; then
    [[ -f $given/index.html ]] || die "No index.html in '$given'. Point --dist at the built dist/ folder."
    DIST=$(cd "$given" && pwd)
  else
    DIST="$repo/dist"
    if [[ ! -f $DIST/index.html ]]; then
      if command -v npm >/dev/null 2>&1 && [[ -f $repo/package.json ]]; then
        say "No built game in $DIST. Building it now (npm ci && npm run build). On a Pi this can take several minutes."
        (cd "$repo" && npm ci && npm run build) || die "The build failed. Build on another computer instead and copy the dist/ folder here."
        [[ -f $DIST/index.html ]] || die "The build finished but $DIST/index.html is missing."
      else
        die "No built game found in $DIST and it cannot be built here (needs npm and the project's package.json).
       On another computer, run:  npm ci && npm run build
       then copy the whole dist/ folder next to this pi/ folder (or pass --dist /path/to/dist)."
      fi
    fi
  fi
  if ! grep -q "/$APP/" "$DIST/index.html"; then
    warn "$DIST/index.html does not mention /$APP/. The game expects to be built with base '/$APP/' (see vite.config.js); it may show a blank screen."
  fi
}

# Copies DIST into SITE_DIR, swapping the old copy out only once the new one is complete.
copy_site() {
  local tmp="$WWW_DIR/.$APP.new" old="$WWW_DIR/.$APP.old"
  mkdir -p "$WWW_DIR"
  rm -rf "$tmp" "$old"
  mkdir -p "$tmp"
  cp -R "$DIST/." "$tmp/"
  if [[ -d $SITE_DIR ]]; then
    mv "$SITE_DIR" "$old"
  fi
  mv "$tmp" "$SITE_DIR"
  rm -rf "$old"
  # Opening http://127.0.0.1:8089/ jumps straight to the game.
  printf '<!DOCTYPE html><meta charset="utf-8"><meta http-equiv="refresh" content="0; url=/%s/?arcade"><title>Downtown Dunk &#39;89</title>\n' \
    "$APP" >"$WWW_DIR/index.html"
  say "Copied the game to $SITE_DIR"
}

state_get() { # $1 = key; prints its value or nothing
  [[ -f $STATE_FILE ]] || return 0
  sed -n "s/^$1=//p" "$STATE_FILE" | tail -n 1
}

state_set() { # $1 = key, $2 = value
  mkdir -p "$STATE_DIR"
  touch "$STATE_FILE"
  local tmp="$STATE_FILE.tmp"
  grep -v "^$1=" "$STATE_FILE" >"$tmp" || true
  printf '%s=%s\n' "$1" "$2" >>"$tmp"
  mv "$tmp" "$STATE_FILE"
}
