'use strict';

// A page of the extension in the frame that Code OSS puts around every web view (pre/index.html of the pinned checkout), and a window
// that hears the keys of the page and answers some with a command for it, as the keybindings of Code OSS do. The window is held up: its
// answers come when `release` is called. The keys of the clipboard are only written down. `extension` is the one that the page is of. After
// `showsMenu` was set in the window, a right click opens its menu, which `closeMenu` closes again, with a command for the page or without.

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { sourcePath, patchSource } = require('../../desktop/webview-frame.cjs');

const WINDOW = 'https://window.test', SALT = 'fixture';
const HOST = `${BigInt('0x' + crypto.createHash('sha256').update(JSON.stringify({ parentOrigin: WINDOW, salt: SALT })).digest('hex')).toString(32).padStart(52, '0')}.frame.test`;

const windowPage = extension => `<!doctype html><title>window</title><style>body { margin: 0; }</style><iframe id="view" style="border:0;width:1180px;height:760px" src="https://${HOST}/index.html?${new URLSearchParams({
  id: 'view', origin: SALT, parentOrigin: WINDOW, platform: 'electron', disableServiceWorker: 'true', swVersion: '1', extensionId: extension })}"></iframe><script>
  const ANSWERS = { 'ctrl 65': 'selectAll', 'ctrl 90': 'undo', 'ctrl 89': 'redo', 'ctrl+shift 90': 'redo' };
  Object.assign(window, { heard: [], ran: [], waiting: [], menus: 0, ready: new Promise(resolve => { addEventListener('message', event => { if (event.data.channel === 'webview-ready') resolve(event.ports[0]); }); }) });
  // As contextMenuHandler.ts of Code OSS: the menu takes the focus at once, and gives it back when it closes with the focus in it.
  const openMenu = send => {
    const before = document.activeElement, menu = Object.assign(document.createElement('div'), { id: 'menu', tabIndex: 0, textContent: 'Copy Paste' });
    menu.style.cssText = 'position:absolute;left:10px;top:765px'; document.body.append(menu); menu.focus(); send('set-context-menu-visible', { visible: true });
    window.closeMenu = command => { if (document.activeElement === menu) before.focus(); menu.remove(); send('set-context-menu-visible', { visible: false }); if (command) send('execCommand', command); };
  };
  window.show = async contents => {
    const port = await window.ready, send = (channel, args) => port.postMessage({ channel, args });
    port.onmessage = ({ data: { channel, data } }) => {
      if (channel === 'onmessage') void window.fromPage?.(data.message);
      if (channel === 'did-context-menu') { window.menus++; if (window.showsMenu) openMenu(send); }
      if (channel !== 'did-keydown' || [16, 17, 18].includes(data.keyCode)) return;
      const key = [data.ctrlKey && 'ctrl', data.shiftKey && 'shift', data.altKey && 'alt'].filter(Boolean).join('+') + ' ' + data.keyCode; window.heard.push(key);
      if (ANSWERS[key]) window.waiting.push(ANSWERS[key]);
    };
    window.release = () => { for (const command of window.waiting.splice(0)) { window.ran.push(command); send('execCommand', command); } };
    window.toPage = message => send('message', { message });
    send('styles', { styles: { 'vscode-scrollbarSlider-background': '#79797966', 'vscode-editor-background': '#1e1f22' }, activeTheme: 'vscode-dark', themeId: 'dark', themeLabel: 'Dark', reduceMotion: false, screenReader: false });
    window.again = contents => send('content', { contents, title: 'view', options: { allowScripts: true, allowForms: true }, cspSource: '', confirmBeforeClose: 'never' });
    window.again(contents);
  };
</script>`;

/** Opens `html` in the frame. Answers the page of the window and the frame of the page itself. */
async function openWebview(browser, checkout, html, { patched = true, assets = {}, extension = 'rocketbrain-local.rocketbrain', fromPage } = {}) {
  const source = fs.readFileSync(path.join(checkout, sourcePath), 'utf8'), frame = patched ? patchSource(source) : source;
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 } }), errors = [];
  page.on('pageerror', error => errors.push(error.message)); page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  await page.route('**/*', route => {
    const { hostname, pathname } = new URL(route.request().url()), name = pathname.slice(1);
    const body = hostname === 'window.test' ? windowPage(extension) : hostname === HOST && name === 'index.html' ? frame : hostname === HOST && name === 'fake.html' ? '<!DOCTYPE html><html><body></body></html>' : assets[name];
    if (body === undefined) return route.abort();
    return route.fulfill({ contentType: name.endsWith('.js') ? 'application/javascript' : name.endsWith('.css') ? 'text/css' : 'text/html', body });
  });
  if (fromPage) await page.exposeFunction('fromPage', fromPage);
  await page.goto(`${WINDOW}/`); await page.evaluate(contents => window.show(contents), html);
  const inner = async () => { for (let i = 0; i < 200; i++) { for (const item of page.frames()) if (item.url().includes('/fake.html') && await item.evaluate(() => document.readyState === 'complete' && !!document.body.className).catch(() => false)) return item; await page.waitForTimeout(25); } throw Error(`The page did not come up. ${errors.join(' ')}`); };
  const inside = await inner();
  /** The frame whose page has something that the selector finds. */
  const settled = async selector => { for (let i = 0; i < 200; i++) { for (const item of page.frames()) if (item.url().includes('/fake.html') && await item.evaluate(selector => !!document.querySelector(selector) && !!document.body.className, selector).catch(() => false)) return item; await page.waitForTimeout(25); } throw Error(`The page did not come up. ${errors.join(' ')}`); };
  // Every message of the page on its way to the window has come, then the answers, and the page has carried them out.
  const release = async () => { await page.waitForTimeout(60); await page.evaluate(() => window.release()); await page.waitForTimeout(60); };
  return { page, frame: inside, errors, release, settled };
}

module.exports = { openWebview };
