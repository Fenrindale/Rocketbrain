'use strict';

// The inside of the TODO tool window against IntelliJ IDEA's recordings, measured from the top left of the tool window's body
// (x 49 and y 674 in orig-idea/todo-toolwindow-0281.png, todo-current-file-0282.png, todo-item-preview-0282.png and
// todo-scope-based-0282.png; the body is 1303 by 277 px there). DataGrip's window is the same inside (orig-dg/todo-toolwindow-0282.png).

const assert = require('node:assert/strict');
const test = require('node:test');
const { browserRuntime } = require('./helpers/browser-runtime');
const { webviewHtml } = require('../src/db/todo-webview');
const { todoTreeRows } = require('../src/db/todo-tree');

const runtime = browserRuntime();
const near = (actual, expected) => Object.fromEntries(Object.entries(expected).map(([key, value]) =>
  [key, Math.abs(actual[key] - value) <= 1.5 ? 'ok' : `${actual[key]} for ${value}`]));
const ok = expected => Object.fromEntries(Object.keys(expected).map(key => [key, 'ok']));

test('TODO tool window places its tools, tree, Scope row and preview where IntelliJ IDEA does', { skip: runtime.skip }, async t => {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1303, height: 277 } });
  // The page's own script runs after a stand-in for the webview API, under the same nonce.
  const html = webviewHtml({ cspSource: "'self'" }), nonce = html.match(/'nonce-([^']+)'/)[1], open = `<script nonce="${nonce}">`;
  // Code OSS puts its default webview styles first in the head, with 20 px of side padding on the body (the installed 0.283.0 showed it).
  const defaults = '<style id="_defaultStyles">body { padding: 0 20px; }</style>';
  await page.setContent(html.replace('<head>', `<head>${defaults}`)
    .replace(open, `${open}window.sent=[];window.acquireVsCodeApi=()=>({postMessage:message=>window.sent.push(message)});</script>${open}`));
  await page.waitForFunction(() => window.sent.some(message => message.type === 'ready'));
  const files = [{ id: 'notes', name: 'Notes.java', root: { id: 'r', label: 'menu-observe' }, folders: [],
    items: [{ index: 0, line: 4, source: '    // TODO check the greeting text', column: 8, length: 25 },
      { index: 1, line: 8, source: '    // FIXME handle an empty name', column: 8, length: 23 }] }];
  const show = (tab, selected, extra = {}) => page.evaluate(message => window.postMessage(message, '*'),
    { type: 'results', tab, selected, rows: todoTreeRows(tab === 'current' ? files : [], { tab }).map(({ shown, ...row }) => row),
      canPrevious: false, canNext: false, scopes: [{ id: 'all', label: 'All Places' }], scopeId: 'all', filters: [], filter: '',
      singleClick: false, preview: true, modules: false, packages: true, flatten: false, ...extra });
  const measure = () => page.evaluate(() => {
    const out = {}, box = element => element.getBoundingClientRect();
    const textLeft = element => { const range = document.createRange(); range.selectNodeContents(element); return range.getBoundingClientRect().left; };
    for (const tool of document.querySelectorAll('.tool')) if (!tool.hidden) {
      out[`x ${tool.title}`] = box(tool).left; out[`y ${tool.title}`] = box(tool).top; out[`width ${tool.title}`] = box(tool).width;
    }
    const rows = [...document.querySelectorAll('.row')];
    rows.forEach((row, index) => {
      out[`row ${index} top`] = box(row).top; out[`row ${index} height`] = box(row).height;
      const label = row.querySelector('.label'); if (label) out[`row ${index} text`] = textLeft(label.querySelector('.line') || label.firstChild || label);
      const glyph = row.querySelector('.glyph'); if (glyph) out[`row ${index} icon`] = box(glyph).left;
      const twisty = row.querySelector('.twisty'); if (twisty) out[`row ${index} twisty`] = box(twisty).left + box(twisty).width / 2;
    });
    const selected = document.querySelector('.row[aria-selected="true"]');
    if (selected) { out['selected left'] = box(selected).left; out['selected right'] = box(selected).right; }
    const preview = document.getElementById('preview');
    out['preview left'] = box(preview).left;
    const empty = document.getElementById('empty');
    if (!empty.hidden) { out['empty middle'] = box(empty).top + box(empty).height / 2; out['empty center'] = (box(empty).left + box(empty).right) / 2; }
    const scope = document.getElementById('scope-row');
    if (!scope.hidden) {
      out['Scope:'] = textLeft(scope.querySelector('label')); out['Scope: middle'] = box(scope.querySelector('label')).top + box(scope.querySelector('label')).height / 2;
      out['combo left'] = box(scope.querySelector('select')).left; out['combo top'] = box(scope.querySelector('select')).top;
      out['combo height'] = box(scope.querySelector('select')).height; out['combo width'] = box(scope.querySelector('select')).width;
      out['dots left'] = box(scope.querySelector('button')).left; out['dots width'] = box(scope.querySelector('button')).width;
    }
    const code = document.querySelector('.code-line');
    if (code) { out['code top'] = box(code).top; out['gutter right'] = box(code.querySelector('.gutter')).left + 30; out['code left'] = box(code.children[1]).left; }
    return out;
  });
  // Project with no items: the first row counts nothing and is selected; Preview Source is on and its empty text sits a third down.
  await show('project', 'summary');
  const tools = { 'x Previous TODO': 7, 'y Previous TODO': 5, 'x Next TODO': 7, 'y Next TODO': 31, 'y Filter TODO Items': 57,
    'y Navigate with Single Click': 83, 'y Expand All': 109, 'y Collapse All': 135, 'y View Options': 161, 'y Preview Source': 187,
    'width Preview Source': 24 };
  const project = { ...tools, 'row 0 top': 4, 'row 0 height': 24, 'row 0 text': 74, 'selected left': 51, 'selected right': 658,
    'preview left': 670, 'empty middle': 96, 'empty center': 986 };
  assert.deepEqual(near(await measure(), project), ok(project));
  // Current File: no View Options, the file row with its arrow, icon and name, then the items at 17 px with their line numbers.
  await show('current', '');
  const current = { 'y Preview Source': 161, 'row 0 top': 4, 'row 0 height': 24, 'row 0 twisty': 59, 'row 0 icon': 72, 'row 0 text': 92,
    'row 1 top': 28, 'row 1 height': 17, 'row 1 text': 92, 'row 2 top': 45 };
  assert.deepEqual(near(await measure(), current), ok(current));
  // A selected item: the preview's line numbers end at 750 and the code starts at 762, with 22 px lines from the top.
  await show('current', 'item:0');
  await page.evaluate(() => window.postMessage({ type: 'preview', id: 'item:0', first: 1, line: 4, column: 8, length: 25,
    lines: ['package demo;', '', 'class Notes {', '    // TODO check the greeting text', '}'] }, '*'));
  const preview = { 'code top': 0, 'gutter right': 701, 'code left': 713 };
  assert.deepEqual(near(await measure(), preview), ok(preview));
  // Scope Based: the Scope: row above the tree, the combo 300 by 34 from 89 with the 34 px ... button right against it, and the tree's
  // first row at 42.
  await show('scope', 'summary');
  const scope = { 'Scope:': 47, 'Scope: middle': 18.5, 'combo left': 89, 'combo top': 2, 'combo height': 34, 'combo width': 300,
    'dots left': 389, 'dots width': 34, 'row 0 top': 42 };
  assert.deepEqual(near(await measure(), scope), ok(scope));
});

