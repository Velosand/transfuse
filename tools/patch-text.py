#!/usr/bin/env python3
"""Changes how Blood's ui package draws text, and lets files be dropped on its window on Linux. Only for Linux and Windows.

Usage: patch-text.py FOLDER. Prints the path of a file for clang's -ivfsoverlay.

The package draws Persian, Arabic and Hebrew in the wrong order there, and on Linux it looks for a missing letter
in only one other font. tools/text has the changes. On Linux it also ignores files that are dragged over the window,
and the changes in tools/drop tell the app about them. They also give the window a title bar on GNOME. This puts the changed files in the place of the first ones,
so the package itself stays as it is. It stops if the package isn't the one that the changes are for.
"""
import json, os, re, subprocess, sys

windows = os.name == "nt"
into = os.path.abspath(sys.argv[1])
os.makedirs(into, exist_ok=True)
tools = os.path.dirname(os.path.abspath(__file__))
ui = re.search(r'name: "ui"\n.*?hash: "blake3:(\w+)"', open("package.lock").read(), re.S)[1]
if windows:
    cache = os.path.join(os.environ.get("LOCALAPPDATA", ""), "blood", "cache", "v1", "pkgs")
else:
    cache = os.path.expanduser("~/.cache/blood/v1/pkgs")
folder = os.path.join(os.environ.get("BLOOD_PKG_CACHE") or cache, ui, "win" if windows else "linux")
bidi = open(os.path.join(tools, "text", "bidi.h"), encoding="utf-8").read()
roots = []
for patch in ["text/text_win"] if windows else ["text/text_linux", "text/wgpu_linux", "drop/wayland_linux", "drop/x11_linux"]:
    name = os.path.basename(patch) + ".c"
    made = os.path.join(into, name)
    with open(os.path.join(folder, name), encoding="utf-8") as f:
        text = f.read()
    with open(made, "w", encoding="utf-8", newline="\n") as f:
        f.write(text)
    # Outside of a repository, git changes the file and not what it knows about the project.
    subprocess.run(["git", "apply", os.path.join(tools, patch + ".patch")], cwd=into, check=True, env=dict(os.environ, GIT_CEILING_DIRECTORIES=os.path.dirname(into)))
    with open(made, encoding="utf-8") as f:
        changed = f.read()
    if changed == text:
        sys.exit(f"patch-text.py: {name} didn't change")
    # Blood only allows the files of the package, so the header goes into the file.
    with open(made, "w", encoding="utf-8", newline="\n") as f:
        f.write(changed.replace('#include "bidi.h"\n', bidi))
    roots.append({"name": os.path.join(folder, name), "type": "file", "external-contents": made})
overlay = os.path.join(into, "overlay.json")
with open(overlay, "w", encoding="utf-8") as f:
    json.dump({"version": 0, "use-external-names": False, "case-sensitive": not windows, "roots": roots}, f)
print(overlay)
