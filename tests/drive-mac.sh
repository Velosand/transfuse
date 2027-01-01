#!/bin/bash
# Uses the app like a person would, beside tests/server.py.
# It takes over the mouse, the keyboard and the clipboard, so run it on a spare Mac.
# Usage: drive-mac.sh APP PICTURES
set -eu
app=$1 out=$2 here=$(cd "$(dirname "$0")" && pwd)
home=$(mktemp -d)
box=$home/Transfuse
cat > "$home/hand.c" <<'C'
#include <ApplicationServices/ApplicationServices.h>
#include <Carbon/Carbon.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>
static void send(CGEventRef e, CGEventFlags f) { CGEventSetFlags(e, f); CGEventPost(kCGHIDEventTap, e); CFRelease(e); usleep(60000); }
// hand window PID | hand click X Y | hand drag X Y X2 | hand layout [NAME] | hand switch | hand type ASCII | hand key CODE [cmd] [shift]
int main(int n, char **v) {
    if (!strcmp(v[1], "window")) {
        CFArrayRef all = CGWindowListCopyWindowInfo(kCGWindowListOptionOnScreenOnly, 0);
        for (CFIndex i = 0; i < CFArrayGetCount(all); i++) {
            CFDictionaryRef w = CFArrayGetValueAtIndex(all, i);
            int pid = 0; CGRect r;
            CFNumberGetValue(CFDictionaryGetValue(w, kCGWindowOwnerPID), kCFNumberIntType, &pid);
            CGRectMakeWithDictionaryRepresentation(CFDictionaryGetValue(w, kCGWindowBounds), &r);
            if (pid == atoi(v[2]) && r.size.height > 200) { printf("%.0f %.0f %.0f %.0f\n", r.origin.x, r.origin.y, r.size.width, r.size.height); return 0; }
        }
        return 1;
    }
    if (!strcmp(v[1], "click")) {
        CGPoint p = CGPointMake(atof(v[2]), atof(v[3]));
        CGEventType t[] = {kCGEventMouseMoved, kCGEventLeftMouseDown, kCGEventLeftMouseUp};
        for (int i = 0; i < 3; i++) send(CGEventCreateMouseEvent(0, t[i], p, kCGMouseButtonLeft), 0);
        return 0;
    }
    if (!strcmp(v[1], "drag")) {
        double x = atof(v[2]), to = atof(v[4]), at[] = {x, x, (x + to) / 2, to, to};
        CGEventType t[] = {kCGEventMouseMoved, kCGEventLeftMouseDown, kCGEventLeftMouseDragged, kCGEventLeftMouseDragged, kCGEventLeftMouseUp};
        for (int i = 0; i < 5; i++) send(CGEventCreateMouseEvent(0, t[i], CGPointMake(at[i], atof(v[3])), kCGMouseButtonLeft), 0);
        return 0;
    }
    if (!strcmp(v[1], "layout") && n == 2) {
        char name[200];
        CFStringGetCString(TISGetInputSourceProperty(TISCopyCurrentKeyboardInputSource(), kTISPropertyInputSourceID), name, sizeof name, kCFStringEncodingUTF8);
        return puts(name) < 0;
    }
    if (!strcmp(v[1], "switch")) {   // Command-Space, with the Command key itself, which macOS waits for
        int code[] = {55, 49, 49, 55};
        for (int i = 0; i < 4; i++) send(CGEventCreateKeyboardEvent(0, code[i], i < 2), i < 3 ? kCGEventFlagMaskCommand : 0);
        return 0;
    }
    if (!strcmp(v[1], "layout")) {
        CFStringRef id = CFStringCreateWithFormat(0, 0, CFSTR("com.apple.keylayout.%s"), v[2]);
        CFDictionaryRef want = CFDictionaryCreate(0, (const void **)&kTISPropertyInputSourceID, (const void **)&id, 1, &kCFTypeDictionaryKeyCallBacks, &kCFTypeDictionaryValueCallBacks);
        CFArrayRef all = TISCreateInputSourceList(want, true);
        if (!all || !CFArrayGetCount(all)) return 1;
        TISInputSourceRef one = (TISInputSourceRef)CFArrayGetValueAtIndex(all, 0);
        return TISEnableInputSource(one) || TISSelectInputSource(one);
    }
    if (!strcmp(v[1], "type")) {
        for (char *c = v[2]; *c; c++) {
            UniChar u = *c;
            for (int down = 1; down >= 0; down--) {
                CGEventRef e = CGEventCreateKeyboardEvent(0, 0, down);
                CGEventKeyboardSetUnicodeString(e, 1, &u);
                send(e, 0);
            }
        }
        return 0;
    }
    CGEventFlags f = 0;
    for (int i = 3; i < n; i++) f |= strcmp(v[i], "cmd") ? kCGEventFlagMaskShift : kCGEventFlagMaskCommand;
    send(CGEventCreateKeyboardEvent(0, atoi(v[2]), 1), f);
    send(CGEventCreateKeyboardEvent(0, atoi(v[2]), 0), f);
}
C
cc "$home/hand.c" -o "$home/hand" -framework ApplicationServices -framework Carbon
hand() { "$home/hand" "$@"; }
export LC_ALL=en_US.UTF-8

