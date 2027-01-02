'use strict';

// The chosen row of Problems (desktop/workbench/rocketbrainProblemsPreview.ts, docs/desktop-05910-problems-preview.md): the editor beside the
// tree, the single click, the buttons of Project Errors and the words of an empty list.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const esbuild = require('esbuild');
const { browserRuntime } = require('./helpers/browser-runtime');

const runtime = browserRuntime(), workbench = path.resolve(__dirname, '../desktop/workbench');
const bundle = () => esbuild.buildSync({ stdin: { resolveDir: workbench, loader: 'ts', contents: "export * from './rocketbrainFilesHeader.ts'; export * from './rocketbrainProblemsPreview.ts';" }, bundle: true, format: 'iife', globalName: 'rb', write: false }).outputFiles[0].text;

async function open(t, stored) {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true }); t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1400, height: 850 } });
  await page.setContent(`<!DOCTYPE html><style>body { margin: 0 } .part { position: absolute; left: 49px; right: 49px; top: 633px; } .part > .title { display: flex; align-items: center; height: 41px; } .monaco-list-row { height: 24px; }</style>
    <main class="monaco-workbench rb-workbench"><section class="part panel pane-composite-part"><header class="composite title"><div class="title-label"><h2>Problems</h2></div>
    <button class="rb-tool-header-options" aria-label="Options"></button><button class="rb-tool-header-hide" aria-label="Hide"></button></header>
    <div class="pane"><div class="pane-body markers-panel" style="height: 170px"><div class="markers-panel-container"><div class="message-box-container" style="display: none; height: 170px"></div><div class="tree" tabindex="0" style="height: 100%"></div></div></div></div></section></main>`);
  await page.addStyleTag({ content: fs.readFileSync(path.join(workbench, 'rocketbrainWorkbench.css'), 'utf8') }); await page.addScriptTag({ content: bundle() });
  await page.evaluate(stored => {
    const emitter = () => { const listeners = new Set(), event = listener => { listeners.add(listener); return { dispose: () => listeners.delete(listener) }; }; event.fire = () => [...listeners].forEach(listener => listener()); event.count = () => listeners.size; return event; };
    const uri = name => ({ scheme: name.startsWith('chat:') ? 'inmemory' : 'file', toString: () => 'file:///' + name }), spot = (name, line, severity = 8) => ({ resource: uri(name), startLineNumber: line, startColumn: 5, endLineNumber: line, endColumn: 9, severity, message: name + line });
    const problems = window.problems = [spot('Broken.java', 6), spot('Broken.java', 50), spot('Broken.java', 3, 4), spot('Other.java', 4)];
    const element = document.querySelector('.tree'), filters = { onDidChange: emitter() }, log = window.log = []; let focus = [], rows = [];
    for (const [key, value] of Object.entries({ activeFile: true, showErrors: true, showWarnings: true, showInfos: true })) { let now = value; Object.defineProperty(filters, key, { get: () => now, set: next => { now = next; filters.onDidChange.fire(); } }); }
    const editor = window.editor = { activeEditor: { resource: uri('Broken.java'), getName: () => 'Broken.java' }, onDidActiveEditorChange: emitter() };
    window.draw = () => {
      const files = Map.groupBy(window.problems, item => String(item.resource)); rows = [...files].map(([, items]) => ({ element: { resource: items[0].resource }, children: items.map(marker => ({ element: { marker, resource: marker.resource }, children: [] })) }));
      element.replaceChildren(...rows.flatMap(row => [row, ...row.children]).map(row => { const div = document.createElement('div'); div.className = 'monaco-list-row'; div.textContent = row.element.marker?.message ?? String(row.element.resource); div.innerHTML = '<span class="monaco-tl-twistie">›</span><span class="text">' + div.textContent + '</span>'; div.addEventListener('mousedown', () => element.focus()); div.addEventListener('click', () => window.pick(row.element)); return div; }));
    };
    window.pick = next => { focus = next ? [next] : []; tree.onDidChangeFocus.fire(); }; window.at = (file, index) => index === undefined ? rows[file]?.element : rows[file].children[index].element;
    const tree = window.widget = { getHTMLElement: () => element, getNode: () => ({ children: rows }), getFocus: () => focus, setFocus() {}, setSelection() {}, reveal() {}, onDidChangeFocus: emitter(), expandAll: () => log.push('expand') };
    const view = window.view = { filters, widget: tree, element: document.querySelector('.pane'), editorService: editor, collapseAll: () => log.push('collapse'), openFileAtElement(element, keep, beside, pinned) { log.push(['itself', this === view, element, keep, beside, pinned].join(' ')); return true; },
      markerService: { read: ({ resource, severities }) => window.problems.filter(item => (!resource || String(resource) === String(item.resource)) && (!severities || item.severity === severities)), onMarkerChanged: emitter() } };
    window.commands = {}; window.tab = false; window.kept = stored ?? null;
    window.connect = (project = 'shop', mode = 'java') => window.rb.connectProblems({ project, mode: () => mode, say: error => log.push('error ' + error), run: command => log.push(command), command: (id, run) => { window.commands[id] = run; return { dispose: () => delete window.commands[id] }; },
      read: () => window.kept, write: (key, value) => { window.kept = value; }, previewTab: value => { if (value !== undefined) window.tab = value; return window.tab; },
      preview: box => { const text = document.createElement('textarea'); box.append(text); return { show: place => { text.value = place ? place.uri + ':' + place.line : ''; log.push('show ' + text.value); }, dispose: () => { text.remove(); log.push('gone'); } }; },
      open: (place, preview, keep) => { log.push([preview ? 'preview' : 'open', place.uri, place.line ?? '', keep ? 'keep' : 'go'].join(' ')); } });
    window.show = (follow, mode = 'java') => window.rb.updateProblemsHeader(document.querySelector('.rb-tool-header-options'), follow && view, follow && { run: id => log.push(id), mode, follow });
    window.draw(); window.follow = window.connect(); window.show(window.follow);
  }, stored);
  const log = () => page.evaluate(() => window.log.splice(0)), row = name => page.locator('.monaco-list-row .text').filter({ hasText: new RegExp('^' + name + '$', 'u') });
  return { page, log, row, button: name => page.getByRole('button', { name }), boxes: () => page.evaluate(() => ['.markers-panel-container', '.rb-problems-preview'].map(name => { const box = document.querySelector(name)?.getBoundingClientRect(); return box && [Math.round(box.left), Math.round(box.right)]; })) };
}

