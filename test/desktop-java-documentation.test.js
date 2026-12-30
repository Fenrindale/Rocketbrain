'use strict';

// Quick Documentation of a Java name below the caret (docs/desktop-04540-java-documentation-page.md):
// desktop/workbench/rocketbrainJavaDocumentation.ts on a page with a stand-in for the editor.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const esbuild = require('esbuild');
const { browserRuntime } = require('./helpers/browser-runtime');

const workbench = path.join(__dirname, '..', 'desktop', 'workbench'), runtime = browserRuntime(), options = { skip: runtime.skip };
let bundle;

const link = (to, text, k) => ({ t: 'a', c: [text], to, ...k ? { k } : {} });
const pages = {
  1: { kind: 'method', name: 'put', label: 'put(String)', owner: { icon: 'class', text: 'shop.Shelf', to: 0 }, definition: [{ t: 'span', c: ['public'], k: 'keyword' }, ' void ', { t: 'span', c: ['put'], k: 'method' }, '()'],
    content: ['Puts a ', { t: 'code', c: [link(1, 'Box')] }, ' down, see ', { t: 'a', c: ['the shop'], href: 'https://example.invalid/shop' }, '.', { t: 'block', c: ['shelf.put();\nshelf.put();'] }, { t: 'script', c: ['alert(1)'] }],
    sections: [{ label: 'Params:', items: [[{ t: 'code', c: ['name'] }, ' – the name']] }], place: { icon: 'module', text: 'shop' } },
  2: { kind: 'class', name: 'Box', label: 'Box', definition: ['class Box'], content: [], sections: [], place: { icon: 'library', text: '< 21 >' } },
  3: { kind: 'type', name: 'T', label: 'T', definition: ['<T>'], content: ['what it holds'], sections: [], isPlain: true },
};

async function open(t, launch = {}) {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true, ...launch }); t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1300, height: 800 } }), errors = []; page.on('pageerror', error => errors.push(error.message));
  await page.setContent(`<!doctype html><style>${fs.readFileSync(path.join(workbench, 'rocketbrainWorkbench.css'), 'utf8')}:root{--vscode-editorHoverWidget-background:#2b2d30;--vscode-textLink-foreground:#548af7}body{margin:0}
    .monaco-workbench{position:relative;width:100vw;height:100vh;background:#191a1c;color:#dfe1e5;font:13px "Segoe UI",sans-serif}</style><div class="monaco-workbench rb-workbench vs-dark">
    <textarea id="editor" style="position:absolute;left:100px;top:100px;width:800px;height:500px"></textarea></div>`);
  bundle ??= (await esbuild.build({ stdin: { contents: "export * from './rocketbrainJavaDocumentation'", resolveDir: workbench, loader: 'ts' }, bundle: true, write: false, logLevel: 'silent', format: 'iife', globalName: 'doc', platform: 'browser' })).outputFiles[0].text;
  await page.addScriptTag({ content: bundle });
  await page.evaluate(pages => {
    const root = document.querySelector('.monaco-workbench'), editor = document.querySelector('#editor');
    Object.assign(window, { calls: [], pages, next: { id: 2, page: pages[2] } });
    const control = { getModel: () => ({ uri: { toString: () => 'file:///Shelf.java' } }), getDomNode: () => editor, getScrolledVisiblePosition: ({ lineNumber, column }) => ({ left: column * 8, top: lineNumber * 20, height: 20 }) };
    window.host = doc.connectJavaDocumentation({ root, editor: () => control, say: error => calls.push(['say', String(error)]), menu: (point, label, entries) => { window.menu = entries; },
      run: async (id, ...args) => { calls.push([id, ...args]); return id === 'rocketbrain.java.documentationLink' ? window.next : undefined; }, options: () => ({ popupFirst: true, mouseMove: false, run: name => calls.push(['option', name]) }) });
    window.show = (id, more) => { editor.focus(); return host.show({ id, page: pages[id], uri: 'file:///Shelf.java', line: 4, character: 9, ...more }); };
  }, pages);
  return { page, errors, popup: page.locator('.rb-java-doc'), taken: () => page.evaluate(() => calls.splice(0)), focus: () => page.evaluate(() => document.activeElement.id || document.activeElement.className) };
}