shot() { screencapture -x "$out-$1.png"; }
fail() { shot failed; ls -1 "$box" || true; echo "FAILED: $1"; exit 1; }
click() { hand click $((left + $1)) $((top + $2)); sleep .5; }
key() { hand key "$@"; sleep .4; }
A=0 C=8 G=5 Q=12 V=9 RETURN=36 ESCAPE=53 END=119
paste() { printf %s "$1" | pbcopy; key $V cmd; }
# What the reply pane holds, by way of the clipboard.
reply() { click 900 400; key $A cmd; key $C cmd; pbpaste; }
# Goes to a path in the open dialog, and accepts it. $2 names the pictures. With $3, the path is pasted.
# There is no click in the dialog first: it has to have the keyboard already.
accept() {
    sleep 3; shot "$2-dialog"
    key $G cmd shift; sleep 1.5
    key $A cmd
    if [ -n "${3:-}" ]; then paste "$1"; else hand type "$1"; fi
    sleep 1.5; shot "$2-path"
    key $RETURN; sleep 1.5
    key $RETURN; sleep 2
    shot "$2"
}
pick() { click 187 56; accept "$@"; }

# Command-Space for the next keyboard layout, in place of Spotlight
hotkey() { defaults write com.apple.symbolichotkeys AppleSymbolicHotKeys -dict-add "$1" "<dict><key>enabled</key><$2/><key>value</key><dict><key>type</key><string>standard</string><key>parameters</key><array><integer>32</integer><integer>49</integer><integer>1048576</integer></array></dict></dict>"; }
hotkey 64 false; hotkey 61 true
/System/Library/PrivateFrameworks/SystemAdministration.framework/Resources/activateSettings -u; sleep 2
open -n --env HOME="$home" "$app"
sleep 6
pid=$(pgrep -f "$app/Contents/MacOS/transfuse") || fail 'opening'
trap 'kill $pid 2>/dev/null || true' EXIT
read -r left top width height <<< "$(hand window "$pid")" || fail 'finding the window'
echo "window at $left,$top size $width,$height"
shot open
footprint "$pid" 2>/dev/null | grep -i 'footprint:' | head -1 | sed 's/^/RESULT memory idle: /' || true

click 720 66; paste 'localhost:8765/users'; key $RETURN; sleep 2
shot reply
reply | grep -q 'Ada Lovelace' || fail 'copying a reply'

