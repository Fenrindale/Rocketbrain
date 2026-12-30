'use strict';

// The tools above a comparison tab (desktop/workbench/rocketbrainCompareTab.ts and rocketbrainCompareTabConnect.ts, desktop/compare-tab.cjs).
// How the original works: docs/desktop-05530-compare-tab.md

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { files: [file] } = require('../desktop/compare-tab.cjs');
const { patchSource, patchText } = require('../desktop/detected-indent.cjs');
const { browserRuntime } = require('./helpers/browser-runtime');
const { codeOssBundle, missingCheckout, workbenchBundle } = require('./helpers/code-oss-bundle');

const workbench = path.join(__dirname, '..', 'desktop', 'workbench'), runtime = browserRuntime(), slash = name => name.replaceAll('\\', '/'), read = name => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');
let made; const pure = async () => made ??= new Function(`${await workbenchBundle("export * from './rocketbrainCompareTab'; export { historySettingRows } from './rocketbrainLocalHistory';", 'made')}; return made;`)();
const plain = value => JSON.parse(JSON.stringify(value));

test('the diff editor of Code OSS gets the place below the tools', () => {
  const source = file.edits.map(([before]) => before).join('\n// next\n'); assert.equal(patchText(file, source), file.edits.map(([, after]) => after).join('\n// next\n'));
  assert.throws(() => patchSource(file, source), /Unexpected original/u); assert.ok(read('scripts/source-patch-manifest.cjs').includes(`'${file.sourcePath}'`)); assert.match(read('desktop/patch-workbench.cjs'), /\.\.\.compareTabFiles, .*\]\.map/u);
  if (process.env.ROCKETBRAIN_CODEOSS_SOURCE) assert.match(patchSource(file, fs.readFileSync(path.join(process.env.ROCKETBRAIN_CODEOSS_SOURCE, file.sourcePath), 'utf8')), /tab\.services\.createInstance\(DiffEditorWidget, tab\.content, configuration, \{\}\)/u);
});

test('the choices stay in the settings of Code OSS where it has one', async () => {
  const { comparisonOptions, comparisonWrites, withComparisonOptions } = await pure(), first = { columns: 2, folded: false, ignore: 'none', words: 'words', blanks: false, numbers: true, guides: false, wrap: false };
  assert.deepEqual(plain(comparisonOptions({})), first); const of = (comparison, diffEditor, editor) => comparisonOptions({ diffEditor, editor, rocketbrain: { desktop: { comparison } } });
  assert.deepEqual(plain(of({ ignore: 'blanks', words: 'split', blanks: true, numbers: false, guides: true }, { renderSideBySide: false, ignoreTrimWhitespace: true, wordWrap: 'inherit', hideUnchangedRegions: { enabled: true } }, { wordWrap: 'on' })), { columns: 1, folded: true, ignore: 'blanks', words: 'split', blanks: true, numbers: false, guides: true, wrap: true });
  assert.deepEqual(['trim', 'none', 'none'], [of({}, { ignoreTrimWhitespace: true }).ignore, of({ ignore: 'nonsense', words: 3 }, { ignoreTrimWhitespace: false }).ignore, of(null).ignore]);
  const writes = (now, next) => plain(comparisonWrites({ ...first, ...now }, { ...first, ...next }));
  assert.deepEqual(writes({}, {}), []); assert.deepEqual(writes({}, { ignore: 'trim' }), [['diffEditor.ignoreTrimWhitespace', true]]);
  assert.deepEqual(writes({ ignore: 'trim' }, { ignore: 'lines' }), [['diffEditor.ignoreTrimWhitespace', false], ['rocketbrain.desktop.comparison', { ignore: 'lines' }]]);
  assert.deepEqual(comparisonWrites({ ...first, ignore: 'lines' }, first).map(([key, value]) => [key, value]), [['rocketbrain.desktop.comparison', undefined]]);
  assert.deepEqual(writes({}, { columns: 1, folded: true, wrap: true }), [['diffEditor.renderSideBySide', false], ['diffEditor.hideUnchangedRegions.enabled', true], ['diffEditor.wordWrap', 'on']]);
  assert.deepEqual(writes({ columns: 1 }, {}), [['diffEditor.renderSideBySide', true], ['diffEditor.useInlineViewWhenSpaceIsLimited', false]]);
  assert.deepEqual(writes({ words: 'split' }, { words: 'none', numbers: false }), [['rocketbrain.desktop.comparison', { words: 'none', numbers: false }]]);
  // What the editors of a comparison get; the numbers of one's own kind stay.
  assert.deepEqual(plain(withComparisonOptions({ lineNumbers: 'relative', renderWhitespace: 'selection', ignoreTrimWhitespace: true, guides: { bracketPairs: true, indentation: true } }, { diffEditor: { ignoreTrimWhitespace: true }, rocketbrain: { desktop: { comparison: { ignore: 'blanks', blanks: true } } } })), { lineNumbers: 'relative', renderWhitespace: 'all', ignoreTrimWhitespace: false, guides: { bracketPairs: true, indentation: false } });
  assert.equal(withComparisonOptions({ lineNumbers: 'on' }, { rocketbrain: { desktop: { comparison: { numbers: false } } } }).lineNumbers, 'off');
});

