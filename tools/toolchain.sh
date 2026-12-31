#!/bin/sh
# Puts LLVM's clang and linker in .toolchain/, which tools/bundle.sh needs for a small Mac app.
# The download is 1.5 GB, and 0.3 GB of it stay. Only for Apple silicon.
# Usage: toolchain.sh [FILE], if the download is there already.
set -eu
cd "$(dirname "$0")/.."
name=LLVM-22.1.8-macOS-ARM64
[ ! -e .toolchain ] || { echo ".toolchain is there already"; exit 1; }
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
file=${1:-$work/llvm.tar.xz}
[ -n "${1:-}" ] || curl -fsSL --retry 5 -o "$file" "https://github.com/llvm/llvm-project/releases/download/llvmorg-22.1.8/$name.tar.xz"
echo "f260f4f7c0d430828a81ae8a3826a1d63fc0963ec2459489308cc23b1f7eab4f  $file" | shasum -a 256 -c
mkdir "$work/llvm"
tar xf "$file" -C "$work/llvm" --strip-components 1 "$name/bin/clang" "$name/bin/clang-22" "$name/bin/lld" "$name/bin/ld64.lld" "$name/lib/clang/22"
mv "$work/llvm" .toolchain
.toolchain/bin/clang --version
