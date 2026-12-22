'use strict';

// The Settings pages drawn from the recordings of IntelliJ IDEA and DataGrip 2026.3 (desktop/workbench/rocketbrainRecordedPages.ts;
// orig-idea and orig-dg/sweep-0287, pages-0289, pages-0290): Build, Execution, Deployment, Tools, Version Control > GitLab, Backup and Sync,
// Languages & Frameworks (Languages), AI, the pages under Smart Keys and Copyright, Language Injections > Advanced.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { transformSync } = require('esbuild');
const { createWorkbench } = require('./support/desktop-workbench-harness.js');
const { browserRuntime } = require('./helpers/browser-runtime');

const flush = () => new Promise(resolve => setImmediate(resolve));
const workbenchDir = path.join(__dirname, '..', 'desktop', 'workbench');
const body = /^\/\/ BEGIN ROCKETBRAIN RECORDED PAGES\r?\n([\s\S]+?)^\/\/ END ROCKETBRAIN RECORDED PAGES/m
  .exec(fs.readFileSync(path.join(workbenchDir, 'rocketbrainRecordedPages.ts'), 'utf8'))[1];
const recorded = new Function(`${transformSync(body.replace(/^export /gm, ''), { loader: 'ts', target: 'es2022' }).code}
return { recordedSettingsPages, recordedPageSettings, recordedPageId, recordedPageText, isClassPattern, contextLineSteps, jsonSchemaName };`)();
const nothing = { value: () => undefined, stage() {}, redraw() {}, state: { classRow: -1, customBrowser: false } };
const stepFilters = require('../package.json').contributes.configuration.properties['rocketbrain.java.stepFilters'].default;

async function open(mode, pagePath, stored = {}, project = {}) {
  const writes = [], values = new Map(Object.entries(stored)), known = new Map(Object.entries({
    'rocketbrain.java.coverage.whenGathered': 'ask', 'rocketbrain.java.coverage.activateView': true, 'rocketbrain.java.coverage.showInProject': true, 'rocketbrain.java.coverage.collectTests': false, 'debug.openDebug': 'openOnDebugBreak', 'debug.focusWindowOnBreak': true, 'debug.inlineValues': 'auto', 'workbench.externalBrowser': undefined,
    'diffEditor.hideUnchangedRegions.contextLineCount': 4, 'rocketbrain.java.stepFilters': stepFilters, 'rocketbrain.sshWorkspace.profiles': [],
    'markdown.preview.fontSize': 14, 'markdown.preview.scrollPreviewWithEditor': true, 'markdown.preview.scrollEditorWithPreview': true, 'markdown.editor.drop.enabled': 'smart',
    'html.autoCreateQuotes': true, 'html.autoClosingTags': true, 'editor.linkedEditing': false, 'json.schemaDownload.enable': true, 'json.schemas': [],
    'js/ts.tsserver.experimental.enableProjectDiagnostics': false, 'js/ts.suggestionActions.enabled': true, 'js/ts.tsserver.maxMemory': 3072 }));
  const configurationService = {
    keys: () => ({ default: [...known.keys()] }),
    inspect: key => ({ defaultValue: known.get(key), userValue: values.get(key), workspaceValue: project[key], value: values.get(key) ?? known.get(key) }),
    getValue: key => values.get(key) ?? known.get(key),
    async updateValue(key, value) { writes.push([key, value === undefined ? undefined : JSON.parse(JSON.stringify(value))]); if (value === undefined) values.delete(key); else values.set(key, value); }
  };
  const workbench = createWorkbench(mode, false, 1, [], { configurationService });
  const page = recorded.recordedSettingsPages.find(item => item.path === pagePath && (!item.mode || item.mode === (mode === 'intellij' ? 'java' : 'database')));
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: page ? recorded.recordedPageId(page) : pagePath });
  await flush();
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const all = () => descendants(workbench.root.querySelector('.rb-settings-backdrop').children[0]);
  const everywhere = () => descendants(workbench.root);
  const has = name => element => element.className.split(/\s+/).includes(name) || element.classList.contains(name);
  const heading = () => all().find(has('rb-settings-heading')).textContent;
  const label = name => all().filter(has('rb-dbmisc-box')).find(element => element.children[1].textContent === name);
  const box = name => label(name).children[0];
  const tick = (name, on) => { const item = box(name); assert.equal(item.disabled, false, name); item.checked = on; item.listeners.get('change')({}); };
  const control = name => all().find(element => ['select', 'input'].includes(element.tag) && element.attributes.get('aria-label') === name);
  const button = name => everywhere().find(element => element.tag === 'button' && (element.textContent === name || element.attributes.get('aria-label') === name));
  const apply = async () => { button('Apply').click(); await flush(); await flush(); };
  const classes = () => all().filter(has('rb-dbmisc-table')).find(element => element.attributes.get('aria-label') === 'Classes not stepped into');
  const classRows = () => classes().children.map(row => `${row.attributes.get('aria-selected') === 'true' ? '> ' : ''}${row.children[0].children[0].checked ? '[x]' : '[ ]'} ${row.children[0].children.at(-1).textContent}`);
  const tree = name => all().find(element => element.attributes.get('role') === 'treeitem' && element.attributes.get('aria-label') === name);
  return { workbench, all, everywhere, descendants, has, heading, label, box, tick, control, button, apply, classes, classRows, tree, writes, values };
}