// Speed Search is one of the rows of the window's menus; a letter or Ctrl+F in the tree starts it too.
test('Speed Search in the TODO tree goes from match to match, and Group By has its keys on every tab', { skip: runtime.skip }, async t => {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true }); t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 900, height: 277 } }), errors = []; page.on('pageerror', error => errors.push(String(error)));
  const html = webviewHtml({ cspSource: "'self'" }), nonce = html.match(/'nonce-([^']+)'/)[1], open = `<script nonce="${nonce}">`;
  await page.setContent(html.replace(open, `${open}window.sent=[];window.acquireVsCodeApi=()=>({postMessage:message=>window.sent.push(message)});</script>${open}`));
  const items = (id, name, ...texts) => ({ id, name, root: { id: 'r', label: 'work' }, folders: [], items: texts.map((text, index) => ({ index: `${id}${index}`, line: index + 3, source: text, column: 0, length: text.length })) });
  const files = [items('a', 'Lamp.java', 'TODO name the lamp', 'TODO count the rows'), items('b', 'notes.sql', 'FIXME lamp without a room')], rows = todoTreeRows(files, { tab: 'project' }).map(({ shown, ...row }) => row);
  const show = (selected, tab = 'project') => page.evaluate(message => window.postMessage(message, '*'), { type: 'results', tab, selected, rows, canPrevious: false, canNext: false, scopes: [], scopeId: 'all', filters: [], filter: '', singleClick: false, preview: true, modules: false, packages: true, flatten: false });
  const chosen = async () => { await page.waitForTimeout(20); return page.locator('.row[aria-selected="true"]').textContent(); }, box = page.locator('#search'), text = () => page.locator('#search-text').textContent();
  // The extension answers a chosen row with the rows again; the test does so in its place.
  await page.exposeFunction('answer', id => show(id)); await page.evaluate(() => { const push = window.sent.push.bind(window.sent); window.sent.push = message => { if (message.type === 'select') window.answer(message.value); return push(message); }; });
  await show('summary'); await page.waitForTimeout(20); assert.equal(await box.isVisible(), false);
  await page.evaluate(() => window.postMessage({ type: 'speedSearch' }, '*')); await page.waitForTimeout(20); assert.equal(await box.isVisible(), true); assert.equal(await page.evaluate(() => document.activeElement.id), 'tree');
  await page.keyboard.type('lamp'); assert.equal(await text(), 'lamp'); assert.match(await chosen(), /^Lamp\.java/u); if (process.env.RB_PD_SHOTS) await page.screenshot({ path: require('node:path').join(process.env.RB_PD_SHOTS, 'todo-search.png') });
  await page.keyboard.press('ArrowDown'); assert.match(await chosen(), /name the lamp/u); await page.keyboard.press('ArrowDown'); assert.match(await chosen(), /lamp without a room/u); await page.keyboard.press('ArrowDown'); assert.match(await chosen(), /^Lamp\.java/u, 'round to the first');
  await page.keyboard.press('ArrowUp'); assert.match(await chosen(), /lamp without a room/u);
  await page.keyboard.type('x'); assert.equal(await box.evaluate(item => item.classList.contains('none')), true); await page.keyboard.press('Backspace'); assert.equal(await box.evaluate(item => item.classList.contains('none')), false);
  await page.keyboard.press('Escape'); assert.equal(await box.isVisible(), false);
  // Without the box the arrows walk through all rows, and a letter opens it.
  await page.keyboard.press('ArrowUp'); assert.match(await chosen(), /^notes\.sql/u); await page.keyboard.press('c'); assert.equal(await text(), 'c'); await page.keyboard.press('Enter'); assert.equal(await box.isVisible(), false);
  await page.keyboard.press('Control+f'); assert.equal(await box.isVisible(), true); await page.evaluate(() => document.activeElement.blur()); assert.equal(await box.isVisible(), false);
  await show('', 'current'); await page.evaluate(() => { window.sent.length = 0; }); await page.focus('#tree'); await page.keyboard.press('Control+Alt+p'); await page.keyboard.press('Control+Alt+m');
  assert.deepEqual(await page.evaluate(() => window.sent.filter(message => message.type === 'group').map(message => message.value)), [{ packages: false }, { modules: true }]); assert.deepEqual(errors, []);
});

