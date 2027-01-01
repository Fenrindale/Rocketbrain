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
        </header><div class="pane"><div class="pane-body markers-panel" style="height: 277px">
          <div class="markers-panel-container"><div class="message-box-container" style="display: none; height: 277px"><span>No problems have been detected in the current file.</span></div><div class="tree" style="height: 100%">App.java</div></div></div></div>
      </section></main>`);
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
      window.config = { 'problems.sortOrder': 'severity' };
      window.focus = [];
      window.widget = { getHTMLElement: () => document.querySelector('.tree'), getNode: () => ({ children: [] }),
        getFocus: () => window.focus, setFocus() {}, setSelection() {}, reveal() {}, onDidChangeFocus: emitter() };
      window.view = { filters, editorService: window.editor, element: document.querySelector('.pane'), widget: window.widget,
        configurationService: { getValue: key => window.config[key], updateValue: (key, value) => { window.config[key] = value; } },
        markerService: { read: ({ resource }) => Array(window.markers[resource] ?? 0).fill({}), onMarkerChanged: emitter() } };
      window.options = document.querySelector('.rb-tool-header-options');
      window.ran = [];
      window.rb.updateProblemsHeader(window.options, window.view, { run: id => window.ran.push(id) });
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
    assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('.rb-problems-toolbar > button:not([hidden])')].map(button => button.getAttribute('aria-label'))),
      ['View Options', 'Open Editor Preview', 'Expand All', 'Collapse All']);
    await page.evaluate(() => { window.editor.activeEditor = { resource: 'pom.xml' }; window.editor.onDidActiveEditorChange.fire(); });
    assert.deepEqual(await header(), ['Problems', 'File', '*Project Errors', 'Options', 'Hide'], 'a file without problems has no count');
    await page.getByRole('tab', { name: 'File' }).click();
    assert.equal(await filters(), 'activeFile showErrors showWarnings showInfos');
    await page.evaluate(() => { window.editor.activeEditor = { resource: 'App.java' }; window.editor.onDidActiveEditorChange.fire(); });
    // With no problems the message sits across the middle and a third of the way down: the originals' text top is at
    // (height - text) / 3, 761 in IntelliJ IDEA's 277 px tree from 674 and 715 in DataGrip's 346 px tree from 605.
    assert.deepEqual(await page.evaluate(() => {
      const box = document.querySelector('.message-box-container');
      box.style.display = 'block';
      const text = box.querySelector('span').getBoundingClientRect(), area = box.getBoundingClientRect();
      const out = [Math.round(text.left + text.width / 2 - (area.left + area.width / 2)), Math.round(text.top - area.top - (area.height - text.height) / 3)];
      box.style.display = 'none';
      return out.map(value => value + 0);
    }), [0, 0]);
    // The toolbar left of the tree: View Options, Show Quick-Fixes and Open Editor Preview (orig-idea/tree-problems-0220.json).
    assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('.rb-problems-toolbar > button:not([hidden])')].map(button => {
      const box = button.getBoundingClientRect();
      return `${button.getAttribute('aria-label')}${button.disabled ? '(off)' : ''}@${Math.round(box.x)},${Math.round(box.y)} ${box.width}x${box.height}`;
    }).concat(Math.round(document.querySelector('.markers-panel-container').getBoundingClientRect().x))),
      ['View Options@56,679 24x26', 'Show Quick-Fixes(off)@56,705 24x26', 'Open Editor Preview(off)@56,731 24x26', 87],
      'Show Quick-Fixes waits for a selected problem, as in DataGrip with nothing selected');
    await page.evaluate(() => { window.focus = [{ marker: { message: 'Cannot resolve symbol' } }]; window.widget.onDidChangeFocus.fire(); });
    assert.equal(await page.getByRole('button', { name: 'Show Quick-Fixes' }).isDisabled(), false, 'a selected problem enables it');
    const menu = () => page.evaluate(() => [...document.querySelector('[role=menu][aria-label="View Options"]').children]
      .map(row => row.getAttribute('role') === 'separator' ? '-' : row.getAttribute('role') === 'presentation' ? `[${row.textContent}]`
        : `${row.getAttribute('aria-checked') === 'true' ? '✓' : ''}${row.textContent}${row.disabled ? '(off)' : ''}`));
    await page.getByRole('button', { name: 'View Options' }).click();
    assert.deepEqual(await menu(), ['[Show]', '✓Warning', '✓Debugger Suggestion(off)', '✓Weak Warning', '✓Server Problem(off)',
      '✓Show Other Problems(off)', '-', '[Sort By]', '✓Severity', 'Name(off)', '-', 'Group by Inspection(off)'],
      'the rows and marks as recorded in IntelliJ IDEA 2026.3');
    assert.deepEqual(await page.evaluate(() => { const box = document.querySelector('[role=menu][aria-label="View Options"]').getBoundingClientRect();
      return [Math.round(box.x), box.bottom <= 707 || box.y >= 705]; }), [56, true],
      'the list starts at the button, under it or, without room below, above it');
    await page.locator('[role=menu] button').filter({ hasText: /^Warning$/ }).click();
    assert.equal(await filters(), 'activeFile showErrors showInfos', 'Warning hides the warnings of the File tab');
    assert.deepEqual((await header()).slice(1, 3), ['*File 10', 'Project Errors'], 'File stays selected');
    await page.getByRole('tab', { name: 'Project Errors' }).click();
    assert.equal(await filters(), 'showErrors');
    await page.getByRole('button', { name: 'View Options' }).click();
    assert.deepEqual((await menu()).slice(1, 4), ['Warning', '✓Debugger Suggestion(off)', '✓Weak Warning'],
      'Project Errors keeps the marks of the File tab');
    await page.locator('[role=menu] button').filter({ hasText: /^Severity$/ }).click();
    assert.equal(await page.evaluate(() => window.config['problems.sortOrder']), 'position', 'Severity off sorts by position');
    await page.getByRole('tab', { name: 'File' }).click();
    assert.equal(await filters(), 'activeFile showErrors showInfos', 'File comes back without warnings');
    await page.getByRole('button', { name: 'Show Quick-Fixes' }).click();
    assert.deepEqual(await page.evaluate(() => window.ran), ['problems.action.showQuickFixes']);
    await page.evaluate(() => window.rb.updateProblemsHeader(window.options, undefined));
    assert.equal(await page.locator('.rb-problems-toolbar').count(), 0, 'the toolbar leaves with the header');
    // Code OSS reads the open file again when Problems shows after the editor changed while it was hidden.
    assert.deepEqual(await page.evaluate(() => {
      const calls = [];
      const visibility = new Set();
      const view = { ...window.view, onDidChangeVisibility: listener => { visibility.add(listener); return { dispose: () => visibility.delete(listener) }; },
        setCurrentActiveEditor: () => calls.push('editor'), refreshPanel: () => calls.push('refresh') };
      window.rb.updateProblemsHeader(window.options, view, { run() {} });
      visibility.forEach(listener => listener(false));
      visibility.forEach(listener => listener(true));
      window.rb.updateProblemsHeader(window.options, undefined);
      return [calls, visibility.size];
    }), [['editor', 'refresh', 'editor', 'refresh'], 0]);
    // DataGrip draws the same header and toolbar; its View Options has no Debugger Suggestion (orig-dg/problems-options-0221.png).
    await page.evaluate(() => window.rb.updateProblemsHeader(window.options, window.view, { run() {}, mode: 'database' }));
    assert.deepEqual((await header()).slice(0, 3), ['Problems', '*File 10', 'Project Errors']);
    await page.getByRole('button', { name: 'View Options' }).click();
    assert.deepEqual((await menu()).slice(0, 6), ['[Show]', 'Warning', '✓Weak Warning', '✓Server Problem(off)',
      '✓Show Other Problems(off)', '-']);
    await page.keyboard.press('Escape');
    await page.evaluate(() => window.rb.updateProblemsHeader(window.options, undefined));
    assert.deepEqual(await header(), ['Problems', 'View as Table', 'Options', 'Hide'], 'another tool window keeps its own buttons');
  });

test('Problems Speed Search opens on a letter or Ctrl+F over the tree, moves to matches and closes on Escape',
  { skip: runtime.skip }, async t => {
    const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
    t.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 1400, height: 850 } });
    const workbench = path.resolve(__dirname, '../desktop/workbench');
    await page.setContent(`<style>.part { position: absolute; left: 49px; right: 49px; top: 633px; }
      .part > .title { display: flex; align-items: center; height: 41px; } .monaco-list-row { height: 24px; }</style>
      <main class="monaco-workbench rb-workbench"><section class="part panel pane-composite-part">
        <header class="composite title"><div class="title-label"><h2>Problems</h2></div>
          <button class="rb-tool-header-options" aria-label="Options"></button><button class="rb-tool-header-hide" aria-label="Hide"></button>
        </header><div class="pane"><div class="pane-body markers-panel" style="height: 150px">
          <div class="markers-panel-container"><div class="tree" tabindex="0" role="tree" style="height: 100%"></div></div></div></div>
      </section></main><button id="elsewhere" style="position: fixed; left: 0; top: 0">Elsewhere</button>`);
    await page.addStyleTag({ content: fs.readFileSync(path.join(workbench, 'rocketbrainWorkbench.css'), 'utf8') });
    const bundle = esbuild.buildSync({ entryPoints: [path.join(workbench, 'rocketbrainFilesHeader.ts')],
      bundle: true, format: 'iife', globalName: 'rb', write: false }).outputFiles[0].text;
    await page.addScriptTag({ content: bundle });
    await page.evaluate(() => {
      const listen = () => ({ dispose() {} });
      const file = { name: 'App.java' };
      const messages = ["Cannot resolve symbol 'String'", "Cannot resolve symbol 'System'", "Class 'App' is never used",
        "Value of parameter 'name' is always \"menu\""];
      const markers = messages.map(message => ({ marker: { message } }));
      const element = document.querySelector('.tree');
      const order = [file, ...markers];
      for (const row of order) {
        const div = document.createElement('div');
        div.className = 'monaco-list-row'; div.textContent = row.name ?? row.marker.message;
        element.append(div);
      }
      let focus = [markers[0]];
      window.tree = {
        getHTMLElement: () => element,
        getNode: () => ({ element: null, children: [{ element: file, collapsed: false, children: markers.map(m => ({ element: m, children: [] })) }] }),
        getFocus: () => focus, setFocus: elements => { focus = elements; }, setSelection() {}, reveal() {},
      };
      window.focused = () => { const row = focus[0]; return row.name ?? row.marker.message; };
      const filters = { activeFile: true, showErrors: true, showWarnings: true, showInfos: true, onDidChange: listen };
      window.view = { filters, element: document.querySelector('.pane'), widget: window.tree,
        markerService: { read: () => [], onMarkerChanged: listen } };
      window.typed = [];
      element.addEventListener('keydown', event => window.typed.push(event.key));
      window.rb.updateProblemsHeader(document.querySelector('.rb-tool-header-options'), window.view);
      element.focus();
    });
    const search = () => page.evaluate(() => {
      const box = document.querySelector('.rb-problems-speed-search');
      if (!box) return 'closed';
      const rect = box.getBoundingClientRect();
      return `${box.textContent}${box.classList.contains('rb-no-match') ? ' (no match)' : ''} @${Math.round(rect.x)},${Math.round(rect.y)} h${rect.height}`;
    });
    await page.keyboard.type('va');
    assert.equal(await search(), 'va @87,644 h30', 'the box sits over the top left of the tree, as the original 88,644');
    assert.equal(await page.evaluate(() => window.focused()), 'Value of parameter \'name\' is always "menu"',
      'the first match from the current row');
    assert.deepEqual(await page.evaluate(() => window.typed), [], 'the letters do not reach the tree or the Code OSS filter');
    assert.deepEqual(await page.evaluate(() => [...CSS.highlights.get('rb-problems-speed-search')].map(range => range.toString())),
      ['va', 'Va'], 'the matches are marked in App.java and the message');
    assert.equal(await page.evaluate(() => document.activeElement.className), 'tree', 'the tree keeps focus');
    await page.keyboard.press('ArrowDown');
    assert.equal(await page.evaluate(() => window.focused()), 'App.java', 'Down goes to the next match, round to the top');
    await page.keyboard.press('ArrowUp');
    assert.equal(await page.evaluate(() => window.focused()), 'Value of parameter \'name\' is always "menu"');
    await page.keyboard.type('z');
    assert.equal(await search(), 'vaz (no match) @87,644 h30');
    await page.keyboard.press('Backspace');
    assert.equal(await search(), 'va @87,644 h30');
    await page.keyboard.press('Escape');
    assert.equal(await search(), 'closed');
    assert.equal(await page.evaluate(() => CSS.highlights.has('rb-problems-speed-search')), false);
    assert.equal(await page.evaluate(() => window.focused()), 'Value of parameter \'name\' is always "menu"', 'Escape keeps the row');
    await page.keyboard.press('Control+F');
    assert.equal(await search(), ' @87,644 h30', 'Ctrl+F opens an empty box');
    await page.keyboard.type('class');
    assert.equal(await page.evaluate(() => window.focused()), "Class 'App' is never used", 'from the current row, round to the top');
    await page.click('#elsewhere');
    assert.equal(await search(), 'closed', 'leaving the tree closes it');
    await page.evaluate(() => { document.querySelector('.tree').focus(); window.typed = []; window.rb.openProblemsSpeedSearch(window.view); });
    assert.equal(await search(), ' @87,644 h30', 'Speed Search in Options opens the same box');
    await page.keyboard.press('ArrowDown');
    assert.deepEqual(await page.evaluate(() => window.typed), [], 'arrows stay in the box while it is open');
    await page.keyboard.press('Escape');
    await page.keyboard.press('ArrowDown');
    assert.deepEqual(await page.evaluate(() => window.typed), ['ArrowDown'], 'once closed the tree gets its keys');
  });