test('the recorded pages have one id each and rows that stay inside the originals\' page', () => {
  const ids = recorded.recordedSettingsPages.map(recorded.recordedPageId);
  assert.equal(new Set(ids).size, ids.length);
  assert.deepEqual([...new Set(recorded.recordedSettingsPages.map(page => page.mode ?? 'both'))].sort(), ['both', 'database', 'java']);
  for (const page of recorded.recordedSettingsPages) {
    const width = page.mode === 'database' ? 625 : 611, name = `${page.mode ?? ''} ${page.path}`;
    const rows = page.rows(width, nothing);
    assert.ok(rows.length, name);
    for (const row of rows) {
      const left = row.left ?? row.at ?? (row.kind === 'heading' ? 0 : 24), right = left + (row.width ?? 0);
      // The narrow lists beside an empty page start at the page's own edge, and Kotlin Compiler is wider than the page in the original too.
      assert.ok(left >= -16 && (right <= width + 7 || page.path.endsWith('Kotlin Compiler')), `${name}: ${JSON.stringify(row).slice(0, 120)}`);
      assert.ok(row.top >= -12 && row.top + (row.height ?? 0) <= page.height, `${name}: ${row.top} of ${page.height}`);
    }
  }
  // Every setting a page changes belongs to a page that exists, so Apply and Revert changes know it.
  for (const name of Object.keys(recorded.recordedPageSettings)) assert.ok(recorded.recordedSettingsPages.some(page => page.path === name), name);
});

test('both modes list the recorded pages, and rows without a setting behind them are disabled', async () => {
  for (const [mode, pages] of [['intellij', ['Build, Execution, Deployment > Compiler > Validation', 'Tools > Startup Tasks', 'Version Control > GitLab', 'Backup and Sync']],
    ['datagrip', ['Tools > Rsync', 'Tools > Build Tools', 'Tools > Web Browsers and Preview', 'Backup and Sync']]]) for (const name of pages) {
    const view = await open(mode, name);
    assert.equal(view.heading(), name.replaceAll(' > ', ' › '));
    const live = view.all().filter(element => ['input', 'select'].includes(element.tag) && !element.disabled && view.has('rb-dbmisc-page')(element.parentElement?.parentElement ?? element));
    if (name !== 'Tools > Web Browsers and Preview') assert.deepEqual(live.map(element => element.attributes.get('aria-label')), [], name);
  }
});

test('the search field of Settings finds a page by the names of its rows', async () => {
  const view = await open('intellij', 'Tools > XPath Viewer');
  const search = view.all().find(element => element.tag === 'input' && element.type === 'search');
  search.value = 'clear output directory'; search.listeners.get('input')({});
  assert.ok(view.tree('Build, Execution, Deployment > Compiler'));
  assert.equal(view.tree('Tools > XPath Viewer'), undefined);
});

test('Debugger: the debug window and focus boxes change Code OSS settings on Apply', async () => {
  for (const [mode, name] of [['intellij', 'Build, Execution, Deployment > Debugger'], ['datagrip', 'Tools > Debugger']]) {
    const view = await open(mode, name);
    assert.deepEqual([view.box('Show debug window on breakpoint').checked, view.box('Focus application on breakpoint').checked], [true, true]);
    assert.equal(view.button('Apply').disabled, true);
    view.tick('Show debug window on breakpoint', false); view.tick('Focus application on breakpoint', false);
    assert.deepEqual(view.writes, [], 'nothing is written before Apply');
    await view.apply();
    assert.deepEqual(view.writes, [['debug.openDebug', 'neverOpen'], ['debug.focusWindowOnBreak', false]]);
    view.tick('Show debug window on breakpoint', true);
    await view.apply();
    assert.equal(view.values.get('debug.openDebug') ?? 'openOnDebugBreak', 'openOnDebugBreak');
  }
  const values = await open('intellij', 'Build, Execution, Deployment > Debugger > Data Views', { 'debug.inlineValues': 'on' });
  assert.equal(values.box('Show values inline').checked, true);
  values.tick('Show values inline', false); await values.apply();
  assert.deepEqual(values.writes, [['debug.inlineValues', 'off']]);
});