test('rows that come again leave the TODO list where it is, and another choice is brought into view', { skip: runtime.skip }, async t => {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true }); t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 900, height: 277 } });
  const html = webviewHtml({ cspSource: "'self'" }), nonce = html.match(/'nonce-([^']+)'/)[1], open = `<script nonce="${nonce}">`;
  await page.setContent(html.replace(open, `${open}window.sent=[];window.acquireVsCodeApi=()=>({postMessage:message=>window.sent.push(message)});</script>${open}`));
  const rows = count => todoTreeRows([{ id: 'a', name: 'Lamp.java', root: { id: 'r', label: 'work' }, folders: [], items: Array.from({ length: count }, (_, index) => ({ index, line: index + 1, source: 'TODO row ' + index, column: 0, length: 4 })) }], { tab: 'project' }).map(({ shown, ...row }) => row);
  const show = (count, selected, tab = 'project') => page.evaluate(message => new Promise(done => { addEventListener('message', () => setTimeout(() => done(document.getElementById('tree').scrollTop)), { once: true }); postMessage(message, '*'); }),
    { type: 'results', tab, selected, rows: rows(count), canPrevious: false, canNext: false, scopes: [], scopeId: 'all', filters: [], filter: '', singleClick: false, preview: false, modules: false, packages: true, flatten: false });
  assert.equal(await show(200, 'item:0'), 0);
  await page.evaluate(() => { document.getElementById('tree').scrollTop = 2000; });
  assert.equal(await show(201, 'item:0'), 2000, 'a new item in some file does not take the reader away');
  assert.ok(await show(201, 'item:1') < 200, 'the row that Next TODO chose is brought into view');
  await page.evaluate(() => { document.getElementById('tree').scrollTop = 2000; });
  assert.ok(await show(201, 'item:1', 'current') < 200, 'another tab begins at its choice');
  // A list of thousands isn't drawn again for another choice, and the menu of a row is the window's own there.
  await show(5000, 'item:3'); await page.evaluate(() => { document.querySelector('#tree').children[9].dataset.seen = 'yes'; }); await show(5000, 'item:4');
  assert.deepEqual(await page.evaluate(() => [document.querySelectorAll('[data-seen]').length, [...document.querySelectorAll('[aria-selected="true"]')].map(line => line.dataset.id)]), [1, ['item:4']]);
  const menus = async isDesktop => { await page.evaluate(desktop => { sent.length = 0; state.desktop = desktop; }, isDesktop); await page.locator('[data-id="item:4"]').click({ button: 'right', position: { x: 30, y: 5 } }); return page.evaluate(() => [sent.filter(({ type }) => type === 'menu').map(({ value }) => value.x > 0 && value.y > 0), document.querySelector('#menu').hidden]); };
  assert.deepEqual(await menus(false), [[], false]); await page.keyboard.press('Escape'); assert.deepEqual(await menus(true), [[true], true]);
});

