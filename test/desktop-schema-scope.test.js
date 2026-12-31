'use strict';

// The list of the schemas to read (desktop/workbench/rocketbrainSchemaScope.ts) in a browser with the sheet of the workbench: at the count of a data source
// in Database Explorer, and on the page Schemas of Data Sources and Drivers (docs/desktop-05740-schemas-to-read.md).

const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const { test } = require('node:test');
const { build } = require('esbuild');
const { browserRuntime } = require('./helpers/browser-runtime');

const runtime = browserRuntime(), workbench = path.join(__dirname, '..', 'desktop', 'workbench'), needs = { skip: runtime.skip };
const services = { name: 'code-oss', setup(made) {
  made.onResolve({ filter: /^\.\.\/\.\.\// }, () => ({ path: 'all', namespace: 'code-oss' }));
  made.onLoad({ filter: /.*/, namespace: 'code-oss' }, () => ({ contents: 'export const CommandsRegistry = { registerCommand(id, run) { (globalThis.commands ??= {})[id] = run; return { dispose() { delete globalThis.commands[id]; } }; } };', loader: 'js' }));
} };
const scope = more => ({ all: false, standard: true, names: [], patterns: [], ...more });
const SALES = { id: 'one', name: 'Sales', scope: scope(), current: 'public', schemas: ['audit', 'public', 'sales_2025', 'sales_2026', 'pg_catalog'], system: ['pg_catalog'], isConnected: true };

async function open(t, light = false) {
  const { outputFiles: [{ text }] } = await build({ stdin: { contents: "export * from './rocketbrainSchemaScope.ts';", resolveDir: workbench, loader: 'ts' }, plugins: [services], bundle: true, write: false, format: 'iife', globalName: 'scopes', logLevel: 'silent' });
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true }); t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 760, height: 560 } }), errors = []; page.on('pageerror', error => errors.push(error.message)); t.after(() => assert.deepEqual(errors, []));
  const colors = light ? 'foreground:#1e1f22;descriptionForeground:#6c707e;input-background:#fff;editorHoverWidget-background:#fff;panel-border:#d3d5db;list-activeSelectionBackground:#d4e2ff;list-activeSelectionForeground:#1e1f22;list-inactiveSelectionBackground:#ebecf0;button-background:#3574f0;button-foreground:#fff;checkbox-background:#fff;checkbox-border:#a8adbd;textLink-foreground:#315fbd'
    : 'foreground:#dfe1e5;descriptionForeground:#8c909c;input-background:#2b2d30;editorHoverWidget-background:#2b2d30;panel-border:#43454a;list-activeSelectionBackground:#2e436e;list-activeSelectionForeground:#dfe1e5;list-inactiveSelectionBackground:#393b40;button-background:#3574f0;button-foreground:#fff;checkbox-background:#2b2d30;checkbox-border:#6f737a;textLink-foreground:#6c95eb;focusBorder:#3574f0;inputValidation-errorBorder:#e55765';
  await page.setContent(`<!DOCTYPE html><style>body{margin:0;font:13px "Segoe UI";${colors.split(';').map(one => `--vscode-${one}`).join(';')};color:var(--vscode-foreground);background:${light ? '#f7f8fa' : '#1e1f22'}}${fs.readFileSync(path.join(workbench, 'rocketbrainWorkbench.css'), 'utf8')}</style>
    <div class="monaco-workbench rb-workbench ${light ? 'vs' : 'vs-dark'}" style="position:relative;width:760px;height:560px"><div class="customview-tree" style="padding:20px"><div class="rb-schema-count-row" style="display:flex;gap:8px"><span class="label-name">Sales</span><button class="rb-schema-count-action">1 of 5</button></div></div>
      <input id="other" style="position:absolute;top:8px;right:8px;width:80px"><div class="rb-datasources-fields" id="fields" style="width:520px"></div></div>`);
  await page.addScriptTag({ content: text });
  await page.evaluate(() => {
    window.runs = []; window.fresh = undefined;
    const root = document.querySelector('.monaco-workbench'); window.connected = scopes.connectSchemaScope({ root, async run(...args) { runs.push(args); if (window.fresh instanceof Error) throw window.fresh; return window.fresh; } });
    window.show = state => { window.answer = 'open'; commands['rocketbrain.desktop.schemaScope'](undefined, state).then(value => { window.answer = value; }); };
  });
  return page;
}
const lines = page => page.locator('.rb-schema-scope-row').evaluateAll(rows => rows.map(row => `${{ true: 'x', mixed: '-', false: ' ' }[row.getAttribute('aria-checked')]} ${row.querySelector('.rb-schema-scope-label').textContent}`));
const row = (page, name) => page.locator('.rb-schema-scope-row').filter({ has: page.locator(`.rb-schema-scope-label:text-is("${name}")`) });
const shot = (page, name) => process.env.RB_PD_SHOTS ? page.screenshot({ path: path.join(process.env.RB_PD_SHOTS, `${name}.png`) }) : undefined;

