'use strict';

// Code vision and the annotations (desktop/workbench/rocketbrainCodeVision.ts) on a small stand-in for the editor, in a browser.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { buildSync } = require('esbuild');
const { browserRuntime } = require('./helpers/browser-runtime');
const { DEFAULTS, JAVA_EXCLUDED } = require('../src/inlay-hint-settings');

const workbenchDir = path.join(__dirname, '..', 'desktop', 'workbench');
const bundle = options => buildSync({ stdin: { contents: "export * from './rocketbrainCodeVision'; export { showRecordedMenu } from './rocketbrainToolWindowLayouts'; export { setEditorInset } from './rocketbrainEditorBanner'; export { arrangeAddBreakpointRows, intellijContextMenuSpec, datagripContextMenuSpec } from './rocketbrainTitlebarMenu';", resolveDir: workbenchDir, loader: 'ts' },
  bundle: true, write: false, ...options }).outputFiles[0].text;
const module_ = { exports: {} };
new Function('module', 'exports', bundle({ format: 'cjs', platform: 'node' }))(module_, module_.exports);
const { visionParts, visionMovedLine, readAnnotateState, annotateName, annotateDate, annotateMoved, setEditorInset, arrangeAddBreakpointRows, intellijContextMenuSpec, datagripContextMenuSpec } = module_.exports;
const runtime = browserRuntime();

test('the parts of a declaration keep their order, their place and the number the page allows', () => {
  const item = { author: 'Kim +1', text: { usages: '2 usages', inheritors: '1 override' } }, texts = list => list.map(part => part.text), parts = options => { const { beside, above } = visionParts(item, { ...DEFAULTS, ...options }); return [texts(beside), texts(above)]; };
  assert.deepEqual(parts({}), [['2 usages', '1 override', 'Kim +1'], []]);
  assert.deepEqual(parts({ 'vision.position': 'top', 'vision.author.position': 'right' }), [['Kim +1'], ['2 usages', '1 override']]);
  assert.deepEqual(parts({ 'vision.beside': 1 }), [['2 usages'], []]);
  assert.deepEqual(parts({ 'vision.usages': false, 'vision.inheritors.position': 'top', 'vision.above': 0 }), [['Kim +1'], []]);
  assert.deepEqual(visionParts({ author: '', text: { usages: '', inheritors: '' } }, DEFAULTS), { beside: [], above: [] });
});

test('hints and commits stay with their lines while the text is edited', () => {
  const change = (a, b, c, d, text) => ({ range: { startLineNumber: a, startColumn: b, endLineNumber: c, endColumn: d }, text });
  assert.equal(visionMovedLine(5, [change(2, 1, 2, 1, 'x\n')]), 6);
  assert.equal(visionMovedLine(5, [change(5, 9, 5, 9, '\n  y')]), 5);
  assert.equal(visionMovedLine(5, [change(5, 1, 5, 1, '\n')]), 6);
  assert.equal(visionMovedLine(5, [change(2, 1, 4, 1, '')]), 3);
  assert.equal(visionMovedLine(5, [change(4, 1, 5, 4, '')]), 0);
  assert.equal(visionMovedLine(5, [change(7, 1, 7, 1, 'z\n'), change(1, 1, 1, 1, 'a\nb\n')]), 7);
  assert.deepEqual(annotateMoved([0, 1, 2], [change(2, 3, 2, 3, '\n')]), [0, 1, -1, 2]);
  assert.deepEqual(annotateMoved([0, 1, 2, 3], [change(1, 4, 3, 1, '')]), [0, 3]);
});

