#!/usr/bin/env bash
# Puts a new build of the game on the cabinet and restarts it.
#   ./pi/update.sh             use ./dist (builds it with npm if missing and npm exists)
#   ./pi/update.sh --dist DIR  use a built site from DIR
# Run pi/install.sh once first.
set -euo pipefail

HERE=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
REPO=$(cd "$HERE/.." && pwd)
# shellcheck source=pi/lib.sh
source "$HERE/lib.sh"

dist_arg=""
while [[ $# -gt 0 ]]; do
  case $1 in
    --dist)
      [[ $# -ge 2 ]] || die "--dist needs a folder"
      dist_arg=$2
      shift
      ;;
    -h | --help)
      sed -n '2,5p' "$0" | sed 's/^# \{0,1\}//'
      exit 0
      ;;
    *) die "Unknown option: $1 (try --help)" ;;
  esac
  shift
done

require_normal_user
require_user_systemd
[[ -f $UNIT_FILE ]] || die "The cabinet is not installed yet. Run ./pi/install.sh first."

resolve_dist "$REPO" "$dist_arg"
copy_site
install -m 0755 "$HERE/kiosk.sh" "$KIOSK"
systemctl --user restart "$UNIT_NAME"
say "Game server restarted"

# Reopen the game screen so it loads the new version (the kiosk loop reopens Chromium).
if [[ -f $DATA_DIR/kiosk.pid ]]; then
  "$KIOSK" --restart-browser
  say "Game screen reloading"
fi
say "Updated. If the old version still shows, close the game once more (Alt+F4): it reopens with the new one."
