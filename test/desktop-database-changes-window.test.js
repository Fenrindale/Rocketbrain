'use strict';

// The Database Changes tool window of DataGrip mode (desktop/workbench/rocketbrainDatabaseChangesWindow.ts) in a browser: its
// toolbar, the Group By list and the empty list. The host of the workbench is a stand-in here.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const esbuild = require('esbuild');
const { browserRuntime } = require('./helpers/browser-runtime');

const workbench = path.join(__dirname, '..', 'desktop', 'workbench'), runtime = browserRuntime(), options = { skip: runtime.skip };
const bundle = async more => (await esbuild.build({ stdin: { contents: "export * from './rocketbrainDatabaseChangesWindow';", resolveDir: workbench, loader: 'ts' },
  bundle: true, write: false, ...more })).outputFiles[0].text;
let made;
const pure = async () => made ??= await (async () => { const module = { exports: {} }; new Function('module', 'exports', await bundle({ format: 'cjs', platform: 'node' }))(module, module.exports); return module.exports; })();

test('Group By holds Directory, marked, with its key', async () => {
  const { databaseChangesGroupRows } = await pure(), turned = [];
  const rows = databaseChangesGroupRows(true, () => turned.push('directory'));
  assert.deepEqual(rows.map(row => row.caption ? `[${row.caption}]` : `${row.title} ${row.key}${row.checked ? ' ✓' : ''}`), ['[Group By]', 'Directory Ctrl+Alt+P ✓']);
  assert.equal(rows[1].stay, true);
  rows[1].run();
  assert.deepEqual(turned, ['directory']);
  assert.equal(databaseChangesGroupRows(false, () => undefined)[1].checked, false);
});

async function open(t, saved) {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true }); t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 900, height: 400 } });
  await page.setContent(`<!doctype html><style>${fs.readFileSync(path.join(workbench, 'rocketbrainWorkbench.css'), 'utf8')}</style>
    <div class="monaco-workbench rb-workbench"><div class="pane"><div class="pane-body" style="position:relative;height:360px"></div></div></div>`);
  await page.addScriptTag({ content: await bundle({ format: 'iife', globalName: 'made' }) });
  await page.evaluate(saved => {
    const store = new Map(saved == null ? [] : [['rocketbrain.workbench.databaseChanges.groupByDirectory', saved]]);
    window.menus = []; window.store = store;
    const host = { root: document.querySelector('.monaco-workbench'), read: key => store.get(key) ?? null, write: (key, value) => store.set(key, value),
      menu: (point, label, entries) => menus.push({ label, entries, rows: entries.map(row => row.caption ? `[${row.caption}]` : `${row.title}${row.checked ? ' ✓' : ''}`) }) };
    window.changes = made.createDatabaseChangesWindow(host);
    changes.update(true, () => document.querySelector('.pane-body'));
  }, saved);
  return page;
}

test('the empty window has the four buttons of DataGrip and says there are no differences', options, async t => {
  const page = await open(t);
  assert.deepEqual(await page.locator('.rb-dbc-bar button').evaluateAll(buttons => buttons.map(button => [button.getAttribute('aria-label'), button.disabled])),
    [['Show Diff (Ctrl+D)', true], ['Group By', false], ['Expand All (Ctrl+NumPad +)', true], ['Collapse All (Ctrl+NumPad -)', true]]);
  assert.equal(await page.locator('.rb-dbc-separator').count(), 2);
  assert.equal(await page.getByRole('tree', { name: 'Changes' }).innerText(), 'No differences');
  // The toolbar stands at the left, the list fills the rest.
  const bar = await page.locator('.rb-dbc-bar').boundingBox(), tree = await page.locator('.rb-dbc-tree').boundingBox();
  assert.ok(bar.width < 40 && tree.x >= bar.x + bar.width && tree.height > 300);
  await page.evaluate(() => changes.focus());
  assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), 'Changes');
});

test('Group By turns Directory and remembers it', options, async t => {
  const page = await open(t, 'false');
  await page.getByRole('button', { name: 'Group By' }).click();
  assert.deepEqual(await page.evaluate(() => [menus[0].label, menus[0].rows]), ['Group By', ['[Group By]', 'Directory']]);
  await page.evaluate(() => menus[0].entries[1].run());
  assert.equal(await page.evaluate(() => store.get('rocketbrain.workbench.databaseChanges.groupByDirectory')), 'true');
  await page.getByRole('button', { name: 'Group By' }).click();
  assert.deepEqual(await page.evaluate(() => menus[1].rows), ['[Group By]', 'Directory ✓']);
});
