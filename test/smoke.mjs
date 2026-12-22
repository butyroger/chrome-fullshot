// 載入「安裝後」的資料夾，截一張長頁面，逐像素確認每列恰好出現一次；再裁切一次確認尺寸。
// 另測：藏在畫面外的固定面板不能入鏡；像 Gmail 那樣在內層捲動的頁面要截到完整內容，截完恢復原狀。
// 用法：node smoke.mjs <安裝資料夾>
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';
import { PNG } from 'pngjs';

const ext = path.resolve(process.argv[2]);
const ROWS = 700;
const color = i => [(i * 37) % 256, (i >> 8) * 10 + 10, i % 256];
const html = `<!doctype html><meta charset="utf-8"><title>測試 / 長頁面:?</title><style>*{margin:0}b{display:block;width:100px;height:20px}
i{position:fixed;top:0;right:0;width:200px;height:50px;background:#f00}
u{position:fixed;left:200px;width:300px;height:400px;background:#0f0}</style><i></i><u style="top:100%"></u><u style="bottom:0;height:0"><u style="position:absolute;left:300px;top:0"></u></u>${Array.from({ length: ROWS }, (_, i) => `<b style="background:rgb(${color(i)})"></b>`).join('')}`;
const rows = Array.from({ length: ROWS }, (_, i) => `<b style="background:rgb(${color(i)})"></b>`).join('');
const css = '*{margin:0}html,body{height:100%;overflow:hidden}h1{height:60px;background:#f00}b{display:block;width:100px;height:20px}#s{overflow-y:auto}';
// 內層捲動：高度由程式依視窗設定（Gmail 的做法）；fixed 版則寫死高度，加高視窗也撐不開
const app = `<!doctype html><meta charset="utf-8"><title>app</title><style>${css}</style><h1></h1><div id="s">${rows}</div>
<script>const fit = () => { s.style.height = innerHeight - 60 + 'px'; }; addEventListener('resize', fit); fit(); s.scrollTop = 500;</script>`;
const stuck = `<!doctype html><meta charset="utf-8"><title>stuck</title><style>${css}#s{height:500px}</style><h1></h1><div id="s">${rows}</div>`;
const server = http.createServer((q, r) => { r.setHeader('content-type', 'text/html'); r.end({ '/app': app, '/stuck': stuck }[q.url] || html); });
await new Promise(r => server.listen(0, '127.0.0.1', r));

const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'fullshot-'));
const ctx = await chromium.launchPersistentContext(profile, {
  channel: 'chromium', headless: true, viewport: null,
  args: ['--window-size=1300,800', `--disable-extensions-except=${ext}`, `--load-extension=${ext}`]
});
const timer = setTimeout(() => { console.error('逾時'); process.exit(1); }, 90000);
const worker = ctx.serviceWorkers()[0] || await ctx.waitForEvent('serviceworker');
const page = ctx.pages()[0];
await page.goto(`http://127.0.0.1:${server.address().port}/`);
await page.bringToFront();

async function shoot(crop) {
  const opened = ctx.waitForEvent('page', { predicate: p => p.url().includes('preview.html'), timeout: 40000 });
  await worker.evaluate(() => chrome.action.openPopup().catch(() => {}));
  const view = await opened;
  let png, filename;
  await view.exposeFunction('__saved', (n, d) => { filename = n; png = PNG.sync.read(Buffer.from(d, 'base64')); });
  await view.evaluate(() => {
    const original = chrome.downloads.download.bind(chrome.downloads);
    chrome.downloads.download = async o => {
      const u = new Uint8Array(await (await fetch(o.url)).arrayBuffer());
      let s = '';
      for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768));
      await window.__saved(o.filename, btoa(s));
      return original(o);
    };
  });
  await view.waitForFunction(() => !document.getElementById('save').disabled);
  assert.equal(await view.locator('#view').textContent(), '放大看細節', '預設應縮到一眼看完');
  assert.ok(await view.evaluate(() => { const m = document.querySelector('main'); return m.scrollWidth <= m.clientWidth; }), '不應出現水平捲軸');
  if (crop) {
    const box = await view.locator('#stage').boundingBox();
    await view.mouse.move(box.x + 20, box.y + 40);
    await view.mouse.down();
    await view.mouse.move(box.x + 320, box.y + 240, { steps: 4 });
    await view.mouse.up();
  }
  const size = await view.locator('#size').textContent();
  const closed = view.waitForEvent('close');
  await view.keyboard.press('Enter');
  await view.waitForFunction(() => /已|失敗/.test(document.getElementById('hint').textContent));
  assert.equal(await view.locator('#hint').textContent(), '已存檔並複製');
  await closed;
  assert.equal(`${png.width} × ${png.height}`, size);
  return { png, filename };
}

