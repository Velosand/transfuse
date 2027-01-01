#!/bin/sh
# Clang for a small app. tools/bundle.sh and the Linux build put it beside the real clang, and Blood runs it.
# Blood builds the C code of its window for speed. This builds it for size, and links with LLVM's
# linker, which can shrink the whole app at once and merge equal functions.
# OVERLAY is what tools/pack-shaders.py or tools/patch-text.py printed, if the build uses that.
here=$(dirname "$0")
link=1
n=$#
while [ "$n" -gt 0 ]; do
  a=$1
  shift
  n=$((n - 1))
  case "$a" in
    -O3) a=-Oz ;;
    -c | -E | -S | -fsyntax-only | --version | -print*) link= ;;
  esac
  set -- "$@" "$a"
done
if [ -n "$link" ]; then
  set -- "$@" -fuse-ld=lld -Wl,--icf=safe
  # The app for Intel needs Apple's small library of helpers, because LLVM's has only the Apple silicon part.
  [ -z "${RUNTIME:-}" ] || set -- "$@" "$RUNTIME"
  if [ "$(uname)" = Darwin ]; then
    # Leaves out a list of functions that only debuggers read, and looks for repeated code more often.
    # It also copies less code into its callers, and merges functions that differ only in a few constants.
    # Functions also share the code that saves and restores registers at their start and end, which saves 40 KB.
    # The next ones keep it from copying code to save a step, and let equal ends of blocks become one.
    # One leaves constants where they are used, also in loops. The code is then more alike, which saves 16 KB.
    # The last two keep blocks in the order they were written, and loops as they were, which saves 6 KB.
    set -- "$@" -lcompression -Wl,-no_function_starts -Wl,-mllvm,-machine-outliner-reruns=3 \
      -Wl,-mllvm,-inline-threshold=-20 -Wl,-mllvm,-enable-global-merge-func -Wl,-mllvm,-enable-merge-functions \
      -Wl,-mllvm,-homogeneous-prolog-epilog -Wl,-mllvm,-enable-pre=false -Wl,-mllvm,-enable-load-pre=false \
      -Wl,-mllvm,-disable-licm-promotion -Wl,-mllvm,-tail-merge-threshold=1000 -Wl,-mllvm,-tail-merge-size=2 \
      -Wl,-mllvm,-disable-machine-licm -Wl,-mllvm,-disable-block-placement -Wl,-mllvm,-disable-lsr
  fi
else
  # The C code waits for the linker too, which then sees it together with the rest. On Linux, that would lose
  # the names of the libraries that Blood's window needs.
  [ "$(uname)" != Darwin ] || set -- -flto=full "$@"
  [ -z "${OVERLAY:-}" ] || set -- -ivfsoverlay "$OVERLAY" "$@"
fi
exec "$here/clang" "$@"
