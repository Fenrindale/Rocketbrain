'use strict';

// The windows of Refactor > Migrate Packages and Classes (desktop/workbench/rocketbrainMigrationMaps.ts) in a browser.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const esbuild = require('esbuild');
const { browserRuntime } = require('./helpers/browser-runtime');
const { BUILTIN } = require('../src/java/package-migration');

const workbench = path.join(__dirname, '..', 'desktop', 'workbench'), runtime = browserRuntime(), options = { skip: runtime.skip };
const colors = { foreground: '#dfe1e5', 'panel-border': '#393b40', 'list-activeSelectionBackground': '#2e436e', 'list-activeSelectionForeground': '#dfe1e5', 'list-inactiveSelectionBackground': '#393b40', 'textLink-foreground': '#548af7', errorForeground: '#f75464', descriptionForeground: '#9da0a8',
  'editor-background': '#1e1f22', 'editorWidget-background': '#2b2d30', 'editorWidget-border': '#43454a', 'button-background': '#3574f0', 'button-foreground': '#fff', 'input-background': '#1e1f22', 'input-foreground': '#dfe1e5', focusBorder: '#3574f0' };

async function open(t) {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true }); t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1300, height: 800 }, locale: 'en-US' }), errors = []; page.on('pageerror', error => errors.push(error.message)); t.after(() => assert.deepEqual(errors, []));
  await page.setContent(`<!doctype html><style>${fs.readFileSync(path.join(workbench, 'rocketbrainWorkbench.css'), 'utf8')}:root{${Object.entries(colors).map(([name, value]) => `--vscode-${name}:${value}`).join(';')}}
    body{margin:0;background:#1e1f22;color:#dfe1e5;font:13px "Segoe UI",sans-serif}.codicon{display:inline-block;min-height:16px}</style><div class="monaco-workbench rb-workbench vs-dark" style="height:800px"><button id="before">before</button></div>`);
  const bundle = await esbuild.build({ stdin: { contents: "export * from './rocketbrainMigrationMaps';", resolveDir: workbench, loader: 'ts' }, bundle: true, write: false, format: 'iife', globalName: 'made' });
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  await page.evaluate(() => {
    const root = document.querySelector('.monaco-workbench'), commands = new Map(); window.menus = []; document.querySelector('#before').focus();
    made.connectMigrationMaps({ dialogs: { root, closeDialog: undefined, focusBack: previous => previous?.focus(), menu: (point, label, entries) => { menus.push({ label, titles: entries.map(item => item.title) }); window.entries = entries; } }, command: (id, run) => commands.set(id, run) });
    window.start = (id, request) => { window.answer = 'open'; void commands.get(`rocketbrain.desktop.migration.${id}`)(request).then(value => { window.answer = value ?? null; }); };
  });
  const dialog = page.locator('.rb-gitd').last();
  return { page, dialog, start: (id, request) => page.evaluate(([id, request]) => start(id, request), [id, request]), button: name => dialog.getByRole('button', { name, exact: true }), size: () => dialog.evaluate(item => `${item.offsetWidth}x${item.offsetHeight}`),
    answer: async () => { await page.waitForFunction(() => window.answer !== 'open'); assert.equal(await page.evaluate(() => document.activeElement.id), 'before'); return page.evaluate(() => window.answer); },
    rows: () => dialog.locator('.rb-migration-row').evaluateAll(list => list.map(row => [...row.children].map(cell => cell.textContent).join(' ') + (row.getAttribute('aria-selected') === 'true' ? ' *' : ''))),
    shot: async name => { if (process.env.RB_PD_SHOTS) await page.screenshot({ path: path.join(process.env.RB_PD_SHOTS, `${name}.png`) }); } };
}
const scopes = [{ id: 'project', label: 'Whole project' }, { id: 'file', label: 'Current File' }];

test('a map is run on a scope, copied, changed or taken away', options, async t => {
  const view = await open(t), { page, dialog } = view, [, junit] = BUILTIN;
  await view.start('run', { name: junit.name, description: junit.description, scopes }); await dialog.waitFor(); await view.shot('migration-run');
  assert.equal(await dialog.evaluate(item => item.offsetWidth), 533); assert.deepEqual(await dialog.locator('button').allInnerTexts(), ['Duplicate and edit…', '?', 'Run', 'Cancel']);
  assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), 'Scope'); assert.match(await dialog.innerText(), /JUnit \(4\.x -> 5\.0\)/u);
  await dialog.getByLabel('Scope', { exact: true }).selectOption('file'); await view.button('Run').click(); assert.deepEqual(await view.answer(), { action: 'run', scope: 'file' });
  await view.start('run', { name: junit.name, description: '', scopes }); await view.button('Duplicate and edit…').click(); assert.deepEqual(await view.answer(), { action: 'copy' });
  await view.start('run', { name: 'Mine', description: '', isOwn: true, scopes }); assert.deepEqual(await dialog.locator('.rb-migration-link').allInnerTexts(), ['Edit…', 'Remove', 'Duplicate and edit…']);
  await view.button('Remove').click(); assert.deepEqual(await view.answer(), { action: 'remove' });
  await view.start('run', { name: 'Mine', description: '', isOwn: true, scopes }); await page.keyboard.press('Escape'); assert.equal(await view.answer(), null);
});