test('the popup stands below the caret with the owner, the declaration, the text, the table and the module', options, async t => {
  const { page, errors, popup, focus } = await open(t);
  assert.equal(await page.evaluate(() => show(1)), true);
  const box = await popup.boundingBox();
  assert.deepEqual([box.x, box.y], [100 + 80, 100 + 120], 'the left edge at the caret, below its line'); assert.ok(box.width >= 314 && box.width <= 528, String(box.width));
  assert.match(await focus(), /rb-java-doc/u, 'the popup has the focus'); assert.equal(await popup.getAttribute('aria-label'), 'Documentation: put(String)');
  assert.deepEqual(await popup.locator('.rb-source-doc-body > *').evaluateAll(items => items.map(item => item.className)),
    ['rb-java-doc-owner', 'rb-java-doc-definition', 'rb-java-doc-rule', 'rb-java-doc-content', 'rb-java-doc-sections', 'rb-java-doc-place']);
  assert.equal(await popup.locator('.rb-java-doc-definition').textContent(), 'public void put()'); assert.equal(await popup.locator('.rb-java-doc-place').textContent(), 'shop');
  assert.equal(await popup.locator('script').count(), 0, 'an unknown element is only its text'); assert.equal(await popup.locator('.rb-java-doc-block').textContent(), 'shelf.put();\nshelf.put();');
  if (process.env.RB_PD_SHOTS) await popup.screenshot({ path: path.join(process.env.RB_PD_SHOTS, 'java-documentation.png') });
  await page.keyboard.press('Escape'); assert.equal(await popup.count(), 0); assert.equal(await focus(), 'editor');
  // Type parameters have no line below their declaration.
  await page.evaluate(() => show(3)); assert.equal(await popup.locator('.rb-java-doc-rule').count(), 0); await page.mouse.click(1200, 700); assert.equal(await popup.count(), 0);
  // An answer for another file or without a page shows nothing.
  assert.equal(await page.evaluate(() => show(1, { uri: 'file:///Other.java' })), false); assert.equal(await page.evaluate(() => host.show(undefined)), false); assert.equal(await popup.count(), 0); assert.deepEqual(errors, []);
});

test('the page of a link in a drawn comment stands below the link', options, async t => {
  const { page, errors, popup, taken, focus } = await open(t); await page.evaluate(() => { editor.focus(); return host.showAt({ id: 1, page: pages[1] }, { left: 300, top: 200, bottom: 220 }); });
  const box = await popup.boundingBox(); assert.deepEqual([box.x, box.y >= 220 && box.y < 232], [300, true]); assert.match(await focus(), /rb-java-doc/u);
  // Its links lead on, as in the popup of the caret, and one page at a time is there.
  await page.keyboard.press('Escape'); assert.equal(await popup.count(), 0); assert.equal(await focus(), 'editor'); await page.evaluate(() => { host.showAt({ id: 1, page: pages[1] }, { left: 300, top: 200, bottom: 220 }); return host.showAt({ id: 2, page: pages[2] }, { left: 100, top: 300, bottom: 320 }); });
  assert.deepEqual([await popup.count(), await popup.getAttribute('aria-label')], [1, 'Documentation: Box']); assert.equal(await page.evaluate(() => host.showAt(undefined, { left: 0, top: 0, bottom: 0 })), false); await taken(); assert.deepEqual(errors, []);
});

test('a long page scrolls with a thin bar that ends above the More button', options, async t => {
  const { page, errors, popup } = await open(t, { ignoreDefaultArgs: ['--hide-scrollbars'] });
  await page.evaluate(() => { pages[4] = { ...pages[2], content: Array.from({ length: 40 }, (_, at) => ({ t: 'p', c: ['line ' + at] })) }; pages[4].content[3] = { t: 'pre', c: ['long '.repeat(60)] }; return show(4); });
  const seen = await page.evaluate(() => { const box = document.querySelector('.rb-java-doc'), body = box.querySelector('.rb-source-doc-body'), more = box.querySelector('.rb-source-doc-more'), at = more.getBoundingClientRect(), look = getComputedStyle(body, '::-webkit-scrollbar');
    return { height: box.offsetHeight, bar: body.offsetWidth - body.clientWidth, width: look.width, end: getComputedStyle(body, '::-webkit-scrollbar-track').marginBottom, arrows: getComputedStyle(body, '::-webkit-scrollbar-button').display, hit: document.elementFromPoint(at.left + at.width / 2, at.top + at.height / 2) === more }; });
  assert.deepEqual(seen, { height: 500, bar: 8, width: '8px', end: '26px', arrows: 'none', hit: true });
  if (process.env.RB_PD_SHOTS) await popup.screenshot({ path: path.join(process.env.RB_PD_SHOTS, 'java-documentation-long.png') }); assert.deepEqual(errors, []);
});

