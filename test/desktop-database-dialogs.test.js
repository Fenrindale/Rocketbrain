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
  await page.addScriptTag({ content: buildSync({ stdin: { contents: "export * from './rocketbrainDatabaseDialogs'; export { keepDialogFocus } from './rocketbrainGitDialogs';", resolveDir: workbenchDir, loader: 'ts' }, bundle: true, write: false, format: 'iife', globalName: 'made' }).outputFiles[0].text });
  await page.evaluate(given => {
    window.commands = {}; window.ran = []; window.failed = []; window.given = given;
    const dialogs = { root: document.querySelector('.monaco-workbench'), closeDialog: undefined };
    made.keepDialogFocus(dialogs.root);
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
  // A press on the empty part of the window or beside it does not take the focus away.
  const frame = await dialog.boundingBox(); await page.mouse.click(frame.x + 6, frame.y + 6); await page.mouse.click(5, 400);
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

test('a window shows the statements it will run, for every choice in it', { skip: runtime.skip }, async t => {
  const { page, dialog, shot } = await open(t);
  const texts = { 'auto.0.0': 'alter table crate\n    drop column note;', 'always.0.0': 'alter table main.crate\n    drop column note;', 'always.1.0': 'with if exists' };
  const ask = request => page.evaluate(given => { window.answer = 'open'; void commands.statements(given).then(value => { window.answer = value; }); }, request), answer = () => page.evaluate(() => answer);
  const request = { title: 'Confirm Drop', qualify: true, boxes: ['Use IF EXISTS syntax', 'Use DROP CASCADE syntax'], reformat: true, texts };
  await ask(request); await dialog.waitFor();
  assert.equal(Math.round((await dialog.boundingBox()).width), 340);
  assert.deepEqual(await dialog.locator('.rb-dialog-choice-label').allTextContents(), ['Use IF EXISTS syntax', 'Use DROP CASCADE syntax', 'Reformat generated code']);
  const preview = dialog.locator('textarea');
  assert.equal(await preview.inputValue(), texts['auto.0.0']);
  assert.equal(await page.evaluate(() => document.activeElement.textContent), 'OK');
  await shot('drop');
  await dialog.locator('select').selectOption('always');
  assert.equal(await preview.inputValue(), texts['always.0.0']);
  await dialog.getByLabel('Reformat generated code').uncheck();
  assert.equal(await preview.inputValue(), 'alter table main.crate drop column note;');
  await dialog.getByLabel('Use IF EXISTS syntax').check();
  assert.equal(await preview.inputValue(), 'with if exists');
  await dialog.locator('.rb-dbd-preview-fold').click();
  assert.equal(await preview.isVisible(), false);
  await dialog.locator('.rb-dbd-preview-fold').click();
  await dialog.getByLabel('Open query in console').click();
  assert.deepEqual(await answer(), { key: 'always.1.0', text: 'with if exists', console: true });
  await ask({ title: 'Truncate Table', boxes: ['Use DELETE statement instead of TRUNCATE'], texts: { 0: 'truncate table crate;', 1: 'delete\nfrom crate;' } }); await dialog.waitFor();
  assert.equal(await dialog.locator('select').count(), 0);
  await shot('truncate');
  await page.keyboard.press('Enter');
  assert.deepEqual(await answer(), { key: '0', text: 'truncate table crate;', console: false });
  await ask(request); await dialog.waitFor(); await page.keyboard.press('Escape');
  assert.equal(await answer(), undefined);
});

test('Object Migration focuses OK, keeps preview edits, and has a separate choice to open the SQL without submitting', { skip: runtime.skip }, async t => {
  const { page, dialog } = await open(t);
  const sql = 'drop view v;\n\nCREATE VIEW v AS SELECT 1;';
  const show = async () => {
    await page.evaluate(preview => { window.answer = commands.objectMigration({ preview }); }, sql);
    await dialog.waitFor({ state: 'visible' });
  };
  await show();
  const preview = dialog.getByRole('textbox', { name: 'Preview' });
  assert.equal(await preview.inputValue(), sql);
  assert.equal(await page.evaluate(() => document.activeElement.textContent), 'OK');
  assert.ok(await dialog.getByRole('button', { name: 'Settings' }).isDisabled());
  await preview.fill(sql.replace('1', '2'));
  await dialog.getByRole('button', { name: 'OK' }).click();
  assert.deepEqual(await page.evaluate(() => answer), { text: sql.replace('1', '2'), console: false });
  await show();
  await dialog.getByRole('button', { name: 'Open query in console' }).click();
  assert.deepEqual(await page.evaluate(() => answer), { text: sql, console: true });
  await show();
  await page.keyboard.press('Escape');
  assert.equal(await page.evaluate(() => answer), undefined);
});

test('SQLite Rename enables scope, search options and Preview only for a valid new name', { skip: runtime.skip }, async t => {
  const { page, dialog } = await open(t, { 'the.preview': { text: 'alter table crate rename column title to label;' } });
  const ask = () => page.evaluate(() => {
    window.answer = 'open';
    void commands.renameObject({ kind: 'column', name: 'title', preview: 'the.preview',
      scopes: [{ id: 'all', label: 'All Places', off: true }, { id: 'project', label: 'Project Files' }, { id: 'current', label: 'Current File' }]
    }).then(value => { window.answer = value; });
  });
  const later = dialog.locator('.rb-dialog-actions button').filter({ hasText: /^Preview$/ });
  await ask(); await dialog.waitFor();
  assert.equal(await dialog.getByLabel('Scope', { exact: true }).inputValue(), 'project');
  assert.deepEqual(await dialog.locator('input[type=checkbox]').evaluateAll(rows => rows.map(row => [row.checked, row.disabled])), [[false, false], [true, false], [true, false]]);
  assert.ok(await later.isDisabled());
  await page.keyboard.type('label');
  await dialog.getByLabel('Scope', { exact: true }).selectOption('current');
  await dialog.locator('input[type=checkbox]').first().check();
  await dialog.locator('input[type=checkbox]').nth(1).uncheck();
  await later.click(); await dialog.waitFor({ state: 'detached' });
  assert.deepEqual(await page.evaluate(() => answer), { name: 'label', scope: 'current', loaded: true, comments: true, text: false, preview: true });
  await ask(); await page.keyboard.type('label'); await page.keyboard.press('Enter'); await dialog.waitFor({ state: 'detached' });
  assert.deepEqual(await page.evaluate(() => answer), { name: 'label', scope: 'project', loaded: false, comments: true, text: true });
});

test('Changes Detected offers a fresh search, continuing without stale edits, and cancellation', { skip: runtime.skip }, async t => {
  const { page, dialog } = await open(t);
  for (const [key, expected] of [['Enter', 'rerun'], ['Continue', 'continue'], ['Escape', undefined]]) {
    await page.evaluate(() => { window.answer = 'open'; void commands.renameChanges().then(value => { window.answer = value; }); });
    await dialog.waitFor();
    assert.deepEqual(await dialog.locator('.rb-dialog-actions button').allTextContents(), ['Rerun Search', 'Continue', 'Cancel']);
    if (key === 'Continue') await dialog.getByRole('button', { name: key }).click(); else await page.keyboard.press(key);
    await dialog.waitFor({ state: 'detached' });
    assert.equal(await page.evaluate(() => answer), expected);
  }
});

test('Rename writes its statements while the name is typed', { skip: runtime.skip }, async t => {
  const { page, dialog, shot } = await open(t);
  await page.evaluate(() => { window.asked = []; commands.preview = undefined; });
  const ask = () => page.evaluate(() => { window.answer = 'open'; void commands.renameObject({ kind: 'table', name: 'crate', preview: 'the.preview', source: 'Books' }).then(value => { window.answer = value; }); });
  await ask(); await dialog.waitFor();
  assert.equal(Math.round((await dialog.boundingBox()).width), 427); assert.equal(await dialog.locator('.rb-dialog-title').textContent(), 'Rename [Books]', 'two data sources may have the same table');
  assert.equal(await dialog.locator('.rb-gitd-label').first().textContent(), "Rename table 'crate' and its usages to:");
  const button = name => dialog.getByRole('button', { name, exact: true }), refactor = button('Refactor');
  assert.deepEqual([await refactor.isDisabled(), await dialog.locator('.rb-gitd-error').textContent(), await dialog.locator('textarea').isVisible()], [true, 'Nothing to rename', false]);
  assert.equal(await page.evaluate(() => getSelection().toString() || document.activeElement.value), 'crate');
  await shot('rename');
  await page.evaluate(() => { given['the.preview'] = { text: 'alter table crate\n    rename to box;' }; });
  await page.keyboard.type('box');
  await page.waitForFunction(() => !document.querySelector('.rb-dialog-primary').disabled);
  await dialog.locator('.rb-dbd-preview-fold').click();
  assert.equal(await dialog.locator('textarea').inputValue(), 'alter table crate\n    rename to box;');
  await shot('rename-preview');
  await page.evaluate(() => { given['the.preview'] = { error: 'There is another box.' }; });
  await dialog.locator('input[type=text]').fill('boxes');
  await page.waitForFunction(() => document.querySelector('.rb-gitd-error').textContent === 'There is another box.');
  assert.equal(await refactor.isDisabled(), true);
  await page.evaluate(() => { given['the.preview'] = { text: 'x' }; });
  await dialog.locator('input[type=text]').fill(' box '); await page.waitForFunction(() => !document.querySelector('.rb-dialog-primary').disabled);
  await refactor.click();
  assert.deepEqual(await page.evaluate(() => answer), { name: 'box' });
  assert.deepEqual(await page.evaluate(() => ran.map(call => call[1])), ['box'.slice(0, 1), 'bo', 'box', 'boxes', 'box']);
});

// Set Color > Custom of a data source (_local/qa-0351/observed.md, orig-dg/pages-0338/c5.png).
test('Set Custom Hue moves the hue by the slider or the field, and OK or Apply colors the data source', { skip: runtime.skip }, async t => {
  const { page, dialog, ran, shot } = await open(t);
  const ask = hue => page.evaluate(value => { window.answer = 'open'; void commands.customHueDialog({ source: 'sqlite-profile:s2', hue: value }).then(given => { window.answer = given; }); }, hue);
  await ask(0); await dialog.waitFor();
  assert.equal(await dialog.locator('.rb-dialog-title').textContent(), 'Set Custom Hue');
  assert.equal(Math.round((await dialog.boundingBox()).width), 540);
  assert.deepEqual(await dialog.locator('.rb-dbd-hue-number').allTextContents(), ['0', '60', '120', '180', '240', '300', '360']);
  assert.equal(await dialog.locator('.rb-dbd-hue-tick').count(), 37, 'a mark every 10');
  assert.equal(await dialog.locator('.rb-dbd-hue-field').inputValue(), '0');
  assert.deepEqual(await dialog.locator('.rb-dbd-hue-caption').allTextContents(), ['Preview:', 'Recent:']);
  assert.deepEqual(await dialog.locator('.rb-dbd-hue-row').allTextContents(), ['Folder', 'Data Source', 'Selected Data Source']);
  assert.deepEqual(await dialog.locator('.rb-dialog-actions button').allTextContents(), ['OK', 'Apply', 'Cancel']);
  const apply = dialog.locator('button', { hasText: 'Apply' });
  assert.equal(await apply.isDisabled(), true, 'Apply waits for a new hue');
  assert.equal(await page.evaluate(() => document.activeElement.className), 'rb-dbd-hue-slider');
  // The slider and the field follow each other, and the preview takes the hue.
  for (let step = 0; step < 10; step++) await page.keyboard.press('ArrowRight');
  assert.equal(await dialog.locator('.rb-dbd-hue-field').inputValue(), '10');
  await dialog.locator('.rb-dbd-hue-field').fill('210');
  assert.equal(await dialog.locator('.rb-dbd-hue-slider').inputValue(), '210');
  assert.equal(await dialog.locator('.rb-dbd-hue').evaluate(body => body.style.getPropertyValue('--rb-custom-hue')), '210');
  assert.notEqual(await dialog.locator('.rb-dbd-hue-source').evaluate(row => getComputedStyle(row).backgroundColor), 'rgba(0, 0, 0, 0)');
  await shot('custom-hue');
  await dialog.locator('.rb-dbd-hue-field').fill('400');
  assert.deepEqual([await dialog.locator('.rb-dialog-primary').isDisabled(), await apply.isDisabled()], [true, true], 'a hue past 360 is no hue');
  await dialog.locator('.rb-dbd-hue-field').fill('210');
  await apply.click();
  await page.waitForFunction(() => ran.length === 1);
  assert.equal(await dialog.isVisible(), true, 'Apply leaves the window open');
  assert.equal(await apply.isDisabled(), true);
  // OK with the hue Apply gave colors nothing again.
  await dialog.locator('.rb-dialog-primary').click(); await dialog.waitFor({ state: 'detached' });
  assert.deepEqual(await page.evaluate(() => window.answer), { hue: 210 });
  assert.deepEqual(await ran(), [['rocketbrain.connections.setColor', 'hue:210', { kind: 'profile', profileId: 'sqlite-profile:s2' }]]);
  // It opens at the hue the data source has; OK gives a new one, and Cancel gives none.
  await ask(120); await dialog.waitFor();
  assert.equal(await dialog.locator('.rb-dbd-hue-field').inputValue(), '120');
  await dialog.locator('.rb-dbd-hue-field').fill('45'); await page.keyboard.press('Enter'); await dialog.waitFor({ state: 'detached' });
  assert.deepEqual((await ran()).at(-1), ['rocketbrain.connections.setColor', 'hue:45', { kind: 'profile', profileId: 'sqlite-profile:s2' }]);
  await ask(45); await dialog.waitFor(); await page.keyboard.press('Escape'); await dialog.waitFor({ state: 'detached' });
  assert.equal(await page.evaluate(() => window.answer), undefined);
  assert.equal((await ran()).length, 2);
});
