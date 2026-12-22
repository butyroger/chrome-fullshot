#!/bin/bash
# 產生只裝進使用者家目錄的 pkg（不需管理員密碼）
set -euo pipefail
cd "$(dirname "$0")/../.."
VERSION="$(sh packaging/version.sh)"
OUT="dist/FullShot-${VERSION}-mac.pkg"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
mkdir -p dist "$WORK/root"
cp -R extension/. "$WORK/root/"
find "$WORK/root" -name .DS_Store -delete
pkgbuild --root "$WORK/root" --scripts packaging/mac/scripts \
  --identifier com.butyroger.fullshot --version "$VERSION" \
  --install-location "/Library/Application Support/FullShot" "$WORK/fullshot.pkg"
cat > "$WORK/dist.xml" <<XML
<?xml version="1.0" encoding="utf-8"?>
<installer-gui-script minSpecVersion="2">
  <title>整頁截圖 ${VERSION}</title>
  <options customize="never" require-scripts="false" hostArchitectures="arm64,x86_64"/>
  <domains enable_anywhere="false" enable_currentUserHome="true" enable_localSystem="false"/>
  <choices-outline><line choice="main"/></choices-outline>
  <choice id="main" title="整頁截圖"><pkg-ref id="com.butyroger.fullshot"/></choice>
  <pkg-ref id="com.butyroger.fullshot" version="${VERSION}">fullshot.pkg</pkg-ref>
</installer-gui-script>
XML
productbuild --distribution "$WORK/dist.xml" --package-path "$WORK" "$OUT"
echo "$OUT"
