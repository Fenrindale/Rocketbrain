'use strict';

// A list a toolbar button opens takes the focus after the press, even when the editor group around the toolbar takes the focus back
// while the click goes up through it, as the installed 0.418.0 showed (docs/desktop-04190-run-waits-for-indexing.md).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { buildSync } = require('esbuild');
const { browserRuntime } = require('./helpers/browser-runtime');
const runtime = browserRuntime(), browserOnly = { skip: runtime.skip || false };

const workbenchDir = path.join(__dirname, '..', 'desktop', 'workbench');

test('the File Resolve Mode list and the Explain list keep the focus the editor group takes back', browserOnly, async t => {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  t.after(() => browser.close());
  const tab = await browser.newPage({ viewport: { width: 1000, height: 700 } });
  const script = buildSync({ stdin: { contents: `export * from './rocketbrainSqlConsoleToolbar';`, resolveDir: workbenchDir, loader: 'ts' }, bundle: true, write: false, format: 'iife', globalName: 'made' }).outputFiles[0].text;
  const css = fs.readFileSync(path.join(workbenchDir, 'rocketbrainWorkbench.css'), 'utf8');
  await tab.setContent(`<style>body{margin:0;font:13px "Segoe UI"}${css}</style>
    <div class="monaco-workbench rb-workbench" style="position:relative;height:700px">
      <div class="part editor" style="position:absolute;left:100px;top:40px;width:900px;height:400px"><div class="content">
        <div class="editor-group-container active"><div class="breadcrumbs-below-tabs" style="display:flex;height:28px"><div class="breadcrumbs-control">crumbs</div></div>
        <div class="editor-container"><textarea id="editor"></textarea></div></div></div></div>
      <button id="global-execute">Run SQL</button>
    </div>`);
  await tab.addScriptTag({ content: script });
  const focused = await tab.evaluate(async () => {
    const root = document.querySelector('.monaco-workbench'), editor = document.getElementById('editor');
    // The editor group focuses its editor on a click inside it, after the button has heard the click.
    document.querySelector('.part.editor').addEventListener('click', () => editor.focus());
    const context = { isWorkspaceTrusted: true, 'rocketbrain.sqlToolbarRunnable': true, 'rocketbrain.sqlToolbarAutocommit': true, 'rocketbrain.dbFiles.managedConsoleActive': true,
      'rocketbrain.sqlToolbarExplainable': true };
    const bar = made.createSqlConsoleToolbar({
      root, window, styles: '', openParametersWindow: async () => { throw Error('not here'); },
      editorPart: document.querySelector('.part.editor'), mode: () => 'database', context: key => context[key],
      activeResource: () => ({ scheme: 'rocketbrain-console', path: '/c/console.sql', toString: () => 'rocketbrain-console:///c/console.sql' }),
      globalExecute: () => document.getElementById('global-execute'), onEditorChange: () => ({ dispose() {} }), execute: async () => undefined, error: () => {},
    });
    bar.refresh();
    const settle = () => new Promise(done => setTimeout(done, 50));
    const seen = [];
    document.querySelector('.rb-sql-console-resolve').click();
    seen.push(document.activeElement === editor ? 'editor' : document.activeElement.textContent.trim());
    await settle();
    seen.push(document.activeElement.textContent.trim(), document.querySelector('.rb-sql-console-description').textContent);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    document.querySelector('[aria-label="Explain"]').click();
    await settle();
    seen.push(document.activeElement.closest('.rb-sql-console-menu') ? 'Explain list' : document.activeElement.id || document.activeElement.tagName);
    return seen;
  });
  assert.deepEqual(focused, ['editor', 'Script', 'Each statement may use what the ones above it made', 'Explain list']);
});
