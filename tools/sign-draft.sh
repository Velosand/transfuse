#!/bin/sh
# Signs the Mac app of a draft release again, and puts it back in the draft.
# The macOS of GitHub's machines reserves 18 KB more for the signature than macOS 27 does. The program stays the same.
# Usage: sign-draft.sh TAG [FOLDER]. With a folder, it leaves the new file there and doesn't change the draft.
set -eu
tag=$1 out=${2:-}
file=transfuse-mac-arm64.zip
export GH_REPO=s-kris/transfuse
[ -n "$out" ] || [ "$(gh release view "$tag" --json isDraft -q .isDraft)" = true ] || { echo "$tag isn't a draft, so it stays as it is"; exit 1; }
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
gh release download "$tag" -p "$file" -D "$work"
ditto -x -k "$work/$file" "$work/all"
app=$work/all/Transfuse.app
codesign --verify --strict "$app"
size() { stat -f %z "$app/Contents/MacOS/transfuse"; }
# The program without its signature, to see that signing leaves it alone. The header, in the first 8 KB, has the size of the signature.
program() { cp "$app/Contents/MacOS/transfuse" "$work/bare"; codesign --remove-signature "$work/bare"; tail -c +8193 "$work/bare" | shasum -a 256; }
before=$(size) program=$(program)
# The program for scripts has a signature of its own, and the app's signature covers it, so it goes first.
codesign --force --pagesize 16384 --sign - "$app/Contents/MacOS/transfuse-scripts"
codesign --force --pagesize 16384 --sign - "$app"
codesign --verify --deep --strict "$app"
[ "$(program)" = "$program" ] || { echo "Signing changed the program"; exit 1; }
echo "$before bytes before, $(size) now"
rm "$work/$file"
ditto --norsrc -c -k "$work/all" "$work/$file"
if [ -n "$out" ]; then cp "$work/$file" "$out/"; else gh release upload "$tag" "$work/$file" --clobber; fi