test('a new map begins empty or with the rules of another one', options, async t => {
  const view = await open(t), { page, dialog } = view, name = dialog.getByLabel('Map name', { exact: true });
  await view.start('map', { title: 'New Migration Map', maps: BUILTIN, taken: BUILTIN.map(item => item.name) }); await dialog.waitFor(); await view.shot('migration-new');
  assert.equal(await view.size(), '648x511'); assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), 'Map name'); assert.equal(await dialog.locator('.rb-migration-empty').innerText(), 'Nothing to show');
  const tools = () => dialog.locator('.rb-migration-tools button').evaluateAll(list => list.filter(item => !item.disabled).map(item => item.getAttribute('aria-label') ?? item.title));
  assert.deepEqual(await tools(), ['Add']); assert.equal(await view.button('Save').isDisabled(), true);
  // The name of another map can't be taken.
  await view.button('Copy an existing').click(); assert.deepEqual(await page.evaluate(() => menus), [{ label: 'Copy an existing', titles: ['JavaFX (8 -> 9)', 'JUnit (4.x -> 5.0)'] }]); await page.evaluate(() => entries[1].run());
  assert.equal(await name.inputValue(), 'JUnit (4.x -> 5.0)'); assert.equal(await view.button('Save').isDisabled(), true); assert.match(await dialog.innerText(), /There is a map 'JUnit \(4\.x -> 5\.0\)' already\./u); await view.shot('migration-copied');
  await name.fill(' Our tests '); assert.equal(await view.button('Save').isDisabled(), false); assert.equal((await view.rows()).length, 6); assert.deepEqual(await tools(), ['Add', 'Remove', 'Edit', 'Down']);
  await dialog.locator('.rb-migration-row').nth(5).click(); await page.keyboard.press('ArrowUp'); assert.match((await view.rows())[4], / \*$/u); assert.equal((await tools()).length, 5);
  for (let index = 0; index < 5; index++) await page.keyboard.press('Delete');
  assert.deepEqual(await view.rows(), ['Class org.junit.Before org.junit.jupiter.api.BeforeEach *']); await dialog.getByLabel('Map description', { exact: true }).fill('Two lines\nof text');
  await view.button('Save').click(); assert.deepEqual(await view.answer(), { name: 'Our tests', description: 'Two lines\nof text', rules: [{ kind: 'class', from: 'org.junit.Before', to: 'org.junit.jupiter.api.BeforeEach' }] });
});

test('a rule needs two names that can be names', options, async t => {
  const view = await open(t), { page, dialog } = view;
  await view.start('map', { title: 'Edit Migration Map', map: { name: 'Mine', description: '', rules: [{ kind: 'package', from: 'old.one', to: 'new_.one' }] }, maps: BUILTIN, taken: [] });
  await view.button('Add').click(); const from = dialog.getByLabel('Old name', { exact: true }), to = dialog.getByLabel('New name', { exact: true }); await view.shot('migration-rule');
  assert.equal(await dialog.evaluate(item => item.offsetWidth), 403); assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), 'Old name'); assert.equal(await dialog.getByLabel('Package').isChecked(), true);
  await from.fill('a.B'); assert.equal(await view.button('OK').isDisabled(), true); await to.fill('a..C'); assert.equal(await view.button('OK').isDisabled(), true); await to.fill('b.C'); await dialog.getByLabel('Class').check(); await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.querySelectorAll('.rb-gitd').length === 1); assert.deepEqual(await view.rows(), ['Package old.one new_.one', 'Class a.B b.C *']);
  await view.button('Up').click(); assert.deepEqual(await view.rows(), ['Class a.B b.C *', 'Package old.one new_.one']);
  await dialog.locator('.rb-migration-row').nth(1).dblclick(); await from.fill('old.two'); await view.button('OK').click(); await page.waitForFunction(() => document.querySelectorAll('.rb-gitd').length === 1);
  await view.button('Edit').click(); await from.fill('x'); await page.keyboard.press('Escape'); await page.waitForFunction(() => document.querySelectorAll('.rb-gitd').length === 1);
  await view.button('Save').click(); assert.deepEqual((await view.answer()).rules, [{ kind: 'class', from: 'a.B', to: 'b.C' }, { kind: 'package', from: 'old.two', to: 'new_.one' }]);
});