test('one line map serves all declarations of a reformatted file, through replacements and undo', () => {
  const { visionLineMap } = module_.exports;
  const edit = (startLineNumber, startColumn, endLineNumber, endColumn, text) => ({ range: { startLineNumber, startColumn, endLineNumber, endColumn }, text });
  const changes = [edit(2, 2, 4, 1, '\r\n'), edit(4, 9, 5, 3, ''), edit(5, 8, 8, 1, '\n\n'), edit(8, 1, 8, 1, '\n'), edit(8, 6, 8, 9, '\n')];
  const lines = [1, 2, 3, 4, 5, 6, 7, 8, 9];
  assert.deepEqual(lines.map(visionLineMap(changes.reverse())), [1, 2, 0, 3, 0, 0, 0, 6, 8]);
  const edits = [], undo = [];
  let reads = 0;
  for (let i = 0; i < 1500; ++i) {
    for (let column = 2; column <= 17; column++) {
      const change = edit(i + 1, column, i + 1, column, '');
      Object.defineProperty(change, 'text', { get() { ++reads; return column <= 7 ? '\n    ' : ' '; } });
      edits.push(change);
    }
    undo.push(edit(7 * i + 1, 2, 7 * i + 7, 5, ''));
  }
  const move = visionLineMap(edits), back = visionLineMap(undo);
  for (let i = 0; i < 1500; ++i) {
    assert.equal(move(i + 1), i * 7 + 1);
    assert.equal(back(move(i + 1)), i + 1);
  }
  assert.equal(reads, edits.length);
});

test('names and dates of the column, and the state it keeps', () => {
  const name = (author, names) => annotateName({ author, email: 'gvd@example.invalid' }, names);
  assert.deepEqual(['initials', 'last', 'first', 'full', 'email'].map(names => name('Gamma van Dyke', names)), ['GVD', 'Dyke', 'Gamma', 'Gamma van Dyke', 'gvd@example.invalid']);
  assert.deepEqual([name('Solo', 'initials'), name('Solo', 'last'), name('홍 길동', 'last')], ['S', 'Solo', '길동']);
  const now = new Date(), noon = days => new Date(now.getFullYear(), now.getMonth(), now.getDate() - days, 12).getTime() / 1000;
  assert.deepEqual([annotateDate(noon(0)), annotateDate(noon(1))], ['Today', 'Yesterday']);
  assert.match(annotateDate(noon(40)), /^\d/);
  const initial = readAnnotateState(null);
  assert.deepEqual([initial.date, initial.author, initial.revision, initial.number, initial.colors, initial.names, initial.whitespace], [true, true, false, false, 'order', 'last', true]);
  assert.deepEqual(readAnnotateState('no json'), initial);
  assert.deepEqual(readAnnotateState('{"names":"none","colors":"author","date":5,"revision":true}'), { ...initial, colors: 'author', revision: true });
});

test('the gutter menu adds a breakpoint where a line can hold one, then shows who wrote the lines', () => {
  let java = true;
  const lines = ['package demo;', '', 'import java.util.List;', 'class Shape {', '    int size;', '}'], rows = [];
  const generators = [(context, result) => { for (const [id, label] of [['addBreakpoint', 'Add Breakpoint'], ['addConditionalBreakpoint', 'Add Conditional Breakpoint...'], ['addLogPoint', 'Add Logpoint...'], ['addTriggeredBreakpoint', 'Triggered'], ['other', 'Other']]) result.push({ id, label }, 'debug'); }];
  const registry = { getGutterActionsGenerators: () => generators };
  arrangeAddBreakpointRows(registry, () => java);
  const shown = lineNumber => { rows.length = 0; for (const generator of registry.getGutterActionsGenerators()) generator({ lineNumber, editor: { getModel: () => ({ getLineContent: line => lines[line - 1] }) } }, { push: action => rows.push(action.label) }); return rows.slice(); };
  const all = ['Add Breakpoint', 'Add Conditional Breakpoint…', 'Add Logging Breakpoint…', 'Other'];
  assert.deepEqual(lines.map((_, index) => shown(index + 1).length), [1, 1, 1, 4, 4, 4]);
  assert.deepEqual(shown(5), all);
  java = false;
  assert.deepEqual(shown(5), ['Other'], 'DataGrip has no such rows');
  arrangeAddBreakpointRows(undefined, () => true);
  for (const spec of [intellijContextMenuSpec, datagripContextMenuSpec]) {
    const row = spec.filter(one => /gutter/i.test(one.place)).flatMap(one => one.items).find(item => item.t === 'Annotate with Git Blame');
    assert.deepEqual([row.c, row.w], ['rocketbrain.desktop.annotate', 'git']);
  }
});

