// 截圖流程：接上 DevTools Protocol → 分段擷取 → 開預覽分頁，把分段交給它裁切、合併與存檔。
// popup 只負責顯示進度；中途關掉 popup 不影響截圖。

const TILE_PX = 6000;       // 每段的目標高度（實際像素），遠低於 GPU 單張 16384 的上限
const TILE_CSS_STEP = 1200; // 段高取 1200 的倍數，讓 125%／150%／67% 等縮放下的接縫都落在整數像素
const PREPARE_TIMEOUT = 8000; // 等圖片載入的上限；預捲另計，最多 15 秒
const MAX_HEIGHT = 60000;   // 單張 PNG 的上限，與 preview.js 一致
const MAX_AREA = 200e6;
const MAX_INNER = 60000;    // 內層捲動區最多攤開到這個高度（CSS 像素），避免無止盡載入的清單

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
    shots.set(id, { tiles: shot.tiles, cut: shot.cut, name: fileBase(shot.title, shot.url) });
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
    port.postMessage({ type: 'end', name: shot.name, cut: shot.cut });
  });
}

async function capture(tabId, onProgress) {
  const target = { tabId };
  const cdp = (method, params) => chrome.debugger.sendCommand(target, method, params);
  await chrome.debugger.attach(target, '1.3');
  try {
    await sleep(300); // 偵錯提示列出現會改變視窗高度，等版面穩定
    const zoom = await chrome.tabs.getZoom(tabId);
    const cut = await expandInner(cdp, zoom);
    const { result } = await cdp('Runtime.evaluate', {
      expression: `(${prepare})(${PREPARE_TIMEOUT})`, awaitPromise: true, returnByValue: true
    });
    const { title, url } = result.value;
    let density = result.value.dpr; // 每個 CSS 像素對應的輸出像素（螢幕倍率 × 網頁縮放）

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
    return { title, url, tiles, cut };
  } finally {
    // 先還原視窗高度，版面恢復後才捲得回原位
    await cdp('Emulation.clearDeviceMetricsOverride').catch(() => {});
    await cdp('Runtime.evaluate', { expression: `(${restore})()`, awaitPromise: true }).catch(() => {});
    await chrome.debugger.detach(target).catch(() => {});
  }
}

// Gmail 這類頁面本身不捲動，內容藏在內層的捲動區。把模擬視窗加高到裝得下，讓網頁自己攤開。
// 回傳 true 代表內容超過上限、沒有截完。
async function expandInner(cdp, zoom) {
  const measure = async () => (await cdp('Runtime.evaluate', { expression: `(${measureInner})()`, returnByValue: true })).result.value;
  let { hidden, view } = await measure();
  for (let i = 0; i < 5 && hidden > 0; i++) { // 攤開後可能又載入更多，最多追 5 次
    const height = Math.min(view + hidden, MAX_INNER);
    if (height <= view) break;
    await cdp('Emulation.setDeviceMetricsOverride', { width: 0, height: Math.ceil(height * zoom), deviceScaleFactor: 0, mobile: false });
    await sleep(500);
    const next = await measure();
    // 版面高度寫死、撐不開：退回原狀，免得多出一大片空白
    if (i === 0 && next.hidden >= hidden) {
      await cdp('Emulation.clearDeviceMetricsOverride');
      await sleep(300);
      return false;
    }
    ({ hidden, view } = next);
  }
  return hidden > 20;
}

// 在網頁內執行：最大的內層捲動區還藏著多少高度；整頁本身就能捲動時不處理
function measureInner() {
  const view = innerHeight, root = document.documentElement;
  if (!window.__fullshot) {
    if (root.scrollHeight - view > 100) return { hidden: 0, view };
    const areas = [...document.querySelectorAll('body *')].filter(e =>
      e.scrollHeight - e.clientHeight > 20 && e.clientWidth >= 200 && e.clientHeight >= view * 0.4 &&
      /auto|scroll|overlay/.test(getComputedStyle(e).overflowY));
    window.__fullshot = { scrolled: areas.map(e => [e, e.scrollTop]), clipped: [] };
  }
  // 之後都量同一批區塊：視窗加高後它們占的比例會變小，重新篩選會誤判成已經攤開
  return { hidden: Math.max(0, ...window.__fullshot.scrolled.map(([e]) => e.scrollHeight - e.clientHeight)), view };
}

// 在網頁內執行：還原 measureInner 與 prepare 動過的東西
async function restore() {
  const saved = window.__fullshot;
  if (!saved) return;
  delete window.__fullshot;
  for (const [e, value] of saved.clipped) e.style.clipPath = value;
  await new Promise(r => setTimeout(r, 200));
  for (const [e, top] of saved.scrolled) e.scrollTop = top;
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
  // 固定定位的元素只留視窗內看得到的部分；整頁擷取時，藏在畫面外的選單、抽屜才不會露出來
  const saved = window.__fullshot ||= { scrolled: [], clipped: [] };
  const fixed = [...document.querySelectorAll('body *')].map(e => [e, getComputedStyle(e)])
    .filter(([, s]) => s.position === 'fixed' && s.display !== 'none' && s.clipPath === 'none')
    .map(([e]) => [e, e.getBoundingClientRect()]);
  for (const [e, r] of fixed) {
    saved.clipped.push([e, e.style.clipPath]);
    e.style.setProperty('clip-path', `inset(${-r.top}px ${r.right - innerWidth}px ${r.bottom - innerHeight}px ${-r.left}px)`, 'important');
  }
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
