const $ = id => document.getElementById(id);
const mac = /Mac/.test(navigator.platform), win = /Win/.test(navigator.platform);

let folder = decodeURIComponent(location.pathname).replace(/\/[^/]*$/, '');
if (win) folder = folder.replace(/^\//, '').replaceAll('/', '\\');
$('path').textContent = folder;
if (mac) $('hotkey').textContent = '⌥⇧X';
$('linux').hidden = mac || win;
$('how').innerHTML = mac
  ? '在選擇視窗按 <kbd>⌘⇧G</kbd>，貼上位置，按 Enter，再按「選取」。'
  : win ? '在選擇視窗下方的「資料夾」欄貼上位置，再按「選擇資料夾」。'
        : '在選擇視窗按 <kbd>Ctrl+L</kbd>，貼上位置，再按「開啟」。';

document.querySelectorAll('[data-copy]').forEach(b => {
  b.onclick = () => {
    // file:// 頁面不一定能用 navigator.clipboard，改用選取＋複製
    getSelection().selectAllChildren($(b.dataset.copy));
    b.textContent = document.execCommand('copy') ? '已複製' : '請手動複製';
    setTimeout(() => { b.textContent = '複製'; }, 1500);
  };
});