function count({ data }, r, g, b) {
  let n = 0;
  for (let i = 0; i < data.length; i += 4) if (data[i] === r && data[i + 1] === g && data[i + 2] === b) n++;
  return n;
}
function assertRows(png, top) {
  const seen = [];
  for (let y = top; y < png.height; y++) {
    const o = (y * png.width + 50) * 4, key = [...png.data.subarray(o, o + 3)].join();
    if (seen.at(-1)?.key === key) seen.at(-1).n++; else seen.push({ key, n: 1 });
  }
  assert.deepEqual(seen, Array.from({ length: ROWS }, (_, i) => ({ key: color(i).join(), n: 20 })));
}

const { png, filename } = await shoot(false);
assert.match(filename, /^測試 長頁面_\d{8}_\d{6}\.png$/);
assert.equal(png.height, ROWS * 20);
assertRows(png, 0);
assert.equal(count(png, 255, 0, 0), 200 * 50, '固定表頭應只出現一次');
assert.equal(count(png, 0, 255, 0), 0, '藏在畫面外的固定面板不應入鏡');

const cut = (await shoot(true)).png;
assert.ok(cut.width < png.width && cut.height < png.height && cut.width > 100);

const state = () => page.evaluate(() => [innerHeight, document.getElementById('s').scrollTop, document.getElementById('s').clientHeight, document.querySelectorAll('[style*=clip-path]').length].join());
await page.goto(`http://127.0.0.1:${server.address().port}/app`);
const before = await state();
const inner = (await shoot(false)).png;
assert.equal(inner.height, 60 + ROWS * 20, '內層捲動的內容要完整');
assertRows(inner, 60);
await page.waitForTimeout(300);
assert.equal(await state(), before, '截完要恢復原本的視窗高度與捲動位置');

await page.goto(`http://127.0.0.1:${server.address().port}/stuck`);
const viewport = await page.evaluate(() => innerHeight);
const kept = (await shoot(false)).png.height;
assert.ok(kept <= viewport, `撐不開的頁面不應多出空白：${kept} > ${viewport}`);

// 放棄：Esc 與按鈕都直接關掉預覽，不存檔；有裁切框時 Esc 先取消裁切
for (const how of ['Escape', 'button', 'crop']) {
  const opened = ctx.waitForEvent('page', { predicate: p => p.url().includes('preview.html'), timeout: 40000 });
  await worker.evaluate(() => chrome.action.openPopup().catch(() => {}));
  const view = await opened;
  await view.waitForFunction(() => !document.getElementById('save').disabled);
  if (how === 'crop') {
    const box = await view.locator('#stage').boundingBox();
    await view.mouse.move(box.x + 20, box.y + 40);
    await view.mouse.down();
    await view.mouse.move(box.x + 220, box.y + 200, { steps: 4 });
    await view.mouse.up();
    assert.ok(await view.evaluate(() => crop));
    await view.keyboard.press('Escape');
    assert.equal(await view.evaluate(() => crop), null, 'Esc 應先取消裁切');
  }
  const closed = view.waitForEvent('close', { timeout: 5000 });
  await (how === 'button' ? view.click('#discard') : view.keyboard.press('Escape')).catch(() => {});
  await closed;
}

console.log(`通過 ${process.platform}：整頁 ${png.width}×${png.height}，裁切 ${cut.width}×${cut.height}，ID ${worker.url().split('/')[2]}`);

clearTimeout(timer);
await ctx.close();
server.close();
fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5 });
