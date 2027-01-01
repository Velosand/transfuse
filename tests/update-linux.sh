#!/bin/bash
# An old AppImage updates itself, in a virtual screen.
# Usage: update-linux.sh OLD.AppImage WEB VERSION PICTURES. WEB is a folder with the new version, and tests/old-app.sh makes the old app.
set -eu
old=$1 web=$2 version=$3 out=$4
export HOME; HOME=$(mktemp -d)
app="$HOME/My Apps/transfuse" new=$web/v$version/transfuse-linux-x86_64.AppImage
shot() { import -window root "$out/$1.png"; }
fail() { shot failed; cat "$out/server.txt"; ls -la "$HOME/Transfuse" "$HOME/My Apps"; echo "FAILED: $1"; exit 1; }
wait_for() { for _ in $(seq 300); do "$@" >/dev/null 2>&1 && return; sleep .1; done; return 1; }
asked() { [ "$(grep -c 'GET /latest' "$out/server.txt")" -ge 2 ]; }   # Once by this script
window() { xdotool search --onlyvisible --name '^Transfuse$' | head -1 | grep .; }
python3 "$(dirname "$0")/web.py" "$web" 2> "$out/server.txt" & server=$!
openbox & wm=$!
trap 'kill $server $wm; pkill -f "usr/lib/transfuse/transfuse|My Apps/transfuse" || true' EXIT
mkdir -p "$HOME/Transfuse" "$HOME/My Apps"
echo 1 > "$HOME/Transfuse/.updates"
echo off > "$HOME/Transfuse/.usage"   # Answers the notice that would be in the place of the button
echo 'GET http://127.0.0.1:8766/latest' > "$HOME/Transfuse/Mine.http"
cp "$old" "$app"; chmod 755 "$app"
# The app asks only once a day, so the server has to be there first.
wait_for curl -fs http://127.0.0.1:8766/latest || fail 'starting the server'
"$app" & first=$!
wait_for window || fail 'opening the old app'
wait_for asked || fail 'asking for a new version'
sleep 2; shot before
win=$(window)
eval "$(xdotool getwindowgeometry --shell "$win" | grep -E '^HEIGHT=')"
xdotool windowactivate --sync "$win" mousemove --window "$win" 120 $((HEIGHT - 59)); sleep .2; xdotool click 1
closed() { ! kill -0 "$first"; }
wait_for closed || fail 'closing the old app'
wait_for window || fail 'opening the new app'
sleep 2; shot after
cmp "$app" "$new" || fail 'putting the new app in place'
[ -x "$app" ] && [ "$(ls -A "$HOME/My Apps")" = transfuse ] || fail 'leaving nothing behind'
grep -q latest "$HOME/Transfuse/Mine.http" || fail 'keeping the requests'
echo 'RESULT the update worked'
