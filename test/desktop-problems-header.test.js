'use strict';

// The Problems tool window header as IntelliJ IDEA draws it: the title, the File tab with the number of problems in the open
// file, Project Errors, then Options and Hide (orig-idea/tree-problems-0220.json, orig-idea/problems-click-0218.png).

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const esbuild = require('esbuild');
const { browserRuntime } = require('./helpers/browser-runtime');

const runtime = browserRuntime();
test('Problems opens on the File tab with its count and switches to Project Errors through the Code OSS filters',
  { skip: runtime.skip }, async t => {
    const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
    t.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 1400, height: 850 } });
    const workbench = path.resolve(__dirname, '../desktop/workbench');
    await page.setContent(`<style>.part { position: absolute; left: 49px; right: 49px; top: 633px; }
      .part > .title { display: flex; align-items: center; height: 41px; }</style>
      <main class="monaco-workbench rb-workbench"><section class="part panel pane-composite-part">
        <header class="composite title"><div class="title-label"><h2>Problems</h2></div>
          <div class="title-actions"><input aria-label="Filter"><button>View as Table</button></div>
          <button class="rb-tool-header-options" aria-label="Options"></button><button class="rb-tool-header-hide" aria-label="Hide"></button>
        </header></section></main>`);
    await page.addStyleTag({ content: fs.readFileSync(path.join(workbench, 'rocketbrainWorkbench.css'), 'utf8') });
    const bundle = esbuild.buildSync({ entryPoints: [path.join(workbench, 'rocketbrainFilesHeader.ts')],
      bundle: true, format: 'iife', globalName: 'rb', write: false }).outputFiles[0].text;
    await page.addScriptTag({ content: bundle });
    await page.evaluate(() => {
      const emitter = () => { const listeners = new Set(); const event = listener => { listeners.add(listener);
        return { dispose: () => listeners.delete(listener) }; }; event.fire = () => listeners.forEach(listener => listener()); return event; };
      const filters = { onDidChange: emitter() };
      for (const [key, value] of Object.entries({ activeFile: false, showErrors: true, showWarnings: true, showInfos: true })) {
        let current = value;
        Object.defineProperty(filters, key, { get: () => current, set: next => { current = next; filters.onDidChange.fire(); } });
      }
      window.markers = { 'App.java': 10, 'pom.xml': 0 };
      window.editor = { activeEditor: { resource: 'App.java' }, onDidActiveEditorChange: emitter() };
      window.view = { filters, editorService: window.editor,
        markerService: { read: ({ resource }) => Array(window.markers[resource] ?? 0).fill({}), onMarkerChanged: emitter() } };
      window.options = document.querySelector('.rb-tool-header-options');
      window.rb.updateProblemsHeader(window.options, window.view);
    });
    const header = () => page.evaluate(() => [...document.querySelector('.composite.title').children]
      .filter(element => getComputedStyle(element).display !== 'none').flatMap(element => element.classList.contains('rb-problems-tabs')
        ? [...element.children].map(tab => `${tab.getAttribute('aria-selected') === 'true' ? '*' : ''}${tab.getAttribute('aria-label')}`)
        : [element.getAttribute('aria-label') ?? element.textContent]));
    const filters = () => page.evaluate(() => ['activeFile', 'showErrors', 'showWarnings', 'showInfos']
      .filter(key => window.view.filters[key]).join(' '));
    assert.deepEqual(await header(), ['Problems', '*File 10', 'Project Errors', 'Options', 'Hide'],
      'the original opens on File; the Code OSS filter box and buttons give way');
    assert.equal(await filters(), 'activeFile showErrors showWarnings showInfos');
    assert.deepEqual(await page.evaluate(() => ['.rb-tool-header-options', '.rb-tool-header-hide']
      .map(selector => Math.round(document.querySelector(selector).getBoundingClientRect().x))), [1288, 1318],
      'Options and Hide at the right end, as the original 1291 and 1317');
    await page.getByRole('tab', { name: 'Project Errors' }).click();
    assert.deepEqual(await header(), ['Problems', 'File 10', '*Project Errors', 'Options', 'Hide']);
    assert.equal(await filters(), 'showErrors', 'every file, errors only');
    await page.evaluate(() => { window.editor.activeEditor = { resource: 'pom.xml' }; window.editor.onDidActiveEditorChange.fire(); });
    assert.deepEqual(await header(), ['Problems', 'File', '*Project Errors', 'Options', 'Hide'], 'a file without problems has no count');
    await page.getByRole('tab', { name: 'File' }).click();
    assert.equal(await filters(), 'activeFile showErrors showWarnings showInfos');
    await page.evaluate(() => window.rb.updateProblemsHeader(window.options, undefined));
    assert.deepEqual(await header(), ['Problems', 'View as Table', 'Options', 'Hide'], 'another tool window keeps its own buttons');
  });
