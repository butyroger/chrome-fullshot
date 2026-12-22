// 模擬安裝包把檔案覆蓋成新版：按一次截圖後，應自動重新載入成磁碟上的版本。
// 用法：node upgrade.mjs <安裝資料夾>
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fullshot-up-'));
const ext = path.join(dir, 'ext');
fs.cpSync(process.argv[2], ext, { recursive: true });
const ctx = await chromium.launchPersistentContext(path.join(dir, 'profile'), {
  channel: 'chromium', headless: true,
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`]
});
const worker = ctx.serviceWorkers()[0] || await ctx.waitForEvent('serviceworker');
const id = worker.url().split('/')[2];

// 使用者載入未封裝項目時一定開著開發人員模式；關閉時 Chrome 會停用重新載入後的擴充功能
const settings = ctx.pages()[0];
await settings.goto('chrome://extensions');
await settings.evaluate(() => chrome.developerPrivate.updateProfileConfiguration({ inDeveloperMode: true }));

const manifest = path.join(ext, 'manifest.json');
fs.writeFileSync(manifest, fs.readFileSync(manifest, 'utf8').replace(/"version": "[\d.]+"/, '"version": "99.0.0"'));
const closed = new Promise(r => worker.once('close', r));
await worker.evaluate(() => chrome.action.openPopup().catch(() => {}));
await closed;

let info;
for (let i = 0; i < 50; i++) {
  info = await settings.evaluate(x => chrome.developerPrivate.getExtensionInfo(x).then(e => ({ version: e.version, state: e.state })), id).catch(() => null);
  if (info?.version === '99.0.0' && info.state === 'ENABLED') break;
  await new Promise(r => setTimeout(r, 200));
}
assert.deepEqual(info, { version: '99.0.0', state: 'ENABLED' });
console.log('通過：升級後自動套用新版');
await ctx.close();
fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
