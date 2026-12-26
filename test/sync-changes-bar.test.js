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
  const script = (await esbuild.build({ entryPoints: [path.join(workbench, 'rocketbrainSyncChanges.ts')], plugins: [codeOss], bundle: true, write: false, logLevel: 'silent', format: 'iife', globalName: 'bar', platform: 'browser' })).outputFiles[0].text;
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true }); t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1000, height: 500 } }), errors = []; page.on('pageerror', error => errors.push(error.message));
  await page.setContent(`<!doctype html><style>${fs.readFileSync(path.join(workbench, 'rocketbrainWorkbench.css'), 'utf8')}.monaco-editor{position:absolute;top:0;width:480px;height:400px}.monaco-editor.two{left:500px}.overlayWidgets>*{position:absolute;top:0;right:28px}</style>
    <div class="monaco-workbench rb-workbench"><div class="monaco-editor one"><div class="overlayWidgets"><div class="rb-inspections">1</div></div></div><div class="monaco-editor two"><div class="overlayWidgets"></div></div></div>`);
  await page.addScriptTag({ content: script });
  await page.evaluate(() => {
    const editorOf = name => { const layer = document.querySelector(`.${name} .overlayWidgets`); return { addOverlayWidget: widget => layer.append(widget.getDomNode()), removeOverlayWidget: widget => widget.getDomNode().remove(), onDidDispose: run => { window.close_ = run; return { dispose() {} }; } }; };
    window.calls = []; window.tools = ''; window.shown = [editorOf('one'), editorOf('two')];
    window.syncBar = bar.connectSyncChanges({ root: document.querySelector('.monaco-workbench'), editors: () => shown, tools: () => tools,
      run: async id => { const own = globalThis.rbCommands[id]; if (own) own({ get: () => ({ lookupKeybinding: command => command.endsWith('.syncChanges') ? { getLabel: () => 'Ctrl+Shift+O' } : undefined }) }); else calls.push(id); } });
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
  // An editor that is closed or no longer shown has none.
  await page.evaluate(() => { shown.length = 1; }); assert.equal((await look('Maven')).length, 1);
  assert.deepEqual(await look(''), []); assert.deepEqual(errors, []);
});