test('Open Editor Preview shows the chosen problem beside the tree and keeps its text while it is edited', { skip: runtime.skip }, async t => {
  const { page, log, row, button, boxes } = await open(t), preview = button('Open Editor Preview');
  assert.equal(await preview.isDisabled(), true, 'nothing is chosen yet'); assert.deepEqual(await page.evaluate(() => ['single', 'tab', 'preview', 'plain', 'any'].filter(name => window.follow.option(name))), ['plain']);
  await row('Broken.java50').click(); assert.equal(await preview.isDisabled(), false); assert.deepEqual(await log(), [], 'one click only chooses');
  await preview.click(); assert.deepEqual([await log(), await preview.getAttribute('aria-pressed'), await boxes()], [['show file:///Broken.java:50'], 'true', [[87, 699], [700, 1351]]]);
  await row('Broken.java6').click(); await row('Broken.java6').click(); assert.deepEqual(await log(), ['show file:///Broken.java:6'], 'the editor above stays as it is');
  await row('file:///Broken.java').click(); assert.deepEqual(await log(), [], 'the row of the same file changes nothing'); await row('file:///Other.java').click(); assert.deepEqual(await log(), ['show file:///Other.java:1']);
  await row('Broken.java50').click(); await log(); await page.locator('.rb-problems-preview textarea').focus();
  // The problems move while the text is typed, and Code OSS then chooses the first row.
  await page.evaluate(() => { window.problems[1].startLineNumber = 51; window.draw(); window.pick(window.at(0, 0)); }); assert.deepEqual(await log(), []);
  await page.evaluate(() => { document.activeElement.blur(); window.pick(window.at(0, 1)); }); assert.deepEqual(await log(), [], 'only the user moves the preview');
  // The file has no problems any more.
  await page.evaluate(() => { window.problems = window.problems.slice(3); window.draw(); window.pick(undefined); }); assert.deepEqual(await log(), ['show ']);
  assert.equal(await preview.isDisabled(), false, 'it can still be closed');
  const line = await page.locator('.rb-problems-preview').boundingBox(); await page.mouse.move(line.x - 1, 760); await page.mouse.down(); await page.mouse.move(1025.5, 760); await page.mouse.up();
  assert.deepEqual([(await boxes())[1], JSON.parse(await page.evaluate(() => window.kept))], [[1026, 1351], { shop: { single: false, preview: true, share: 0.75, severity: true, name: false, grouped: false } }]);
  await preview.click(); assert.deepEqual([await log(), await boxes()], [['gone'], [[87, 1351], undefined]]);
  // Another start of the project has what was chosen, another project has its own.
  await row('Other.java4').click(); await preview.click(); await page.evaluate(() => { window.show(); window.follow.dispose(); }); assert.deepEqual(await log(), ['show file:///Other.java:4', 'gone']);
  assert.deepEqual(await page.evaluate(() => [Object.keys(window.commands), window.connect('shop').option('preview'), window.connect('bank').option('preview'), window.widget.onDidChangeFocus.count()]), [[], true, false, 0]);
});

