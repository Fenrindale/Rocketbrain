'use strict';

// The window of completion by type, which gets more rows while it stands (desktop/workbench/rocketbrainCompletionKeys.ts over the list of
// rocketbrainAskWindows.ts, src/java/expected-completion-vscode.js).

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const esbuild = require('esbuild');
const { browserRuntime } = require('./helpers/browser-runtime');

const workbench = path.join(__dirname, '..', 'desktop', 'workbench'), runtime = browserRuntime(), options = { skip: runtime.skip, timeout: 60000 };
const contents = 'export class Range {} export class Selection extends Range {}', codeOss = { name: 'code-oss', setup(build) { build.onResolve({ filter: /^\.\.\/\.\.\// }, () => ({ path: 'all', namespace: 'code-oss' })); build.onLoad({ filter: /.*/, namespace: 'code-oss' }, () => ({ contents, loader: 'js' })); } };

async function open(t) {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true }); t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 900, height: 700 }, locale: 'en-US' }), errors = []; page.on('pageerror', error => errors.push(error.message)); t.after(() => assert.deepEqual(errors, []));
  await page.setContent(`<!doctype html><style>${fs.readFileSync(path.join(workbench, 'rocketbrainWorkbench.css'), 'utf8')}body{margin:0;font:13px "Segoe UI"}</style><div class="monaco-workbench rb-workbench" style="height:700px"><div id="editor" tabindex="0">code</div></div>`);
  await page.addScriptTag({ content: (await esbuild.build({ entryPoints: [path.join(workbench, 'rocketbrainCompletionKeys.ts')], bundle: true, write: false, format: 'iife', globalName: 'made', logLevel: 'silent', plugins: [codeOss] })).outputFiles[0].text });
  await page.evaluate(() => { const commands = window.commands = {}, node = document.getElementById('editor'); made.connectCompletionKeys({ editors: { listCodeEditors: () => [], onCodeEditorAdd: () => ({ dispose() {} }) }, setting: () => undefined, keep() {}, active: () => ({ getDomNode: () => node }), on: (id, _title, run) => { commands[id] = run; } }); node.focus(); });
  const call = (name, ...given) => page.evaluate(([name, given]) => { const answer = commands[`rocketbrain.desktop.growingList${name}`](...given); if (!name) { window.answer = 'waiting'; void answer.then(value => { window.answer = value === undefined ? 'nothing' : value; }); } }, [name, given]);
  return { page, start: (id, ...labels) => call('', { id, title: 'Complete Runnable', hint: 'Choose a type-compatible Java value', rows: labels.map(label => ({ label })) }), add: (id, ...labels) => call('.add', id, labels.map(label => ({ label, detail: `demo.${label}` }))), close: id => call('.close', id), answer: async () => { await page.waitForTimeout(20); return page.evaluate(() => window.answer); }, keys: async (...names) => { for (const name of names) await page.keyboard.press(name); },
    rows: () => page.evaluate(() => [...document.querySelectorAll('.rb-ask-row, .rb-ask-nothing')].map(row => (row.classList.contains('rb-ask-current') ? '>' : '') + (row.querySelector('.rb-ask-name') ?? row).textContent)), typed: () => page.evaluate(() => { const box = document.querySelector('.rb-ask-search'); return box.hidden ? '' : box.textContent; }) };
}

test('rows that come later stand below, and what was chosen stays chosen', options, async t => {
  const list = await open(t); await list.start('a', 'Runnable{...}', 'Task{...}'); assert.deepEqual(await list.rows(), ['>Runnable{...}', 'Task{...}']); await list.keys('ArrowDown'); await list.add('a', 'Thread', 'Worker'); assert.deepEqual(await list.rows(), ['Runnable{...}', '>Task{...}', 'Thread', 'Worker']); assert.equal(await list.typed(), '');
  assert.equal(await list.page.evaluate(() => document.activeElement.className), 'rb-ask-list', 'the keys still go to the list'); await list.keys('ArrowDown', 'Enter'); assert.deepEqual(await list.answer(), [2]); assert.equal(await list.page.evaluate(() => document.activeElement.id), 'editor'); assert.equal(await list.page.locator('.rb-ask').count(), 0);
  // Typed letters stay as well, and a name that was not there yet is found then.
  await list.start('b', 'Runnable{...}'); await list.keys('T', 'h'); assert.deepEqual(await list.rows(), ['Nothing to show']); await list.add('b', 'Thread', 'Worker'); assert.deepEqual([await list.rows(), await list.typed()], [['>Thread'], 'Th']); await list.keys('Enter'); assert.deepEqual(await list.answer(), [1]);
});

test('no row moves away under the mouse, and a long list stays in the window', options, async t => {
  const list = await open(t), row = () => list.page.locator('.rb-ask-row').first().boundingBox(); await list.start('a', 'Runnable{...}', 'Task{...}'); const before = await row(); await list.page.mouse.move(before.x + 20, before.y + 12);
  await list.add('a', ...Array.from({ length: 12 }, (_, index) => `Worker${index}`)); const after = await row(); assert.ok(Math.abs(after.y - before.y) < 1, `${before.y} ${after.y}`); const box = await list.page.locator('.rb-ask').boundingBox(); assert.ok(box.y + box.height <= 700, 'it ends in the window'); assert.ok(Math.abs(box.x + box.width / 2 - 450) < 1.5);
  await list.page.waitForTimeout(50); assert.equal((await list.rows())[0], '>Runnable{...}'); await list.page.mouse.down(); await list.page.mouse.up(); assert.deepEqual(await list.answer(), [0]);
});

test('rows for a list that is gone are left, and the asker can close it', options, async t => {
  const list = await open(t); await list.start('a', 'Runnable{...}'); await list.keys('Escape'); assert.equal(await list.answer(), 'nothing'); await list.add('a', 'Thread'); assert.deepEqual(await list.rows(), []);
  await list.start('b', 'Task{...}'); await list.add('a', 'Thread'); await list.close('a'); assert.deepEqual(await list.rows(), ['>Task{...}'], 'those of another list'); await list.close('b'); assert.equal(await list.answer(), 'nothing'); assert.deepEqual(await list.rows(), []);
});
