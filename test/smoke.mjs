// 載入「安裝後」的資料夾，截一張長頁面，逐像素確認每列恰好出現一次；再裁切一次確認尺寸。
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
i{position:fixed;top:0;right:0;width:200px;height:50px;background:#f00}</style><i></i>${Array.from({ length: ROWS }, (_, i) => `<b style="background:rgb(${color(i)})"></b>`).join('')}`;
const server = http.createServer((_, r) => { r.setHeader('content-type', 'text/html'); r.end(html); });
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

const { png, filename } = await shoot(false);
assert.match(filename, /^測試 長頁面_\d{8}_\d{6}\.png$/);
assert.equal(png.height, ROWS * 20);
const seen = [];
for (let y = 0; y < png.height; y++) {
  const o = (y * png.width + 50) * 4, key = [...png.data.subarray(o, o + 3)].join();
  if (seen.at(-1)?.key === key) seen.at(-1).n++; else seen.push({ key, n: 1 });
}
assert.deepEqual(seen, Array.from({ length: ROWS }, (_, i) => ({ key: color(i).join(), n: 20 })));
let red = 0;
for (let i = 0; i < png.data.length; i += 4) if (png.data[i] === 255 && !png.data[i + 1] && !png.data[i + 2]) red++;
assert.equal(red, 200 * 50, '固定表頭應只出現一次');

const cut = (await shoot(true)).png;
assert.ok(cut.width < png.width && cut.height < png.height && cut.width > 100);
console.log(`通過 ${process.platform}：整頁 ${png.width}×${png.height}，裁切 ${cut.width}×${cut.height}，ID ${worker.url().split('/')[2]}`);

clearTimeout(timer);
await ctx.close();
server.close();
fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5 });
