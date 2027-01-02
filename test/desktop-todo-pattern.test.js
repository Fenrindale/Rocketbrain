'use strict';

// Edit Pattern of Editor > TODO in a page (desktop/workbench/rocketbrainTodoPattern.ts): the look of a pattern stands under the box that takes
// that of the color scheme, and begins with it. docs/desktop-06010-tool-windows.md.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const esbuild = require('esbuild');
const { browserRuntime } = require('./helpers/browser-runtime');
const { lookStyle, normalizePatterns } = require('../src/db/todo-model');

const runtime = browserRuntime(), workbench = path.resolve(__dirname, '../desktop/workbench');
const todo = { id: 'todo', pattern: '\\bTODO\\b.*', icon: 'tasklist', caseSensitive: false }, fixme = { id: 'fixme', pattern: '\\bFIXME\\b.*', icon: 'warning', caseSensitive: true };

test('a look keeps what it can be, and is written in the words of CSS', () => {
  const look = { bold: true, italic: 'yes', foreground: '#112233', background: 'red', mark: '#445566', effect: '#778899', effectType: 'Sparkling', url: 'x' };
  const [row] = normalizePatterns([{ ...todo, look }]); assert.deepEqual(row.look, { bold: true, italic: false, foreground: '#112233', mark: '#445566', effect: '#778899', effectType: 'Bordered' });
  assert.deepEqual(lookStyle(row.look), { fontWeight: 'bold', color: '#112233', border: '1px solid #778899' }); assert.equal('look' in normalizePatterns([todo])[0], false);
  assert.deepEqual(lookStyle({ italic: true, effect: '#778899', effectType: 'Underwaved' }), { fontStyle: 'italic', textDecoration: 'underline wavy #778899' });
});

test('Edit Pattern: the color scheme at first, then a look of its own', { skip: runtime.skip }, async t => {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true }); t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 700, height: 640 } }), errors = []; page.on('pageerror', error => errors.push(String(error)));
  const bundle = esbuild.buildSync({ stdin: { contents: "export * from './rocketbrainTodoPattern';", resolveDir: workbench, loader: 'ts' }, bundle: true, format: 'iife', globalName: 'rb', write: false }).outputFiles[0].text;
  await page.setContent('<!DOCTYPE html><div class="monaco-workbench rb-workbench" style="position:fixed;inset:0;font:13px/1.4 \'Segoe UI\', sans-serif;--vscode-rocketbrain-todoForeground:#8bb33d;--vscode-rocketbrain-todoMark:#73ad2b;--vscode-editor-background:#1e1f22;--vscode-foreground:#dfe1e5;color:#dfe1e5;background:#1e1f22"></div>');
  await page.addStyleTag({ content: fs.readFileSync(path.join(workbench, 'rocketbrainWorkbench.css'), 'utf8') }); await page.addScriptTag({ content: bundle });
  await page.evaluate(patterns => {
    window.saved = []; window.ends = 0; const root = document.querySelector('.monaco-workbench'), host = { root, element(tag, name) { const item = document.createElement(tag); if (name) item.className = name; return item; } };
    window.open = (kind, index, state = { patterns, filters: [{ name: 'Fixes', patterns: ['fixme'] }] }) => { window.shut = rb.showTodoEditor(host, state, { kind, index }, row => saved.push(row), () => window.ends++); };
  }, [todo, fixme]);
  const saved = () => page.evaluate(() => saved.at(-1)), box = name => page.getByRole('checkbox', { name, exact: true }), ok = () => page.getByRole('button', { name: 'OK' }).click(), color = name => page.getByLabel(`${name} color`);
  const states = () => page.$$eval('.rb-todo-pattern-dialog :is(input, select)', items => items.filter(item => !item.disabled).map(item => item.getAttribute('aria-label')));
  await page.evaluate(() => window.open('pattern', 1)); assert.equal(await page.getByRole('dialog').getAttribute('aria-label'), 'Edit Pattern'); assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), 'Pattern');
  assert.deepEqual(await states(), ['Pattern', 'Icon', 'Case sensitive', 'Use color scheme TODO default colors']); await ok(); assert.deepEqual(await saved(), { pattern: fixme }); assert.equal(await page.locator('.rb-todo-child-backdrop').count(), 0);
  await page.evaluate(() => window.open('pattern', 1)); await box('Use color scheme TODO default colors').uncheck();
  assert.deepEqual(await states(), ['Pattern', 'Icon', 'Case sensitive', 'Use color scheme TODO default colors', 'Bold', 'Italic', 'Foreground', 'Foreground color', 'Background', 'Error stripe mark', 'Error stripe mark color', 'Effects']);
  assert.deepEqual([await box('Italic').isChecked(), await color('Foreground').inputValue(), await color('Error stripe mark').inputValue()], [true, '#8bb33d', '#73ad2b'], 'it begins with the look of the color scheme');
  if (process.env.RB_PD_SHOTS) await page.screenshot({ path: path.join(process.env.RB_PD_SHOTS, 'todo-pattern.png') });
  await box('Effects').check(); await color('Effects').fill('#ff8800'); await page.getByLabel('Effect type').selectOption('Underwaved'); await box('Bold').check(); await box('Error stripe mark').uncheck(); await ok();
  const look = { bold: true, italic: true, foreground: '#8bb33d', effect: '#ff8800', effectType: 'Underwaved' }; assert.deepEqual(await saved(), { pattern: { ...fixme, look } }); assert.deepEqual(normalizePatterns([(await saved()).pattern]), [{ ...fixme, look }]);
  assert.deepEqual(await page.evaluate(row => rb.readTodoSettings(key => key.endsWith('Patterns') ? [row, { ...row, id: 'b', look: { foreground: 'red' } }] : undefined).patterns.map(row => row.look), (await saved()).pattern), [look, { bold: false, italic: false, effectType: 'Bordered' }]);
  // What can't be a pattern stays in the window; Escape gives it up, and Enter in a field is OK.
  await page.evaluate(() => window.open('pattern', -1)); await ok(); assert.match(await page.locator('.rb-settings-status').innerText(), /regular expression/u); await page.keyboard.press('Escape'); assert.equal(await page.locator('.rb-todo-child-backdrop').count(), 0);
  await page.evaluate(() => window.open('filter', -1)); await page.keyboard.type('Fixes'); await box('\\bTODO\\b.*').check(); await ok(); assert.match(await page.locator('.rb-settings-status').innerText(), /unique name/u);
  await page.getByLabel('Name').fill('Plans'); await page.keyboard.press('Enter'); assert.deepEqual(await saved(), { filter: { name: 'Plans', patterns: ['todo'] } });
  assert.equal(await page.evaluate(() => window.ends), 4); assert.deepEqual(errors, []);
});
