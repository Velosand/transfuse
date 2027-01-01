#!/bin/sh
# Makes a .flatpak and a .snap with the files of a .deb. Needs flatpak, mksquashfs, libdbus-1-dev and the packages whose files are copied below.
# The machine has to be Ubuntu 24.04, because the snap takes libraries from it.
# Usage: pack-stores.sh build/transfuse-linux-x86_64.deb
# Both keep the app away from the rest of the computer, so what it may use is listed here.
set -eu
deb=$(realpath "$1") here=$(cd "$(dirname "$0")" && pwd)
out=${deb%.deb}
case $(dpkg-deb -f "$deb" Architecture) in amd64) arch=x86_64 ;; arm64) arch=aarch64 ;; esac
version=$(dpkg-deb -f "$deb" Version)
id=com.transfuseapp.Transfuse
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
dpkg-deb -x "$deb" "$work/deb"

# The Flatpak takes curl, openssl, the file dialog and the graphics drivers from this runtime.
runtime=25.08
app=$work/flatpak
mkdir "$app"
cp -a "$work/deb/usr" "$app/files"
mkdir -p "$app/files/share/metainfo" "$app/export/share/icons" "$app/export/share/applications" "$app/export/share/metainfo" "$app/var"
mv "$app/files/share/icons/hicolor/256x256/apps/transfuse.png" "$app/files/share/icons/hicolor/256x256/apps/$id.png"
sed "s/^Icon=.*/Icon=$id/; s/^Exec=.*/Exec=flatpak run $id/" "$app/files/share/applications/transfuse.desktop" > "$app/export/share/applications/$id.desktop"
rm "$app/files/share/applications/transfuse.desktop"
sed "s/@VERSION@/$version/; s/@DATE@/$(date -u +%F)/" "$here/metainfo.xml" > "$app/files/share/metainfo/$id.metainfo.xml"
cp -a "$app/files/share/icons/hicolor" "$app/export/share/icons/"
cp "$app/files/share/metainfo/$id.metainfo.xml" "$app/export/share/metainfo/"
cat > "$app/metadata" <<M
[Application]
name=$id
runtime=org.freedesktop.Platform/$arch/$runtime
sdk=org.freedesktop.Sdk/$arch/$runtime
command=transfuse

[Context]
shared=network;ipc;
sockets=wayland;fallback-x11;
devices=dri;
filesystems=home;/media;/run/media;/mnt;
M
flatpak build-export --arch="$arch" --disable-sandbox "$work/repo" "$app" stable >/dev/null
flatpak build-bundle --arch="$arch" --runtime-repo=https://dl.flathub.org/repo/flathub.flatpakrepo "$work/repo" "$out.flatpak" "$id" stable

# The snap has Ubuntu 24.04 under it, and the graphics drivers of the snap mesa-2404. It brings the other libraries along.
snap=$work/snap
libs=/usr/lib/$arch-linux-gnu
mkdir -p "$snap/bin" "$snap/lib" "$snap/meta/gui" "$snap/gpu-2404" "$snap/share/X11"
cp "$work/deb/usr/lib/transfuse/"* "$snap/bin/"
cp "$work/deb/usr/share/doc/transfuse/"* "$snap/meta/"
cp /usr/bin/curl /usr/bin/gdbus "$snap/bin/"
for name in libfontconfig.so.1 libharfbuzz.so.0 libgraphite2.so.3 libcurl.so.4 liblber.so.2 libldap.so.2 \
  libnghttp2.so.14 libpsl.so.5 librtmp.so.1 libsasl2.so.2 libssh.so.4; do cp -L "$libs/$name" "$snap/lib/"; done
cp -r /usr/share/X11/xkb "$snap/share/X11/"
# Which font stands for "monospace" and "sans-serif". The fonts are those of the computer.
cp -rL /etc/fonts "$snap/share/"
# shellcheck disable=SC2046
${CC:-cc} -Os -s -Wall -Wextra -Werror "$here/snap/zenity.c" -o "$snap/bin/zenity" $(pkg-config --cflags --libs dbus-1)
cp "$here/snap/start" "$snap/bin/"
mkdir "$snap/meta/licenses"
for package in curl libglib2.0-bin xkb-data fontconfig-config $(for name in "$snap"/lib/*; do dpkg -S "$libs/${name##*/}" | cut -d: -f1; done | sort -u); do
  cp -L "/usr/share/doc/$package/copyright" "$snap/meta/licenses/$package"
done
cp "$work/deb/usr/share/icons/hicolor/256x256/apps/transfuse.png" "$snap/meta/gui/"
# shellcheck disable=SC2016
sed 's|^Icon=.*|Icon=${SNAP}/meta/gui/transfuse.png|' "$work/deb/usr/share/applications/transfuse.desktop" > "$snap/meta/gui/transfuse.desktop"
sed "s/@VERSION@/$version/; s/@ARCH@/$(dpkg-deb -f "$deb" Architecture)/" "$here/snap/snap.yaml" > "$snap/meta/snap.yaml"
chmod -R u=rwX,go=rX "$snap"
mksquashfs "$snap" "$out.snap" -noappend -comp xz -all-root -no-xattrs -no-fragments -quiet -no-progress
ls -l "$out.flatpak" "$out.snap"
