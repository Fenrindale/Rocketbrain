'use strict';

// The tab Options of Data Sources and Drivers in a browser, with the sheet of the workbench: its rows stand in one column of names and one of values, and
// the list of Transaction control works with the mouse and with keys (docs/desktop-05720-data-source-options.md).

const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const { test } = require('node:test');
const { buildSync } = require('esbuild');
const { browserRuntime } = require('./helpers/browser-runtime');
const { DEFAULTS } = require('../src/db/source-options');

const runtime = browserRuntime(), workbench = path.join(__dirname, '..', 'desktop', 'workbench');

async function optionsPage(t, { engine = 'postgresql', options = {}, light = false, profile = {} } = {}) {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true }); t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 760, height: 620 } }), errors = []; page.on('pageerror', error => errors.push(error.message));
  const colors = light ? '--vscode-foreground:#1e1f22;--vscode-descriptionForeground:#6c707e;--vscode-input-background:#fff;--vscode-menu-background:#fff;--rb-border:#d3d5db' : '--vscode-foreground:#dfe1e5;--vscode-descriptionForeground:#8c909c;--vscode-input-background:#2b2d30;--vscode-menu-background:#2b2d30;--rb-border:#4e5157';
  await page.setContent(`<!DOCTYPE html><style>body{margin:0;font:13px "Segoe UI";${colors};color:var(--vscode-foreground);background:${light ? '#f7f8fa' : '#1e1f22'}}${fs.readFileSync(path.join(workbench, 'rocketbrainWorkbench.css'), 'utf8')}</style>
    <div class="monaco-workbench rb-workbench ${light ? 'vs' : 'vs-dark'}"><div class="rb-datasources-fields" id="fields" style="width:700px;padding:12px"></div></div>`);
  const { outputFiles: [{ text }] } = buildSync({ stdin: { contents: "export { dataSourceOptionsPage } from './rocketbrainDataSourceFields.ts';", resolveDir: workbench, loader: 'ts' }, bundle: true, write: false, format: 'iife', globalName: 'fields', external: ['vs/*'] });
  await page.addScriptTag({ content: text });
  await page.evaluate(({ engine, options, profile }) => {
    const host = document.getElementById('fields'), selected = { engine, options, profile, optionTraits: { timeZone: engine !== 'sqlite', isolation: engine !== 'sqlite' } }; window.pending = {}; window.sent = [];
    const draw = () => host.replaceChildren(...window.fields.dataSourceOptionsPage({ document, state: { selected, restricted: false }, get pending() { return window.pending; }, touched() {},
      field(label, value, changed, type = 'text', choices) {
        const row = document.createElement('label'), name = document.createElement('span'), input = document.createElement(choices ? 'select' : 'input'); row.className = 'rb-datasources-field'; name.className = 'rb-datasources-field-label'; name.textContent = label; input.className = 'rb-datasources-input'; input.setAttribute('aria-label', label);
        if (choices) for (const { value: own, label: text } of choices) { const item = document.createElement('option'); item.value = own; item.textContent = text; input.append(item); } else input.type = type;
        input.value = value; input.addEventListener(choices ? 'change' : 'input', () => changed(input.value)); row.append(name, input); return row;
      }, edit(values) { const next = { ...window.pending, ...values }; window.pending = {}; window.sent.push(next.options); Object.assign(selected.options, next.options); draw(); } }));
    draw();
  }, { engine, options: { ...DEFAULTS, ...options }, profile });
  t.after(() => assert.deepEqual(errors, []));
  if (process.env.RB_SHOT) await page.screenshot({ path: path.join(process.env.RB_SHOT, `options-${engine}${light ? '-light' : ''}.png`) });
  return page;
}

test('Options has one column of names and one of values', { skip: runtime.skip }, async t => {
  const page = await optionsPage(t, { options: { keepAlive: true, startupScript: 'set search_path = stock;' } });
  const left = await page.locator('.rb-datasources-options .rb-datasources-input').evaluateAll(items => items.map(item => [item.getAttribute('aria-label'), Math.round(item.getBoundingClientRect().left)]));
  assert.equal(new Set(left.map(([, at]) => at)).size, 1, JSON.stringify(left));
  assert.deepEqual(await page.locator('.rb-datasources-heading').allTextContents(), ['Connection', 'Introspection']);
  assert.deepEqual(await page.locator('.rb-datasources-seconds').evaluateAll(rows => rows.map(row => row.textContent)), ['Run keep-alive query eachsec.', 'Auto-disconnect aftersec.']);
  assert.ok(await page.evaluate(() => document.getElementById('fields').scrollWidth <= document.getElementById('fields').clientWidth), 'nothing is wider than the page');
});

test('Transaction control opens a list with both choices, by the mouse and by keys', { skip: runtime.skip }, async t => {
  const page = await optionsPage(t, { light: true }), button = page.getByRole('button', { name: 'Transaction control' }), menu = page.getByRole('menu', { name: 'Transaction control' });
  await button.click(); assert.deepEqual(await menu.getByRole('menuitemradio').allTextContents(), ['Auto', 'Manual', 'Database Default', 'Read Committed', 'Repeatable Read', 'Serializable']);
  assert.deepEqual(await menu.locator('[aria-checked=true]').allTextContents(), ['Auto', 'Database Default']);
  if (process.env.RB_SHOT) await page.screenshot({ path: path.join(process.env.RB_SHOT, 'options-menu.png') });
  await menu.getByRole('menuitemradio', { name: 'Manual' }).click(); assert.equal(await menu.count(), 0); assert.equal(await button.textContent(), 'Manual');
  await button.focus(); await page.keyboard.press('Enter'); await page.keyboard.press('ArrowUp'); await page.keyboard.press('ArrowUp'); await page.keyboard.press('Enter');
  assert.deepEqual(await page.evaluate(() => window.sent), [{ transaction: 'manual' }, { isolation: 'SERIALIZABLE' }]); assert.equal(await button.textContent(), 'Manual, Serializable');
  await button.click(); await page.keyboard.press('Escape'); assert.equal(await menu.count(), 0); assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), 'Transaction control');
  await button.click(); await page.getByText('Introspection', { exact: true }).click(); assert.equal(await menu.count(), 0, 'a click beside it closes it');
});

test('a file has no time zone and no isolation level, and a write-protected source is read-only already', { skip: runtime.skip }, async t => {
  const page = await optionsPage(t, { engine: 'sqlite', profile: { writeProtection: { connectionReadOnly: true } } });
  assert.deepEqual([await page.getByLabel('Time zone').isDisabled(), await page.getByLabel('Read-only').isChecked(), await page.getByLabel('Read-only').isDisabled()], [true, true, true]);
  await page.getByRole('button', { name: 'Transaction control' }).click(); assert.deepEqual(await page.getByRole('menuitemradio').allTextContents(), ['Auto', 'Manual']);
});
