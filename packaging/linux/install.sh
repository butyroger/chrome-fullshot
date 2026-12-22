#!/bin/sh
# 整頁截圖 @VERSION@ 安裝程式（只裝進使用者家目錄，不需 root）
# 用法：sh FullShot-linux.run [--dir 資料夾] [--no-open] [--uninstall]
set -eu
OPEN=1 REMOVE=0
DIR="${XDG_DATA_HOME:-$HOME/.local/share}/fullshot"
# snap 版瀏覽器讀不到隱藏資料夾，改放看得見的位置
case "$(command -v chromium || true)" in /snap/*) command -v google-chrome >/dev/null || DIR="$HOME/fullshot" ;; esac
while [ $# -gt 0 ]; do
  case "$1" in
    --dir) DIR="${2:?--dir 需要資料夾}"; shift ;;
    --no-open) OPEN=0 ;;
    --uninstall) REMOVE=1 ;;
    *) sed -n '2,3p' "$0" | cut -c3-; exit 2 ;;
  esac
  shift
done

# 只覆蓋或刪除確定是本程式的資料夾
if [ -e "$DIR" ] && [ -n "$(ls -A "$DIR")" ] && ! grep -q '"整頁截圖"' "$DIR/manifest.json" 2>/dev/null; then
  echo "停止：${DIR} 已有其他檔案，請用 --dir 指定別的資料夾。" >&2; exit 1
fi
if [ "$REMOVE" = 1 ]; then
  rm -rf "$DIR"; echo "已移除 ${DIR}，請再到 chrome://extensions 移除擴充功能。"; exit 0
fi

mkdir -p "$DIR"
LINE=$(awk '/^__PAYLOAD__$/ { print NR + 1; exit }' "$0")
tail -n +"$LINE" "$0" | tar -xzf - -C "$DIR"
echo "已安裝到 ${DIR}"
echo "首次安裝請到 chrome://extensions 開啟「開發人員模式」，按「載入未封裝項目」選這個資料夾。"
if [ "$OPEN" = 1 ] && [ -n "${DISPLAY:-}${WAYLAND_DISPLAY:-}" ]; then
  for b in google-chrome google-chrome-stable chromium xdg-open; do
    command -v "$b" >/dev/null && { "$b" "$DIR/install.html" >/dev/null 2>&1 & break; }
  done
fi
exit 0
__PAYLOAD__