// The popup of a long page lay over the name it belonged to, and the wheel over the name scrolled the page (installed 0.494.0).
test('a page with too little room below and above takes the larger side, scrolls there and leaves the name free', options, async t => {
  const { page, errors, popup } = await open(t);
  await page.evaluate(() => { pages[4] = { ...pages[2], content: Array.from({ length: 40 }, (_, at) => ({ t: 'p', c: ['line ' + at] })) }; });
  // The window is 800 pixels high and a line 20: the name stands at 380 to 400, then at 420 to 440, and at 640 to 660.
  for (const [line, top, bottom] of [[13, 400, 792], [15, 8, 420], [26, 140, 640]]) {
    await page.evaluate(line => show(4, { line }), line); const box = await popup.boundingBox(); assert.deepEqual([box.y, box.y + box.height], [top, bottom], String(line));
    assert.equal(await popup.locator('.rb-source-doc-body').evaluate(body => { body.scrollTop = 1e6; return body.scrollTop > 0 && body.getBoundingClientRect().bottom <= document.querySelector('.rb-java-doc').getBoundingClientRect().bottom; }), true, 'the end of the page can be reached');
    await page.keyboard.press('Escape');
  }
  // A short page keeps its own height, also after a tall one.
  await page.evaluate(() => show(2, { line: 13 })); const short = await popup.boundingBox(); assert.equal(short.y, 400); assert.ok(short.height < 200, String(short.height)); assert.deepEqual(errors, []);
});

test('a link shows its page in the same popup, Left and Right go back and forward, and Ctrl+Q opens the tool window', options, async t => {
  const { page, errors, popup, taken, focus } = await open(t), title = () => popup.getAttribute('aria-label');
  await page.evaluate(() => show(1));
  await popup.getByRole('link', { name: 'Box' }).click(); await page.waitForFunction(() => document.querySelector('.rb-java-doc-definition').textContent === 'class Box');
  assert.deepEqual(await taken(), [['rocketbrain.java.documentationLink', 1, 1]]); assert.match(await focus(), /rb-java-doc/u); assert.equal(await popup.locator('.rb-java-doc-place').textContent(), '< 21 >');
  const more = async () => { await popup.getByRole('button', { name: 'More' }).click(); return page.evaluate(() => menu.filter(row => row !== '-').map(row => [row.title, row.checked ?? !!row.run])); };
  assert.deepEqual((await more()).slice(1), [['Show Documentation Popup First', true], ['Show on Mouse Move', false], ['Adjust Font Size…', true], ['Back', true], ['Forward', false]]);
  await page.evaluate(() => { menu.find(row => row.title === 'Back').run(); }); assert.equal(await title(), 'Documentation: put(String)');
  await page.keyboard.press('ArrowRight'); assert.equal(await title(), 'Documentation: Box'); await page.keyboard.press('ArrowRight'); assert.equal(await title(), 'Documentation: Box');
  await page.keyboard.press('Control+Alt+ArrowLeft'); assert.equal(await title(), 'Documentation: put(String)'); await page.keyboard.press('Control+Alt+ArrowRight'); assert.equal(await title(), 'Documentation: Box');
  await page.keyboard.press('ArrowLeft');
  // An outside address goes to the browser; a link whose name is gone keeps the page.
  await taken(); await popup.getByRole('link', { name: 'the shop' }).click(); assert.deepEqual(await taken(), [['vscode.open', 'https://example.invalid/shop']]);
  await page.evaluate(() => { next = undefined; }); await popup.getByRole('link', { name: 'shop.Shelf' }).click(); await page.waitForTimeout(50); assert.equal(await title(), 'Documentation: put(String)');
  await taken(); await page.evaluate(() => document.querySelector('.rb-java-doc').focus()); await page.keyboard.press('Control+q');
  assert.equal(await popup.count(), 0); assert.equal(await focus(), 'editor'); assert.deepEqual(await taken(), [['rocketbrain.java.documentationOpenPage', 1]]); assert.deepEqual(errors, []);
});