test('the banner and the column make the editor smaller together, and give the room back', () => {
  const classes = new Set(), sizes = [], container = { clientWidth: 500, clientHeight: 300, style: { setProperty() { } }, classList: { toggle: (name, on) => on ? classes.add(name) : classes.delete(name) } };
  class Editor { getContainerDomNode() { return container; } getLayoutInfo() { return { width: 500, height: 300 }; } layout(size) { sizes.push(size && [size.width, size.height]); } }
  const editor = new Editor();
  setEditorInset(editor, 'left', 0);
  assert.equal(Object.hasOwn(editor, 'layout'), false);
  setEditorInset(editor, 'left', 109); setEditorInset(editor, 'top', 28);
  editor.layout({ width: 700, height: 400 }); editor.layout();
  setEditorInset(editor, 'left', 0);
  assert.deepEqual([...classes], ['rb-editor-inset-top']);
  setEditorInset(editor, 'top', 0);
  assert.deepEqual(sizes, [[391, 300], [391, 272], [591, 372], [391, 272], [500, 272], [500, 300]]);
  assert.deepEqual([classes.size, Object.hasOwn(editor, 'layout')], [0, false]);
});

// The stand-in shows the text as rows of 20 px and the injected texts behind them.
function standIn() {
  window.makeEditor = (parent, models) => {
    const container = document.createElement('div'), listeners = {}, editor = { shown: models[0], hidden: [], zones: new Map(), top: 0 };
    container.className = 'monaco-editor'; container.style.cssText = 'position:relative;width:760px;height:560px;overflow:hidden;font:14px monospace;line-height:20px'; parent.append(container);
    const layout = document.createElement('div'); layout.className = 'text'; layout.style.cssText = 'position:absolute;left:60px;top:0'; container.append(layout);
    const on = name => listener => { (listeners[name] ??= new Set()).add(listener); return { dispose: () => listeners[name].delete(listener) }; };
    const fire = (name, event) => { for (const listener of [...listeners[name] ?? []]) listener(event); };
    const collections = [], height = 20, zoneBefore = line => [...editor.zones.values()].filter(zone => zone.afterLineNumber < line).length * height;
    const isHidden = line => editor.hidden.some(area => line >= area.startLineNumber && line <= area.endLineNumber);
    const topOf = line => { let rows = 0; for (let i = 1; i < line; i++) if (!isHidden(i)) rows++; return rows * height + zoneBefore(line); };
    const paint = () => {
      layout.replaceChildren();
      editor.shown.lines.forEach((text, index) => {
        if (isHidden(index + 1)) return;
        const row = document.createElement('div'); row.className = 'row'; row.dataset.line = index + 1; row.textContent = text;
        row.style.cssText = `position:absolute;white-space:pre;top:${topOf(index + 1) - editor.top}px`;
        for (const one of collections.flat()) if (one.options.after && one.range.startLineNumber === index + 1) { const span = document.createElement('span'); span.className = one.options.after.inlineClassName; span.textContent = one.options.after.content; row.append(span); }
        layout.append(row);
      });
      for (const zone of editor.zones.values()) { zone.domNode.style.cssText += `;position:absolute;display:block;white-space:pre;height:20px;top:${topOf(zone.afterLineNumber + 1) - height - editor.top}px`; layout.append(zone.domNode); }
    };
    Object.assign(editor, { container, fire, paint,
      getModel: () => editor.shown, getContainerDomNode: () => container, getVisibleRanges: () => { const last = editor.shown.lines.length, ranges = []; for (let i = 1; i <= last; i++) if (!isHidden(i)) ranges.push({ startLineNumber: i, startColumn: 1, endLineNumber: i, endColumn: 1 }); return ranges; },
      getTopForLineNumber: topOf, getScrollTop: () => editor.top, setScrollTop: top => { editor.top = top; paint(); fire('scroll'); }, getOffsetForColumn: (line, column) => (column - 1) * 8,
      getTargetAtClientPoint: () => editor.target, getLayoutInfo: () => ({ width: 760, height: 560 }), setPosition: at => calls.push(['position', at]), focus: () => calls.push(['focus']), layout() { },
      createDecorationsCollection: () => { const list = []; collections.push(list); return { set(next) { list.splice(0, list.length, ...next); paint(); }, clear() { list.length = 0; paint(); } }; },
      changeViewZones: change => { change({ addZone: zone => { const id = `z${Math.random()}`; editor.zones.set(id, zone); return id; }, removeZone: id => editor.zones.delete(id) }); paint(); },
      onDidChangeModel: on('model'), onDidChangeModelContent: on('content'), onDidChangeHiddenAreas: on('hidden'), onDidScrollChange: on('scroll'), onDidLayoutChange: on('layout'), onDidFocusEditorText: on('focus'), onDidDispose: on('dispose'),
      _getViewModel: () => ({ getHiddenAreas: () => editor.hidden }),
      show(model) { editor.shown = model; paint(); fire('model'); },
      type(line, text) { const before = editor.shown.lines[line - 1]; editor.shown.lines[line - 1] = before + text; editor.shown.version++; paint(); fire('content', { changes: [{ range: { startLineNumber: line, startColumn: before.length + 1, endLineNumber: line, endColumn: before.length + 1 }, text }] }); } });
    paint();
    return editor;
  };
  window.makeModel = (name, lines, language = 'java', scheme = 'file') => ({ lines, version: 1, uri: { scheme, toString: () => `${scheme}:///p/${name}` }, getVersionId() { return this.version; }, getLanguageId: () => language, getLineCount() { return this.lines.length; },
    getLineContent(line) { return this.lines[line - 1]; }, getLineMaxColumn(line) { return this.lines[line - 1].length + 1; }, getLineFirstNonWhitespaceColumn(line) { return this.lines[line - 1].search(/\S|$/) + 1; } });
  window.calls = []; window.menus = [];
}

