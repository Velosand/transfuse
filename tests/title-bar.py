#!/usr/bin/env python3
"""Uses the title bar of the app in GNOME's own window manager, without a screen: moves, resizes, maximises and closes the window.

GNOME draws no title bar for a window on Wayland, so the app has to open on X11 there.
Usage: dbus-run-session -- title-bar.py PICTURE APP...
Needs mutter, Xwayland, xdotool, xprop, ImageMagick and python3-gi.
"""
import os, re, subprocess, sys, tempfile, time

if "INSIDE" not in os.environ:
    home = tempfile.mkdtemp()
    os.makedirs(home + "/Transfuse")
    open(home + "/Transfuse/.updates", "w").write("off\n")
    env = dict(os.environ, INSIDE="1", HOME=home, XDG_RUNTIME_DIR=tempfile.mkdtemp())
    subprocess.run(["gsettings", "set", "org.gnome.desktop.wm.preferences", "button-layout", ":minimize,maximize,close"], env=env, check=True)
    mutter = ["mutter", "--headless", "--wayland", "--virtual-monitor", "1920x1200", "--", sys.executable, os.path.abspath(__file__), *sys.argv[1:]]
    sys.exit(1 if subprocess.run(mutter, env=env, timeout=90).returncode else 0)

from gi.repository import Gio, GLib

picture, *app = sys.argv[1:]
bus = Gio.bus_get_sync(Gio.BusType.SESSION)


def call(path, face, name, args=None):
    return bus.call_sync("org.gnome.Mutter.RemoteDesktop", path, face, name, args, None, Gio.DBusCallFlags.NONE, -1, None)


def run(*args):
    return subprocess.run(args, capture_output=True, text=True).stdout


def wait_for(what, why):
    for _ in range(100):
        got = what()
        if got:
            return got
        time.sleep(0.1)
    print("FAILED:", why)
    program.kill()
    sys.exit(1)


session = call("/org/gnome/Mutter/RemoteDesktop", "org.gnome.Mutter.RemoteDesktop", "CreateSession")[0]
def mouse(name, *args): call(session, "org.gnome.Mutter.RemoteDesktop.Session", name, *args)
mouse("Start")


def to(x, y):
    # Only steps from the last place are possible, so it starts in the corner.
    for step in (-5000, -5000), (x, y):
        mouse("NotifyPointerMotionRelative", GLib.Variant("(dd)", step))
    time.sleep(0.2)


def button(down):
    mouse("NotifyPointerButton", GLib.Variant("(ib)", (0x110, down)))
    time.sleep(0.1)


def click(x, y):
    to(x, y); button(True); button(False)


def drag(x, y, dx, dy):
    to(x, y); button(True)
    for _ in range(10):
        mouse("NotifyPointerMotionRelative", GLib.Variant("(dd)", (dx / 10, dy / 10)))
        time.sleep(0.03)
    button(False)


def place():
    about = run("xwininfo", "-id", window)
    at = [int(re.search(name + r":\s+(-?\d+)", about)[1]) for name in ("Absolute upper-left X", "Absolute upper-left Y", "Width", "Height")]
    print("at %d,%d size %dx%d" % tuple(at), flush=True)
    return at


def changed(before, why):
    """The new place, when it is another one and stays."""
    def look():
        now = place()
        time.sleep(0.3)
        return now if now != before and now == place() else None
    return wait_for(look, why)


program = subprocess.Popen(app)
window = wait_for(lambda: run("xdotool", "search", "--onlyvisible", "--name", "^Transfuse$").split(), "there is no window on X11, so it has no title bar")[-1]


def title_bar():
    sides = re.findall(r"\d+", run("xprop", "-id", window, "_NET_FRAME_EXTENTS"))
    return int(sides[2]) if len(sides) == 4 else 0


top = wait_for(title_bar, "the window has no title bar")
print("title bar:", top)
time.sleep(1)
x, y, w, h = first = place()
drag(x + w // 2, y - top // 2, -40, 30)
x, y, w, h = moved = changed(first, "moving the window")
assert (w, h) == tuple(first[2:])
drag(x + w + 2, y + h + 2, -60, -50)
x, y, w, h = small = changed(moved, "resizing the window")
assert w < moved[2] and h < moved[3]
frame = re.search(r"Parent window id: (\w+)", run("xwininfo", "-id", window, "-children"))[1]
subprocess.run(["import", "-window", frame, picture], check=True)
# The buttons are at the right end of the title bar: minimise, maximise and close.
click(x + w - 24 - 38, y - top // 2)
x, y, w, h = changed(small, "maximising the window")
assert w == 1920, "the window doesn't fill the screen"
click(x + w - 24, y - top // 2)
wait_for(lambda: program.poll() is not None, "closing the window")
print("RESULT the title bar works")