test('one click and the arrow keys open the place above, in the preview tab while that is on', { skip: runtime.skip }, async t => {
  const { page, log, row, button } = await open(t);
  await page.evaluate(() => window.commands['rocketbrain.desktop.problems.single']()); await row('Broken.java50').click(); assert.deepEqual(await log(), ['open file:///Broken.java 50 keep']);
  await page.keyboard.press('ArrowDown'); assert.deepEqual(await log(), ['open file:///Broken.java 50 keep']);
  await page.keyboard.press('a'); await page.keyboard.press('Control+ArrowDown'); await row('Broken.java50').click({ modifiers: ['Control'] }); await page.locator('.monaco-tl-twistie').first().click(); await row('file:///Other.java').click(); assert.deepEqual(await log(), []);
  await page.evaluate(() => { window.commands['rocketbrain.desktop.problems.single'](); window.commands['rocketbrain.desktop.problems.tab'](); });
  assert.deepEqual(await page.evaluate(() => [window.tab, window.follow.option('single'), window.follow.option('tab')]), [true, false, true]); await row('Other.java4').click(); assert.deepEqual(await log(), ['preview file:///Other.java 4 keep']);
  // The preview editor takes over from the click.
  await button('Open Editor Preview').click(); await row('Broken.java6').click(); assert.deepEqual([await log(), await page.evaluate(() => window.follow.option('plain'))], [['show file:///Other.java:4', 'show file:///Broken.java:6'], false]);
  assert.deepEqual(await page.evaluate(async () => { const run = window.commands['rocketbrain.desktop.openPreviewTab']; return [await run({ uri: 'file:///a%20b.txt', preserveFocus: true }), await run({ uri: 3 }), await run()]; }), [true, false, false]);
  assert.deepEqual(await log(), ['preview file:///a%20b.txt  keep']);
});

test('an arrow key only chooses for Code OSS, which still opens a row by Enter, by a double click and to the side', { skip: runtime.skip }, async t => {
  const { page, log } = await open(t), ask = () => page.evaluate(() => [[1, true, false, false], [2, false, false, true], [3, true, true, false]].map(given => window.view.openFileAtElement(...given)));
  assert.deepEqual([await ask(), await log()], [[false, true, true], ['itself true 2 false false true', 'itself true 3 true true false']]);
  // Without the window's own way of opening nothing is held back.
  await page.evaluate(() => window.show(undefined)); assert.deepEqual([await ask(), (await log()).length], [[true, true, true], 3]);
});

