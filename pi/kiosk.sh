#!/usr/bin/env bash
# Opens Downtown Dunk '89 full screen in Chromium and reopens it if it closes.
# Started by the desktop's autostart (set up by pi/install.sh).
#
#   kiosk.sh                   start the kiosk (does nothing if it is already running)
#   kiosk.sh --stop            close the game and stop reopening it until the next login
#   kiosk.sh --restart-browser close Chromium; the kiosk loop opens it again
set -uo pipefail

APP=downtown-dunk-89
PORT=${DD89_PORT:-8089}
URL=${DD89_URL:-http://127.0.0.1:$PORT/$APP/?arcade}
DATA_DIR="${XDG_DATA_HOME:-$HOME/.local/share}/$APP"
PROFILE="$DATA_DIR/chromium-profile"
LOG="$DATA_DIR/kiosk.log"
PIDFILE="$DATA_DIR/kiosk.pid"
STOPFILE="$DATA_DIR/kiosk.stop"

mkdir -p "$DATA_DIR"

close_browser() {
  pkill -f -- "--user-data-dir=$PROFILE" 2>/dev/null || true
}

case ${1:-} in
  --stop)
    touch "$STOPFILE"
    if [[ -f $PIDFILE ]]; then
      kill "$(cat "$PIDFILE")" 2>/dev/null || true
      rm -f "$PIDFILE"
    fi
    close_browser
    echo "Kiosk stopped. It starts again at the next login, or run: $0"
    exit 0
    ;;
  --restart-browser)
    close_browser
    exit 0
    ;;
  "") ;;
  *)
    echo "Usage: $0 [--stop | --restart-browser]" >&2
    exit 2
    ;;
esac

rm -f "$STOPFILE"

# Only one kiosk at a time, even if two autostart files both start it.
exec 9>"$DATA_DIR/kiosk.lock"
if ! flock -n 9; then
  echo "The kiosk is already running."
  exit 0
fi
echo $$ >"$PIDFILE"

# Keep the log small.
if [[ -f $LOG ]] && [[ $(wc -c <"$LOG") -gt 1000000 ]]; then
  : >"$LOG"
fi
exec >>"$LOG" 2>&1
echo "$(date '+%F %T') kiosk starting: $URL"

BROWSER=""
for b in chromium-browser chromium; do
  if command -v "$b" >/dev/null 2>&1; then
    BROWSER=$b
    break
  fi
done
if [[ -z $BROWSER ]]; then
  echo "Chromium not found. Install it with: sudo apt install chromium-browser (or chromium)"
  exit 1
fi

server_up() {
  if command -v curl >/dev/null 2>&1; then
    curl -fsS -o /dev/null --max-time 2 "$URL"
  else
    (exec 3<>"/dev/tcp/127.0.0.1/$PORT") 2>/dev/null
  fi
}

# Wait up to a minute for the local game server.
for _ in $(seq 1 60); do
  server_up && break
  sleep 1
done
server_up || echo "$(date '+%F %T') game server not answering on port $PORT yet; opening Chromium anyway"

FLAGS=(
  --kiosk
  --noerrdialogs
  --disable-infobars
  --no-first-run
  --autoplay-policy=no-user-gesture-required
  --check-for-update-interval=31536000
  --disable-session-crashed-bubble
  --password-store=basic
  --overscroll-history-navigation=0
  --disable-pinch
  --user-data-dir="$PROFILE"
)
if [[ -n ${WAYLAND_DISPLAY:-} ]]; then
  FLAGS+=(--ozone-platform-hint=auto)
fi

while [[ ! -e $STOPFILE ]]; do
  # After a power cut Chromium thinks it crashed; clear that so no "Restore pages?" prompt shows.
  prefs="$PROFILE/Default/Preferences"
  if [[ -f $prefs ]]; then
    sed -i 's/"exited_cleanly":false/"exited_cleanly":true/; s/"exit_type":"[^"]*"/"exit_type":"Normal"/' "$prefs" 2>/dev/null || true
  fi
  "$BROWSER" "${FLAGS[@]}" "$URL" 9>&-
  rc=$?
  [[ -e $STOPFILE ]] && break
  echo "$(date '+%F %T') Chromium exited (code $rc); reopening in 2 s"
  sleep 2
done
rm -f "$PIDFILE"
echo "$(date '+%F %T') kiosk stopped"