test('the Settings menu of one and of two columns', async () => {
  const { historySettingRows, comparisonOptions } = await pure(), titles = (columns, separate) => historySettingRows({ options: { ...comparisonOptions({}), columns } }, () => {}, true, separate).map(row => row === '-' ? '-' : row.caption ?? `${row.checked ? '✓ ' : ''}${row.title}`);
  const ignored = ['Ignore Differences', '✓ None', 'Trim whitespaces', 'Ignore whitespaces', 'Ignore whitespaces and empty lines', 'Ignore imports and formatting', '-', 'Highlighting Differences', 'Lines', '✓ Words', 'Split changes', 'Characters'];
  assert.deepEqual(titles(2, () => {}), ['✓ Align Changes In Side-by-Side Diff', '✓ Synchronize Scrolling', 'Show Diff in Separate Window', '-', ...ignored, 'None', '-', 'Appearance', 'Help']);
  assert.deepEqual(titles(1, () => {}), ['Show Diff in Separate Window', '-', ...ignored, '-', 'Appearance', 'Help']);
  // A history window stands in a window of its own already.
  assert.deepEqual(titles(1), [...ignored, '-', 'Appearance', 'Help']); assert.equal(titles(2)[2], '-');
});

// ----- With the classes of Code OSS around the tools; the two editors are stand-ins
const bundle = isNode => {
  const vs = slash(path.join(path.resolve(process.env.ROCKETBRAIN_CODEOSS_SOURCE), 'src', 'vs')), real = /^base\/(?:common|browser)\/|^platform\/(?:commands|instantiation|registry)\/common\/|^editor\/common\/(?:diff|core)\/|^editor\/browser\/widget\/diffEditor\/diffProviderFactoryService\.ts$/u;
  return codeOssBundle(`export * from '${slash(workbench)}/rocketbrainCompareTabConnect'; export { CommandsRegistry } from './platform/commands/common/commands.js'; export { URI } from './base/common/uri.js'; export { Emitter } from './base/common/event.js'; export { Dimension } from './base/browser/dom.js';
    export { IDiffProviderFactoryService } from './editor/browser/widget/diffEditor/diffProviderFactoryService.js'; export { DefaultLinesDiffComputer } from './editor/common/diff/defaultLinesDiffComputer/defaultLinesDiffComputer.js';`, { own: real, ...isNode ? { platform: 'neutral' } : {}, plugins: [{ name: 'own-modules', setup(build) {
    build.onResolve({ filter: /^\.\/rocketbrain\w+\.js$/ }, args => ({ path: path.join(args.resolveDir, args.path).replace(/js$/u, 'ts') }));
    build.onResolve({ filter: /^\.\.\/(?:\.\.\/|common\/|contrib\/|services\/)/ }, args => {
      if (!slash(args.resolveDir).endsWith('desktop/workbench')) return undefined; const name = slash(path.posix.join('workbench/browser', args.path)).replace(/\.js$/u, '.ts');
      return real.test(name) ? { path: path.normalize(`${vs}/${name}`) } : { path: name, namespace: 'empty' };
    });
  } }] });
};
const options = { skip: runtime.skip || missingCheckout };

