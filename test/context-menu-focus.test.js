'use strict';

// The focus after a context menu of Code OSS has closed (desktop/context-menu-focus.cjs). With a checkout of the pinned Code OSS in
// ROCKETBRAIN_CODEOSS_SOURCE the patched handler runs with the real menu and the real view of context menus in a browser.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { browserRuntime } = require('./helpers/browser-runtime');
const { codeOssBundle, missingCheckout, workbenchBundle } = require('./helpers/code-oss-bundle');
const { sourcePath, originalLine, patchedLine, patchText, patchSource } = require('../desktop/context-menu-focus.cjs');

const runtime = browserRuntime(), skip = missingCheckout ?? (runtime.skip || false);
/** The handler, patched or as it is, with the menu and the view of context menus of Code OSS in one script. */
const bundle = isPatched => codeOssBundle(`export { ContextMenuHandler } from './platform/contextview/browser/contextMenuHandler.js'; export { ContextView } from './base/browser/ui/contextview/contextview.js'; export { Action, Separator } from './base/common/actions.js';`,
  { own: /^platform\/contextview\/browser\/contextMenuHandler\.ts$/u, patches: isPatched ? { [sourcePath]: patchSource } : {} });
/** A window with an editor, a tree, a field and an empty place, and a menu that can be opened over each. */
async function open(t, isPatched = true) {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true }); t.after(() => browser.close());
  const page = await browser.newPage(), errors = []; page.on('pageerror', error => errors.push(error.message));
  await page.setContent(`<!doctype html><style>body { margin: 0; } main { position: relative; width: 800px; height: 600px; } main > * { position: absolute; width: 200px; height: 100px; box-sizing: border-box; } .context-view { width: auto; height: auto; }</style>
    <main><textarea id="editor" style="top:0;left:0"></textarea><div id="tree" tabindex="0" style="top:0;left:300px"><p>Row</p></div><input id="field" style="top:0;left:600px"><div id="empty" style="top:400px;left:0">Empty</div></main>`);
  await page.addScriptTag({ content: await bundle(isPatched) });
  await page.evaluate(() => {
    const main = document.querySelector('main'), view = new code.ContextView(main, 1); window.ran = []; window.hidden = [];
    const service = { showContextView: (delegate, container, isShadow) => { view.setContainer(container ?? main, isShadow ? 3 : 1); view.show(delegate); }, hideContextView: data => view.hide(data) };
    const handler = new code.ContextMenuHandler(service, { publicLog2() {} }, { error: error => { throw error; } }, { lookupKeybinding: () => undefined });
    // `runs`: what the first row does.
    window.show = (id, { isShadow = false, runs = () => {} } = {}) => {
      document.getElementById(id).focus();
      handler.showContextMenu({ getAnchor: () => ({ x: 250, y: 200 }), domForShadowRoot: isShadow ? document.getElementById('empty') : undefined, onHide: isCancelled => window.hidden.push(isCancelled),
        getActions: () => [new code.Action('copy', 'Copy', '', true, async () => { window.ran.push('copy'); runs(); }), new code.Separator(), new code.Action('off', 'Off', '', false), new code.Action('paste', 'Paste', '', true, async () => { window.ran.push('paste'); })] });
    };
  });
  const focus = () => page.evaluate(() => new Promise(done => setTimeout(() => done(document.activeElement.id || document.activeElement.tagName), 60)));
  return { page, errors, focus, isOpen: () => page.evaluate(() => !!document.querySelector('.monaco-menu') || [...document.querySelectorAll('*')].some(node => node.shadowRoot?.querySelector('.monaco-menu'))) };
}

test('the handler is changed where the pinned text has the place once', () => {
  assert.equal(patchText(`before\n${originalLine}\nafter`), `before\n${patchedLine}\nafter`);
  assert.throws(() => patchText('x'), /missing or repeated/u); assert.throws(() => patchText(originalLine + originalLine), /missing or repeated/u); assert.throws(() => patchSource(originalLine), /Unexpected original/u);
  const read = name => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');
  assert.ok(read('scripts/source-patch-manifest.cjs').includes(`'${sourcePath}'`));
  assert.match(read('desktop/patch-workbench.cjs'), /verify\(contextMenuFocusPath, digest\(contextMenuFocus\), contextMenuFocusSha256\);/u);
  assert.match(read('desktop/patch-workbench.cjs'), /fs\.writeFileSync\(contextMenuFocusFile, patchContextMenuFocusSource\(contextMenuFocus\)\);/u);
});

