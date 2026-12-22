# 整頁截圖

Chrome 擴充功能：一鍵截取整個網頁，預覽、裁切後存成 PNG 並複製到剪貼簿。適用 Windows、macOS、Linux 的 Chrome 118 以上，以及 Edge、Brave 等 Chromium 瀏覽器。

## 安裝

到 [Releases](../../releases/latest) 下載對應檔案。三種都只裝進使用者自己的資料夾，不需要管理員密碼。

| 系統 | 檔案 | 安裝位置 |
|---|---|---|
| macOS | `FullShot-版本-mac.pkg` | `~/Library/Application Support/FullShot` |
| Windows | `FullShot-版本-windows.exe` | `%LOCALAPPDATA%\FullShot` |
| Linux | `FullShot-版本-linux.run` | `~/.local/share/fullshot` |

安裝檔沒有付費簽章，第一次開啟會被系統擋下：

- **macOS**：先開一次讓它被擋，再到「系統設定 → 隱私權與安全性」最下方按「強制打開」。
- **Windows**：在 SmartScreen 視窗按「其他資訊 → 仍要執行」。
- **Linux**：在終端機執行 `sh FullShot-版本-linux.run`。

裝完會開啟步驟頁，照著在 Chrome 載入一次：

1. 開 `chrome://extensions`，打開「開發人員模式」。
2. 按「載入未封裝項目」，選上表的安裝位置。
3. 把「整頁截圖」釘選到工具列。
4. 只有 Linux：到 `chrome://extensions/shortcuts` 按鉛筆，再按一次 `Alt+Shift+X`，快捷鍵才會生效。

這一步是 Chrome 的規定，安裝程式無法代勞；每個 Chrome 設定檔要做一次。

**更新**：重跑新版安裝檔即可。下次按截圖時會自動換成新版，再按一次就能用。

**移除**：先在 `chrome://extensions` 移除，再刪除檔案。Windows 從「已安裝的應用程式」解除安裝；Linux 執行 `sh FullShot-版本-linux.run --uninstall`；macOS 刪除上表的資料夾。

## 使用

按 `Alt+Shift+X`（Mac 為 `⌥⇧X`）或工具列圖示，截完會開啟預覽分頁：

- 預設縮到一眼看完，按「放大看細節」切換；極長的頁面仍需捲動。
- 在圖上拖曳拉出裁切框；拖邊角調整大小、拖框內移動，拖到視窗邊緣會自動捲動。不拉框就是整頁。
- 「存檔並複製」或 Enter：存到「下載項目」並複製，然後回到原網頁。
- 「只複製」或 `Ctrl+C`（Mac 為 `⌘C`）：不存檔。
- Esc：放棄這張截圖（有裁切框時先取消裁切，再按一次才放棄）。也可以按「放棄（Esc）」直接關掉。

快捷鍵被占用時，到 `chrome://extensions/shortcuts` 重新指定。

## 限制

- 截圖時上方會短暫出現偵錯提示列；按「取消」會中斷截圖。
- Chrome 不允許擷取設定頁、擴充功能商店等頁面。
- 內容在頁面內部捲動的網站（如 Gmail）會自動攤開截完整，最多 60000 像素高，超過會提示。內嵌框架（iframe）裡的捲動區、高度寫死而撐不開的區塊，只會截到看得見的部分。
- 高解析螢幕的極長頁面會改用 1 倍解析度；仍超過 60000 像素高就分成多張，且不複製到剪貼簿。

## 開發

- `extension/`：擴充功能本體，也是安裝包的內容。版本號只改 `extension/manifest.json`。
- `packaging/`：三個平台的打包腳本。
- `test/`：載入安裝後的資料夾，逐像素驗證整頁與裁切結果（`smoke.mjs`），並驗證升級會自動套用（`upgrade.mjs`）。

每次推送都會在三個平台打包、安裝、測試。發行新版：改版本號後推送同號標籤，例如 `git tag v1.2.2 && git push origin main v1.2.2`。

## 授權

[MIT](LICENSE)：可自由使用、修改、再散布，保留版權聲明即可；不提供擔保。
