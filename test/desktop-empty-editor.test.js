'use strict';

// The hints of an editor area without a file (desktop/workbench/rocketbrainEmptyEditor.ts) in a browser.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const esbuild = require('esbuild');
const { browserRuntime } = require('./helpers/browser-runtime');

const workbench = path.join(__dirname, '..', 'desktop', 'workbench'), runtime = browserRuntime();
const codeOss = { name: 'code-oss', setup(build) {
  build.onResolve({ filter: /^\.\.\/\.\.\// }, () => ({ path: 'all', namespace: 'code-oss' }));
  build.onLoad({ filter: /.*/, namespace: 'code-oss' }, () => ({ contents: "export const IKeybindingService = 'keys';", loader: 'js' }));
} };

test('an editor area without a file shows the keys of the keymap', { skip: runtime.skip }, async t => {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true }); t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1000, height: 900 } }), css = fs.readFileSync(path.join(workbench, 'rocketbrainWorkbench.css'), 'utf8');
  const group = '<div class="editor-group-container empty" style="height:900px"><div class="editor-group-watermark-wrapper" style="position:relative;height:100%"><div class="editor-group-watermark"><div class="letterpress">picture</div></div></div></div>';
  await page.setContent(`<style>body{margin:0;font:13px "Segoe UI";--vscode-descriptionForeground:#868a91;--vscode-foreground:#dfe1e5;background:#191a1c}${css}</style><div class="monaco-workbench rb-workbench"><div class="part editor"><div class="content">${group}</div></div></div>`);
  const built = await esbuild.build({ entryPoints: [path.join(workbench, 'rocketbrainEmptyEditor.ts')], bundle: true, write: false, plugins: [codeOss], format: 'iife', globalName: 'made' });
  await page.addScriptTag({ content: built.outputFiles[0].text });
  await page.evaluate(group => {
    const row = (command, label, commandArgs) => ({ command, commandArgs, resolvedKeybinding: { getLabel: () => label } }), commands = new Map();
    window.rows = [row('rocketbrain.searchEverywhere', 'Shift, Shift'), row('rocketbrain.desktop.searchEverywhereDialog', 'Ctrl+Shift+N', { tab: 'files' }), row('rocketbrain.desktop.searchEverywhereDialog', 'Ctrl+N', { tab: 'classes' }),
      row('rocketbrain.desktop.homeRecentFiles', 'Ctrl+E'), row('rocketbrain.desktop.focusNavigationBar', 'Alt+Home'), row(null, 'Ctrl+K')];
    const keys = { getKeybindings: () => rows, onDidUpdateKeybindings: run => { window.changed = run; return { dispose() {} }; } }, groups = { groups: [{ element: document.querySelector('.editor-group-container') }], onDidAddGroup: run => { window.added = run; return { dispose() {} }; } };
    window.empty = made.connectEmptyEditor({ groups, command: (id, run) => commands.set(id, run) });
    for (let time = 0; time < 2; time++) commands.get('rocketbrain.desktop.emptyEditor.connect')({ get: () => keys });
    window.split = () => { const element = document.createElement('div'); element.innerHTML = group; document.querySelector('.content').append(element.firstChild); added({ element: document.querySelector('.content').lastChild }); };
  }, group);
  const lines = () => page.locator('.rb-empty-editor').evaluateAll(all => all.map(item => [...item.children].map(row => [...row.children].map(part => part.textContent).join(' | '))));
  assert.deepEqual(await lines(), [['Search Everywhere | Shift Shift', 'Go to File | Ctrl+Shift+N', 'Recent Files | Ctrl+E', 'Navigation Bar | Alt+Home', 'Drop files here to open them']]);
  if (process.env.RB_PD_SHOTS) await page.screenshot({ path: path.join(process.env.RB_PD_SHOTS, 'empty-editor.png') });
  assert.equal(await page.locator('.letterpress').isVisible(), false);
  const boxes = await page.locator('.rb-empty-row').evaluateAll(rows => rows.map(row => { const { y, height } = row.getBoundingClientRect(); return Math.round(y + height / 2); }));
  assert.deepEqual(boxes.map(y => y - boxes[0]), [0, 39, 78, 117, 156]); assert.ok(Math.abs(boxes[0] - 331) <= 1, String(boxes[0]));
  // Keys of another keymap, and a group that is split off.
  await page.evaluate(() => { rows.push({ command: 'rocketbrain.desktop.homeRecentFiles', resolvedKeybinding: { getLabel: () => 'Ctrl+Alt+E' } }); rows.splice(4, 1); changed(); split(); });
  const now = ['Search Everywhere | Shift Shift', 'Go to File | Ctrl+Shift+N', 'Recent Files | Ctrl+Alt+E', 'Drop files here to open them']; assert.deepEqual(await lines(), [now, now]);
  await page.evaluate(() => empty.dispose()); assert.deepEqual(await lines(), []);
});
