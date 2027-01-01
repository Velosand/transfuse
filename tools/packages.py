#!/usr/bin/env python3
"""Fills in the packages for winget, Scoop and Chocolatey, and puts them in build/packages.

Usage: packages.py TAG. The release has to be published, because the packages download its files. Needs gh.
"""
import json, pathlib, subprocess, sys

tag = sys.argv[1]
release = json.loads(subprocess.run(["gh", "release", "view", tag, "--repo", "s-kris/transfuse", "--json", "assets,publishedAt,isDraft"],
    capture_output=True, text=True, check=True).stdout)
if release["isDraft"]: sys.exit(f"{tag} isn't published yet")
sums = {a["name"]: a["digest"].removeprefix("sha256:") for a in release["assets"]}
values = {
    "@VERSION@": tag.removeprefix("v"), "@DATE@": release["publishedAt"][:10],
    "@SETUP@": sums["transfuse-windows-x86_64-setup.exe"].upper(), "@MSI@": sums["transfuse-windows-x86_64.msi"], "@ZIP@": sums["transfuse-windows-x86_64.zip"],
}
root = pathlib.Path(__file__).resolve().parent.parent
for source in (root / "tools/packages").rglob("*"):
    if source.is_dir(): continue
    text = source.read_text(encoding="utf-8")
    for name, value in values.items(): text = text.replace(name, value)
    to = root / "build/packages" / source.relative_to(root / "tools/packages")
    to.parent.mkdir(parents=True, exist_ok=True)
    to.write_bytes(text.encode())
    print(to.relative_to(root))