test('the list stands at the count of its data source, and a click elsewhere applies what was chosen', needs, async t => {
  const page = await open(t); await page.evaluate(state => show(state), SALES);
  const popup = page.getByRole('dialog', { name: 'Schemas to read of Sales' }); await popup.waitFor();
  const [at, count] = await Promise.all([popup.boundingBox(), page.locator('.rb-schema-count-action').boundingBox()]);
  assert.ok(Math.abs(at.x - count.x) <= 1 && at.y >= count.y + count.height && at.y <= count.y + count.height + 6, JSON.stringify([at, count]));
  assert.deepEqual(await lines(page), ['  All schemas', 'x Default schema (public)', '  audit', '  pg_catalog', '- public', '  sales_2025', '  sales_2026']);
  await shot(page, 'schemas-popup');
  await row(page, 'audit').locator('.rb-schema-scope-box').click(); await row(page, 'sales_2025').locator('.rb-schema-scope-label').click();
  assert.deepEqual((await lines(page)).filter(line => line[0] === 'x'), ['x Default schema (public)', 'x audit'], 'a click on a name only goes to its row');
  await page.locator('#other').click(); assert.equal(await popup.count(), 0);
  assert.deepEqual(await page.evaluate(() => answer), scope({ names: ['audit'] }));
  assert.equal(await page.evaluate(() => document.activeElement.id), 'other');
});

test('the keys go through the list, Enter applies, and Escape leaves everything as it was', needs, async t => {
  const page = await open(t), state = { ...SALES, scope: scope({ names: ['audit'] }) };
  await page.evaluate(state => show(state), state); await page.locator('.rb-schema-scope-list:focus').waitFor();
  await page.keyboard.press('Space'); assert.deepEqual((await lines(page)).map(line => line[0]).join(''), 'x-x----'.replace(/^x-/u, 'xx'), 'all schemas mark the rest');
  await page.keyboard.press('Escape'); assert.equal(await page.evaluate(() => answer), undefined);
  await page.evaluate(state => show(state), state); await page.keyboard.press('ArrowDown'); await page.keyboard.press('Space'); await page.keyboard.type('sales_2026'); await page.waitForTimeout(1100); await page.keyboard.press('Space'); await page.keyboard.press('Enter');
  assert.deepEqual(await page.evaluate(() => answer), scope({ standard: false, names: ['audit', 'sales_2026'] }));
  await page.evaluate(state => show(state), state); await page.keyboard.press('Enter'); assert.equal(await page.evaluate(() => answer), undefined, 'nothing was changed');
});

