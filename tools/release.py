#!/usr/bin/env python3
"""Checks that a version is ready to be released, and prints the text of its release.

Usage: release.py [TAG]. With a tag such as v0.24.0, it stops if something is wrong. Without one,
it takes the version from package.blood and only says what is wrong, to try the workflow out.
"""
import re, subprocess, sys

def git(*args):
    return subprocess.run(["git", *args], capture_output=True, text=True, encoding="utf-8")

def read(path):
    return open(path, encoding="utf-8").read()

found = re.search(r'version: "(.+?)"', read("package.blood")).group(1)
tag = sys.argv[1] if len(sys.argv) > 1 else ""
version = tag.removeprefix("v") if tag else found
wrong = []
if tag and not re.fullmatch(r"v\d+\.\d+\.\d+", tag): wrong.append(f"{tag} isn't a tag such as v0.24.0.")
for path, text in [
    ("package.blood", f'version: "{version}"'), ("src/mcp.blood", f'"version":"{version}"'), ("src/update.blood", f'VERSION: str = "{version}"'),
    ("src/net.blood", f'"Transfuse/{version.rpartition(".")[0]}"'), ("tools/bundle.sh", f"<string>{version}</string>"),
]:
    if text not in read(path): wrong.append(f"{path} has another version than {version}.")
if git("merge-base", "--is-ancestor", "HEAD", "origin/main").returncode: wrong.append("This commit isn't on main.")

# What the changelog says about this version, under Added, Changed and Fixed.
parts, part = {}, ""
log = read("CHANGELOG.md")
for line in log.splitlines():
    if line.startswith("#"): part = line.lstrip("# ")
    elif line.startswith(f"- **{version}:** "): parts.setdefault(part, []).append("- " + line.split(":** ", 1)[1])
if not parts: wrong.append(f"CHANGELOG.md has no entry that starts with **{version}:**.")
# An entry without a version isn't released yet, so it gets one now. Those of the last release are older than this rule.
last = next((t for t in git("tag", "--sort=-v:refname", "-l", "v*").stdout.split() if t != tag), "")
old = set(git("show", f"{last}:CHANGELOG.md").stdout.splitlines()) if last else set()
for line in log.splitlines():
    if line.startswith("- ") and not line.startswith("- **") and line not in old: wrong.append(f"This entry of CHANGELOG.md has no version: {line[:70]}...")

for w in wrong: print(w, file=sys.stderr)
if wrong and tag: sys.exit(1)
for name in ["Added", "Changed", "Fixed"]:
    if name in parts: print(f"## {name}\n\n" + "\n".join(parts[name]) + "\n")
print(read("tools/release.md"), end="")