test('names, files and the next change', options, async t => {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true }); t.after(() => browser.close());
  const page = await browser.newPage(); await page.addScriptTag({ content: await bundle() });
  const answers = await page.evaluate(() => {
    const { URI, comparedName, comparedFile, changeBeside, swappedTitle } = code, git = (path, ref) => URI.from({ scheme: 'git', path, query: JSON.stringify({ path, ref }) }), label = (uri, relative) => (relative ? 'rel ' : 'all ') + uri.path;
    const one = URI.file('/p/a.txt'), two = URI.file('/p/b.txt'), side = value => URI.from({ scheme: 'x', path: '/Expected.txt', query: value });
    const change = (a, b, c, d) => ({ original: { startLineNumber: a, endLineNumberExclusive: b }, modified: { startLineNumber: c, endLineNumberExclusive: d } }), changes = [change(3, 4, 3, 5), change(7, 7, 8, 9), change(10, 12, 12, 12)];
    const from = (side, line, by, lines = 11) => changes.indexOf(changeBeside(changes, side, line, lines, by));
    return {
      names: [comparedName(one, two, 'a - b', false, label), comparedName(two, git('/p/b.txt', 'HEAD'), 'b', true, label), comparedName(git('/p/b.txt', '1234abcd'), two, 'b', false, label), comparedName(git('/p/b.txt', ''), two, 'b', false, label), comparedName(git('/p/b.txt', '~'), two, 'b', false, label),
        comparedName(side(), side('2'), 'Clipboard ↔ a.txt', false, label), comparedName(side(), side('2'), 'Clipboard ↔ a.txt', true, label), comparedName(side(), side('2'), 'Comparison Failure', true, label), comparedName(URI.from({ scheme: 'rocketbrain-no-revision', path: '/x' }), two, 'b', false, label)],
      files: [comparedFile(one)?.file.path, comparedFile(git('/p/c.txt', 'x'))?.file.path, comparedFile(URI.from({ scheme: 'git', path: '/x', query: 'broken' })), comparedFile(undefined)].map(value => value ?? null),
      down: [1, 3, 4, 8, 10, 11].map(line => from('modified', line, 1)), up: [3, 4, 5, 8, 9, 11].map(line => from('modified', line, -1)), left: [from('original', 1, 1), from('original', 7, 1), from('original', 10, -1)],
      swapped: ['a.txt - b.txt', 'a ↔ b', 'a - b - c', undefined].map(title => swappedTitle(title) ?? null)
    };
  });
  assert.deepEqual(answers.names, [{ name: 'rel /p/a.txt', tip: 'all /p/a.txt' }, { name: 'Local', tip: 'all /p/b.txt' }, { name: '1234abcd', tip: 'all /p/b.txt' }, { name: 'Staged', tip: 'all /p/b.txt' }, { name: 'HEAD', tip: 'all /p/b.txt' }, { name: 'Clipboard', tip: '' }, { name: 'a.txt', tip: '' }, { name: 'Expected.txt', tip: '' }, { name: '', tip: '' }]);
  assert.deepEqual(answers.files, ['/p/a.txt', '/p/c.txt', null, null]);
  // The last change stands behind the last line of the right side, so its arrow goes to that line and no further.
  assert.deepEqual(answers.down, [0, 1, 1, 2, 2, -1]); assert.deepEqual(answers.up, [-1, -1, 0, 0, 1, 1]); assert.deepEqual(answers.left, [0, 2, 1]);
  assert.deepEqual(answers.swapped, ['b.txt - a.txt', 'b ↔ a', 'a - b - c', null]);
});

