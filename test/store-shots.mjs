// 產生商店用 1280×800 截圖。用法：node store-shots.mjs <擴充功能資料夾> <輸出資料夾> <網址>
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';
const [ext, out, url] = [path.resolve(process.argv[2]), path.resolve(process.argv[3]), process.argv[4]];
fs.mkdirSync(out, { recursive: true });
const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), 'fullshot-')), {
  channel: 'chromium', headless: true, viewport: { width: 1280, height: 800 }, locale: 'zh-TW',
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`]
});
setTimeout(() => { console.error('逾時'); process.exit(1); }, 60000).unref();
const worker = ctx.serviceWorkers()[0] || await ctx.waitForEvent('serviceworker');
const page = ctx.pages()[0];
await page.goto(url, { waitUntil: 'load' });
await page.waitForTimeout(3000);
await page.bringToFront();
const opened = ctx.waitForEvent('page', { predicate: p => p.url().includes('preview.html'), timeout: 40000 });
await worker.evaluate(() => chrome.action.openPopup().catch(() => {}));
const view = await opened;
await view.setViewportSize({ width: 1280, height: 800 });
await view.waitForFunction(() => !document.getElementById('save').disabled);
await view.waitForTimeout(500);
await view.screenshot({ path: path.join(out, '1-preview.png') });
const b = await view.locator('#stage').boundingBox();
await view.mouse.move(b.x + b.width * .03, b.y + b.height * .03);
await view.mouse.down();
await view.mouse.move(b.x + b.width * .97, b.y + b.height * .32, { steps: 5 });
await view.mouse.up();
await view.screenshot({ path: path.join(out, '2-crop.png') });
await ctx.close();