test('Coverage: what happens with new data, the window, the Project view and the test folders', async () => {
  const view = await open('intellij', 'Build, Execution, Deployment > Coverage'), choices = ['Show options before applying coverage to the editor', 'Do not apply collected coverage', 'Replace active suites with the new one', 'Add to the active suites'];
  assert.deepEqual(choices.map(name => view.box(name).checked), [true, false, false, false]); assert.deepEqual(['Activate Coverage View', 'Show coverage in the project view', 'Collect coverage in test folders'].map(name => view.box(name).checked), [true, true, false]);
  view.tick('Add to the active suites', true); view.tick('Activate Coverage View', false); view.tick('Collect coverage in test folders', true); await view.apply();
  assert.deepEqual(view.writes, [['rocketbrain.java.coverage.whenGathered', 'add'], ['rocketbrain.java.coverage.activateView', false], ['rocketbrain.java.coverage.collectTests', true]]);
  // DataGrip shows the page too, but has nothing to measure.
  const database = await open('datagrip', 'Tools > Coverage'); assert.equal(database.box('Activate Coverage View').disabled, true);
});

test('Diff & Merge: the Context lines slider moves between the numbers and stops before Disable', async () => {
  const view = await open('datagrip', 'Tools > Diff & Merge'), slider = view.control('Context lines');
  assert.deepEqual([slider.value, slider.attributes.get('aria-valuetext'), slider.disabled], ['2', '4', false]);
  slider.value = '3'; slider.listeners.get('input')({});
  assert.equal(slider.attributes.get('aria-valuetext'), '8');
  slider.value = '4'; slider.listeners.get('input')({});
  assert.equal(slider.value, '3');
  await view.apply();
  assert.deepEqual(view.writes, [['diffEditor.hideUnchangedRegions.contextLineCount', 8]]);
  assert.equal((await open('intellij', 'Tools > Diff & Merge', { 'diffEditor.hideUnchangedRegions.contextLineCount': 3 })).control('Context lines').value, '2');
});

test('Web Browsers and Preview: Default Browser picks the system\'s browser, the first listed one or a path', async () => {
  const view = await open('intellij', 'Tools > Web Browsers and Preview');
  const combo = () => view.control('Default Browser:'), field = () => view.control('Path to the default browser');
  assert.deepEqual([combo().value, combo().children.map(option => option.value), field().disabled], ['System default', ['System default', 'First listed', 'Custom path'], true]);
  const choose = value => { combo().value = value; combo().listeners.get('change')({}); };
  choose('Custom path');
  assert.equal(field().disabled, false, 'the path can be typed once Custom path is chosen');
  field().value = 'C:\\Tools\\browser.exe'; field().listeners.get('input')({});
  await view.apply();
  assert.deepEqual(view.writes, [['workbench.externalBrowser', 'C:\\Tools\\browser.exe']]);
  choose('First listed');
  assert.equal(field().disabled, true);
  await view.apply();
  assert.deepEqual(view.writes.at(-1), ['workbench.externalBrowser', 'chrome']);
  const custom = await open('datagrip', 'Tools > Web Browsers and Preview', { 'workbench.externalBrowser': 'C:\\Tools\\browser.exe' });
  assert.deepEqual([custom.control('Default Browser:').value, custom.control('Path to the default browser').value], ['Custom path', 'C:\\Tools\\browser.exe']);
});