const colors = { foreground: '#dfe1e5', 'panel-border': '#393b40', descriptionForeground: '#868a91', disabledForeground: '#6f737a', errorForeground: '#db5c5c', 'editor-background': '#1e1f22', 'editorWidget-background': '#2b2d30', 'editorWidget-border': '#43454a', 'list-activeSelectionBackground': '#2e436e', 'menu-background': '#2b2d30', 'toolbar-activeBackground': '#4e5157', 'toolbar-hoverBackground': '#393b40', 'inputValidation-infoBackground': '#25324d', 'textLink-foreground': '#548af7', focusBorder: '#3574f0' };
/** A pane with two stand-in editors. The differences come from Code OSS through the services that the tab makes. */
async function open(t, given) {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true }); t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1000, height: 600 } }), failures = []; page.on('pageerror', error => failures.push(String(error))); t.after(() => assert.deepEqual(failures, []));
  await page.setContent(`<style>:root{${Object.entries(colors).map(([name, value]) => `--vscode-${name}:${value}`).join(';')}}body{margin:0;background:#1e1f22;color:#dfe1e5;font:13px Segoe UI}</style><div class="monaco-workbench rb-workbench" style="height:600px;position:relative"><style class="rb-workbench-style">${read('desktop/workbench/rocketbrainWorkbench.css')}</style><div id="pane" style="height:600px"></div></div>`);
  await page.addScriptTag({ content: await bundle() });
  await page.evaluate(async value => {
    const { CompareTab, Emitter, URI, Dimension, IDiffProviderFactoryService, DefaultLinesDiffComputer } = code, told = window.told = { layouts: [], options: [], writes: [], commands: [], opened: [], replaced: [] };
    const settings = window.settings = { diffEditor: { renderSideBySide: true, ignoreTrimWhitespace: false, wordWrap: 'inherit', hideUnchangedRegions: { enabled: false } }, editor: { wordWrap: 'off' }, rocketbrain: { desktop: {} }, ...value.settings }, changed = new Emitter(), keys = window.keys = {}, keysChanged = new Emitter();
    const put = (key, to) => { const parts = key.split('.'), last = parts.pop(); let at = settings; for (const part of parts) at = at[part] ??= {}; if (to === undefined) delete at[last]; else at[last] = to; changed.fire({ affectsConfiguration: (_uri, name) => key.startsWith(name) }); };
    window.tell = more => { Object.assign(keys, more); keysChanged.fire({ affectsSome: some => Object.keys(more).some(key => some.has(key)) }); };
    const text = (content, uri) => ({ uri, text: content, getEOL: () => content.includes('\r\n') ? '\r\n' : '\n', getLinesContent: () => content.split(/\r?\n/u), getLineCount: () => content.split('\n').length, getValue: () => content, getVersionId: () => 1, isDisposed: () => false });
    const uriOf = ({ git, at }) => git === undefined ? URI.file(at) : URI.from({ scheme: 'git', path: at, query: JSON.stringify({ path: at, ref: git }) });
    const input = window.input = side => ({ resource: uriOf(side), typeId: 'file', editorId: 'text', isReadonly: () => side.git !== undefined, isModified: () => !!side.isModified });
    const [original, modified] = value.sides.map(side => text(side.text, uriOf(side))), editor = (model, name) => {
      const made = { model, line: 1, moved: new Emitter(), focused: new Emitter(), other: new Emitter(), getModel: () => model, getPosition: () => ({ lineNumber: made.line, column: 1 }), setPosition(place) { made.line = Math.min(place.lineNumber, model.getLineCount()); made.moved.fire(); }, hasTextFocus: () => window.focused === name, focus() { window.focused = name; made.focused.fire(); }, revealRangeInCenterIfOutsideViewport() {} };
      return Object.assign(made, { onDidChangeCursorPosition: made.moved.event, onDidFocusEditorText: made.focused.event, onDidChangeModel: made.other.event });
    }, left = editor(original, 'left'), right = editor(modified, 'right'), updated = new Emitter(); let result; Object.assign(window, { left, right });
    const control = { getOriginalEditor: () => left, getModifiedEditor: () => right, getModel: () => ({ original, modified }), getDiffComputationResult: () => result && { changes2: result.changes, identical: result.identical }, onDidUpdateDiff: updated.event, layout: size => told.layouts.push([size.width, size.height]), updateOptions: more => told.options.push(more) };
    const compute = async () => { result = await provider.computeDiff(original, modified, { ignoreTrimWhitespace: !!settings.diffEditor.ignoreTrimWhitespace, maxComputationTimeMs: 0, computeMoves: false }, { isCancellationRequested: false }); updated.fire(); };
    const usual = { onDidChange: new Emitter().event, computeDiff: async (one, two, set) => { const found = new DefaultLinesDiffComputer().computeDiff(one.getLinesContent(), two.getLinesContent(), set); return { ...found, quitEarly: false, identical: !found.changes.length && one.getLinesContent().join('\n') === two.getLinesContent().join('\n') }; } };
    let services; const pane = window.pane = { group: { id: 4 }, input: undefined }, compared = { original: input(value.sides[0]), modified: input(value.sides[1]), getPreferredName: () => value.title, toUntyped: () => ({ original: { resource: 'left' }, modified: { resource: 'right' }, options: {} }) };
    const editors = window.editors = { activeEditorPane: pane, openEditor: async (...args) => told.opened.push(args.map(one => one.resource?.path ? { ...one, resource: one.resource.path } : one)), findEditors: () => [], replaceEditors: async ([one], group) => told.replaced.push([one.replacement, group.id]) };
    const tab = window.tab = new CompareTab(document.getElementById('pane'), pane, { createChild: given => { services = given; return { dispose() {} }; } }, { createDiffProvider: () => usual }, { getValue: () => settings, updateValue: async (_uri, key, to) => { told.writes.push([key, to]); put(key, to); }, onDidChangeConfiguration: changed.event }, { updateValue: async (key, to) => { told.writes.push([key, to ?? null]); put(key, to); } },
      { getContextKeyValue: key => keys[key], onDidChangeContext: keysChanged.event }, { executeCommand: async id => { told.commands.push(id); } }, editors, { getUriLabel: (uri, { relative }) => relative ? uri.path.slice(3).replaceAll('/', '\\') : uri.path });
    const provider = services.get(IDiffProviderFactoryService).createDiffProvider({ diffAlgorithm: 'advanced' }); provider.onDidChange(() => void compute());
    tab.connect(control); const size = tab.inner(new Dimension(1000, 600)); told.first = [size.width, size.height]; await compute(); right.setPosition({ lineNumber: result.changes[0]?.modified.startLineNumber ?? 1 }); tab.open(compared); window.run = id => code.CommandsRegistry.getCommand(id).handler({ get: () => editors });
  }, given);
  const button = name => page.getByRole('button', { name, exact: true }), until = async (get, wanted) => { let last; for (let turn = 0; turn < 100; turn++) { last = await get(); try { assert.deepEqual(last, wanted); return; } catch { await new Promise(resolve => setTimeout(resolve, 30)); } } assert.deepEqual(last, wanted); };
  return { page, button, until, told: name => page.evaluate(key => told[key], name), count: () => page.locator('.rb-lh-differences').textContent(), enabled: async (...names) => Promise.all(names.map(async name => await button(name).isEnabled())), titles: () => page.locator('.rb-lh-title').evaluateAll(all => all.map(one => [one.querySelector('.rb-lh-what').textContent, one.querySelector('.rb-lh-end').textContent, getComputedStyle(one.querySelector('.codicon')).display !== 'none'])),
    choose: async (...names) => { await button('Settings (Ctrl+Shift+D)').click(); for (const name of names) await page.getByRole('menu').last().getByText(name, { exact: true }).first().click(); }, shot: async name => { if (process.env.RB_PD_SHOTS) await page.screenshot({ path: path.join(process.env.RB_PD_SHOTS, `${name}.png`) }); } };
}
const arrows = ['Previous Difference (Shift+F7)', 'Next Difference (F7)'];

