'use strict';

// A text field in a web view does its own editing keys, and the window is not asked to do them a second time (desktop/webview-frame.cjs).
// With a checkout of the pinned Code OSS in ROCKETBRAIN_CODEOSS_SOURCE the pages stand in its own frame, in a browser.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { browserRuntime } = require('./helpers/browser-runtime');
const { sourcePath, scrollBars, rocketbrainFieldKey, scriptHash, patchText, patchSource } = require('../desktop/webview-frame.cjs');

const checkout = process.env.ROCKETBRAIN_CODEOSS_SOURCE, runtime = browserRuntime();
const real = { skip: checkout ? runtime.skip ?? false : 'set ROCKETBRAIN_CODEOSS_SOURCE to a checkout of the pinned Code OSS', timeout: 60000 };
const key = (field, keyCode, ...held) => rocketbrainFieldKey({ composedPath: () => [field], keyCode, ctrlKey: held.includes('ctrl'), shiftKey: held.includes('shift'), altKey: held.includes('alt'), metaKey: held.includes('meta') });
const input = type => ({ localName: 'input', type });

test('a text field keeps the keys that the browser does itself, and every other key goes on to the window', () => {
  const fields = [input('text'), input('search'), input('number'), { localName: 'textarea' }, { localName: 'div', isContentEditable: true }];
  for (const field of fields) {
    for (const code of [65, 67, 86, 88, 89, 90, 45]) assert.equal(key(field, code, 'ctrl'), true, `Ctrl with ${code}`);
    assert.deepEqual([key(field, 90, 'ctrl', 'shift'), key(field, 45, 'shift'), key(field, 46, 'shift')], [true, true, true]);
    // Find, Save, Run, a letter, Ctrl+Shift+A, AltGr with A, the paste of the clipboard history.
    for (const [code, ...held] of [[70, 'ctrl'], [83, 'ctrl'], [13, 'ctrl'], [65], [65, 'ctrl', 'shift'], [65, 'ctrl', 'alt'], [86, 'ctrl', 'shift'], [65, 'meta'], [27]]) assert.equal(key(field, code, ...held), false, `${held.join('+')} ${code}`);
  }
  for (const field of [input('checkbox'), input('radio'), input('range'), input('button'), { localName: 'td' }, { localName: 'body' }, undefined]) assert.equal(key(field, 65, 'ctrl'), false);
});

