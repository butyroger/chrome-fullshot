// 預覽與裁切。裁切框一律以「圖片實際像素」記錄，畫面縮放只影響顯示，不影響輸出。
const MAX_HEIGHT = 60000; // 與 worker.js 一致
const MAX_AREA = 200e6;
const MIN_WIDTH = 320;    // 一眼看完時的最小顯示寬度，極長頁面才不會縮成一條線
const EDGE = 48;          // 拖曳到離邊緣這麼近時自動捲動

const $ = id => document.getElementById(id);
const main = document.querySelector('main'), stage = $('stage'), box = $('box');
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const id = location.hash.slice(1);

const tiles = [];         // { blob, img, y, width, height }
let cut = false;          // 內層捲動的內容太長，沒有截完
let W = 0, H = 0, name = '', scale = 1, whole = true;
let crop = null;          // { x, y, w, h }；null 代表整頁
let drag = null, working = false;

// ---- 載入 ----
const port = chrome.runtime.connect({ name: 'preview' });
let loading = Promise.resolve();
port.onMessage.addListener(m => {
  if (m.type === 'gone') return say('這張截圖已經不在了，請回到原網頁重新截圖。', true);
  loading = loading.then(() => (m.type === 'tile' ? addTile(m.data) : ready(m)))
    .catch(e => say(`載入失敗：${e.message}`, true));
});
port.postMessage({ type: 'get', id });

async function addTile(data) {
  const blob = await (await fetch(`data:image/png;base64,${data}`)).blob();
  const img = new Image();
  img.alt = '';
  img.draggable = false;
  img.src = URL.createObjectURL(blob);
  await img.decode();
  tiles.push({ blob, img, y: H, width: img.naturalWidth, height: img.naturalHeight });
  W = img.naturalWidth;
  H += img.naturalHeight;
  $('tiles').append(img);
}

function ready(m) {
  port.postMessage({ type: 'received', id });
  port.disconnect();
  name = m.name;
  cut = m.cut;
  $('save').disabled = $('copy').disabled = false;
  layout();
  render();
}

// ---- 顯示 ----
function say(text, error = false) {
  $('hint').textContent = text;
  $('hint').className = error ? 'error' : '';
}

function layout() {
  if (!W) return;
  const room = main.clientWidth - 40;
  scale = Math.min(1 / devicePixelRatio, room / W);
  if (whole) scale = Math.max(Math.min(scale, (main.clientHeight - 40) / H), Math.min(scale, MIN_WIDTH / W));
  stage.style.width = `${W * scale}px`;
  stage.style.height = `${H * scale}px`;
  for (const t of tiles) {
    t.img.style.top = `${t.y * scale}px`;
    t.img.style.height = `${t.height * scale + (t === tiles.at(-1) ? 0 : 0.5)}px`; // 蓋住小數位造成的細縫
  }
}

function render() {
  box.hidden = $('shade').hidden = !crop;
  $('clear').disabled = !crop;
  const { x, y, w, h } = crop || { x: 0, y: 0, w: W, h: H };
  $('size').textContent = `${w} × ${h}`;
  if (!working) say(crop ? '拖曳邊角可調整，拖曳框內可移動。按 Enter 存檔，按 Esc 取消裁切。' : `${cut ? '內容太長，只截到上面這一段。' : ''}在圖上拖曳拉出要保留的範圍；不拉就存整頁。按 Esc 放棄。`);
  if (!crop) return;
  const put = (el, l, t, wd, ht) => {
    Object.assign(el.style, { left: `${l * scale}px`, top: `${t * scale}px`, width: `${wd * scale}px`, height: `${ht * scale}px` });
  };
  put(box, x, y, w, h);
  const [top, left, right, bottom] = $('shade').children;
  put(top, 0, 0, W, y);
  put(left, 0, y, x, h);
  put(right, x + w, y, W - x - w, h);
  put(bottom, 0, y + h, W, H - y - h);
}

// ---- 裁切操作 ----
function pointAt(e) {
  const r = stage.getBoundingClientRect();
  return { x: clamp(Math.round((e.clientX - r.left) / scale), 0, W), y: clamp(Math.round((e.clientY - r.top) / scale), 0, H) };
}

main.addEventListener('pointerdown', e => {
  if (e.button || !W || working || !stage.contains(e.target)) return;
  e.preventDefault();
  const start = pointAt(e);
  const mode = e.target.dataset.h || (e.target === box ? 'move' : 'new');
  drag = { mode, start, from: crop && { ...crop }, clientX: e.clientX, clientY: e.clientY, downX: e.clientX, downY: e.clientY, moved: false };
  stage.setPointerCapture(e.pointerId);
  requestAnimationFrame(autoScroll);
});
stage.addEventListener('pointermove', e => {
  if (!drag) return;
  drag.clientX = e.clientX;
  drag.clientY = e.clientY;
  update();
});
stage.addEventListener('pointerup', () => {
  if (drag && drag.mode === 'new' && !drag.moved) crop = null; // 在框外點一下＝取消裁切
  drag = null;
  render();
});
stage.addEventListener('pointercancel', () => { if (drag) crop = drag.from; drag = null; render(); });