test('two files: names, count, arrows, the rules of the menu, and the other way round', options, async t => {
  const one = 'a\nkeep\nint  b;\nkeep\nc\nkeep', two = 'A\r\nkeep\r\nint b;\r\nkeep\r\nkeep\r\nnew';
  const { page, button, until, told, count, enabled, titles, choose, shot } = await open(t, { title: 'one.txt - two.txt', sides: [{ at: '/p/src/one.txt', text: one }, { at: '/p/two.txt', text: two, isModified: true }] });
  await until(count, '4 differences'); assert.deepEqual(await titles(), [['src\\one.txt', 'LF', false], ['two.txt', 'CRLF', false]]); assert.equal(await page.locator('.rb-lh-what').first().getAttribute('title'), '/p/src/one.txt'); await shot('compare-files');
  // Nothing stands before the first difference and behind the last one.
  assert.deepEqual(await enabled(...arrows), [false, true]); await button(arrows[1]).click(); assert.equal(await page.evaluate(() => right.line), 3); await page.evaluate(() => run('rocketbrain.desktop.compareNext')); assert.deepEqual(await page.evaluate(() => [left.line, right.line]), [5, 5]); await page.evaluate(() => { run('rocketbrain.desktop.compareNext'); run('rocketbrain.desktop.compareNext'); });
  assert.equal(await page.evaluate(() => right.line), 6); assert.deepEqual(await enabled(...arrows), [true, false]); await page.evaluate(() => run('rocketbrain.desktop.comparePrevious')); assert.equal(await page.evaluate(() => right.line), 5);
  // The caret of the left side counts after a click there.
  await page.evaluate(() => { left.line = 2; left.focus(); }); await button(arrows[1]).click(); assert.deepEqual(await page.evaluate(() => [left.line, focused]), [3, 'left']);
  await button('Jump to Source (F4)').click(); assert.deepEqual((await told('opened')).at(-1), [{ resource: '/p/src/one.txt', options: { pinned: true, selection: { startLineNumber: 3, startColumn: 1 } } }, { id: 4 }]);
  await choose('Ignore whitespaces'); await until(count, '3 differences'); assert.deepEqual(await told('writes'), [['rocketbrain.desktop.comparison', { ignore: 'blanks' }]]);
  await choose('Trim whitespaces'); await until(count, '4 differences'); assert.deepEqual((await told('writes')).slice(1), [['diffEditor.ignoreTrimWhitespace', true], ['rocketbrain.desktop.comparison', null]]);
  assert.equal(await page.locator('.rb-compare-content.rb-lh-lines').count(), 0); await choose('Lines'); await until(() => page.locator('.rb-compare-content.rb-lh-lines').count(), 1);
  // One column has the names one below the other, and the texts get what is left.
  const before = (await told('layouts')).length; await button('Unified viewer').click(); await until(() => page.locator('.rb-lh-titles.rb-lh-stacked').count(), 1); assert.equal(await button('Unified viewer').getAttribute('aria-pressed'), 'true');
  const sizes = await told('layouts'); assert.ok(sizes.length > before && sizes.at(-1)[1] < (await told('first'))[1], JSON.stringify(sizes)); assert.equal(sizes.at(-1)[1], 600 - await page.locator('.rb-compare-bar').evaluate(node => node.offsetHeight)); await shot('compare-unified');
  await page.evaluate(() => run('rocketbrain.desktop.compareOptions')); await shot('compare-menu'); assert.equal(await page.getByRole('menu').getByText('Synchronize Scrolling').count(), 0); await page.getByRole('menu').getByText('Show Diff in Separate Window').click(); assert.deepEqual(await told('commands'), ['workbench.action.moveEditorToNewWindow']);
  // The changed document of the right side stays open, then the sides and the name of the tab change places.
  await button('Swap Sides').click(); await until(async () => (await told('replaced')).length, 1); assert.deepEqual((await told('opened')).at(-1), [{ resource: 'right', options: { pinned: true, inactive: true } }, { id: 4 }]);
  assert.deepEqual((await told('replaced'))[0], [{ original: { resource: 'right' }, modified: { resource: 'left' }, options: { pinned: true }, label: 'two.txt - one.txt' }, 4]);
  await page.evaluate(() => tab.open(undefined)); assert.deepEqual([await count(), await enabled(...arrows, 'Jump to Source (F4)')], ['', [false, false, false]]);
});