test('the frame is changed only where the pinned text has the places once, and the build writes it', () => {
  const page = "<meta content=\"script-src 'sha256-OLD='\"><script async type=\"module\">\n\t\tconst handleInnerKeydown = (e) => {\n\t\t};\n\t\t/**\n\t\t * @param {'did-keydown' | 'did-keyup'} channel\n\t\t */\n" + `${scrollBars.map(([before]) => before).join('')}</script>`;
  const pinned = page.replace("'sha256-OLD='", () => scriptHash(page)), patched = patchText(pinned);
  assert.ok(patched.includes(`content="script-src ${scriptHash(patched)}"`), 'the page allows its changed script'); assert.notEqual(scriptHash(patched), scriptHash(pinned));
  assert.throws(() => patchText(page), /missing or repeated/u, 'a hash that is not that of the script'); assert.throws(() => patchText(patched.replaceAll('rocketbrainFieldKey(e)', '').replace('handleInnerKeydown', 'other')), /missing or repeated/u);
  assert.throws(() => patchSource(pinned), /Unexpected original src\/vs\/workbench\/contrib\/webview\/browser\/pre\/index\.html/u);
  const read = name => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');
  assert.ok(read('scripts/source-patch-manifest.cjs').includes(`'${sourcePath}'`));
  assert.match(read('desktop/patch-workbench.cjs'), /webviewFramePatched = patchWebviewFrameSource\([\s\S]+fs\.writeFileSync\(webviewFrameFile, webviewFramePatched\);/u);
});

const FIELDS = `<!doctype html><html><head><meta http-equiv="Content-Security-Policy" content="default-src 'none'"></head><body>
  <input id="text" value="old words"><input id="search" type="search" value="old words"><textarea id="area">old words</textarea><div id="free" contenteditable="true">old words</div><button id="button">Go</button><input id="box" type="checkbox"></body></html>`;

test('letters typed behind Ctrl+A, Ctrl+Z, Ctrl+Y and Ctrl+Backspace all stay in the field, however late the window is', real, async t => {
  const { openWebview } = require('./helpers/webview-frame');
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true }); t.after(() => browser.close());
  const text = (view, id) => view.frame.evaluate(id => { const field = document.getElementById(id); return (field.value ?? field.textContent).replaceAll('\u00a0', ' '); }, id);
  // The answer of the window comes behind the first letters.
  const type = async (view, letters) => { await view.page.keyboard.type(letters.slice(0, 2)); await view.release(); await view.page.keyboard.type(letters.slice(2)); };
  // The frame as it comes with Code OSS: what is typed by then is selected and lost, or taken back.
  const before = await openWebview(browser, checkout, FIELDS, { patched: false });
  await before.frame.click('#text'); await before.page.keyboard.press('Control+a'); await type(before, 'new words'); assert.equal(await text(before, 'text'), 'w words');
  await before.page.keyboard.press('Control+z'); await type(before, 'abcd'); assert.doesNotMatch(await text(before, 'text'), /abcd$/u);
  assert.deepEqual(await before.page.evaluate(() => ran), ['selectAll', 'undo']); await before.page.close();

  const view = await openWebview(browser, checkout, FIELDS), { page, frame, errors } = view, run = () => page.evaluate(() => ran.splice(0));
  for (const id of ['text', 'search', 'area', 'free']) {
    await frame.click(`#${id}`); await page.keyboard.press('Control+a'); await type(view, 'new words'); assert.equal(await text(view, id), 'new words', id);
    await page.keyboard.press('Control+Backspace'); await type(view, 'text'); assert.equal(await text(view, id), 'new text', id);
    // The browser takes back and brings again a run of letters; what is typed behind it stays.
    await page.keyboard.press('Control+z'); await type(view, 'abcd'); assert.match(await text(view, id), /abcd$/u, id);
    await page.keyboard.press('Control+z'); const without = await text(view, id); assert.doesNotMatch(without, /abcd$/u, id);
    await page.keyboard.press('Control+y'); assert.notEqual(await text(view, id), without, id); await type(view, 'efgh'); assert.match(await text(view, id), /abcdefgh$/u, id);
    await page.keyboard.press('Control+z'); await page.keyboard.press('Control+Shift+z'); await type(view, 'ijkl'); assert.match(await text(view, id), /ghijkl$/u, id);
    await page.keyboard.press('Control+Home'); await type(view, 'xyz'); await page.keyboard.press('Control+ArrowRight'); await type(view, 'uvw'); assert.match(await text(view, id), /^xyznew +uvw/u, id);
  }
  assert.deepEqual(await run(), [], 'the window ran nothing');
  // Elsewhere in the page nothing has changed: the window still hears the key, and Find still goes to it from a field.
  await frame.focus('#box'); await page.keyboard.press('Control+a'); await view.release(); assert.deepEqual(await run(), ['selectAll']);
  const heard = () => page.evaluate(() => window.heard.splice(0)); await heard();
  await frame.click('#text'); await page.keyboard.press('Control+f'); await page.keyboard.press('F5'); await view.release(); assert.deepEqual(await heard(), ['ctrl 70', ' 116']);
  // The keys of the clipboard, without the clipboard: made by hand they do nothing in the browser. In a field nobody holds them back, elsewhere the window has them.
  const made = id => frame.evaluate(id => [[67, 'ctrl'], [86, 'ctrl'], [88, 'ctrl'], [45, 'shift']].map(([keyCode, held]) => {
    const event = new KeyboardEvent('keydown', { keyCode, ctrlKey: held === 'ctrl', shiftKey: held === 'shift', bubbles: true, cancelable: true }); document.getElementById(id).dispatchEvent(event); return event.defaultPrevented; }), id);
  assert.deepEqual(await made('text'), [false, false, false, false]); await view.release(); assert.deepEqual(await heard(), []);
  assert.deepEqual(await made('button'), [true, true, true, true]); await view.release(); assert.deepEqual(await heard(), ['ctrl 67', 'ctrl 86', 'ctrl 88', 'shift 45']);
  assert.deepEqual(errors, [], 'the page allows its changed script');
});

