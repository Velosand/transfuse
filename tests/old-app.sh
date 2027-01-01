#!/bin/sh
# Changes the source, so that the next build is an old app that gets its updates from port 8766 of this computer.
# Then tests/update.* can try a whole update. With "test", it takes lists signed with the key of the tests, and on a Mac an app without our certificate.
set -eu
cd "$(dirname "$0")/.."
# change FILE FROM TO
change() {
  grep -q "$2" "$1" || { echo "$1 has no $2"; exit 1; }
  sed "s|$2|$3|" "$1" > build/changed
  cat build/changed > "$1"
}
mkdir -p build
change src/update.blood '^pub const VERSION: str = .*' 'pub const VERSION: str = "0.0.1"'
change src/update.blood '^pub const UPDATE_URL: str = .*' 'pub const UPDATE_URL: str = "http://127.0.0.1:8766/latest"'
change src/install.blood '^pub const RELEASE_FILES: str = .*' 'pub const RELEASE_FILES: str = "http://127.0.0.1:8766"'
[ "${1:-}" = test ] || exit 0
change src/install.blood '^pub const UPDATE_KEY: str = .*' 'pub const UPDATE_KEY: str = "ea4a6c63e29c520abef5507b132ec5f9954776aebebe7b92421eea691446d22c"'
change src/install.blood 'anchor apple generic and \(.*\) and certificate leaf.*"WEPKT69Q8L"' '\1'
