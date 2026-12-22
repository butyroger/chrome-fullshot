const status = document.getElementById('status');
main();

async function main() {
  // 安裝包覆蓋檔案後，Chrome 仍在跑舊版程式；發現磁碟上版本不同就重新載入
  const disk = await (await fetch('manifest.json', { cache: 'no-store' })).json();
  if (disk.version !== chrome.runtime.getManifest().version) {
    status.textContent = `已更新到 ${disk.version}，請再按一次截圖。`;
    return setTimeout(() => chrome.runtime.reload(), 1500);
  }

  const port = chrome.runtime.connect({ name: 'popup' });
  port.onMessage.addListener(m => {
    if (m.type === 'done') return window.close();
    if (m.type === 'error') document.body.className = 'error';
    status.textContent = m.text;
  });
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  port.postMessage({ type: 'start', tabId: tab.id });
}