test('a regular expression finds schemas, a wrong one is not taken, and it can be removed', needs, async t => {
  const page = await open(t); await page.evaluate(state => show(state), SALES);
  await page.getByRole('button', { name: 'add pattern' }).click(); const field = page.getByLabel('Regular expression for schemas');
  await field.pressSequentially('sales_('); await page.keyboard.press('Enter'); assert.equal(await field.count(), 1); assert.match(await field.getAttribute('class'), /rb-schema-scope-wrong/u);
  await shot(page, 'schemas-pattern'); await field.fill('sales_.*'); await page.keyboard.press('Enter');
  assert.deepEqual(await lines(page), ['  All schemas', 'x sales_.*', 'x Default schema (public)', '  audit', '  pg_catalog', '- public', '- sales_2025', '- sales_2026']);
  assert.equal(await page.getByRole('button', { name: 'Remove Pattern' }).isDisabled(), true); await row(page, 'sales_.*').locator('.rb-schema-scope-label').click(); await page.getByRole('button', { name: 'Remove Pattern' }).click(); assert.equal((await lines(page)).length, 7);
  await page.getByRole('button', { name: 'add pattern' }).click(); await field.fill('a.*'); await page.locator('#other').click();
  assert.deepEqual(await page.evaluate(() => answer), scope({ patterns: ['a.*'] }), 'what stands in the field counts');
});

test('Refresh reads the names again, and what went wrong is told below the list', needs, async t => {
  const page = await open(t, true); await page.evaluate(state => { window.fresh = { ...state, schemas: [...state.schemas, 'later'] }; show(state); }, { ...SALES, scope: scope({ names: ['gone'] }) });
  assert.equal(await row(page, 'gone').getAttribute('title'), 'The server does not list this schema.');
  await row(page, 'audit').locator('.rb-schema-scope-box').click(); await page.getByRole('button', { name: 'Refresh' }).click(); await row(page, 'later').waitFor();
  assert.deepEqual(await page.evaluate(() => runs), [['rocketbrain.connections.schemaScope', { id: 'one', operation: 'refresh' }]]);
  assert.deepEqual((await lines(page)).filter(line => line[0] === 'x'), ['x Default schema (public)', 'x audit', 'x gone'], 'what was chosen stays');
  await page.evaluate(() => { window.fresh = new Error('The connection was lost.'); }); await page.getByRole('button', { name: 'Refresh' }).click(); await page.getByText('The connection was lost.').waitFor(); await shot(page, 'schemas-problem');
  await page.keyboard.press('Escape');
  await page.evaluate(state => show(state), { ...SALES, schemas: undefined, isConnected: false }); assert.deepEqual(await lines(page), ['  All schemas', 'x Default schema (public)', '- public']);
  assert.equal(await page.getByRole('button', { name: 'Refresh' }).isDisabled(), true); assert.equal(await page.locator('.rb-schema-scope-note').textContent(), 'The schemas are listed once this data source is connected.');
});

test('on the page Schemas a choice waits for Apply, and a restricted window changes nothing', needs, async t => {
  const page = await open(t);
  await page.evaluate(state => {
    window.touches = 0; window.pending = {};
    window.draw = restricted => document.getElementById('fields').replaceChildren(...scopes.dataSourceScopePage({ document, state: { schemaScope: state, restricted, busy: false }, pending: window.pending, touched() { window.touches++; } }, async id => ({ ...state, id })));
    draw(false);
  }, SALES);
  await row(page, 'sales_2026').locator('.rb-schema-scope-box').click(); assert.deepEqual(await page.evaluate(() => [pending, touches]), [{ schemaScope: scope({ names: ['sales_2026'] }) }, 1]); await shot(page, 'schemas-page');
  await page.evaluate(() => draw(false)); assert.deepEqual((await lines(page)).filter(line => line[0] === 'x'), ['x Default schema (public)', 'x sales_2026'], 'drawn again it still shows the choice');
  await page.evaluate(() => { window.pending = {}; draw(true); }); await row(page, 'audit').locator('.rb-schema-scope-box').click({ force: true }); assert.deepEqual(await page.evaluate(() => pending), {});
  assert.ok(await page.evaluate(() => document.getElementById('fields').scrollWidth <= document.getElementById('fields').clientWidth));
});