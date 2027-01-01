#!/bin/bash
# Uses the installed Flatpak or snap in a virtual screen beside tests/server.py: whether it has a window, the network, the saved requests and a file dialog.
# The rest is the same program as in the .deb, which drive-linux.sh uses. It puts files in ~/Transfuse, so run it on a spare computer.
# Usage: dbus-run-session -- xvfb-run -a -s '-screen 0 1280x800x24' drive-store.sh PICTURES APP...
set -eu
out=$1; shift
here=$(cd "$(dirname "$0")" && pwd) box=$HOME/Transfuse
mkdir -p "$box"
printf 'GET http://localhost:8765/saved\n' > "$box/Test.http"
echo off > "$box/.updates"
cp "$here/collection.json" "$HOME/my é shop.json"
# The portal that shows the file dialog is started by D-Bus or systemd, and has to find the screen too.
dbus-update-activation-environment --systemd DISPLAY XAUTHORITY || dbus-update-activation-environment DISPLAY XAUTHORITY
openbox & wm=$!
sleep .5
"$@" & pid=$!
trap 'kill $wm $pid 2>/dev/null || true' EXIT
wait_for() { for _ in $(seq 200); do "$@" >/dev/null 2>&1 && return; sleep .1; done; return 1; }
shot() { echo "$SECONDS s: $1"; import -window root "$out-$1.png"; }
fail() { shot failed; echo "FAILED: $1"; exit 1; }
window() { xdotool search --onlyvisible --name "$1"; }
wait_for window '^Transfuse$' || fail 'opening the window'
win=$(window '^Transfuse$' | head -1)
xdotool windowactivate --sync "$win"
sleep 3
click() { xdotool mousemove --window "$win" "$1" "$2"; sleep .1; xdotool click 1; sleep .3; }
seen() { curl -s localhost:8765/seen | grep -qF "$1"; }
shot idle
click 80 106; click 700 66; xdotool key Return
wait_for seen '"GET /saved"' || fail 'sending a saved request'
sleep .5; shot sent
click 90 28; click 700 66; xdotool type --delay 20 'localhost:8765/a?b=C_d'; xdotool key Return
wait_for seen 'GET /a?b=C_d' || fail 'typing an address'
click 196 28
wait_for window 'Import a collection' || fail 'opening the file dialog'
dialog=$(window 'Import a collection' | head -1)
sleep 1; xdotool windowactivate --sync "$dialog"
xdotool key ctrl+l; sleep .3; printf %s "$HOME/my é shop.json" | xclip -selection clipboard; xdotool key ctrl+a ctrl+v; sleep .5; shot dialog
for _ in 1 2; do window 'Import a collection' >/dev/null || break; xdotool key Return; sleep 1; done
wait_for test -n "$(sleep 1; find "$box" -mindepth 2 -name '*.http')" || fail 'importing a file'
shot imported
echo 'RESULT everything worked'