test('the WHERE and ORDER BY fields and the editor of a cell get every letter that is typed behind Ctrl+A', real, async t => {
  const { openWebview } = require('./helpers/webview-frame'), { ResultsView } = require('../src/results');
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true }); t.after(() => browser.close());
  const assets = Object.fromEntries(['results.js', 'results.css'].map(name => [name, fs.readFileSync(path.join(__dirname, '../src/ui', name), 'utf8')])), sent = [], none = () => ({ dispose() {} });
  let receive, view, html = '';
  const vscode = { Uri: { joinPath: (root, ...parts) => path.posix.join(root, ...parts) }, ViewColumn: { Active: 1 }, workspace: { isTrusted: true, getConfiguration: () => ({ get: (_key, fallback) => fallback }), onDidChangeConfiguration: none },
    window: { showErrorMessage: message => sent.push({ error: message }), createWebviewPanel: () => ({ visible: true, onDidDispose() {}, webview: { cspSource: 'https://assets.test', get html() { return html; }, set html(value) { html = value; }, asWebviewUri: uri => `https://assets.test/${path.posix.basename(uri)}`,
      onDidReceiveMessage: listener => { receive = listener; return none(); }, postMessage: async message => view?.page.evaluate(message => window.toPage(message), message) } }) } };
  const host = new ResultsView(vscode, { extensionUri: '/virtual/rocketbrain', subscriptions: [] }, { editAction: async () => {} }), query = { page: 0, pageSize: 25, sort: [], filters: [] };
  const id = host.beginLiveTable({ key: 'people', table: 'people', schema: 'main', kind: 'table', sql: 'SELECT t.* FROM people t', source: 'fixture', dialect: 'sqlite', pager: {} });
  host.finish(id, { columns: ['id', 'city'], rows: [[1, 'Seoul']], rowCount: 1, durationMs: 1, browse: { ...query, pageable: true, hasPrevious: false, hasNext: false },
    edit: { direct: true, table: 'people', modelId: 'm', rowIds: ['one'], canEdit: true, columns: [{ name: 'id', kind: 'integer', type: 'int', primaryKey: true }, { name: 'city', kind: 'text', type: 'varchar(40)', editable: true, nullable: true }], query } }, undefined, { connected: true, autocommit: false, readOnly: false });
  view = await openWebview(browser, checkout, html, { assets, fromPage: message => { sent.push(message); return receive(message); } });
  const { page, frame, release } = view; host.send(); await frame.waitForSelector('#table-where'); host.editState(id, { tableQuery: { where: '', order: '', sort: [] } }); const cell = frame.locator('td[role="button"][aria-label$="column city"]').first(); await cell.waitFor();
  const type = async letters => { await page.keyboard.type(letters.slice(0, 1)); await release(); await page.keyboard.type(letters.slice(1)); };
  for (const [field, old, text] of [['where', 'city is not null', 'city is null'], ['order', 'id desc', 'city']]) {
    await frame.click(`#table-${field}`); await page.keyboard.type(old); await page.keyboard.press('Control+a'); await type(text);
    assert.equal(await frame.inputValue(`#table-${field}`), text);
    await page.keyboard.press('Enter'); await release();
  }
  // Nobody answers here, so the second question has the condition of the first one with it, as the fields show it.
  const asked = sent.filter(message => message.type === 'queryTable'); assert.deepEqual(asked.map(({ where, order }) => [where, order]), [['city is null', ''], ['city is null', 'city']]);
  // A cell opens with its text selected; Ctrl+A selects it once more, and the new word stands there whole.
  await cell.dblclick(); await frame.waitForSelector('.inline-cell-input'); await page.keyboard.press('Control+a'); await type('Daejeon');
  assert.equal(await frame.inputValue('.inline-cell-input'), 'Daejeon'); await page.keyboard.press('Enter'); assert.equal(await cell.textContent(), 'Daejeon');
  assert.deepEqual([await page.evaluate(() => ran), view.errors.filter(text => !/ERR_FAILED/u.test(text))], [[], []]);
});