test('Stepping: the list of classes can be switched off, unticked, removed from and added to', async () => {
  const view = await open('intellij', 'Build, Execution, Deployment > Debugger > Stepping');
  assert.deepEqual(view.classRows(), stepFilters.skipClasses.map(name => `[x] ${name}`));
  assert.deepEqual([view.button('Remove').disabled, view.button('Add').disabled], [true, false]);
  view.classes().children[1].listeners.get('click')({});
  assert.equal(view.classRows()[1], '> [x] java.*');
  view.button('Remove').click();
  assert.equal(view.classRows()[1], '> [x] javax.*');
  const tick = view.classes().children[0].children[0].children[0]; tick.checked = false; tick.listeners.get('change')({});
  assert.equal(view.classRows()[0], '> [ ] com.sun.*');
  await view.apply();
  assert.deepEqual(view.writes, [['rocketbrain.java.stepFilters', { skipSynthetics: true, skipClasses: stepFilters.skipClasses.filter(name => name !== 'java.*'), inactiveClasses: ['com.sun.*'] }]]);
  // The list's own box turns all of it off and leaves the list as it is.
  view.tick('Do not step into the classes', false);
  assert.equal(view.button('Add').disabled, true);
  assert.equal(view.box('Do not step into the classes').checked, false);
  view.tick('Skip constructors', true);
  await view.apply();
  assert.deepEqual([view.writes.at(-1)[1].useSkipClasses, view.writes.at(-1)[1].skipConstructors, view.writes.at(-1)[1].skipClasses.length], [false, true, stepFilters.skipClasses.length - 1]);
});

test('Stepping: Add opens the two choices, and New Filter takes a class name or a pattern', async () => {
  const view = await open('intellij', 'Build, Execution, Deployment > Debugger > Stepping');
  const menu = () => view.everywhere().filter(view.has('rb-recorded-menu-item'));
  const find = name => view.everywhere().find(view.has(name));
  const key = (target, name) => target.listeners.get('keydown')({ key: name, target, preventDefault() {}, stopPropagation() {} });
  view.button('Add').click();
  assert.deepEqual(menu().map(item => [item.children[1].textContent, item.disabled]), [['Add Class…', true], ['Add Pattern…', false]]);
  key(find('rb-recorded-menu-shade'), 'Escape');
  assert.equal(menu().length, 0);
  view.button('Add').click(); menu()[1].click();
  assert.equal(menu().length, 0);
  const field = () => view.descendants(find('rb-recorded-filter-dialog')).find(element => element.tag === 'input');
  field().value = 'no good'; view.button('OK') && view.descendants(find('rb-recorded-filter-dialog')).find(element => element.textContent === 'OK').click();
  assert.match(view.descendants(find('rb-recorded-filter-dialog')).find(view.has('rb-settings-status')).textContent, /class name/);
  field().value = ' demo.generated.* '; key(find('rb-todo-child-backdrop'), 'Enter');
  assert.equal(find('rb-recorded-filter-dialog'), undefined);
  assert.equal(view.classRows().at(-1), '> [x] demo.generated.*');
  // Escape leaves the list alone.
  view.button('Add').click(); menu()[1].click(); key(find('rb-todo-child-backdrop'), 'Escape');
  assert.equal(view.classRows().length, stepFilters.skipClasses.length + 1);
  assert.deepEqual(['demo.Main', 'demo.*', '*.Generated', 'demo.Main$Inner', 'a.*.b', '', 'x y', '*'].map(recorded.isClassPattern), [true, true, true, true, false, false, false, false]);
});

test('SSH Configurations lists the workspace\'s SSH profiles and a line of Groovy Compiler leads to Java Compiler', async () => {
  const ssh = await open('datagrip', 'Tools > SSH Configurations', { 'rocketbrain.sshWorkspace.profiles': [{ id: 'build', host: 'build.example', user: 'dev', root: '/srv', knownHostsPath: 'C:\\known' }] });
  assert.deepEqual(ssh.all().filter(ssh.has('rb-dbmisc-cell')).map(cell => cell.textContent), ['dev@build.example:22']);
  const groovy = await open('intellij', 'Build, Execution, Deployment > Compiler > Groovy Compiler');
  const line = groovy.all().find(groovy.has('rb-dbmisc-open'));
  assert.deepEqual([line.attributes.get('role'), line.tabIndex], ['link', 0]);
  line.listeners.get('click')({});
  assert.equal(groovy.heading(), 'Build, Execution, Deployment › Compiler › Java Compiler');
});

