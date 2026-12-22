# 商店資料（貼到開發人員資訊主頁）

## 說明
按一下就把整個網頁從頭到尾截成一張圖，看不到的下半部也會截到。

・整頁截圖：長頁面、Gmail 這類在頁面內部捲動的網頁也能截
・先預覽再存檔：拖曳拉出要保留的範圍，不拉就存整頁
・存檔並複製：存成 PNG，同時複製到剪貼簿，直接貼進文件或聊天視窗
・快捷鍵：Alt+Shift+X（Mac 是 ⌥⇧X），按 Esc 放棄
・不蒐集任何資料，截圖只在你的電腦上處理

截圖時瀏覽器上方會出現「已開始為這個瀏覽器偵錯」的提示列，這是 Chrome 的正常提示，截完會自動消失。

限制：Chrome 設定頁和線上應用程式商店等受保護的頁面無法截圖；嵌入框架（iframe）內部的捲動區只截得到看得見的部分。

原始碼：https://github.com/butyroger/chrome-fullshot（MIT 授權）

## 類別／語言
工具；中文（繁體）

## 單一用途（Single purpose）
Capture the full length of the current web page as one image, let the user crop it, and save or copy it.

## 權限理由
- debugger：Used only when the user clicks the icon or presses the shortcut, to call the DevTools Protocol (Page.captureScreenshot with captureBeyondViewport, Emulation.setDeviceMetricsOverride) on the current tab. This is the reliable way to capture content beyond the visible viewport without scrolling and stitching. The debugger detaches as soon as the capture ends.
- downloads：Saves the PNG to the Downloads folder when the user clicks Save.
- clipboardWrite：Copies the PNG to the clipboard when the user clicks Save or Copy.

## 遠端程式碼
No, I am not using remote code.

## 資料使用
全部不勾（不蒐集任何資料），下方三項聲明都勾選。

## 隱私權政策網址
https://github.com/butyroger/chrome-fullshot/blob/main/PRIVACY.md
