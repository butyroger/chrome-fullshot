// 截圖流程：接上 DevTools Protocol → 分段擷取 → 開預覽分頁，把分段交給它裁切、合併與存檔。
// popup 只負責顯示進度；中途關掉 popup 不影響截圖。

const TILE_PX = 6000;       // 每段的目標高度（實際像素），遠低於 GPU 單張 16384 的上限
const TILE_CSS_STEP = 1200; // 段高取 1200 的倍數，讓 125%／150%／67% 等縮放下的接縫都落在整數像素
const PREPARE_TIMEOUT = 8000; // 等圖片載入的上限；預捲另計，最多 15 秒
const MAX_HEIGHT = 60000;   // 單張 PNG 的上限，與 preview.js 一致
const MAX_AREA = 200e6;

let busy = false;
const shots = new Map(); // 等預覽分頁來取的截圖

chrome.runtime.onConnect.addListener(port => {
  if (port.name === 'preview') return servePreview(port);
  if (port.name !== 'popup') return;
  let open = true;
  port.onDisconnect.addListener(() => { open = false; });
  port.onMessage.addListener(m => {
    if (m.type === 'start') run(m.tabId, msg => { if (open) port.postMessage(msg); });
  });
});

async function run(tabId, send) {
  if (busy) return send({ type: 'error', text: '上一張還在處理中，請稍候再試。' });
  busy = true;
  chrome.action.setBadgeText({ text: '…' });
  try {
    const shot = await capture(tabId, (i, n) => send({ type: 'progress', text: `擷取中 ${i}／${n}` }));
    const id = crypto.randomUUID();
    shots.set(id, { tiles: shot.tiles, name: fileBase(shot.title, shot.url) });
    const tab = await chrome.tabs.get(tabId);
    await chrome.tabs.create({
      url: `preview.html#${id}`, index: tab.index + 1, windowId: tab.windowId, openerTabId: tabId
    });
    chrome.action.setBadgeText({ text: '' });
    send({ type: 'done' });
  } catch (e) {
    console.error(e);
    chrome.action.setBadgeBackgroundColor({ color: '#c0392b' });
    chrome.action.setBadgeText({ text: '!' });
    send({ type: 'error', text: explain(e) });
  } finally {
    busy = false;
  }
}

// 分段逐一傳送，避開單則訊息 64 MB 的上限；預覽分頁收齊後才釋放記憶體
function servePreview(port) {
  port.onMessage.addListener(({ type, id }) => {
    if (type === 'received') return shots.delete(id);
    const shot = shots.get(id);
    if (!shot) return port.postMessage({ type: 'gone' });
    for (const data of shot.tiles) port.postMessage({ type: 'tile', data });
    port.postMessage({ type: 'end', name: shot.name });
  });
}

async function capture(tabId, onProgress) {
  const target = { tabId };
  const cdp = (method, params) => chrome.debugger.sendCommand(target, method, params);
  await chrome.debugger.attach(target, '1.3');
  try {
    await sleep(300); // 偵錯提示列出現會改變視窗高度，等版面穩定
    const { result } = await cdp('Runtime.evaluate', {
      expression: `(${prepare})(${PREPARE_TIMEOUT})`, awaitPromise: true, returnByValue: true
    });
    const { title, url } = result.value;
    let density = result.value.dpr; // 每個 CSS 像素對應的輸出像素（螢幕倍率 × 網頁縮放）
    const zoom = await chrome.tabs.getZoom(tabId);

    const { cssContentSize: size } = await cdp('Page.getLayoutMetrics');
    const width = Math.ceil(size.width), height = Math.ceil(size.height);
    if (!width || !height) throw new Error('EMPTY');
    // 高解析螢幕的長頁面若塞不進一張，改用 1 倍解析度，盡量維持單張
    let scale = 1;
    if (density > 1 && (height * density > MAX_HEIGHT || width * height * density ** 2 > MAX_AREA)) {
      scale = 1 / density;
      density = 1;
    }
    const step = Math.max(1, Math.floor(TILE_PX / density / TILE_CSS_STEP)) * TILE_CSS_STEP;
    const count = Math.ceil(height / step);
    const tiles = [];

    for (let i = 0; i < count; i++) {
      onProgress(i + 1, count);
      const y = i * step;
      const { data } = await cdp('Page.captureScreenshot', {
        format: 'png', captureBeyondViewport: true,
        // clip 的單位是縮放後的座標，不是 CSS 像素
        clip: { x: 0, y: y * zoom, width: width * zoom, height: Math.min(step, height - y) * zoom, scale }
      });
      tiles.push(data);
    }
    return { title, url, tiles };
  } finally {
    await chrome.debugger.detach(target).catch(() => {});
  }
}

// 在網頁內執行：快速捲過一遍叫出延遲載入的內容、捲回原位，再等圖片與字型就緒（有時限，不會卡死）
async function prepare(timeout) {
  document.querySelectorAll('img[loading=lazy], iframe[loading=lazy]').forEach(e => { e.loading = 'eager'; });
  const x = scrollX, y = scrollY, end = document.documentElement.scrollHeight, start = Date.now();
  for (let top = 0; top < end && end > innerHeight && Date.now() - start < 15000; top += innerHeight) {
    scrollTo({ left: x, top, behavior: 'instant' });
    await new Promise(r => setTimeout(r, 40));
  }
  scrollTo({ left: x, top: y, behavior: 'instant' });
  const limit = new Promise(r => setTimeout(r, timeout));
  const pending = [...document.images].filter(i => !i.complete)
    .map(i => new Promise(r => { i.addEventListener('load', r); i.addEventListener('error', r); }));
  await Promise.race([limit, Promise.all([...pending, document.fonts.ready])]);
  return { title: document.title, url: location.href, dpr: devicePixelRatio };
}

// 檔名要同時符合 Windows、macOS、Linux 的限制（Linux 單一檔名上限 255 bytes，中文每字 3 bytes）
function fileBase(title, url) {
  const host = (() => { try { return new URL(url).hostname; } catch { return ''; } })();
  const clean = s => [...s.replace(/[<>:"\/\\|?*~%\p{C}]/gu, ' ').replace(/\s+/g, ' ')]
    .slice(0, 50).join('').replace(/^[ .]+|[ .]+$/g, '');
  const d = new Date(), p = n => String(n).padStart(2, '0');
  const stamp = `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
  return `${clean(title) || clean(host) || '截圖'}_${stamp}`;
}

function explain(e) {
  const m = String(e?.message || e);
  if (/different extension/i.test(m)) return '這個分頁裡有其他擴充功能插入的內容，Chrome 因此不允許截圖。請暫停該擴充功能後重試。';
  if (/cannot access|cannot attach|gallery|webstore/i.test(m)) return 'Chrome 不允許擷取這種頁面（例如設定頁、擴充功能商店）。';
  if (/detached|closed|no tab/i.test(m)) return '擷取中斷：分頁被關閉，或偵錯提示列被按了取消。';
  if (m === 'EMPTY') return '這個頁面沒有內容可以擷取。';
  return `截圖失敗：${m}`;
}

const sleep = ms => new Promise(r => setTimeout(r, ms));
