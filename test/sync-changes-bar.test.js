'use strict';

// The bar of changed build files (desktop/workbench/rocketbrainSyncChanges.ts) on a page with small stand-ins for the services of Code OSS.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const esbuild = require('esbuild');
const { browserRuntime } = require('./helpers/browser-runtime');

const workbench = path.join(__dirname, '..', 'desktop', 'workbench'), runtime = browserRuntime();
const contents = `export const IKeybindingService = 'keys';
export const CommandsRegistry = { registerCommand(id, run) { (globalThis.rbCommands ??= {})[id] = run; return { dispose() { delete globalThis.rbCommands[id]; } }; } };`;
const codeOss = { name: 'code-oss', setup(build) {
  build.onResolve({ filter: /^\.\.\/\.\.\// }, () => ({ path: 'all', namespace: 'code-oss' }));
  build.onLoad({ filter: /.*/, namespace: 'code-oss' }, () => ({ contents, loader: 'js' }));
} };

test('every editor has the bar while build files are changed, below the count of the problems', { skip: runtime.skip }, async t => {
  const script = (await esbuild.build({ stdin: { contents: "export * from './rocketbrainSyncChanges'; export * from './rocketbrainAutoTests';", resolveDir: workbench, loader: 'ts' }, plugins: [codeOss], bundle: true, write: false, logLevel: 'silent', format: 'iife', globalName: 'bar', platform: 'browser' })).outputFiles[0].text;
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true }); t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1000, height: 500 } }), errors = []; page.on('pageerror', error => errors.push(error.message));
  await page.setContent(`<!doctype html><style>${fs.readFileSync(path.join(workbench, 'rocketbrainWorkbench.css'), 'utf8')}.monaco-editor{position:absolute;top:0;width:480px;height:400px}.monaco-editor.two{left:500px}.overlayWidgets>*{position:absolute;top:0;right:28px}</style>
    <div class="monaco-workbench rb-workbench"><div class="monaco-editor one"><div class="overlayWidgets"><div class="rb-inspections">1</div></div></div><div class="monaco-editor two"><div class="overlayWidgets"></div></div></div>`);
  await page.addScriptTag({ content: script });
  await page.evaluate(() => {
    const editorOf = name => { const layer = document.querySelector(`.${name} .overlayWidgets`); return { addOverlayWidget: widget => layer.append(widget.getDomNode()), removeOverlayWidget: widget => widget.getDomNode().remove(), onDidDispose: run => { window.close_ = run; return { dispose() {} }; }, onMouseMove: run => { moves.push(run); return { dispose() {} }; } }; };
    window.moves = []; window.told = [];
    window.calls = []; window.tools = ''; window.shown = [editorOf('one'), editorOf('two')];
    window.syncBar = bar.connectSyncChanges({ root: document.querySelector('.monaco-workbench'), editors: () => shown, tools: () => tools,
      run: async (id, ...args) => { if (args.length) { told.push([id, ...args]); return; } const own = globalThis.rbCommands[id]; if (own) own({ get: () => ({ lookupKeybinding: command => command.endsWith('.syncChanges') ? { getLabel: () => 'Ctrl+Shift+O' } : undefined }) }); else calls.push(id); } });
  });
  const look = tools => page.evaluate(value => { window.tools = value; syncBar.update(); return [...document.querySelectorAll('.rb-sync-changes')].map(node => [...node.querySelectorAll('button')].map(button => button.title)); }, tools);
  assert.deepEqual(await look(''), []); assert.deepEqual(await look(undefined), []);
  const maven = ['Sync Maven Changes (Ctrl+Shift+O)', 'Hide This Notification'];
  assert.deepEqual(await look('Maven'), [maven, maven]); assert.deepEqual(await look('Maven'), [maven, maven]);
  assert.deepEqual((await look('Maven and Gradle')).map(([sync]) => sync), Array(2).fill('Sync Maven and Gradle Changes (Ctrl+Shift+O)'));
  const [bar, count] = await Promise.all([page.locator('.one .rb-sync-changes').boundingBox(), page.locator('.one .rb-inspections').boundingBox()]);
  assert.ok(bar.y >= count.y + count.height, `${bar.y} is not below ${count.y + count.height}`); assert.ok(bar.x + bar.width <= 480);
  for (const button of await page.locator('.two .rb-sync-button').all()) await button.click();
  assert.deepEqual(await page.evaluate(() => calls), ['rocketbrain.java.syncChanges', 'rocketbrain.java.hideSyncChanges']);
  // "Auto test on" of the test runner stands below it, and comes with the mouse (rocketbrainAutoTests.ts).
  const auto = (told, more = {}) => page.evaluate(value => bar.tellAutoTests(value), { runs: told, delay: 3, status: true, ...more }), tests = () => page.$$eval('.rb-auto-tests', nodes => nodes.map(node => [node.textContent, getComputedStyle(node).pointerEvents, [...node.querySelectorAll('button')].map(button => button.title)]));
  await page.evaluate(() => { calls.length = 0; }); assert.deepEqual(await tests(), []); await auto([]); assert.deepEqual(await tests(), []); await auto(['r1'], { status: false }); assert.deepEqual(await tests(), []);
  await auto(['r1']); const hidden = ['Auto test on', 'none', ['Disable', 'Hide']]; assert.deepEqual(await tests(), [hidden, hidden]); await page.evaluate(() => { for (const run of moves) run(); }); assert.deepEqual((await tests()).map(([, events]) => events), ['auto', 'auto']);
  const [first, second] = await Promise.all([page.locator('.one .rb-sync-changes:not(.rb-auto-tests)').boundingBox(), page.locator('.one .rb-auto-tests').boundingBox()]); assert.ok(second.y >= first.y + first.height, 'the bars do not cover each other'); assert.ok(second.height >= 30 && second.height <= 36 && second.width > 120 && second.width < 170, JSON.stringify(second));
  assert.equal(await page.getAttribute('.two .rb-auto-tests [title="Disable"]', 'aria-pressed'), 'true'); for (const name of ['Disable', 'Hide']) await page.click(`.two .rb-auto-tests [title="${name}"]`);
  assert.deepEqual(await page.evaluate(() => told), [['rocketbrain.java.testRunner.act', { action: 'auto', settings: { on: false } }], ['rocketbrain.java.testRunner.act', { action: 'auto', settings: { status: false } }]]);
  await auto([]); assert.deepEqual(await tests(), []);
  // An editor that is closed or no longer shown has none.
  await page.evaluate(() => { shown.length = 1; }); assert.equal((await look('Maven')).length, 1);
  assert.deepEqual(await look(''), []); assert.deepEqual(errors, []);
});