test('the letter that ends a shortcut of two strokes is not looked for in the TODO tree', { skip: runtime.skip }, async t => {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true }); t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 900, height: 320 } }), errors = []; page.on('pageerror', error => errors.push(String(error)));
  // The page stands in a frame, which hands every key that reaches its window on to the main window, as that of Code OSS does. The main window
  // waits for the second stroke of a shortcut, and the command of this one puts the focus into a dialog.
  const html = webviewHtml({ cspSource: "'self'" }), nonce = html.match(/'nonce-([^']+)'/)[1], open = `<script nonce="${nonce}">`;
  const inner = html.replace(open, `${open}window.sent=[];window.acquireVsCodeApi=()=>({postMessage:message=>window.sent.push(message)});window.addEventListener('keydown',e=>parent.postMessage({code:e.code,both:e.ctrlKey&&e.altKey,at:Date.now()},'*'));</script>${open}`);
  await page.setContent('<input id="dialog"><iframe style="border:0;width:880px;height:270px"></iframe>');
  await page.evaluate(inner => { Object.assign(window, { heard: [], ran: 0, shortcut: true, first: false }); addEventListener('message', ({ data }) => { heard.push(data.code); if (/^(?:Control|Alt)/u.test(data.code)) return; if (window.first && data.code === 'KeyF') { ran++; document.getElementById('dialog').focus(); } window.first = window.shortcut && data.both && data.code === 'KeyX'; }); document.querySelector('iframe').srcdoc = inner; }, inner);
  await page.waitForFunction(() => document.querySelector('iframe').contentWindow.sent?.some(message => message.type === 'ready')); const frame = page.frames()[1];
  const files = [{ id: 'a', name: 'Fable.java', root: { id: 'r', label: 'work' }, folders: [], items: [{ index: 'a0', line: 3, source: 'TODO fix the lamp', column: 0, length: 17 }] }], rows = todoTreeRows(files, { tab: 'project' }).map(({ shown, ...row }) => row);
  await frame.evaluate(rows => window.postMessage({ type: 'results', tab: 'project', selected: 'summary', rows, canPrevious: false, canNext: false, scopes: [], scopeId: 'all', filters: [], filter: '', singleClick: false, preview: false, modules: false, packages: true, flatten: false }, '*'), rows); await frame.waitForSelector('.row');
  // The keys come by message: what was sent before has arrived when a message sent now has.
  let turn = 0; const arrived = async () => { const code = `Now ${++turn}`; await frame.evaluate(code => parent.postMessage({ code }, '*'), code); await page.waitForFunction(code => heard.includes(code), code); };
  const start = async shortcut => { await arrived(); await page.evaluate(shortcut => { Object.assign(window, { shortcut, first: false, ran: 0 }); heard.length = 0; }, shortcut); await frame.evaluate(() => { document.activeElement.blur(); sent.length = 0; }); await frame.focus('#tree'); }, search = () => frame.evaluate(() => document.getElementById('search').hidden ? undefined : document.getElementById('search-text').textContent), taken = () => frame.evaluate(() => sent.filter(({ type }) => type === 'select').length), heard = async () => { await arrived(); return page.evaluate(() => heard.filter(code => code.startsWith('Key'))); };

  await start(true); await page.keyboard.press('Control+Alt+x'); await page.keyboard.press('f'); await page.waitForFunction(() => window.ran === 1);
  await page.waitForTimeout(400); assert.deepEqual([await search(), await taken(), await heard()], [undefined, 0, ['KeyX', 'KeyF']], 'the shortcut runs, and nothing is looked for'); assert.equal(await page.evaluate(() => document.activeElement.id), 'dialog');
  // Where the first stroke begins no shortcut the letter opens the search a moment later, or with the next key.
  await start(false); await page.keyboard.press('Control+Alt+x'); await page.keyboard.press('f'); await frame.waitForFunction(() => !document.getElementById('search').hidden); assert.deepEqual([await search(), await page.evaluate(() => ran)], ['f', 0]);
  await start(false); await page.keyboard.press('Control+Alt+x'); await page.keyboard.type('fi'); assert.equal(await search(), 'fi'); await page.keyboard.press('Escape'); assert.equal(await search(), undefined);
  // Any other letter is taken at once and stays in the page, also behind a key of the page and behind one that ends the wait.
  await start(true); await page.keyboard.press('f'); assert.deepEqual([await search(), await heard()], ['f', []]);
  await start(true); await page.keyboard.press('Control+Alt+m'); await page.keyboard.press('f'); assert.equal(await search(), 'f'); await start(true); await page.keyboard.press('Control+Alt+x'); await page.keyboard.press('ArrowDown'); await page.keyboard.press('f'); assert.equal(await search(), 'f');
  assert.deepEqual(errors, []);
});
