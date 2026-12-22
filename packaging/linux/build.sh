#!/bin/bash
# 產生單一自解安裝檔：安裝腳本＋附在後面的 tar.gz
set -euo pipefail
cd "$(dirname "$0")/../.."
VERSION="$(sh packaging/version.sh)"
OUT="dist/FullShot-${VERSION}-linux.run"
mkdir -p dist
sed "s/@VERSION@/${VERSION}/" packaging/linux/install.sh > "$OUT"
COPYFILE_DISABLE=1 tar --no-xattrs -C extension --exclude .DS_Store -czf - . >> "$OUT"
chmod +x "$OUT"
echo "$OUT"