test('Markdown: the font size and both directions of the scrolling are Code OSS settings, in both modes', async () => {
  for (const [mode, name] of [['intellij', 'Languages & Frameworks > Markdown'], ['datagrip', 'Languages > Markdown']]) {
    const view = await open(mode, name), size = view.control('Preview font size:');
    assert.deepEqual([size.value, size.disabled, view.box('Sync scroll in the editor and preview').checked, view.box('Align table cells visually').disabled], ['14', false, true, true]);
    size.value = '18'; size.listeners.get('change')({});
    view.tick('Sync scroll in the editor and preview', false);
    await view.apply();
    assert.deepEqual(view.writes, [['markdown.preview.fontSize', 18], ['markdown.preview.scrollPreviewWithEditor', false], ['markdown.preview.scrollEditorWithPreview', false]]);
    const line = view.all().filter(view.has('rb-dbmisc-open')).at(-1);
    line.listeners.get('click')({});
    assert.equal(view.heading(), 'Editor › General › Smart Keys › Markdown');
    view.tick('Insert links to images or files on drag-and-drop', false);
    await view.apply();
    assert.deepEqual(view.writes.at(-1), ['markdown.editor.drop.enabled', 'never']);
  }
});

test('TypeScript: errors, suggestions and the memory limit, with 1024 MB more on its link', async () => {
  const view = await open('intellij', 'Languages & Frameworks > TypeScript'), memory = () => view.control('Memory limit in MB');
  assert.deepEqual([view.box('Show project errors').checked, view.box('Show suggestions').checked, memory().value], [false, true, '3072']);
  const link = () => view.all().find(element => view.has('rb-dbmisc-open')(element) && element.textContent === 'Add 1024 MB');
  assert.deepEqual([link().attributes.get('role'), link().tabIndex], ['button', 0]);
  link().listeners.get('click')({});
  assert.equal(memory().value, '4096');
  link().listeners.get('keydown')({ key: 'Enter', preventDefault() {} });
  assert.equal(memory().value, '5120');
  memory().value = 'much'; memory().listeners.get('input')({});
  view.tick('Show project errors', true); view.tick('Show suggestions', false);
  await view.apply();
  assert.deepEqual(view.writes, [['js/ts.tsserver.maxMemory', 5120], ['js/ts.tsserver.experimental.enableProjectDiagnostics', true], ['js/ts.suggestionActions.enabled', false]]);
});

test('HTML/CSS Smart Keys and Remote JSON Schemas change Code OSS settings', async () => {
  const html = await open('intellij', 'Editor > General > Smart Keys > HTML/CSS');
  html.tick("Add quotes for attribute value on typing '=' and attribute completion", false); html.tick("Auto-close tag on typing '</'", false); html.tick("Simultaneous '<tag></tag>' editing", true);
  await html.apply();
  assert.deepEqual(html.writes, [['html.autoCreateQuotes', false], ['html.autoClosingTags', false], ['editor.linkedEditing', true]]);
  const schemas = await open('datagrip', 'Languages > Schemas and DTDs > Remote JSON Schemas');
  schemas.tick('Allow downloading JSON Schemas from remote sources', false);
  await schemas.apply();
  assert.deepEqual(schemas.writes, [['json.schemaDownload.enable', false]]);
});

test('the SQL page of Smart Keys turns its two rules', async () => {
  const view = await open('datagrip', 'Editor > General > Smart Keys > SQL'); view.tick('Insert string concatenation on Enter', false); view.tick('Close code blocks on Enter', false); await view.apply();
  assert.deepEqual(view.writes, [['rocketbrain.editor.smartKeys.sqlConcatenation', false], ['rocketbrain.editor.smartKeys.sqlCloseBlocks', false]]);
});

test('JSON Schema Mappings lists the mappings of the project and the user by the names of their schemas', async () => {
  const names = view => view.all().filter(view.has('rb-dbmisc-cell')).map(cell => cell.textContent);
  assert.deepEqual(names(await open('intellij', 'Languages & Frameworks > Schemas and DTDs > JSON Schema Mappings')), []);
  const view = await open('datagrip', 'Languages > Schemas and DTDs > JSON Schema Mappings', { 'json.schemas': [{ fileMatch: ['*.build.json', 'build.json'], url: './build.schema.json' }, { url: 'https://example.com/plain.json' }, { fileMatch: ['inline.json'], schema: { type: 'object' } }, 4] },
    { 'json.schemas': [{ fileMatch: ['${workspaceFolder}/data.json'], url: 'http://json-schema.org/draft-07/schema#' }, { fileMatch: ['${workspaceFolder}/conf/app.json'], url: 'https://www.schemastore.org/tsconfig' }, { fileMatch: ['${workspaceFolder}/check.json'], schema: {} }] });
  // The project's come first, as the JSON Schema widget named them; a file left without a schema is "No JSON schema".
  assert.deepEqual(names(view), ['JSON Schema 7', 'TSConfig', 'No JSON schema', 'build.schema.json', 'plain.json', 'inline.json']);
  assert.equal(recorded.jsonSchemaName({ url: 'https://example.com/a/' }), 'a');
});

