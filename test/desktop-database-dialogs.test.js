'use strict';

// The small windows of File > New in the Database mode (desktop/workbench/rocketbrainDatabaseDialogs.ts) in a browser.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { buildSync } = require('esbuild');
const { browserRuntime } = require('./helpers/browser-runtime');

const workbenchDir = path.join(__dirname, '..', 'desktop', 'workbench');
const runtime = browserRuntime();
const colors = { foreground: '#dfe1e5', 'panel-border': '#43454a', descriptionForeground: '#868a91', disabledForeground: '#6f737a', 'button-background': '#3574f0', 'button-foreground': '#fff', 'button-secondaryBackground': '#2b2d30',
  'button-secondaryForeground': '#dfe1e5', 'input-background': '#1e1f22', 'input-foreground': '#dfe1e5', 'input-border': '#4e5157', 'editorWidget-background': '#2b2d30', focusBorder: '#3574f0', errorForeground: '#f2777a' };

async function open(t, answers = {}) {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 800, height: 500 } });
  const css = fs.readFileSync(path.join(workbenchDir, 'rocketbrainWorkbench.css'), 'utf8');
  await page.setContent(`<style>:root{${Object.entries(colors).map(([name, value]) => `--vscode-${name}:${value}`).join(';')}}body{margin:0;background:#1e1f22;color:#dfe1e5;font:13px Segoe UI}${css}</style>
    <div class="monaco-workbench rb-workbench" style="height:500px"><button class="before">x</button></div>`);
  await page.addScriptTag({ content: buildSync({ stdin: { contents: "export * from './rocketbrainDatabaseDialogs';", resolveDir: workbenchDir, loader: 'ts' }, bundle: true, write: false, format: 'iife', globalName: 'made' }).outputFiles[0].text });
  await page.evaluate(given => {
    window.commands = {}; window.ran = []; window.failed = [];
    const dialogs = { root: document.querySelector('.monaco-workbench'), closeDialog: undefined };
    made.connectDatabaseDialogs({ dialogs, run: async (command, ...words) => { ran.push([command, ...words]); return given[command]; }, command: (id, run) => { commands[id.replace('rocketbrain.desktop.', '')] = run; }, fail: error => failed.push(error.message) });
  }, answers);
  return { page, dialog: page.locator('.rb-gitd'), run: name => page.evaluate(id => { void commands[id](); }, name), ran: () => page.evaluate(() => ran),
    shot: async name => { if (process.env.RB_PD_SHOTS) await page.screenshot({ path: path.join(process.env.RB_PD_SHOTS, `${name}.png`) }); } };
}

test('a URL chooses its driver and opens Data Sources and Drivers with it', { skip: runtime.skip }, async t => {
  const { page, dialog, run, ran, shot } = await open(t);
  await run('newSourceFromUrl');
  assert.equal(await dialog.locator('.rb-dialog-title').textContent(), 'New Data Source from URL');
  assert.equal(Math.round((await dialog.boundingBox()).width), 382);
  assert.deepEqual(await dialog.locator('.rb-gitd-label').allTextContents(), ['URL:', 'Driver:']);
  assert.equal(await dialog.locator('select').inputValue(), 'Apache Derby');
  await page.keyboard.type('jdbc:postgresql://localhost:5432/shop');
  assert.equal(await dialog.locator('select').inputValue(), 'PostgreSQL');
  await shot('source-url');
  await page.keyboard.press('ArrowDown');
  assert.equal(await dialog.locator('select').inputValue(), 'SQLite', 'Down goes to the next driver');
  await page.keyboard.press('Enter');
  assert.equal(await dialog.locator('.rb-gitd-error').textContent(), 'This URL does not belong to SQLite.');
  await page.keyboard.press('ArrowUp'); await page.keyboard.press('Enter');
  await dialog.waitFor({ state: 'detached' });
  assert.deepEqual(await ran(), [['rocketbrain.desktop.dataSourcesDialog', { engine: 'PostgreSQL', url: 'jdbc:postgresql://localhost:5432/shop' }]]);
});