async function open(t, { options = {}, answers = {} } = {}) {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 900, height: 640 } }), failures = [];
  page.on('pageerror', error => failures.push(String(error)));
  const css = fs.readFileSync(path.join(workbenchDir, 'rocketbrainWorkbench.css'), 'utf8');
  await page.setContent(`<style>:root{--vscode-button-background:#3574f0;--vscode-foreground:#eee;--vscode-descriptionForeground:#888;--vscode-editorCodeLens-foreground:#999}body{margin:0;background:#1e1f22;color:#bcbec4}${css}</style><div class="monaco-workbench rb-workbench" style="height:640px"></div>`);
  await page.addScriptTag({ content: bundle({ format: 'iife', globalName: 'made' }) });
  await page.addScriptTag({ content: `(${standIn})()` });
  await page.evaluate(([options, answers]) => {
    const root = document.querySelector('.rb-workbench'), item = (line, name, author, extra = {}) => ({ line, name, kind: 4, position: { line, character: 6 }, usages: true, inheritors: true, author, ...extra });
    window.answers = { 'rocketbrain.codeVision.declarations': ({ uri, version }) => ({ version, items: uri.includes('Shape') ? [item(0, 'Shape', 'Alpha Kim +1'), item(1, 'area', ''), item(3, 'Circle', 'Beta Lee')] : [item(0, 'Other', 'Solo')] }),
      'rocketbrain.codeVision.count': ({ line }) => ({ usages: line === 1 ? 'no usages' : '2 usages', inheritors: line === 0 ? '2 implementations' : '' }),
      'rocketbrain.codeVision.inheritors': () => ({ title: 'Shape', items: [{ name: 'Circle', package: 'demo', anonymous: false, module: 'app', kind: 4, uri: 'file:///p/Shape.java', range: { start: { line: 3, character: 6 }, end: { line: 3, character: 12 } } },
        { name: 'Anonymous in run()', package: 'demo', anonymous: true, module: 'app', kind: 4, uri: 'file:///p/Other.java', range: { start: { line: 0, character: 0 }, end: { line: 0, character: 0 } } }] }),
      'rocketbrain.vcs.annotate': ({ uri }) => { const today = Math.floor(Date.now() / 1000), commit = (id, author, order, days, previous = null) => ({ id: id.repeat(40), author, email: `${author.split(' ')[0].toLowerCase()}@example.invalid`, time: today - days * 86400, committed: today, message: `Message ${id}`, order, previous });
        return { commits: [commit('a', 'Alpha Kim', 0, 400), commit('b', 'Beta Lee', 1, 0, { id: 'a'.repeat(40) })], lines: uri.includes('Other') ? [0] : [0, 1, 0, 0, 1, 0], places: uri.includes('Other') ? [1] : [1, 9, 3, 4, 5, 6], root: '/p' }; },
      'rocketbrain.vcs.annotationRevision': () => ({ uri: 'file:///p/Other.java', title: 'Shape.java (bbbbbbbb)' }) };
    for (const [key, value] of Object.entries(answers)) window.answers[key] = () => value;
    window.options = options;
    window.shape = makeModel('Shape.java', ['interface Shape {', '    double area();', '}', 'class Circle implements Shape {', '    int size;', '}']); window.other = makeModel('Other.java', ['class Other { }']);
    const readers = new Set(); window.read = (value, changed = editor) => { window.reading = value; for (const run of [...readers]) run(changed); };
    window.editor = makeEditor(root, [shape]); window.tabs = new Set(['file:///p/Shape.java', 'file:///p/Other.java']); window.state = null; window.annotated = undefined;
    const host = { root, editors: () => [editor], enabled: () => true, reader: { shows: () => !window.reading, onChange: run => { readers.add(run); return { dispose: () => readers.delete(run) }; } }, options: () => window.options, setOptions: values => { calls.push(['options', values]); Object.assign(window.options, values); vision.refresh(); }, openSettings: () => calls.push(['settings']),
      run: async (command, argument) => { calls.push([command, argument]); return window.answers[command]?.(argument ?? {}); }, open: async (uri, range, label) => { calls.push(['open', uri, range, label]); editor.show(uri.includes('Other') ? other : shape); }, copy: text => calls.push(['copy', text]),
      active: () => editor, annotated: shown => { window.annotated = shown; }, opened: uri => tabs.has(uri), menu: (point, label, entries) => { window.closeMenu?.(); window.closeMenu = made.showRecordedMenu(root, point, label, entries); }, readState: () => state, writeState: value => { state = value; } };
    window.vision = made.createCodeVision(host); vision.update();
  }, [{ ...DEFAULTS, 'params.java.exclude': [...JAVA_EXCLUDED], ...options }, answers]);
  const row = line => page.locator(`.row[data-line="${line}"]`);
  const view = { page, failures, row, part: (line, kind) => row(line).locator(`.rb-vision-${kind}:not(.rb-vision-person)`), calls: async () => JSON.parse(await page.evaluate(() => JSON.stringify(calls.splice(0)))),
    ran: async name => (await page.evaluate(() => calls)).filter(([one]) => one === name).map(([, value]) => value), texts: async line => (await row(line).locator('.rb-vision:not(.rb-vision-person)').allTextContents()).map(text => text.replace(/\u00a0/g, ' ')),
    menu: () => page.getByRole('menu').first().getByRole('menuitem').allTextContents(), pick: async name => { await page.locator('.rb-tool-window-context-item:visible', { hasText: new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`) }).click(); },
    column: () => page.locator('.rb-annotate-row').evaluateAll(rows => rows.map(one => [...one.children].map(cell => cell.textContent).join(' '))),
    shot: async name => { if (process.env.RB_CV_SHOTS) await page.screenshot({ path: path.join(process.env.RB_CV_SHOTS, `${name}.png`) }); } };
  await view.part(4, 'usages').waitFor({ state: 'attached' });
  await page.waitForFunction(() => /no usages/.test(document.querySelector('.row[data-line="2"]').textContent.replace(/\u00a0/g, ' ')));
  return view;
}

test('a declaration shows its metrics behind the line, and above it on request', { skip: runtime.skip }, async t => {
  const view = await open(t), { page } = view;
  assert.deepEqual([await view.texts(1), await view.texts(2), await view.texts(3), await view.texts(4)], [['2 usages', '2 implementations', 'Alpha Kim +1'], ['no usages'], [], ['2 usages', 'Beta Lee']]);
  // 14 pixels behind the code, 12 between two metrics.
  const gaps = await view.row(1).locator('.rb-vision-gap').evaluateAll(list => list.map(gap => gap.getBoundingClientRect().width));
  assert.deepEqual(gaps, [14, 12, 12]);
  await page.evaluate(() => { options['vision.position'] = 'top'; options['vision.author.position'] = 'right'; vision.refresh(); });
  assert.deepEqual([await view.texts(1), (await page.locator('.rb-vision-above').first().innerText()).replace(/\u00a0/g, ' ').replace(/\s+/g, ' ')], [['Alpha Kim +1'], '2 usages 2 implementations']);
  const [usages, inheritors] = await page.locator('.rb-vision-above').first().locator('.rb-vision').evaluateAll(list => list.map(one => one.getBoundingClientRect().toJSON()));
  assert.equal(Math.round(inheritors.left - usages.right), 12);
  await view.shot('above');
  // A folded body keeps its hint; a line that is folded itself has none.
  await page.evaluate(() => { options['vision.position'] = 'right'; editor.hidden = [{ startLineNumber: 2, endLineNumber: 3 }]; editor.paint(); editor.fire('hidden'); });
  await page.waitForTimeout(60);
  assert.equal(await page.locator('.rb-vision-above').count(), 0);
  assert.deepEqual(view.failures, []);
});

test('the Reader mode leaves the hints of a file out until it ends, and asks for none meanwhile', { skip: runtime.skip }, async t => {
  const view = await open(t), { page } = view, shown = () => page.locator('.rb-vision').count(); assert.ok(await shown() > 0); await view.calls();
  // Another editor changes nothing here.
  await page.evaluate(() => { read(false, {}); }); await page.waitForTimeout(80); assert.deepEqual(await view.calls(), []);
  await page.evaluate(() => read(true)); await page.waitForFunction(() => !document.querySelector('.rb-vision')); await page.waitForTimeout(80); assert.deepEqual(await view.calls(), []);
  await page.evaluate(() => read(false)); await view.part(1, 'usages').waitFor({ state: 'attached' }); assert.ok((await view.calls()).some(([id]) => id === 'rocketbrain.codeVision.declarations')); assert.deepEqual(view.failures, []);
});

test('the metrics are links: usages, the list of the inheritors and the annotations', { skip: runtime.skip }, async t => {
  const view = await open(t), { page } = view;
  await view.calls();
  await view.part(1, 'usages').click();
  assert.deepEqual(await view.calls(), [['position', { lineNumber: 1, column: 7 }], ['focus'], ['rocketbrain.java.showUsagesPopup', null]]);
  await view.part(1, 'inheritors').click();
  const popup = page.getByRole('dialog', { name: 'Choose Implementation of Shape (2 found)' });
  await popup.waitFor();
  assert.deepEqual((await popup.getByRole('option').allInnerTexts()).map(text => text.replace(/\s+/g, ' ').trim()), ['Circle (demo) app', 'Anonymous in run() (demo) app']);
  await view.shot('inheritors');
  await page.keyboard.press('ArrowUp'); await page.keyboard.press('Enter');
  // The opened file is read at once, so more is asked behind the one opening.
  assert.deepEqual((await view.calls()).filter(([name]) => name === 'open').map(call => call.slice(0, 2)), [['open', 'file:///p/Other.java']]);
  assert.equal(await popup.count(), 0);
  await page.evaluate(() => editor.show(shape));
  await view.part(1, 'usages').waitFor();
  await page.evaluate(() => { const all = answers['rocketbrain.codeVision.inheritors']; answers['rocketbrain.codeVision.inheritors'] = () => ({ title: 'Shape', items: all().items.slice(0, 1) }); });
  await view.part(1, 'inheritors').click();
  await page.waitForFunction(() => calls.some(([name]) => name === 'open'));
  assert.equal(await popup.count(), 0, 'one inheritor opens at once');
  await view.part(1, 'author').hover();
  await page.locator('.rb-vision-tip').waitFor();
  assert.equal(await page.locator('.rb-vision-tip').textContent(), 'Alpha Kim +1');
  assert.deepEqual(view.failures, []);
});

test('the menus hide one metric or all, and the menu of a parameter name adds the method to the exclude list', { skip: runtime.skip }, async t => {
  const view = await open(t), { page } = view;
  await view.part(1, 'inheritors').click({ button: 'right' });
  assert.deepEqual(await view.menu(), ['Hide `Code Vision: Inheritors` Inlay Hints', 'Hide All `Code Vision` Inlay Hints', 'Configure…']);
  await view.shot('menu');
  await view.calls();
  await view.pick('Hide `Code Vision: Inheritors` Inlay Hints');
  assert.deepEqual((await view.ran('options')), [{ 'vision.inheritors': false }]);
  assert.deepEqual(await view.texts(1), ['2 usages', 'Alpha Kim +1']);
  await page.evaluate(() => { editor.target = { detail: { injectedText: { options: { attachedData: { item: { hint: { kind: 2, position: { lineNumber: 5, column: 9 } } } } } } } }; answers['rocketbrain.java.hintedMethod'] = () => ({ name: 'one', pattern: 'demo.Hints.one(width)' }); });
  await view.row(5).click({ button: 'right' });
  await page.getByRole('menu').waitFor();
  assert.deepEqual(await view.menu(), ["Disable Hints for Method 'one'", 'Disable Hints', 'Hints Settings…', 'Show Parameter Name Hints on Completion']);
  assert.deepEqual(await view.ran('rocketbrain.java.hintedMethod'), [{ uri: 'file:///p/Shape.java', line: 4, character: 8 }]);
  await view.pick("Disable Hints for Method 'one'");
  assert.equal((await view.ran('options')).at(-1)['params.java.exclude'].at(-1), 'demo.Hints.one(width)');
  await page.evaluate(() => { answers['rocketbrain.java.hintedMethod'] = () => null; });
  await view.row(5).click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Disable Hints', exact: true }).waitFor();
  assert.deepEqual(await view.menu(), ['Disable Hints', 'Hints Settings…', 'Show Parameter Name Hints on Completion']);
  assert.deepEqual(view.failures, []);
});

test('the column: one commit per line, its balloon and menu, and it stays with its tab', { skip: runtime.skip }, async t => {
  const view = await open(t), { page } = view, column = page.locator('.rb-annotate');
  await view.part(1, 'author').click();
  await page.locator('.rb-annotate-row').first().waitFor();
  const old = await page.evaluate(() => made.annotateDate(Date.now() / 1000 - 400 * 86400));
  assert.deepEqual(await view.column(), [`${old} Kim`, 'Today Lee', `${old} Kim`, `${old} Kim`, 'Today Lee', `${old} Kim`]);
  assert.equal(await page.evaluate(() => annotated), true);
  const rows = page.locator('.rb-annotate-row');
  assert.deepEqual(await rows.evaluateAll(list => list.map(row => row.classList.contains('rb-annotate-newest'))), [false, true, false, false, true, false]);
  await rows.nth(1).hover();
  await page.locator('.rb-annotate-balloon').waitFor();
  assert.match((await page.locator('.rb-annotate-balloon').innerText()).replace(/\n+/g, '|'), /^commit b{40}\|Author: Beta Lee <beta@example\.invalid>\|Date: \d{4}-\d\d-\d\d .*\|Message b$/);
  assert.equal(await page.locator('.rb-annotate-same').count(), 2);
  await view.shot('column');
  await view.calls();
  await rows.nth(1).click();
  assert.deepEqual(await view.ran('rocketbrain.vcs.log.show'), [{ root: '/p', commit: 'b'.repeat(40) }]);
  await rows.nth(1).click({ button: 'right' });
  assert.deepEqual(await view.menu(), ['Close Annotations', 'Show Diff', 'View', 'Copy Revision Number', 'Annotate Revision', 'Annotate Previous Revision', 'Show in File History', 'Options']);
  await view.pick('View'); await view.pick('Revision');
  assert.equal((await view.column())[1], 'bbbbbbbb Today Lee');
  assert.equal(JSON.parse(await page.evaluate(() => state)).revision, true);
  await rows.nth(1).click({ button: 'right' }); await view.pick('View'); await view.pick('Names'); await view.pick('Initials');
  assert.equal((await view.column())[1], 'bbbbbbbb Today BL');
  // Another tab has no column; the one that comes back has its own at once.
  await page.evaluate(() => editor.show(other));
  assert.equal(await column.count(), 0);
  assert.equal(await page.evaluate(() => [annotated, editor.container.classList.contains('rb-editor-inset-left')].join()), 'false,false');
  await page.evaluate(() => { answers['rocketbrain.vcs.annotate'] = () => new Promise(() => { }); editor.show(shape); });
  assert.equal((await view.column())[1], 'bbbbbbbb Today BL');
  // New lines are nobody's until the file is read again.
  await page.evaluate(() => { editor.shown.lines.splice(1, 0, 'int added;'); editor.shown.version++; editor.paint(); editor.fire('content', { changes: [{ range: { startLineNumber: 1, startColumn: 99, endLineNumber: 1, endColumn: 99 }, text: '\nint added;' }] }); });
  assert.equal((await view.column()).length, 6);
  assert.deepEqual(await page.locator('.rb-annotate-row').evaluateAll(list => list.map(row => Number(row.dataset.line))), [1, 3, 4, 5, 6, 7]);
  // A closed tab forgets it.
  await page.evaluate(() => { tabs.delete('file:///p/Shape.java'); editor.show(other); vision.update(); tabs.add('file:///p/Shape.java'); editor.show(shape); });
  assert.equal(await column.count(), 0);
  assert.deepEqual(view.failures, []);
});

test('Annotate Revision opens the file of that commit at the line, with its own column', { skip: runtime.skip }, async t => {
  const view = await open(t), { page } = view;
  await page.evaluate(() => vision.annotate('file:///p/Shape.java'));
  await page.locator('.rb-annotate-row').nth(1).click({ button: 'right' });
  await view.pick('Annotate Revision');
  await page.waitForFunction(() => document.querySelectorAll('.rb-annotate-row').length === 1);
  // The second line of the file was the ninth of the commit.
  assert.deepEqual((await page.evaluate(() => calls.filter(([name]) => name === 'open'))).at(-1), ['open', 'file:///p/Other.java', { start: { line: 8, character: 0 }, end: { line: 8, character: 0 } }, 'Shape.java (bbbbbbbb)']);
  await page.locator('.rb-annotate-row').first().click({ button: 'right' });
  assert.equal(await page.getByRole('menuitem', { name: 'Annotate Previous Revision' }).isDisabled(), true, 'the first commit has none before it');
  await view.pick('Close Annotations');
  assert.equal(await page.locator('.rb-annotate').count(), 0);
  await page.evaluate(() => { vision.dispose(); });
  assert.equal(await page.locator('.rb-vision').count(), 0);
  assert.deepEqual(view.failures, []);
});