test('a window of its own gets the styles of the main one, once', options, async t => {
  const { page } = await open(t, { sides: [{ at: '/p/a.txt', text: 'one\n' }, { at: '/p/b.txt', text: 'two\n' }], title: 'a.txt - b.txt' });
  // Code OSS has copied the classes already.
  const look = await page.evaluate(() => {
    const frame = document.createElement('iframe'); document.body.append(frame); const apart = frame.contentDocument, container = apart.createElement('div'), pane = document.getElementById('pane'), row = () => frame.contentWindow.getComputedStyle(apart.querySelector('.rb-lh-tools')).display;
    container.className = 'monaco-workbench rb-workbench'; container.innerHTML = '<div class="part titlebar"><div class="titlebar-container"><div class="titlebar-center"><div class="window-title">b.txt</div></div></div></div>'; apart.body.append(container); container.append(pane); const before = row(); for (let turn = 0; turn < 3; turn++) tab.inner(new code.Dimension(900, 500));
    return [before, row(), container.querySelectorAll('style').length, document.querySelectorAll('style.rb-workbench-style').length, container.querySelector('style') instanceof HTMLStyleElement, container.querySelector('.window-title').getClientRects().length];
  });
  assert.deepEqual(look, ['block', 'flex', 1, 1, true, 1]);
});

