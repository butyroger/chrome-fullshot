#!/bin/bash
# 產生 Chrome 線上應用程式商店用的 zip：拿掉 key（商店不收）和安裝步驟頁
set -euo pipefail
cd "$(dirname "$0")/.."
OUT=dist/store
rm -rf "$OUT"; mkdir -p "$OUT"
cp -R extension "$OUT/extension"
rm -f "$OUT"/extension/install.html "$OUT"/extension/install.js "$OUT"/extension/.DS_Store
python3 - "$OUT/extension/manifest.json" <<'P'
import json, sys
p = sys.argv[1]; m = json.load(open(p, encoding='utf-8')); m.pop('key')
json.dump(m, open(p, 'w', encoding='utf-8'), ensure_ascii=False, indent=2)
print(m['version'])
P
V=$(python3 -c "import json;print(json.load(open('$OUT/extension/manifest.json'))['version'])")
(cd "$OUT/extension" && zip -qrX "../FullShot-$V-store.zip" .)
echo "$OUT/FullShot-$V-store.zip"