test('the title row and the toolbars of Database Output open no menu, and the scroll bars of a web view are thin and have no arrows', real, async t => {
  const { openWebview } = require('./helpers/webview-frame'), { ResultsView } = require('../src/results');
  // A headless browser hides its scroll bars unless it is told not to.
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true, ignoreDefaultArgs: ['--hide-scrollbars'] }); t.after(() => browser.close());
  const assets = Object.fromEntries(['results.js', 'results.css'].map(name => [name, fs.readFileSync(path.join(__dirname, '../src/ui', name), 'utf8')])), none = () => ({ dispose() {} });
  let receive, view; const vscode = { Uri: { joinPath: (root, ...parts) => path.posix.join(root, ...parts) }, workspace: { isTrusted: true, getConfiguration: () => ({ get: (_key, fallback) => fallback }), onDidChangeConfiguration: none }, commands: { executeCommand: async () => undefined }, window: { showErrorMessage: message => assert.fail(message) } };
  const host = new ResultsView(vscode, { extensionUri: '/virtual/rocketbrain', subscriptions: [] }, {});
  const tool = { visible: true, show() {}, onDidDispose() {}, webview: { cspSource: 'https://assets.test', asWebviewUri: uri => `https://assets.test/${path.posix.basename(uri)}`, onDidReceiveMessage: listener => { receive = listener; return none(); }, postMessage: async message => view?.page.evaluate(message => window.toPage(message), message) } };
  host.resolveWebviewView(tool); view = await openWebview(browser, checkout, tool.webview.html, { assets, fromPage: message => receive(message) });
  const { page, frame } = view, id = host.begin(`select ${Array.from({ length: 120 }, (_, at) => `column_${at}`).join(', ')} from shelf`, 'fixture', {}); host.finish(id, { columns: ['id'], rows: [[1]], rowCount: 1, durationMs: 1 });
  await frame.waitForSelector('#database-output-log li', { state: 'attached' });
  /** How many menus the window opens for a right click on the middle of these, or on the first free place of the row. */
  const menus = async (selector, isFree = false) => {
    await page.evaluate(() => { window.menus = 0; }); const places = await frame.evaluate(([selector, isFree]) => [...document.querySelectorAll(selector)].filter(item => item.checkVisibility()).flatMap(item => {
      const box = item.getBoundingClientRect(), y = box.top + box.height / 2; if (!isFree) return [[box.left + box.width / 2, y]];
      for (let x = Math.ceil(box.left) + 2; x < box.right; x += 3) if (document.elementFromPoint(x, y) === item) return [[x, y]]; return []; }), [selector, isFree]);
    for (const [x, y] of places) { await page.mouse.click(x, y, { button: 'right' }); await page.keyboard.press('Escape'); } await page.waitForTimeout(60);
    return [places.length > 0, await page.evaluate(() => window.menus)];
  };
  await frame.click('#database-output-show-output');
  for (const [selector, isFree] of [['#database-output-tabs', true], ['#database-output-title'], ['#database-output-tabs button'], ['#database-output-controls', true], ['#database-output-controls button'], ['#database-output-side button'], ['#database-output-side', true]]) assert.deepEqual(await menus(selector, isFree), [true, 0], selector);
  assert.deepEqual(await menus('#database-output-log li:first-child'), [true, 1], 'the text of the log keeps its menu');
  // The bar at the foot of the log.
  const bar = inside => inside.evaluate(selector => { const log = document.querySelector(selector), style = getComputedStyle(log); return { isLong: log.scrollWidth > log.clientWidth, height: log.offsetHeight - log.clientHeight, color: style.scrollbarColor, arrows: getComputedStyle(log, '::-webkit-scrollbar-button').display }; }, '#database-output-log');
  assert.deepEqual(await bar(frame), { isLong: true, height: 8, color: 'auto', arrows: 'none' });
  await frame.evaluate(() => document.querySelector('#tabs [role="tab"]').click()); await frame.waitForSelector('#output-toolbar button');
  for (const [selector, isFree] of [['#output-toolbar', true], ['#output-toolbar button'], ['#tabs [role="tab"]']]) assert.deepEqual(await menus(selector, isFree), [true, 0], selector);
  assert.deepEqual(view.errors, []);
});