test('equal texts, and folding only where both sides fold alike', options, async t => {
  const { page, button, until, told, count, enabled, choose, shot } = await open(t, { title: 'one.txt - two.txt', sides: [{ at: '/p/one.txt', text: 'a\nb\n' }, { at: '/p/two.txt', text: 'a\nb\n' }] }), note = page.locator('.rb-lh-note');
  await until(count, 'No differences'); assert.equal(await note.locator('span').last().textContent(), 'Contents are identical'); assert.deepEqual(await enabled(...arrows), [false, false]); await shot('compare-same');
  const height = async () => (await told('layouts')).at(-1)[1], low = await height(); await page.getByRole('button', { name: 'Hide' }).click(); assert.equal(await note.isVisible(), false); assert.equal(await height(), low + 38); await page.evaluate(() => right.setPosition({ lineNumber: 2 })); assert.equal(await note.isVisible(), false);
  await button('Collapse Unchanged Fragments').click(); await until(() => button('Collapse Unchanged Fragments').getAttribute('aria-pressed'), 'true'); assert.deepEqual((await told('options')).at(-1), { hideUnchangedRegions: { enabled: true } });
  await choose('Ignore whitespaces and empty lines'); await until(() => page.evaluate(() => settings.rocketbrain.desktop.comparison?.ignore), 'lines');
});

test('only the line separators differ', options, async t => {
  const { page, until, count } = await open(t, { title: 'x', sides: [{ at: '/p/one.txt', text: 'a\nb' }, { at: '/p/two.txt', text: 'a\r\nb' }] });
  await until(count, 'No differences'); assert.equal(await page.locator('.rb-lh-note span').last().textContent(), 'Contents have differences only in line separators');
  // Also under a rule of our own.
  await page.evaluate(() => { window.rule = tab; }); await page.getByRole('button', { name: 'Settings (Ctrl+Shift+D)' }).click(); await page.getByRole('menu').getByText('Ignore whitespaces', { exact: true }).click(); await until(() => page.evaluate(() => settings.rocketbrain.desktop.comparison?.ignore), 'blanks'); await until(count, 'No differences'); assert.equal(await page.locator('.rb-lh-note').isVisible(), true);
});

test('a revision of Git: the lock, Local, no Swap Sides, and the other files of the same list', options, async t => {
  const { page, button, until, told, count, titles, shot } = await open(t, { title: 'one.txt', sides: [{ at: '/p/one.txt', git: 'abc123', text: 'a' }, { at: '/p/one.txt', text: 'b' }] });
  await until(count, '1 difference'); assert.deepEqual(await titles(), [['abc123', '', true], ['Local', '', false]]); assert.deepEqual([await button('Swap Sides').isVisible(), await button('Compare Next File (Alt+Shift+Right)').isVisible()], [false, false]);
  await page.evaluate(() => tell({ 'rocketbrain.vcs.compareNext': true, 'rocketbrain.vcs.compareFiles': '1/3 files' })); assert.equal(await page.locator('.rb-lh-count').textContent(), '1/3 files'); await shot('compare-git');
  assert.equal(await button('Compare Previous File (Alt+Shift+Left)').isEnabled(), false); await button('Compare Next File (Alt+Shift+Right)').click(); assert.deepEqual(await told('commands'), ['rocketbrain.vcs.compareNextFile']);
  // The keys tell about the tab in front; another tab keeps what it showed.
  await page.evaluate(() => { editors.activeEditorPane = {}; tell({ 'rocketbrain.vcs.compareNext': false, 'rocketbrain.vcs.compareFiles': '' }); }); assert.equal(await page.locator('.rb-lh-count').textContent(), '1/3 files');
  await button('Jump to Source (F4)').click(); assert.equal((await told('opened')).at(-1)[0].resource, '/p/one.txt');
});
