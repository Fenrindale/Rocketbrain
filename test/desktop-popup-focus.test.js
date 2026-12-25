'use strict';

// Where the keys go after a menu, a list or a dialog of the workbench has gone (keepFocusAfterPopups in
// desktop/workbench/rocketbrainToolWindowLayouts.ts), in a browser: only there a press moves the focus by itself.

const assert = require('node:assert/strict');
const test = require('node:test');
const { browserRuntime } = require('./helpers/browser-runtime');
const { workbenchBundle } = require('./helpers/code-oss-bundle');

const runtime = browserRuntime(), skip = runtime.skip || false;
/** A window with an editor, a tree, a field and a bar that cannot have the focus. */
async function open(t, isKept = true) {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true }); t.after(() => browser.close());
  const page = await browser.newPage(), errors = []; page.on('pageerror', error => errors.push(error.message));
  await page.setContent(`<!doctype html><style>body { margin: 0; } main { position: relative; width: 800px; height: 600px; } main > .part { position: absolute; width: 200px; height: 60px; box-sizing: border-box; } [hidden] { display: none; }
    .rb-tool-window-context-menu, .rb-switcher, .rb-dialog { position: fixed; width: 200px; background: white; } .rb-tool-window-context-submenu { position: absolute; left: 200px; } button { display: block; }</style>
    <main><textarea id="editor" class="part" style="top:0;left:0"></textarea><div id="tree" class="part" tabindex="0" style="top:0;left:300px">Row</div><input id="field" class="part" style="top:0;left:560px"><div id="bar" class="part" style="top:500px;left:0">Bar</div>
      <iframe id="grid" class="part" style="top:500px;left:300px" srcdoc="<p>Result</p>"></iframe></main>`);
  await page.addScriptTag({ content: await workbenchBundle("export { keepFocusAfterPopups, showRecordedMenu, showSwitcher } from './rocketbrainToolWindowLayouts';") });
  await page.evaluate(isKept => {
    const main = document.querySelector('main'); if (isKept) window.keeper = made.keepFocusAfterPopups(main); window.ran = [];
    window.menu = id => { document.getElementById(id).focus(); made.showRecordedMenu(main, { x: 250, y: 200 }, 'Row', [{ title: 'Open', run: () => window.ran.push('open') }, { title: 'Ask', run: () => document.getElementById('field').focus() }, { title: 'Mark', rows: [{ title: 'Red', run() {} }] }]); };
    window.dialog = () => { const box = document.createElement('div'); box.className = 'rb-dialog'; box.style.cssText = 'top:300px;left:300px'; box.innerHTML = '<input id="name"><button>Close</button>'; main.append(box); box.querySelector('button').onclick = () => box.remove(); box.querySelector('input').focus(); };
  }, isKept);
  const focus = () => page.evaluate(() => new Promise(done => setTimeout(() => done(document.activeElement.id || document.activeElement.textContent.trim() && document.activeElement.tagName !== 'BODY' && document.activeElement.textContent.trim() || document.activeElement.tagName), 30)));
  return { page, errors, focus, menus: () => page.locator('.rb-tool-window-context-menu').count() };
}

test('a press beside a menu of ours leaves the keys to what had them, wherever it lands', { skip }, async t => {
  const { page, errors, focus, menus } = await open(t);
  for (const id of ['editor', 'tree', 'field']) {
    await page.evaluate(id => window.menu(id), id); assert.equal(await focus(), 'Open'); await page.mouse.click(50, 520); assert.deepEqual([await focus(), await menus()], [id, 0], `${id}, press on the bar`);
    await page.evaluate(id => window.menu(id), id); await page.mouse.click(350, 20); assert.deepEqual([await focus(), await menus()], ['tree', 0], `${id}, press on the tree`);
  }
  await page.evaluate(() => window.menu('editor')); await page.mouse.click(50, 520); await focus(); await page.keyboard.type('select'); assert.equal(await page.locator('#editor').inputValue(), 'select');
  // The same in a submenu, and what a row gives the focus to keeps it.
  await page.evaluate(() => window.menu('tree')); await page.getByText('Mark').click(); assert.equal(await focus(), 'Red'); await page.mouse.click(50, 520); assert.equal(await focus(), 'tree');
  await page.evaluate(() => window.menu('editor')); await page.getByText('Ask').click(); assert.equal(await focus(), 'field'); await page.evaluate(() => window.menu('editor')); await page.getByText('Open').click(); assert.deepEqual([await focus(), await page.evaluate(() => window.ran)], ['editor', ['open']]);
  // Without a menu a press on the bar is what it was.
  await page.locator('#editor').focus(); await page.mouse.click(50, 520); assert.equal(await focus(), 'BODY'); assert.deepEqual(errors, []);
});