test('a press beside a menu gives the focus back to the editor, the tree or the field it was opened on', { skip }, async t => {
  const { page, errors, focus, isOpen } = await open(t), places = { text: [50, 50], tree: [350, 60], field: [700, 50], empty: [50, 450] };
  for (const id of ['editor', 'tree', 'field']) for (const isShadow of [false, true]) for (const [name, [x, y]] of Object.entries(places)) {
    await page.evaluate(([id, isShadow]) => window.show(id, { isShadow }), [id, isShadow]); assert.equal(await isOpen(), true);
    await page.mouse.click(x, y); assert.deepEqual([await focus(), await isOpen()], [id, false], `${id}, press on ${name}${isShadow ? ', in a shadow root' : ''}`);
  }
  // The letters typed next arrive.
  await page.evaluate(() => window.show('editor')); await page.mouse.click(50, 450); await focus(); await page.keyboard.type('select'); assert.equal(await page.locator('#editor').inputValue(), 'select');
  assert.equal(await page.evaluate(() => window.hidden.every(Boolean)), true); assert.deepEqual(errors, []);
});

test('Escape and a chosen row give the focus back as before, and what a row or the program gives the focus to keeps it', { skip }, async t => {
  const { page, errors, focus, isOpen } = await open(t);
  await page.evaluate(() => window.show('tree')); await page.keyboard.press('ArrowDown'); await page.keyboard.press('Escape'); assert.deepEqual([await focus(), await isOpen()], ['tree', false]);
  // A menu does not take the release of the press that opened it for a choice, so a row is pressed a little later.
  await page.evaluate(() => window.show('editor')); await page.waitForTimeout(200); await page.getByText('Paste').click(); assert.deepEqual([await focus(), await page.evaluate(() => window.ran)], ['editor', ['paste']]);
  await page.evaluate(() => window.show('editor', { runs: () => document.getElementById('field').focus() })); await page.waitForTimeout(200); await page.getByText('Copy').click(); assert.equal(await focus(), 'field');
  await page.evaluate(() => { window.show('editor'); document.getElementById('tree').focus(); }); assert.deepEqual([await focus(), await isOpen()], ['tree', false]);
  assert.deepEqual(errors, []);
});

test('without the change the press leaves the focus on nothing', { skip }, async t => {
  const { page, focus, isOpen } = await open(t, false);
  await page.evaluate(() => window.show('editor')); await page.mouse.click(50, 50); assert.deepEqual([await focus(), await isOpen()], ['BODY', false]);
});

test('the menu of a field in a popup of ours, such as Search Everywhere, leaves the popup open, and Paste goes into the field', { skip }, async t => {
  const { page, errors, focus, isOpen } = await open(t);
  await page.addScriptTag({ content: await workbenchBundle("export { showSearchEverywhere } from './rocketbrainSearchEverywhere'; export { keepFocusAfterPopups } from './rocketbrainToolWindowLayouts';") });
  await page.addStyleTag({ content: 'main > .rb-se { top: 150px; left: 100px; width: 500px; height: 300px; z-index: 5; } main > .context-view { z-index: 10; }' });
  await page.evaluate(() => {
    const root = document.querySelector('main'), none = async () => ({ items: [] });
    window.guard = made.keepFocusAfterPopups(root); document.getElementById('editor').focus();
    made.showSearchEverywhere({ root, mode: () => 'java', run: none, ready: none, hold() {}, release() {}, enabled: () => false, pages: () => [], setting: { has: () => false, get() {}, async set() {} }, menu: { items: () => [], holds: () => true, runs: () => false } }, { tab: 'files' });
    const field = document.querySelector('.rb-se-input'); field.id = 'query';
    // As Code OSS does it for each field of the window: the menu stands at the pointer.
    root.addEventListener('contextmenu', event => { event.preventDefault(); window.show('query', { runs() { field.value += 'pasted'; field.dispatchEvent(new Event('input', { bubbles: true })); } }); });
  });
  const query = page.locator('#query'), rightClick = async () => { await query.click({ button: 'right' }); assert.equal(await isOpen(), true); await page.waitForTimeout(200); };
  await query.fill('App'); await rightClick(); await page.getByText('Copy').click(); assert.deepEqual([await focus(), await isOpen(), await query.inputValue()], ['query', false, 'Apppasted']);
  // A press beside the menu closes the menu, the next one the popup.
  await rightClick(); await page.mouse.click(700, 550); assert.deepEqual([await focus(), await isOpen(), await query.count()], ['query', false, 1]);
  await page.mouse.click(700, 550); assert.equal(await query.count(), 0); assert.equal(await focus(), 'editor'); assert.deepEqual(errors, []);
  await page.evaluate(() => window.guard.dispose());
});