test('Project Errors counts the errors of all files, opens and closes its rows and says when it is empty', { skip: runtime.skip }, async t => {
  const { page, log, button } = await open(t, '[broken'), tabs = () => page.evaluate(() => [...document.querySelectorAll('.rb-problems-tab')].map(tab => tab.getAttribute('aria-label')));
  await page.evaluate(() => { const [first] = window.problems; window.problems.push({ ...first, resource: { scheme: 'inmemory', toString: () => 'inmemory:1' } }); window.view.markerService.onMarkerChanged.fire(); });
  assert.deepEqual(await tabs(), ['File 3', 'Project Errors 3'], 'a text without a file does not count'); await page.getByRole('tab', { name: 'Project Errors' }).click();
  await button('Expand All').click(); await button('Collapse All').click(); assert.deepEqual(await log(), ['expand', 'collapse']);
  const said = (html, isShown = true) => page.evaluate(([html, isShown]) => new Promise(resolve => { const box = document.querySelector('.message-box-container'); box.style.display = isShown ? 'block' : 'none'; box.innerHTML = html; requestAnimationFrame(() => resolve(box.innerText)); }), [html, isShown]);
  const hidden = '<span>Nothing fits. </span><a class="messageAction">Clear Filters</a>'; assert.equal(await said(hidden), 'Nothing fits.\nClear Filters', 'there are errors, which a filter hides');
  await page.evaluate(() => { window.problems = window.problems.filter(item => item.severity !== 8); window.view.markerService.onMarkerChanged.fire(); }); assert.deepEqual(await tabs(), ['File 1', 'Project Errors']);
  assert.equal(await said(hidden), 'The project has no known errors.\nBuild Project (Ctrl+F9) or Inspect Code…'); await button('Build Project').click(); await button('Inspect Code…').click(); assert.deepEqual(await log(), ['rocketbrain.java.workbench.build', 'rocketbrain.java.inspectCode']);
  await page.getByRole('tab', { name: 'File 1' }).click(); assert.equal(await said(hidden), 'Nothing fits.\nClear Filters', 'the open file has a warning'); assert.equal(await said('<span>None.</span>'), 'Broken.java has no problems.');
  // DataGrip has no build.
  await page.evaluate(() => { window.show(); window.follow.dispose(); window.follow = window.connect('shop', 'database'); window.show(window.follow, 'database'); }); await page.getByRole('tab', { name: 'Project Errors' }).click(); assert.equal(await said('<span>None.</span>'), 'The project has no known errors.');
});

test('Sort By and Group by Inspection go to the tree and are kept for the project', { skip: runtime.skip }, async t => {
  const { page, log } = await open(t), rows = () => page.evaluate(() => window.rb.problemsViewOptions(window.view, 'java', window.follow).slice(7).map(row => row === '-' ? '-' : row.caption ?? `${row.checked ? '✓' : ''}${row.title}`)), press = title => page.evaluate(title => window.rb.problemsViewOptions(window.view, 'java', window.follow).find(row => row.title === title).run(), title);
  await page.evaluate(() => { const run = []; window.orders = run; window.view.refreshPanel = () => run.push('refresh'); const connect = window.connect; window.connect = (...args) => { const made = window.rb.connectProblems; window.rb = { ...window.rb, connectProblems: host => made({ ...host, run: (command, ...rest) => { run.push([command, ...rest]); } }) }; const follow = connect(...args); window.rb = { ...window.rb, connectProblems: made }; return follow; }; window.follow.dispose(); window.follow = window.connect(); window.show(undefined); window.show(window.follow); });
  const orders = () => page.evaluate(() => window.orders.splice(0)), sent = (severity, name, grouped) => [['rocketbrain.desktop.problems.rows', { severity, name, grouped }], 'refresh']; await log();
  assert.deepEqual((await orders()).filter(Array.isArray), [], 'nothing is said as long as all is as at first'); assert.deepEqual(await rows(), ['Sort By', '✓Severity', 'Name', '-', 'Group by Inspection'].slice(-(await rows()).length));
  await press('Severity'); assert.deepEqual(await orders(), sent(false, false, false)); await press('Name'); await press('Group by Inspection'); await orders(); assert.deepEqual((await rows()).slice(-4), ['Severity', '✓Name', '-', '✓Group by Inspection']);
  // The next session says it to the tree by itself.
  await page.evaluate(() => { window.follow.dispose(); window.show(undefined); window.follow = window.connect(); window.show(window.follow); }); assert.deepEqual((await orders()).filter(Array.isArray), sent(false, true, true).slice(0, 1)); await page.evaluate(() => { window.follow.dispose(); window.follow = window.connect('other'); window.show(undefined); window.show(window.follow); }); assert.deepEqual((await rows()).slice(-4), ['✓Severity', 'Name', '-', 'Group by Inspection']);
});