function update() {
  if (!drag.moved && Math.hypot(drag.clientX - drag.downX, drag.clientY - drag.downY) < 4) return;
  drag.moved = true;
  const p = pointAt(drag), { mode, start, from } = drag;
  if (mode === 'move') {
    crop = { ...from, x: clamp(from.x + p.x - start.x, 0, W - from.w), y: clamp(from.y + p.y - start.y, 0, H - from.h) };
  } else {
    let [x1, y1, x2, y2] = mode === 'new' ? [start.x, start.y, p.x, p.y] : [from.x, from.y, from.x + from.w, from.y + from.h];
    if (mode !== 'new') {
      if (mode.includes('w')) x1 = p.x;
      if (mode.includes('e')) x2 = p.x;
      if (mode.includes('n')) y1 = p.y;
      if (mode.includes('s')) y2 = p.y;
    }
    const x = Math.min(x1, x2, W - 1), y = Math.min(y1, y2, H - 1);
    crop = { x, y, w: Math.max(1, Math.abs(x2 - x1)), h: Math.max(1, Math.abs(y2 - y1)) };
  }
  render();
}

function autoScroll() {
  if (!drag) return;
  const r = main.getBoundingClientRect();
  const speed = (pos, lo, hi) => (pos < lo + EDGE ? pos - lo - EDGE : pos > hi - EDGE ? pos - hi + EDGE : 0) / 2;
  const dx = speed(drag.clientX, r.left, r.right), dy = speed(drag.clientY, r.top, r.bottom);
  if (drag.moved && (dx || dy)) {
    main.scrollBy(clamp(dx, -40, 40), clamp(dy, -40, 40));
    update();
  }
  requestAnimationFrame(autoScroll);
}

function clearCrop() { crop = null; render(); }

// ---- 輸出 ----
async function output() {
  const area = crop || { x: 0, y: 0, w: W, h: H };
  if (!crop && tiles.length === 1) return [tiles[0].blob];
  const maxRows = Math.min(MAX_HEIGHT, Math.floor(MAX_AREA / area.w));
  const blobs = [];
  for (let y = area.y; y < area.y + area.h; y += maxRows) {
    blobs.push(await compose(area.x, y, area.w, Math.min(maxRows, area.y + area.h - y)));
  }
  return blobs;
}

async function compose(x, y, w, h) {
  const canvas = new OffscreenCanvas(w, h);
  const ctx = canvas.getContext('2d', { willReadFrequently: true }); // 用 CPU 畫布，不受 GPU 尺寸限制
  for (const t of tiles) {
    if (t.y >= y + h || t.y + t.height <= y) continue;
    const bmp = await createImageBitmap(t.blob);
    ctx.drawImage(bmp, -x, t.y - y);
    bmp.close();
  }
  return canvas.convertToBlob({ type: 'image/png' });
}

async function finish(save) {
  if (working || !name) return;
  working = true;
  document.querySelectorAll('button').forEach(b => { b.disabled = true; });
  say('處理中');
  try {
    const blobs = await output();
    let copied = false;
    if (blobs.length === 1) {
      copied = await navigator.clipboard.write([new ClipboardItem({ 'image/png': blobs[0] })]).then(() => true, e => (console.error(e), false));
    }
    if (save) {
      for (const [i, b] of blobs.entries()) await download(b, `${name}${blobs.length > 1 ? `_${i + 1}` : ''}.png`);
    }
    if (copied) {
      say(save ? '已存檔並複製' : '已複製');
      return setTimeout(() => window.close(), 900);
    }
    const why = blobs.length > 1 ? '圖片太長，無法複製' : '複製沒有成功';
    say(save ? `已存檔${blobs.length > 1 ? `成 ${blobs.length} 張` : ''}，但${why}。` : `${why}，請改用存檔。`, !save);
  } catch (e) {
    console.error(e);
    say(/USER_CANCELED/.test(e.message) ? '已取消存檔。' : `存檔失敗：${e.message}`, true);
  }
  working = false;
  $('discard').disabled = $('view').disabled = $('copy').disabled = $('save').disabled = false;
  $('clear').disabled = !crop;
}

async function download(blob, filename) {
  const url = URL.createObjectURL(blob);
  try {
    const dl = await chrome.downloads.download({ url, filename, conflictAction: 'uniquify', saveAs: false });
    for (;;) {
      const [d] = await chrome.downloads.search({ id: dl });
      if (!d || d.state === 'interrupted') throw new Error(d?.error || '原因不明');
      if (d.state === 'complete') return;
      await new Promise(r => setTimeout(r, 100));
    }
  } finally {
    URL.revokeObjectURL(url);
  }
}

// ---- 按鈕與鍵盤 ----
$('save').onclick = () => finish(true);
$('copy').onclick = () => finish(false);
$('clear').onclick = clearCrop;
$('discard').onclick = () => window.close();
$('view').onclick = () => {
  whole = !whole;
  $('view').textContent = whole ? '放大看細節' : '縮到一眼看完';
  layout();
  render();
  if (crop) box.scrollIntoView({ block: 'center' });
};
addEventListener('keydown', e => {
  if (working || e.isComposing) return;
  if (e.key === 'Enter' && e.target.tagName !== 'BUTTON') { e.preventDefault(); finish(true); }
  if (e.key === 'Escape') { if (crop) clearCrop(); else window.close(); }
  if (e.key.toLowerCase() === 'c' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); finish(false); }
});
addEventListener('resize', () => { layout(); render(); });
