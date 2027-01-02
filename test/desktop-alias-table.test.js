'use strict';

// Editor > General > Code Completion > Popup, SQL: the table of custom aliases (desktop/workbench/rocketbrainAliasTable.ts) on a page of its own.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const esbuild = require('esbuild');
const { browserRuntime } = require('./helpers/browser-runtime');

const workbench = path.join(__dirname, '..', 'desktop', 'workbench'), runtime = browserRuntime(), options = { skip: runtime.skip };
const codeOss = { name: 'code-oss', setup(build) {
  build.onResolve({ filter: /^\.\.\/(?:\.\.|contrib|services)\// }, () => ({ path: 'all', namespace: 'code-oss' }));
  build.onLoad({ filter: /.*/, namespace: 'code-oss' }, () => ({ contents: 'export const MenuRegistry = { getCommand: () => undefined }; export const CommandsRegistry = {};', loader: 'js' }));
} };
const build = format => esbuild.build({ stdin: { contents: "export * from './rocketbrainAliasTable';", resolveDir: workbench, loader: 'ts' }, plugins: [codeOss], bundle: true, write: false, logLevel: 'silent', format, globalName: 'made' }).then(({ outputFiles }) => outputFiles[0].text);
let bundle; const script = async () => bundle ??= await build('iife');
const colors = { foreground: '#dfe1e5', 'panel-border': '#393b40', 'settings-textInputBorder': '#393b40', 'list-activeSelectionBackground': '#2e436e', 'list-activeSelectionForeground': '#dfe1e5', 'list-inactiveSelectionBackground': '#393b40', 'menu-background': '#2b2d30', 'menu-foreground': '#dfe1e5', 'menu-border': '#4e5157',
  'button-background': '#3574f0', 'button-foreground': '#fff', 'input-background': '#1e1f22', 'input-foreground': '#dfe1e5', 'input-border': '#4e5157', 'inputValidation-errorBorder': '#db5c5c', focusBorder: '#3574f0', descriptionForeground: '#868a91', disabledForeground: '#5a5d63', 'textLink-foreground': '#6b9bfa', 'icon-foreground': '#ced0d6', 'terminal-ansiGreen': '#6aab73', 'editorError-foreground': '#f75464' };

async function open(t, { saved, usable = true } = {}) {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true }); t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 900, height: 400 }, locale: 'en-US' }), errors = []; page.on('pageerror', error => errors.push(error.message)); t.after(() => assert.deepEqual(errors, []));
  await page.setContent(`<!doctype html><style>${fs.readFileSync(path.join(workbench, 'rocketbrainWorkbench.css'), 'utf8')}:root{${Object.entries(colors).map(([name, value]) => `--vscode-${name}:${value}`).join(';')}}body{margin:0;background:#2b2d30;color:#dfe1e5;font:13px "Segoe UI"}.codicon{display:inline-block;min-width:16px}</style>
    <div class="monaco-workbench rb-workbench"><div class="rb-settings-content" style="width:600px"></div></div>`);
  await page.addScriptTag({ content: await script() });
  await page.evaluate(([saved, usable]) => {
    window.staged = 'nothing'; window.draw = () => { const row = document.createElement('div'); row.className = 'rb-settings-field'; row.dataset.kind = 'templates'; row.append(made.createAliasTable(document, {}, { usable, value: () => window.staged === 'nothing' ? saved ?? undefined : window.staged, stage: next => { window.staged = next; } })); document.querySelector('.rb-settings-content').replaceChildren(row); }; draw();
  }, [saved, usable]);
  return { page, rows: () => page.locator('.rb-alias-row').evaluateAll(all => all.map(row => [...row.querySelectorAll('input')].map(input => input.value))), tool: name => page.getByRole('button', { name, exact: true }), name: at => page.getByRole('textbox', { name: 'Table name' }).nth(at), alias: at => page.getByRole('textbox', { name: 'Custom alias' }).nth(at), staged: () => page.evaluate(() => window.staged === undefined ? null : window.staged) };
}

test('what the table reads and writes', async () => {
  const module = { exports: {} }; new Function('module', 'exports', await build('cjs'))(module, module.exports); const { readAliases, writeAliases, isPlainAlias } = module.exports;
  assert.deepEqual(readAliases({ book: 'bk', shelf: 7 }), [['book', 'bk']]); for (const value of [undefined, null, 'book', ['bk']]) assert.deepEqual(readAliases(value), []);
  assert.deepEqual(writeAliases([['book', 'b'], [' Book ', ' bk '], ['shelf', ''], ['', 's']]), { Book: 'bk' }); assert.equal(writeAliases([['', '']]), undefined); assert.deepEqual(['bk', 'b_2', '책', 'my bk', '2b', '"b"', ''].map(isPlainAlias), [true, true, true, false, false, false, false]);
  // The same rule as in completion.
  const { freeAlias } = require('../src/db/sql-suggest'); for (const alias of ['bk', 'b_2', '책', 'my bk', '2b', '"b"']) assert.equal(freeAlias('book', new Set(), { book: alias }) === alias, isPlainAlias(alias), alias);
});
test('a row is added, written into and taken away with the mouse and with the keyboard', options, async t => {
  const f = await open(t, { saved: { book: 'bk' } }), { page } = f; assert.deepEqual(await f.rows(), [['book', 'bk']]); assert.equal(await f.tool('Remove alias').isDisabled(), true);
  await f.tool('Add alias').click(); await page.keyboard.type('shelf'); await page.keyboard.press('Tab'); await page.keyboard.type('sh'); assert.deepEqual(await f.staged(), { book: 'bk', shelf: 'sh' });
  await page.keyboard.press('ArrowUp'); await page.keyboard.press('Control+A'); await page.keyboard.type('my book'); assert.equal(await f.alias(0).getAttribute('aria-invalid'), 'true'); await page.keyboard.press('Control+A'); await page.keyboard.type('b1'); assert.equal(await f.alias(0).getAttribute('aria-invalid'), null);
  if (process.env.RB_PD_SHOTS) await page.screenshot({ path: path.join(process.env.RB_PD_SHOTS, 'alias-table.png') });
  await page.keyboard.press('Alt+Delete'); assert.deepEqual([await f.rows(), await f.staged()], [[['shelf', 'sh']], { shelf: 'sh' }]); await f.tool('Remove alias').click(); assert.deepEqual([await f.rows(), await f.staged()], [[], null]);
  await page.keyboard.press('Enter'); await page.keyboard.type('page'); await page.keyboard.press('Enter'); await page.keyboard.type('p'); await page.evaluate(() => window.draw()); assert.deepEqual(await f.rows(), [['page', 'p']]);
});
test('a policy that holds the setting leaves the table to be read only', options, async t => {
  const f = await open(t, { saved: { book: 'bk' }, usable: false }); assert.deepEqual([await f.tool('Add alias').isDisabled(), await f.name(0).isDisabled(), await f.alias(0).isDisabled()], [true, true, true]);
});
