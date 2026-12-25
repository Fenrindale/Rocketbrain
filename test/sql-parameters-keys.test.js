'use strict';

// The keys of the Parameters window of a query console (desktop/workbench/rocketbrainSqlConsoleToolbar.ts) in a browser: Tab from value to
// value, a letter typed on a value, and Escape and Enter wherever the focus is.
const assert = require('node:assert/strict');
const test = require('node:test');
const { browserRuntime } = require('./helpers/browser-runtime');
const { workbenchBundle } = require('./helpers/code-oss-bundle');

const runtime = browserRuntime(), skip = runtime.skip || false;

async function open(t) {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true }); t.after(() => browser.close());
  const page = await browser.newPage(), errors = []; page.on('pageerror', error => errors.push(error.message));
  await page.setContent('<div id="root" class="monaco-workbench rb-workbench"><div class="part editor"><textarea id="editor"></textarea></div></div><div id="second"></div>');
  await page.addScriptTag({ content: await workbenchBundle("export { createSqlConsoleToolbar } from './rocketbrainSqlConsoleToolbar';") });
  await page.evaluate(() => {
    const console_ = { scheme: 'rocketbrain-console', path: '/c/console.sql', toString: () => 'rocketbrain-console:///c/console.sql' }, context = { isWorkspaceTrusted: true, 'rocketbrain.dbFiles.managedConsoleActive': true };
    window.calls = [];
    const bar = made.createSqlConsoleToolbar({ root: document.getElementById('root'), window, styles: '', editorPart: undefined, mode: () => 'database', context: key => context[key], activeResource: () => console_, globalExecute: () => undefined, onEditorChange: () => ({ dispose() {} }),
      error: error => { window.calls.push(['error', String(error)]); },
      // The second window is a part of this page here.
      openParametersWindow: async () => { const container = document.createElement('div'), none = () => ({ dispose() {} }); document.getElementById('second').append(container); return { container, window, whenStylesHaveLoaded: Promise.resolve(), onBeforeUnload: none, onUnload: none, dispose: () => container.remove() }; },
      execute: async (command, value) => {
        if (command === 'rocketbrain.sql.inspectParameters') return { reviewId: 'r', rows: Object.entries(window.values).map(([name, displayValue]) => ({ key: name, name, context: 'x = _', displayValue })) };
        window.calls.push([command.replace('rocketbrain.sql.', ''), ...value.key ? [value.key, value.value] : []]); return true;
      } });
    window.ask = values => { window.values = values; window.calls = []; document.getElementById('editor').focus(); window.answer = undefined; void bar.showParameters({ resource: console_, purpose: 'execute' }).then(answer => { window.answer = answer; }); };
  });
  const look = () => page.evaluate(() => new Promise(done => setTimeout(() => done({ focus: document.activeElement.getAttribute('aria-label') || document.activeElement.id || document.activeElement.textContent,
    values: [...document.querySelectorAll('.rb-sql-parameters-value')].map(value => value.querySelector('input') ? `[${value.querySelector('input').value}]` : value.textContent), runs: !document.querySelector('.rb-sql-parameters-ok')?.disabled }), 30)));
  const ask = async values => { await page.evaluate(values => window.ask(values), values); return look(); };
  return { page, errors, look, ask, isOpen: () => page.locator('.rb-sql-parameters-dialog').count().then(Boolean), done: () => page.evaluate(() => [window.answer, window.calls]) };
}

test('Tab ends the value and opens the next one, so that the values are typed one after the other', { skip }, async t => {
  const { page, errors, look, ask, isOpen, done } = await open(t), keys = page.keyboard;
  assert.deepEqual(await ask({ a: '<null>', b: '<null>', c: '7' }), { focus: 'Edit value for a', values: ['[]', '<null>', '7'], runs: false });
  await keys.type('1'); await keys.press('Tab'); assert.deepEqual(await look(), { focus: 'Edit value for b', values: ['1', '[]', '7'], runs: false });
  await keys.type('Seoul'); await keys.press('Tab'); assert.deepEqual(await look(), { focus: 'Edit value for c', values: ['1', 'Seoul', '[7]'], runs: true });
  await keys.press('Shift+Tab'); assert.deepEqual(await look(), { focus: 'Edit value for b', values: ['1', '[Seoul]', '7'], runs: true });
  // What stood in a value is chosen: a letter takes its place.
  await keys.type('Busan'); await keys.press('Tab'); await keys.press('Tab'); assert.deepEqual(await look(), { focus: 'Execute', values: ['1', 'Busan', '7'], runs: true });
  await keys.press('Enter'); await look(); assert.equal(await isOpen(), false);
  assert.deepEqual(await done(), [true, [['setParameterValue', 'a', '1'], ['setParameterValue', 'b', 'Busan'], ['setParameterValue', 'c', '7'], ['confirmParameters']]]); assert.deepEqual(errors, []);
});

test('Escape closes the window after Tab, and after a press beside an open value', { skip }, async t => {
  const { page, look, ask, isOpen, done } = await open(t), keys = page.keyboard;
  await ask({ a: '<null>', b: '<null>' }); await keys.type('1'); await keys.press('Tab'); await look();
  await keys.press('Escape'); assert.deepEqual(await look(), { focus: 'Value for b', values: ['1', '<null>'], runs: false }, 'the first one leaves the value as it was');
  await keys.press('Escape'); await look(); assert.equal(await isOpen(), false); assert.deepEqual(await done(), [false, [['cancelParameters']]]);
  await ask({ a: '<null>', b: '<null>' }); await page.locator('.rb-sql-parameters-name').first().click(); await keys.press('Escape'); await look(); assert.equal(await isOpen(), false);
});

test('a value that was only passed stays without a value, and a letter or Enter on a value opens its field', { skip }, async t => {
  const { page, look, ask, isOpen, done } = await open(t), keys = page.keyboard;
  await ask({ a: '<null>', b: '<null>' }); await keys.press('Tab'); await keys.press('Shift+Tab'); assert.deepEqual((await look()).values, ['[]', '<null>']);
  await keys.press('Escape'); await keys.press('Enter'); assert.equal((await look()).focus, 'Edit value for a', 'Enter on a value while one is missing');
  await keys.press('Escape'); await keys.type('12'); assert.deepEqual(await look(), { focus: 'Edit value for a', values: ['[12]', '<null>'], runs: false });
  // An empty text that was typed is a value of its own.
  await keys.press('Tab'); await keys.type('x'); await keys.press('Backspace'); await keys.press('Enter'); assert.deepEqual((await look()).values, ['12', '']);
  // Enter on Close closes the window and runs nothing.
  await ask({}); await page.getByRole('button', { name: 'Close', exact: true }).focus(); await keys.press('Enter'); await look(); assert.equal(await isOpen(), false); assert.deepEqual(await done(), [false, [['cancelParameters']]]);
});