click 79 56                      # New request
click 720 66; paste 'wrong.test'
hand drag $((left + 720)) $((top + 66)) $((left + 340)); sleep .5; shot dragged   # Dragging over the address selects it
hand layout Ukrainian || fail 'choosing a Ukrainian keyboard'
sleep 1; paste 'localhost:8765/x'; key $A cmd; key $C cmd; shot cyrillic
[ "$(pbpaste)" = 'localhost:8765/x' ] || fail 'copying and pasting with a Ukrainian keyboard'
hand layout ABC; sleep 1; click 720 66
was=$(hand layout); hand switch; sleep 1
[ "$(hand layout)" != "$was" ] || fail 'switching the keyboard layout with Command-Space'
hand layout ABC; sleep 1
click 302 66; click 300 134      # POST, from the menu
click 365 116                    # Body
click 400 300; paste '{"pasted": "日本語 é", "n": 1}'
key $RETURN cmd; sleep 2
shot post
got=$(reply)
echo "$got" | grep -q '"method": "POST"' || fail 'picking POST'
echo "$got" | grep -q '日本語 é' || fail 'pasting a body'

click 187 56; sleep 3; key $ESCAPE; sleep 1.5; shot cancelled   # Closing the dialog leaves everything as it was
pick "$here/collection.json" import
[ -f "$box/Shop/Users/Add.http" ] && [ -f "$box/Shop/Teapot.http" ] || fail 'importing'
pick "$here/bruno/opencollection.yml" bruno pasted
grep -q 'GET {{host}}/ping' "$box/Ward/Ping.http" && grep -q 'token=abc' "$box/.Local.secrets" && ! grep -q abc "$box/Local.env" || fail 'importing from Bruno'
click 100 250; click 700 66; key $RETURN; sleep 2   # Ping, in the Ward folder
shot bruno-sent
got=$(reply)
echo "$got" | grep -q '/ping' && echo "$got" | grep -q 'Bearer abc' || fail 'filling in the environment'
mkdir "$home/saved"; click $((width - 81)) 116; accept "$home/saved" save
grep -rq '/ping' "$home/saved" || fail 'saving a reply'
# The pop-up is in the middle of the window, so these are counted from there.
middle() { click $((width / 2 + $1)) $((height / 2 + $2)); }
mkdir "$home/shared"; click $((width - 271)) 26; shot share; middle -288 11; shot share-one; middle -288 59; shot share-ticked   # Shares it, with its token and one thing more
middle 227 -162; accept "$home/shared" share
ping="$home/shared/Ping.postman_collection.json"
grep -q '"abc"' "$ping" || fail 'saving a file to share'
key $ESCAPE   # The pop-up stays open, to say where the file went. The window has to have the keyboard again.
pick "$ping" shared
grep -q 'token=abc' "$box/Ping/.variables.secrets" && ! grep -q abc "$box/Ping/variables.env" || fail 'importing a shared file'
middle -288 41; shot shared-ticked; middle 277 -69; sleep 1; shot shared-added
grep -q 'Ping/Ping' "$box/.history" || fail 'adding the history from a shared file'
click $((width - 90)) 26; shot envs; click $((width - 90)) 121; sleep .5   # The Prod environment
[ "$(cat "$box/.environment")" = Prod ] || fail 'switching the environment'
click $((width < 1100 ? 437 : 461)) 116; shot variables
click $((width - 90)) 26; click $((width - 90)) 91; sleep .5               # and Local again
pick "$here/bru/bruno.json" bru
[ -f "$box/Old/Old ping.http" ] || fail 'importing .bru files'
pick "$here/postman-backup.zip" backup
[ -f "$box/Billing/Pay.http" ] && grep -q 'GET {{host}}/users' "$box/Shop 2/Users/List.http" || fail 'importing a Postman backup'

click 79 56; click 720 66; paste 'localhost:8765/x'
click $((width < 1100 ? 535 : 580)) 116; click 400 300; paste 'pm.request.headers.add({ key: "X-Script", value: "from-script" });'; shot scripts
click 395 153; click 400 300; paste 'pm.test("the reply has our header", () => pm.expect(pm.response.text()).to.include("from-script"));'
key $RETURN cmd; sleep 2; shot scripts-sent
reply | grep -q from-script || fail 'running a script'

click 720 66; key $END; paste '?changed=1'
key $Q cmd; sleep 2
if kill -0 "$pid" 2>/dev/null; then fail 'closing'; fi
grep -rq 'changed=1' "$box" || fail 'saving on close'
echo "RESULT everything worked"