test('the AI pages show no server, tool or skill, because Rocketbrain has none', async () => {
  for (const [name, text] of [['AI > Air > MCP Servers', 'No servers yet'], ['AI > MCP Server > Exposed Tools', '0 enabled, 0 router-only'], ['AI > Skills', 'No skills installed']]) for (const mode of ['intellij', 'datagrip']) {
    const view = await open(mode, name);
    assert.equal(view.heading(), name.replaceAll(' > ', ' › '));
    assert.ok(view.all().some(element => element.textContent === text), name);
  }
});

test('CSV Formats is under Tools in IntelliJ IDEA mode', async () => {
  const view = await open('intellij', 'csv-formats-java');
  assert.equal(view.heading(), 'Tools › CSV Formats');
  assert.ok(view.tree('Tools > CSV Formats'));
});

const runtime = browserRuntime();
test('the recorded pages keep their names whole and their controls apart in a real page', { skip: runtime.skip }, async t => {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 900, height: 900 } });
  const bundle = require('esbuild').buildSync({ stdin: { contents: `export { createDatabaseMiscPage } from './rocketbrainDatabaseMiscPages';
    export { recordedSettingsPages } from './rocketbrainRecordedPages';`, resolveDir: workbenchDir, loader: 'ts' }, bundle: true, format: 'iife', globalName: 'rb', write: false }).outputFiles[0].text;
  await page.setContent(`<div class="monaco-workbench rb-workbench" style="font: 13px/1.4 'Segoe UI', sans-serif"><div class="rb-settings-content" style="position: relative; width: 640px"></div></div>`);
  await page.addStyleTag({ content: fs.readFileSync(path.join(workbenchDir, 'rocketbrainWorkbench.css'), 'utf8') });
  await page.addScriptTag({ content: bundle });
  const problems = await page.evaluate(() => {
    const host = { element(tag, className) { const item = document.createElement(tag); if (className) item.className = className; return item; } };
    const content = document.querySelector('.rb-settings-content'), found = [];
    const nothing = { content, value: () => undefined, stage() {}, redraw() {}, state: { classRow: -1, customBrowser: false } };
    for (const recordedPage of window.rb.recordedSettingsPages) {
      const width = recordedPage.mode === 'database' ? 625 : 611;
      window.rb.createDatabaseMiscPage(host, { content, title: recordedPage.path, className: 'rb-dbmisc-recorded', height: recordedPage.height,
        rows: () => recordedPage.rows(width, nothing), value: () => undefined, stage() {} }).render();
      const root = content.querySelector('.rb-dbmisc-page'), origin = root.getBoundingClientRect();
      const name = `${recordedPage.mode ?? ''} ${recordedPage.path}`;
      for (const item of root.querySelectorAll('.rb-dbmisc-name, .rb-dbmisc-button, .rb-dbmisc-note-text'))
        if (item.scrollWidth > item.clientWidth + 1 && item.clientWidth > 0) found.push(`${name}: "${item.textContent}" is cut`);
      // The chosen radio button has its dot although it is disabled (0.289.0 drew all of them as the same light circle).
      const dot = [...root.querySelectorAll('.rb-dbmisc-radio > input')].filter(item => (getComputedStyle(item).backgroundImage !== 'none') !== item.checked);
      if (dot.length) found.push(`${name}: ${dot.length} radio buttons do not show whether they are chosen`);
      const boxes = [...root.querySelectorAll(':scope > .rb-dbmisc-box, :scope > .rb-dbmisc-button, :scope > .rb-dbmisc-combo, :scope > .rb-dbmisc-field, :scope > .rb-dbmisc-text, :scope > .rb-dbmisc-comment, :scope > .rb-dbmisc-frame')]
        .map(item => ({ text: item.getAttribute('aria-label') ?? item.textContent.slice(0, 40), rect: item.getBoundingClientRect() }));
      for (const [index, one] of boxes.entries()) for (const two of boxes.slice(index + 1)) {
        const across = Math.min(one.rect.right, two.rect.right) - Math.max(one.rect.left, two.rect.left), down = Math.min(one.rect.bottom, two.rect.bottom) - Math.max(one.rect.top, two.rect.top);
        if (across > 3 && down > 6) found.push(`${name}: "${one.text}" and "${two.text}" overlap by ${Math.round(across)}×${Math.round(down)} at ${Math.round(two.rect.top - origin.top)}`);
      }
    }
    return found;
  });
  assert.deepEqual(problems, []);
});