test('a press in a frame closes the menu and gives the keys to the frame', { skip }, async t => {
  const { page, focus, menus } = await open(t);
  await page.evaluate(() => window.menu('editor')); await page.mouse.click(350, 540); assert.deepEqual([await focus(), await menus()], ['grid', 0]);
});

test('a list over a frame gives the keys back to the frame, not to what had them before it', { skip }, async t => {
  const { page, focus } = await open(t), typed = () => page.locator('#editor').inputValue();
  // The page is told nothing of the press in the frame but that it has lost the focus.
  for (const isQuick of [false, true]) for (const end of [() => page.keyboard.press('Escape'), () => page.mouse.click(50, 520)]) {
    await page.locator('#editor').click(); await page.mouse.click(350, 540); assert.equal(await focus(), 'grid');
    await page.evaluate(isQuick => { made.showSwitcher(document.querySelector('main'), [], [{ label: 'Main.java', icon: 'file', open() {} }], 0, isQuick); }, isQuick); assert.match(await focus(), /Main\.java/u);
    await end(); assert.equal(await focus(), 'grid'); await page.keyboard.type('5'); assert.equal(await typed(), '');
  }
});

test('Escape in the Switcher gives the keys back, and a menu over a dialog gives them to the dialog', { skip }, async t => {
  const { page, focus } = await open(t), switcher = () => page.evaluate(() => { document.getElementById('editor').focus(); made.showSwitcher(document.querySelector('main'), [{ label: 'Project', icon: 'folder', key: '1', open() {} }], [{ label: 'Main.java', icon: 'file', open() {} }], 0, false); });
  await switcher(); assert.match(await focus(), /Main\.java/u); await page.keyboard.press('Escape'); assert.equal(await focus(), 'editor');
  await switcher(); await page.mouse.click(50, 520); assert.equal(await focus(), 'editor');
  // A press on its title leaves the keys in the list.
  await switcher(); await page.locator('.rb-switcher-title').click({ delay: 60 }); assert.match(await focus(), /Main\.java/u); await page.keyboard.press('Escape'); assert.equal(await focus(), 'editor');
  // The same with a row that cannot have the focus.
  await page.evaluate(() => { window.dialog(); const box = document.querySelector('.rb-dialog'), row = document.createElement('div'); row.textContent = 'Blue'; row.onclick = () => box.remove(); box.append(row); });
  await page.getByText('Blue').click({ delay: 60 }); assert.equal(await focus(), 'editor');
  await page.evaluate(() => window.dialog()); assert.equal(await focus(), 'name'); await page.evaluate(() => window.menu('name')); await page.mouse.click(50, 520); assert.equal(await focus(), 'name');
  // A dialog that lost its field stays the place of the keys: the editor behind it gets none of them.
  await page.evaluate(() => { window.menu('name'); document.getElementById('name').remove(); }); await page.mouse.click(50, 520); assert.equal(await focus(), 'BODY');
  await page.getByText('Close').click(); assert.equal(await focus(), 'editor');
});

test('without the change the press and Escape leave the keys to nothing', { skip }, async t => {
  const { page, focus } = await open(t, false);
  await page.evaluate(() => window.menu('editor')); await page.mouse.click(50, 520); assert.equal(await focus(), 'BODY');
});