test('a path stays in the folder of the project and needs a driver', { skip: runtime.skip }, async t => {
  const { page, dialog, run, ran, shot } = await open(t, { 'rocketbrain.db.files.placeFolder': 'D:\\work\\shop' });
  await run('newSourceInPath'); await dialog.waitFor();
  assert.equal(Math.round((await dialog.boundingBox()).width), 353);
  assert.equal(await page.evaluate(() => document.activeElement.value), 'new_file');
  assert.deepEqual(await dialog.locator('select option').allTextContents(), ['Apache Derby', 'DuckDB', 'H2', 'HSQLDB', 'SQLite']);
  await shot('source-path');
  await page.keyboard.press('Enter');
  assert.equal(await dialog.locator('.rb-gitd-error').textContent(), 'Choose a driver.');
  await page.keyboard.type('shop.sqlite'); await dialog.locator('select').selectOption('SQLite');
  await dialog.getByRole('button', { name: 'OK' }).click(); await dialog.waitFor({ state: 'detached' });
  assert.deepEqual((await ran()).at(-1), ['rocketbrain.desktop.dataSourcesDialog', { engine: 'SQLite', file: 'D:\\work\\shop\\shop.sqlite' }]);
});

test('a chosen file opens with the driver its content names', { skip: runtime.skip }, async t => {
  const { page, run, ran } = await open(t, { 'rocketbrain.desktop.pickPath': 'D:\\work\\shop.db', 'rocketbrain.db.files.kindOfDatabase': 'SQLite', 'rocketbrain.db.files.placeFolder': 'D:\\work' });
  await run('newSourceFromFile'); await page.waitForFunction(() => ran.length === 4);
  assert.deepEqual((await ran()).slice(1), [['rocketbrain.desktop.pickPath', { open: 'D:\\work', title: 'Select Database Location' }], ['rocketbrain.db.files.kindOfDatabase', 'D:\\work\\shop.db'], ['rocketbrain.desktop.dataSourcesDialog', { engine: 'SQLite', file: 'D:\\work\\shop.db' }]]);
});

test('New Query File asks for a name and a location', { skip: runtime.skip }, async t => {
  const { page, dialog, run, ran, shot } = await open(t, { 'rocketbrain.db.files.placeFolder': 'D:\\work\\shop' });
  await run('newQueryFile'); await dialog.waitFor();
  assert.equal(Math.round((await dialog.boundingBox()).width), 424);
  assert.deepEqual(await dialog.locator('.rb-gitd-label').allTextContents(), ['Name:', 'Location:']);
  await shot('query-file');
  await page.keyboard.type('a/b');
  assert.equal(await dialog.getByRole('button', { name: 'OK' }).isDisabled(), true);
  await page.keyboard.press('Control+A'); await page.keyboard.type('orders'); await page.keyboard.press('Enter'); await dialog.waitFor({ state: 'detached' });
  assert.deepEqual((await ran()).at(-1), ['rocketbrain.db.files.newQueryFile', { name: 'orders', folder: 'D:\\work\\shop' }]);
});

test('a question of the extension answers with its first button only', { skip: runtime.skip }, async t => {
  const { page, dialog, shot } = await open(t);
  const ask = () => page.evaluate(() => { window.answer = undefined; void commands.question({ title: 'Ignore Unsubmitted Changes', message: 'They will be lost. Continue?' }).then(value => { window.answer = value; }); });
  await ask(); await dialog.waitFor();
  assert.equal(await dialog.locator('.rb-dialog-title').textContent(), 'Ignore Unsubmitted Changes');
  assert.match(await dialog.textContent(), /They will be lost\. Continue\?/u);
  assert.deepEqual((await dialog.locator('button').allTextContents()).filter(Boolean).slice(-2), ['Yes', 'No']);
  await shot('question');
  await dialog.getByRole('button', { name: 'Yes' }).click(); await dialog.waitFor({ state: 'detached' });
  assert.equal(await page.evaluate(() => answer), true);
  await ask(); await dialog.waitFor(); await page.keyboard.press('Escape'); await dialog.waitFor({ state: 'detached' });
  assert.equal(await page.evaluate(() => answer), false);
});
