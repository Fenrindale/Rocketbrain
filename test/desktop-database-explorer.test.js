'use strict';

// View Options of Database Explorer (desktop/workbench/rocketbrainDatabaseExplorer.ts) in a browser.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { buildSync } = require('esbuild');
const { browserRuntime } = require('./helpers/browser-runtime');
const { KINDS } = require('../src/db/explorer-view-options');

const workbenchDir = path.join(__dirname, '..', 'desktop', 'workbench'), runtime = browserRuntime();

test('View Options are one list, and Filter opens the kinds in its place', { skip: runtime.skip }, async t => {
  const script = buildSync({ stdin: { contents: "export * from './rocketbrainDatabaseExplorer';", resolveDir: workbenchDir, loader: 'ts' }, bundle: true, write: false, format: 'iife', globalName: 'made' }).outputFiles[0].text;
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 900, height: 700 } });
  await page.setContent(`<style>:root{--vscode-menu-background:#2b2d30;--vscode-menu-foreground:#ddd;--rb-border:#555}body{margin:0;background:#1e1f22;font:13px "Segoe UI"}${fs.readFileSync(path.join(workbenchDir, 'rocketbrainWorkbench.css'), 'utf8')}</style>
    <div class="monaco-workbench rb-workbench" style="position:relative;height:700px"><button id="eye" style="position:absolute;left:300px;top:40px;height:22px">eye</button></div>`);
  await page.addScriptTag({ content: script });
  const open = () => page.evaluate(kinds => {
    window.calls ??= []; window.hidden ??= ['view'];
    const row = (label, id, value) => ({ label, id, value }), button = document.querySelector('#eye');
    return made.showDatabaseViewOptions(button, { container: () => document.querySelector('.rb-workbench'), opened: close => { window.closeMenu = close; }, failed: error => calls.push(String(error)),
      options: async () => ({ kinds: kinds.map(([kind, label]) => ({ kind, label, shown: !hidden.includes(kind) })), groups: [
        { title: 'View in Groups', rows: [row('Schema Objects', 'groupSchemaObjects', true), null, row('Use Natural Order When Sorting', 'naturalOrder', true)] }, { title: 'Show Elements', rows: [row('Virtual Objects', null, true)] }] }),
      set: async (id, value) => { calls.push([id, value]); if (id === 'hiddenKinds') window.hidden = value; if (id === 'naturalOrder') throw Error('not kept'); } });
  }, KINDS);
  const calls = () => page.evaluate(() => calls.splice(0)), menu = page.getByRole('menu', { name: 'Database Explorer View Options' }), filter = page.getByRole('dialog', { name: 'Filter' });
  await open();
  assert.deepEqual(await menu.locator('> *').allTextContents(), ['Filter', '', 'View in Groups', 'Schema Objects', '', 'Use Natural Order When Sorting', '', 'Show Elements', 'Virtual Objects']);
  assert.equal(await menu.getByRole('menuitemcheckbox', { name: 'Virtual Objects' }).isDisabled(), true);
  const { x, y } = await menu.boundingBox();
  assert.deepEqual([x, y], [300, 62]);
  if (process.env.RB_DBX_SHOT) await page.screenshot({ path: process.env.RB_DBX_SHOT + '-menu.png' });
  await menu.getByRole('menuitemcheckbox', { name: 'Schema Objects' }).click();
  await open();
  await menu.getByRole('menuitemcheckbox', { name: 'Use Natural Order When Sorting' }).click();
  await page.waitForFunction(() => calls.length === 3);
  assert.deepEqual(await calls(), [['groupSchemaObjects', false], ['naturalOrder', false], 'Error: not kept']);
  await open();
  await menu.getByRole('menuitem', { name: 'Filter' }).click();
  if (process.env.RB_DBX_SHOT) await page.screenshot({ path: process.env.RB_DBX_SHOT + '-filter.png' });
  const box = await filter.boundingBox();
  assert.deepEqual([box.x, box.y, box.width, box.height], [300, 62, 254, 200]);
  assert.deepEqual(await filter.locator('label').allTextContents(), KINDS.map(([, label]) => label));
  assert.equal(await filter.getByRole('checkbox', { name: 'View', exact: true }).isChecked(), false);
  await page.keyboard.press('Space');
  assert.deepEqual(await calls(), [['hiddenKinds', ['check', 'view']]]);
  await page.keyboard.press('ArrowDown'); await page.keyboard.press('Space');
  assert.deepEqual(await calls(), [['hiddenKinds', ['check', 'collation', 'view']]]);
  for (const [name, hidden] of [['All', 0], ['None', KINDS.length], ['Invert', 0]]) { await filter.getByRole('button', { name }).click(); assert.equal((await calls())[0][1].length, hidden, name); }
  await page.keyboard.press('Escape');
  assert.equal(await filter.count(), 0);
  await open();
  await menu.getByRole('menuitem', { name: 'Filter' }).click();
  await page.mouse.click(20, 400);
  assert.equal(await filter.count(), 0);
});
