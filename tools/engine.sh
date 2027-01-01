#!/bin/sh
# Builds the program that runs scripts, from engine/. Windows and Linux have no engine for JavaScript, so there it is
# QuickJS, which this fetches once and keeps in build/quickjs. With ENGINE=quickjs, a Mac builds that one too, for tests.
# Usage: engine.sh FILE [CLANG OPTIONS]. CC can name another clang.
set -eu
out=$1
shift
cd "$(dirname "$0")/.."
# pm.js goes into the program as one long text, without its comments and the spaces in front of its lines.
mkdir -p build/engine
{ echo 'static const char PM[] ='; sed -e 's/^ *//' -e '/^\/\//d' -e 's/\\/\\\\/g' -e 's/"/\\"/g' -e 's/?/\\?/g' -e 's/.*/"&\\n"/' engine/pm.js; echo ';'; } > "build/engine/pm.h"
if [ "$(uname)" = Darwin ] && [ "${ENGINE:-}" != quickjs ]; then
  "${CC:-clang}" -Oz "$@" -Ibuild/engine -framework JavaScriptCore -Wl,-dead_strip -o "$out" engine/mac.c
  strip "$out"
  exit
fi
# From github.com/bellard/quickjs. It has fixes that came after the version of June 2026.
version=f0fd61a8dcbd85ab6cacd6fb48bef919c0bb6930
from=build/quickjs/$version
sums='b73a403a59da30726257ddbdf5e399298941c1def997782ee0d4d33f796a80a2  cutils.c
d2da6d06a75b9e6c116c82b7a41df6bcc170c8b1779f374fa953ecf688eda647  cutils.h
af5abd68fa9806d1a19bdd5f2daef00d5fd0990ae56311382dfed4700343f074  dtoa.c
462070f7678a894b9f3612422f280f4dce412eb360a5cc585a513f407fc23114  dtoa.h
74bd395a342ac2a5c59d7f615522f57046008a3124fc568cd06a2c07865a5a41  libregexp.c
f5c5ef1899f224dcc718422a22c789ef9d8b5b837b622818fcfaf681ae793446  libregexp.h
255fe5d1b6f34bc20762f851ac9a246978a723c104f5d3629bb6ba2d1d22a926  libregexp-opcode.h
ccfed51868dae0ee619d474d36bd2f7f084bf08220a580d4e566500473d24245  libunicode.c
645fd5fc7f7268da025b717653a37b1b1dfe1d917f8f2ed270397db771cbf3da  libunicode.h
7fb4fbeffc7bc3e12c837ce602cd9f5a7e9e2b06a9bba95e23d61cdb8b6bc409  libunicode-table.h
181c6b25d9d0e4853315d36a6e6fab3b2c3554271693d898a439384ba0f67c2b  list.h
bc1c71a7a7e1201cdd23d186aff80f53c4dbfc281491dfbf697dd2f5e12d956f  quickjs.c
9fcd6135af73db221646908147436bd66ebd828843bf5173a82601475f5fcbee  quickjs.h
9dff5d3f6c91c4782fa76c42bb43fcd4afb81ad205da33d2207805e41561efc8  quickjs-atom.h
a67d4798afe0a35a61c91c87e978b703791d6a7803afe610e4660c10a142140e  quickjs-opcode.h'
# Git for Windows has only the other program for this.
command -v shasum > /dev/null || shasum() { shift 2; sha256sum "$@"; }
if ! (cd "$from" && printf '%s\n' "$sums" | shasum -a 256 -c) > /dev/null 2>&1; then
  rm -rf build/quickjs
  mkdir -p "$from"
  (
    cd "$from"
    set --
    for name in $(printf '%s\n' "$sums" | sed 's/.* //'); do set -- "$@" -O "https://raw.githubusercontent.com/bellard/quickjs/$version/$name"; done
    curl -fsSL --retry 5 --parallel "$@"
    printf '%s\n' "$sums" | shasum -a 256 -c > /dev/null
  )
fi
case "$(uname)" in
  Darwin) set -- "$@" -Wl,-dead_strip ;;
  Linux) set -- "$@" -fuse-ld=lld -Wl,--gc-sections -s -lm ;;
  # QuickJS divides numbers of 128 bits, and Windows has no function for that. The linker would look for it too late.
  *) set -- "$@" -Iengine/windows -fuse-ld=lld -Wl,/OPT:REF,/OPT:ICF,/INCLUDE:__udivti3,/INCLUDE:__umodti3 "$("${CC:-clang}" -print-resource-dir | tr '\\' /)/lib/windows/clang_rt.builtins-x86_64.lib" ;;
esac
# Without Atomics, which are for threads, it needs no library for those. Windows takes an enum as signed, so 7 in 3 bits would be -1.
sed -e 's/^    JSClosureTypeEnum closure_type : 3;/    uint8_t closure_type : 3;/' -e 's/^#define CONFIG_ATOMICS//' -e 's/^    js_atomics_free_waiters(.*);//' "$from/quickjs.c" > "$from/small.c"
"${CC:-clang}" -Oz -flto -DNDEBUG -D_GNU_SOURCE -funsigned-char -w "-DCONFIG_VERSION=\"\"" -Ibuild/engine -I"$from" "$@" -o "$out" \
  engine/main.c "$from/small.c" "$from/libregexp.c" "$from/libunicode.c" "$from/cutils.c" "$from/dtoa.c"
[ "$(uname)" != Darwin ] || strip "$out"
