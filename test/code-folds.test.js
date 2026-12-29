'use strict';

// The folds of opening and their look (desktop/workbench/rocketbrainCodeFolds.ts) together with the real extension side
// (src/java/default-folds-vscode.js). Only the editor and the folding of Code OSS are small stand-ins: the folding keeps
// ranges by their first line, lets a range of our own win over one of a provider and hides the lines after the first.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const esbuild = require('esbuild');
const { registerDefaultFolds, FOLD_SETTING } = require('../src/java/default-folds-vscode');
const { DEFAULT_FOLDS } = require('../src/java/default-folds');
const { bookmarkBar } = require('./helpers/bookmark-bar.js');

const root = path.join(__dirname, '..'), source = path.join(root, 'desktop', 'workbench', 'rocketbrainCodeFolds.ts');
// The names of Code OSS the module imports; what it registers is written down.
const codeOss = `const seen = globalThis.codeFoldsSeen = { parts: [], defaults: [], themes: [] };
export const ILanguageFeaturesService = 'languageFeatures', visit = () => { throw Error('Use the real JSON parser in code-folds-editor.test.js'); };
export const registerEditorContribution = (id, ctor, when) => seen.parts.push({ id, ctor, when }), EditorContributionInstantiation = { Eager: 0, AfterFirstRender: 1 };
export const Registry = { as: key => ({ registerDefaultConfigurations: rows => seen.defaults.push([key, ...rows]) }) }, registerThemingParticipant = participant => seen.themes.push(participant);
export const ICommandService = 'commands', IConfigurationService = 'settings', FoldingController = { get: editor => editor.folding }, TokenArray = { create: parts => ({ parts }) };
export const StableEditorScrollState = { capture: editor => { const [first] = editor.getVisibleRanges(), top = editor.getTopForLineNumber(first.startLineNumber) - editor.getScrollTop(); return { restore: () => editor.setScrollTop(editor.getTopForLineNumber(first.startLineNumber) - top) }; } };`;
let loaded;
const load = () => loaded ??= (async () => {
  const built = await esbuild.build({ entryPoints: [source], bundle: true, write: false, format: 'cjs', logLevel: 'silent', plugins: [{ name: 'code-oss', setup(build) {
    build.onResolve({ filter: /^\.\.\/\.\.\// }, () => ({ path: 'code-oss', namespace: 'code-oss' }));
    build.onLoad({ filter: /.*/, namespace: 'code-oss' }, () => ({ contents: codeOss, loader: 'js' }));
  } }] });
  const module = { exports: {} };
  new Function('module', 'exports', built.outputFiles[0].text)(module, module.exports);
  return { ...module.exports, seen: globalThis.codeFoldsSeen };
})();

const SAMPLE = [
  'package depot;',                                                                            // 1
  '',                                                                                          // 2
  'import java.util.List;',                                                                    // 3
  'import java.util.Map;',                                                                     // 4
  'import java.util.TreeMap;',                                                                 // 5
  '',                                                                                          // 6
  '@SuppressWarnings({"unchecked", "serial"})',                                                // 7
  'public class Depot {',                                                                      // 8
  '    private final Map<String, List<Long>> crates = new TreeMap<String, List<Long>>();',     // 9
  '    private int limit;',                                                                    // 10
  '',                                                                                          // 11
  '    public int limit() {',                                                                  // 12
  '        return limit;',                                                                     // 13
  '    }',                                                                                     // 14
  '',                                                                                          // 15
  '    void each(List<String> labels) {',                                                      // 16
  '        labels.forEach(label -> {',                                                         // 17
  '            crates.remove(label);',                                                         // 18
  '        });',                                                                               // 19
  '    }',                                                                                     // 20
  '}',                                                                                         // 21
].join('\n');

const emitter = () => { const listeners = new Set(); return { on: listener => { listeners.add(listener); return { dispose: () => listeners.delete(listener) }; }, fire: event => { for (const listener of [...listeners]) listener(event); } }; };
const selection = (line, column, toLine = line, toColumn = column) => ({ startLineNumber: line, startColumn: column, endLineNumber: toLine, endColumn: toColumn,
  selectionStartLineNumber: line, selectionStartColumn: column, positionLineNumber: toLine, positionColumn: toColumn });
function fakeModel(uri, text, languageId = 'java') {
  let lines = text.split('\n'), version = 1;
  const model = { reads: 0, uri: { toString: () => uri }, getLanguageId: () => languageId, getVersionId: () => version, getAlternativeVersionId: () => version, getLineCount: () => lines.length,
    getLineContent: line => { model.reads++; return lines[line - 1]; }, getLineMaxColumn: line => lines[line - 1].length + 1, getOptions: () => ({ tabSize: 4 }),
    text: () => lines.join('\n'), edit(next) { lines = next.split('\n'); version++; },
    // Two colours a line: its indentation and the rest.
    tokenization: { getLineTokens: line => { const length = lines[line - 1].length, indent = length - lines[line - 1].trimStart().length;
      return { getCount: () => 2, getStartOffset: at => at ? indent : 0, getEndOffset: at => at ? length : indent, getMetadata: at => at ? 7 : 1 }; } } };
  return model;
}
function fakeEditor(model, commands, settings = {}) {
  const events = { decorations: emitter(), model: emitter(), hidden: emitter(), content: emitter(), tokens: emitter(), scroll: emitter(), caret: emitter(), mouse: emitter() };
  const regions = [], restored = [], changed = emitter();
  // A line is 10 high. Hiding lines leaves the scroll position where it is; the lines after them come up.
  let scrollTop = 0;
  const topOf = line => 10 * Array.from({ length: line - 1 }, (_, at) => at + 1).filter(at => !editor._getViewModel().getHiddenAreas().some(area => at >= area.startLineNumber && at <= area.endLineNumber)).length;
  const editor = { getScrollTop: () => scrollTop, setScrollTop: top => { scrollTop = Math.max(0, top); }, getTopForLineNumber: topOf, hasPendingScrollAnimation: () => false, events, regions, restored, model, selections: [selection(1, 1)], visible: [{ startLineNumber: 1, endLineNumber: 60 }], focused: true, inTab: true, foldedImports: false,
    getModel: () => editor.model, getSelections: () => editor.selections, getVisibleRanges: () => editor.visible, hasTextFocus: () => editor.focused,
    setSelections: next => { editor.selections = next.map(item => item.startLineNumber ? item : selection(item.selectionStartLineNumber, item.selectionStartColumn, item.positionLineNumber, item.positionColumn)); },
    createDecorationsCollection() { let marks = []; const own = { sets: 0, set: next => { marks = [...next]; own.sets++; }, clear: () => { marks = []; }, getRanges: () => marks.map(mark => mark.range), marks: () => marks }; return own; },
    // What others have put on the text: { line, options }.
    others: [], getDecorationsInRange: ({ startLineNumber, endLineNumber }) => editor.others.filter(({ line }) => line >= startLineNumber && line <= endLineNumber).map(({ line, options }) => ({ range: { startLineNumber: line, startColumn: 1, endLineNumber: line, endColumn: 9 }, options })),
    _getViewModel: () => ({ getHiddenAreas: () => regions.filter(region => region.isCollapsed && !regions.some(outer => outer.isCollapsed && outer.startLineNumber < region.startLineNumber && outer.endLineNumber >= region.endLineNumber))
      .map(region => ({ startLineNumber: region.startLineNumber + 1, startColumn: 1, endLineNumber: region.endLineNumber, endColumn: 1 })) }),
    onDidChangeModel: events.model.on, onDidChangeHiddenAreas: events.hidden.on, onDidChangeModelContent: events.content.on, onDidChangeModelTokens: events.tokens.on, onDidChangeModelDecorations: events.decorations.on,
    onDidScrollChange: events.scroll.on, onDidChangeCursorPosition: events.caret.on, onMouseDown: events.mouse.on,
    invokeWithinContext: run => run({ get: id => id === 'commands' ? commands : id === 'languageFeatures' ? { foldingRangeProvider: { register() {} } } : { getValue: key => settings[key], onDidChangeConfiguration: changed.on } }),
    changeSetting(key, value) { settings[key] = value; changed.fire({ affectsConfiguration: asked => asked === key }); },
    getContainerDomNode: () => ({ closest: selector => selector === '.editor-group-container' && editor.inTab || selector.includes('.monaco-diff-editor') && editor.inComparison ? {} : null }),
    folding: {
      // Code OSS keeps the folded ranges, and those of our own also when they are open.
      saveViewState: () => ({ collapsedRegions: regions.filter(region => region.isCollapsed || region.source).map(region => ({ ...region })), provider: 'syntax', foldedImports: editor.foldedImports }),
      restoreViewState(state) {
        restored.push(state); editor.foldedImports = !!state.foldedImports;
        for (const range of state.collapsedRegions ?? []) {
          const at = regions.findIndex(region => region.startLineNumber === range.startLineNumber);
          if (at < 0) regions.push({ ...range }); else if (range.source === 1) regions[at] = { ...range }; else regions[at].isCollapsed = range.isCollapsed;
        }
        regions.sort((left, right) => left.startLineNumber - right.startLineNumber); events.hidden.fire();
      },
      getFoldingModel: async () => ({ getRegionAtLine: line => regions.filter(region => region.startLineNumber <= line && region.endLineNumber >= line).at(-1) ?? null,
        toggleCollapseState(list) { for (const region of list) region.isCollapsed = !region.isCollapsed; events.hidden.fire(); } }),
    } };
  return editor;
}
// The extension with the documents of the models, and the command service of the workbench in front of it.
function fakeHost(models, values = {}) {
  const registered = new Map(), will = emitter(), did = emitter(), calls = [];
  const vscode = { commands: { registerCommand: (id, run) => { registered.set(id, run); return { dispose() {} }; } }, window: { visibleTextEditors: [] },
    workspace: { get textDocuments() { return models.map(model => ({ uri: model.uri, languageId: model.getLanguageId(), version: model.getVersionId(), getText: () => model.text() })); },
      getConfiguration: section => ({ get: key => values[section ? `${section}.${key}` : key] }) } };
  const commands = { calls, will, did, onWillExecuteCommand: will.on, onDidExecuteCommand: did.on, async executeCommand(id, ...args) { calls.push(id); if (!registered.has(id)) throw new Error(`command '${id}' not found`); return registered.get(id)(...args); } };
  return { vscode, commands, start: () => registerDefaultFolds({ subscriptions: [] }, vscode) };
}
const settle = (ms = 20) => new Promise(done => setTimeout(done, ms));
let files = 0;
async function opened(text = SAMPLE, change = () => {}, values = {}) {
  const { seen } = await load(), model = fakeModel(`file:///depot/File${++files}.java`, text), host = fakeHost([model], values);
  host.start();
  const editor = fakeEditor(model, host.commands, values);
  change(editor);
  const part = new seen.parts[0].ctor(editor), [dresses, inline] = [part.folds.dresses, part.folds.inline];
  await settle();
  part.folds.refresh();
  return { model, host, editor, part, dresses, inline, seen };
}
const shape = marks => marks.map(({ range, options }) => [range.startLineNumber, range.startColumn, range.endColumn, options.before?.content ?? '', options.after?.content ?? '']);

test('only a trusted local source in a legacy IDEA module gets closure labels', t => {
  const { legacyModule } = require('../src/java/default-folds-vscode');
  const { pathToFileURL } = require('node:url');
  const folder = fs.realpathSync(fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'rb-fold-')));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  const dir = path.join(folder, 'books'), iml = path.join(dir, 'books.iml');
  fs.mkdirSync(path.join(dir, 'src'), { recursive: true });
  fs.mkdirSync(path.join(folder, '.idea'));
  fs.writeFileSync(path.join(folder, '.idea', 'misc.xml'), '<project><component name="ProjectRootManager" languageLevel="JDK_1_7"/></project>');
  const moduleLevel = (level = '') => fs.writeFileSync(iml, `<module><component name="NewModuleRootManager" ${level}>
    <content url="file://$MODULE_DIR$"><sourceFolder url="file://$MODULE_DIR$/src"/><excludeFolder url="file://$MODULE_DIR$/src/out"/></content>
    </component></module>`);
  const file = { scheme: 'file', fsPath: path.join(dir, 'src', 'Action.java') };
  fs.writeFileSync(file.fsPath, '');
  const workspace = { isTrusted: true, getWorkspaceFolder: () => ({ uri: { scheme: 'file', fsPath: folder } }) };
  const read = (chosen = {}, item = file) => legacyModule(workspace, { get: () => chosen }, item);
  moduleLevel();
  assert.equal(read(), true);
  assert.equal(read({ project: '17' }), false);
  moduleLevel('LANGUAGE_LEVEL="JDK_1_8"');
  assert.equal(read(), false);
  moduleLevel('LANGUAGE_LEVEL="JDK_1_7"');
  assert.equal(read({ project: '17' }), true);
  assert.equal(read({ modules: { [pathToFileURL(dir).href]: '17' } }), false);
  assert.equal(read({}, { ...file, scheme: 'untitled' }), false);
  assert.equal(read({}, { ...file, authority: 'share' }), false);
  assert.equal(read({}, { ...file, fsPath: iml }), false);
  fs.mkdirSync(path.join(dir, 'src', 'out'));
  const excluded = path.join(dir, 'src', 'out', 'Action.java');
  fs.writeFileSync(excluded, '');
  assert.equal(read({}, { ...file, fsPath: excluded }), false);
  workspace.isTrusted = false;
  assert.equal(read(), false);
  workspace.isTrusted = true;
  fs.writeFileSync(path.join(dir, 'pom.xml'), '<project/>');
  assert.equal(read(), false);
  fs.unlinkSync(path.join(dir, 'pom.xml'));
  fs.writeFileSync(path.join(dir, 'second.iml'), '');
  assert.equal(read(), false);
});

test('manual Java ranges reuse opening tokens and update with document version and settings', () => {
  const providers = new Map(), settings = {}, host = fakeHost([], settings);
  let reads = 0;
  const text = '// a\n// b\n@SuppressWarnings(\n  "old"\n)\nclass A {}';
  const doc = { uri: { toString: () => 'file:///depot/Marked.java' }, version: 1, languageId: 'java', getText() { reads++; return text; } };
  const vscode = { ...host.vscode, workspace: { ...host.vscode.workspace, textDocuments: [doc] },
    languages: { registerFoldingRangeProvider(lang, provider) { providers.set(lang, provider); } },
    FoldingRange: class { constructor(start, end) { Object.assign(this, { start, end }); } } };
  const { answer } = registerDefaultFolds({ subscriptions: [] }, vscode);
  const get = () => answer(doc.uri.toString()).javaLabels.map(label => label.placeholder);
  const provider = providers.get('java');
  assert.deepEqual(get(), ['/.../', '/old/']);
  assert.deepEqual(provider.provideFoldingRanges(doc).map(({ start, end }) => [start, end]), [[0, 1], [2, 4]]);
  assert.equal(reads, 1);
  settings[`${FOLD_SETTING}.suppressWarnings`] = false;
  assert.deepEqual(get(), ['/.../', '(...)']);
  doc.version++;
  assert.equal(provider.provideFoldingRanges(doc, null, { isCancellationRequested: true }), undefined);
  assert.equal(reads, 2);
  assert.deepEqual(get(), ['/.../', '(...)']);
  assert.equal(reads, 3);
});

test('a delayed Java label cannot conceal another range or survive a tab change', async t => {
  const source = '\n// comment\n// second\npackage p;\nclass C {}';
  const { editor, model, dresses, part } = await opened(source);
  t.after(() => part.dispose());
  assert.deepEqual(shape(dresses.marks()), [[2, 1, 11, '/.../', '']]);
  editor.regions[0].endLineNumber++;
  editor.events.hidden.fire(); await settle();
  assert.deepEqual(shape(dresses.marks()), []);
  model.edit(source.replace('second', 'third'));
  editor.events.content.fire({ changes: [] });
  editor.model = fakeModel('file:///depot/other.txt', source, 'plaintext');
  editor.events.model.fire(); await settle(250);
  assert.deepEqual(shape(dresses.marks()), []);
});

test('a Java file that is new to the window gets the folds of opening through the folding of Code OSS', async () => {
  const { editor, dresses, inline, host, seen, model } = await opened();
  assert.deepEqual(host.commands.calls, ['rocketbrain.java.defaultFolds']);
  // The imports are a range a provider knows too; the method ends on the line of its brace, which only a range of our own does.
  assert.deepEqual(editor.restored, [{ collapsedRegions: [{ startLineNumber: 3, endLineNumber: 5, isCollapsed: true, source: 0 }, { startLineNumber: 12, endLineNumber: 14, isCollapsed: true, source: 1 }],
    lineCount: 21, provider: 'syntax', foldedImports: true }]);
  assert.deepEqual(editor._getViewModel().getHiddenAreas().map(area => [area.startLineNumber, area.endLineNumber]), [[4, 5], [13, 14]]);
  // Inside a line the text gives way to a box of its own.
  const types = SAMPLE.split('\n')[8].lastIndexOf('<String') + 1;
  assert.deepEqual(shape(inline.marks()), [[7, 1, 43, '/unchecked, serial/', ''], [9, types, types + 20, '<~>', '']]);
  for (const mark of inline.marks()) {
    assert.equal(mark.options.inlineClassName, 'rocketbrain-fold-gone');
    assert.equal(mark.options.before.inlineClassName, 'rocketbrain-fold-box');
    assert.equal(mark.options.before.cursorStops, 3);
  }
  // "import ..." and "limit() { return limit; }": the text behind the box is hidden, the statement keeps its colours.
  assert.deepEqual(shape(dresses.marks()), [[3, 8, 23, '...', ''], [12, 23, 25, ' { ', ''], [12, 25, 25, 'return limit;', ' }']]);
  const [, , statement] = dresses.marks();
  assert.deepEqual(statement.options.before.tokens, { parts: [{ length: 13, metadata: 7 }] });
  assert.equal(statement.options.before.inlineClassName, undefined);
  assert.equal(statement.options.after.inlineClassName, 'rocketbrain-fold-box rocketbrain-fold-dress');
  assert.equal(statement.options.showIfCollapsed, true);
  assert.equal(dresses.marks()[1].options.inlineClassName, 'rocketbrain-fold-gone');
  assert.equal(model.text(), SAMPLE, 'no text is touched');

  // The part is registered eagerly, which is what lets it take part in the state of a tab.
  assert.deepEqual(seen.parts.map(part => [part.id, part.when]), [['editor.contrib.rocketbrainCodeFolds', 0]]);
  assert.deepEqual(seen.defaults, [['base.contributions.configuration', { overrides: { 'editor.foldingHighlight': false } }]]);
});

test('a tab that is shown again keeps what the user made of its folds', async () => {
  const { editor, host, dresses, part, model, seen } = await opened();
  const folds = await editor.folding.getFoldingModel();
  folds.toggleCollapseState([folds.getRegionAtLine(12)]);
  await settle();
  assert.deepEqual(shape(dresses.marks()), [[3, 8, 23, '...', '']]);
  // Another file takes the editor, then this one comes back.
  const other = fakeModel('file:///depot/notes.txt', 'plain', 'plaintext');
  editor.model = other; editor.regions.splice(0); editor.events.model.fire();
  editor.model = model; editor.regions.push({ startLineNumber: 3, endLineNumber: 5, isCollapsed: true, source: 0 }, { startLineNumber: 12, endLineNumber: 14, isCollapsed: false, source: 1 }); editor.events.model.fire();
  await settle();
  assert.deepEqual(host.commands.calls, ['rocketbrain.java.defaultFolds'], 'not asked again');
  assert.equal(editor.restored.length, 1);
  assert.equal(editor.regions[1].isCollapsed, false);
  // A second editor on the same file starts without folds of opening too.
  const second = fakeEditor(model, host.commands);
  new seen.parts[0].ctor(second);
  await settle();
  assert.deepEqual(second.restored, []);
  part.dispose();
});

test('the caret, an unrelated language and editors outside a file tab keep their text visible', async () => {
  const inMethod = await opened(SAMPLE, editor => { editor.selections = [selection(13, 9)]; });
  assert.deepEqual(inMethod.editor.restored[0].collapsedRegions.map(range => range.startLineNumber), [3]);
  const inAnnotation = await opened(SAMPLE, editor => { editor.selections = [selection(7, 20)]; });
  assert.deepEqual(shape(inAnnotation.inline.marks()).map(row => row[3]), ['<~>']);
  // An editor inside a comparison is no tab of a file.
  const compared = await opened(SAMPLE, editor => { editor.inTab = false; });
  assert.deepEqual([compared.host.commands.calls, compared.editor.restored, compared.inline.marks()], [[], [], []]);
  const { seen } = await load(), text = fakeModel('file:///depot/readme.md', SAMPLE, 'markdown'), host = fakeHost([text]);
  host.start();
  const editor = fakeEditor(text, host.commands);
  new seen.parts[0].ctor(editor);
  await settle();
  assert.deepEqual([host.commands.calls, editor.restored], [[], []]);
});

test('the rows of the page decide what is folded and how a short body is drawn', async () => {
  const off = await opened(SAMPLE, () => {}, { 'editor.foldingImportsByDefault': false, [`${FOLD_SETTING}.oneLineMethods`]: false, [`${FOLD_SETTING}.suppressWarnings`]: false,
    [`${FOLD_SETTING}.genericParameters`]: false, [`${FOLD_SETTING}.methodBodies`]: true });
  assert.deepEqual(off.editor.restored[0].collapsedRegions.map(range => [range.startLineNumber, range.endLineNumber, range.source]), [[12, 14, 1], [16, 20, 1]]);
  assert.equal(off.editor.restored[0].foldedImports, false, 'the import folding of Code OSS is not switched off for a file that folded none');
  assert.deepEqual(off.inline.marks(), []);
  // Without the one-line look a folded body is "{...}".
  assert.deepEqual(shape(off.dresses.marks()), [[12, 24, 25, '{...}', ''], [16, 36, 37, '{...}', '']]);
  // The right margin of the editor is the one of the extension.
  const narrow = await opened(SAMPLE, () => {}, { 'editor.wordWrapColumn': 30 });
  assert.deepEqual(narrow.editor.restored[0].collapsedRegions.map(range => range.startLineNumber), [3]);
});

test('an answer for another version of the text is not used, and the extension may come up late', async () => {
  const { seen } = await load(), model = fakeModel(`file:///depot/File${++files}.java`, SAMPLE), host = fakeHost([model]);
  const editor = fakeEditor(model, host.commands);
  new seen.parts[0].ctor(editor);
  await settle();
  assert.deepEqual(editor.restored, [], 'the command is not there yet');
  host.start();
  await settle(700);
  assert.equal(host.commands.calls.length, 2);
  assert.deepEqual(editor.restored[0].collapsedRegions.map(range => range.startLineNumber), [3, 12]);

  // The extension answers from a text one edit behind.
  const late = fakeModel(`file:///depot/File${++files}.java`, SAMPLE), behind = fakeHost([late]);
  behind.vscode.commands.registerCommand('rocketbrain.java.defaultFolds', () => ({ version: late.getVersionId() - 1, folds: [{ kind: 'oneLineMethod', startLine: 0, endLine: 2 }] }));
  const lagging = fakeEditor(late, behind.commands);
  const waiting = new seen.parts[0].ctor(lagging);
  await settle();
  assert.deepEqual(lagging.restored, []);
  waiting.dispose();
});

test('moving the caret into a folded place opens it; passing its line up or down does not', async () => {
  const { editor, inline } = await opened();
  const caret = async (lineNumber, column, source) => { editor.events.caret.fire({ position: { lineNumber, column }, source }); await settle(5); };
  const closed = () => editor.regions.filter(region => region.isCollapsed).map(region => region.startLineNumber);
  await caret(11, 1, 'keyboard');
  await caret(12, 25, 'keyboard');       // Down from the line above lands behind the brace
  assert.deepEqual(closed(), [3, 12]);
  await caret(12, 10, 'keyboard');       // Home, Left: before the folded part
  await caret(12, 23, 'keyboard');       // at its edge
  assert.deepEqual(closed(), [3, 12]);
  await caret(12, 24, 'keyboard');       // Right, End: into it
  assert.deepEqual(closed(), [3]);
  await caret(1, 1, 'keyboard');
  await caret(3, 23, 'api');             // a search hit or a jump to the end of the first import
  assert.deepEqual(closed(), []);
  // Inside a line: the edges are places before and behind the fold, between them it opens.
  await caret(7, 1, 'keyboard'); await caret(7, 43, 'keyboard');
  assert.equal(inline.marks().length, 2);
  await caret(9, 60, 'modelChange');     // an edit above pushed the caret along
  assert.equal(inline.marks().length, 2);
  await caret(7, 2, 'keyboard');
  assert.deepEqual(shape(inline.marks()).map(row => row[3]), ['<~>']);
  await caret(9, SAMPLE.split('\n')[8].lastIndexOf('<String') + 3, 'mouse');
  assert.deepEqual(inline.marks(), []);
});

test('a click on a grey box opens its fold', async () => {
  const { editor, dresses, inline } = await opened();
  const press = async (mark, piece, column, leftButton = true) => { editor.events.mouse.fire({ event: { leftButton }, target: { type: 6, position: { lineNumber: mark.range.startLineNumber, column },
    detail: { mightBeForeignElement: false, injectedText: { options: mark.options[piece] } } } }); await settle(5); };
  const closed = () => editor.regions.filter(region => region.isCollapsed).map(region => region.startLineNumber);
  const [imports, brace] = dresses.marks(), [annotation, types] = inline.marks();
  await press(brace, 'before', 23, false);
  editor.events.mouse.fire({ event: { leftButton: true }, target: { type: 6, position: { lineNumber: 12, column: 23 }, detail: { mightBeForeignElement: false, injectedText: null } } });
  editor.events.mouse.fire({ event: { leftButton: true }, target: { type: 7, position: { lineNumber: 12, column: 25 }, detail: {} } });
  await settle(5);
  assert.deepEqual(closed(), [3, 12], 'the right button, plain text and the room behind the line open nothing');
  await press(brace, 'before', 23);
  assert.deepEqual(closed(), [3]);
  await press(imports, 'before', 8);
  assert.deepEqual(closed(), []);
  await press(types, 'before', types.range.startColumn);
  assert.deepEqual(shape(inline.marks()).map(row => row[3]), ['/unchecked, serial/']);
  await press(annotation, 'before', 1);
  assert.deepEqual(inline.marks(), []);
});

// A tab with a method of one line, folded on opening: line 12 shows what stands on line 13.
const change = { linesDecorationsClassName: 'dirty-diff-glyph dirty-diff-modified primary', description: 'dirty-diff-decoration' }, stop = { glyphMarginClassName: 'codicon-debug-breakpoint', glyphMargin: { position: 3 }, glyphMarginHoverMessage: { value: 'Breakpoint' }, zIndex: 9999, description: 'breakpoint-decoration' };
const beside = dresses => dresses.marks().filter(({ options }) => options.linesDecorationsClassName || options.glyphMarginClassName).map(({ range, options }) => [range.startLineNumber, options.linesDecorationsClassName ?? options.glyphMarginClassName, ...options.glyphMargin ? [options.glyphMargin.position] : []]);

test('what the gutter says of a statement stands beside the line that shows it', async () => {
  const { editor, dresses, part } = await opened(SAMPLE, page => { page.others.push({ line: 13, options: change }, { line: 13, options: stop }); }), look = async () => { editor.events.decorations.fire(); await settle(); return beside(dresses); };
  const both = [[12, 'dirty-diff-glyph dirty-diff-modified primary rocketbrain-fold-carried'], [12, 'codicon-debug-breakpoint rocketbrain-fold-carried', 3]];
  assert.deepEqual(beside(dresses).sort((a, b) => a.length - b.length), both);
  const [point] = dresses.marks().filter(({ options }) => options.glyphMarginClassName); assert.deepEqual([point.options.glyphMarginHoverMessage, point.options.zIndex], [{ value: 'Breakpoint' }, 9999]);
  // They come and go with those of the line, and no look draws twice what is there.
  const drawn = dresses.sets; await look(); assert.equal(dresses.sets, drawn);
  editor.others.length = 0; assert.deepEqual(await look(), []);
  editor.others.push({ line: 14, options: change }, { line: 13, options: { ...change, linesDecorationsClassName: 'dirty-diff-glyph dirty-diff-added primary' } }); assert.deepEqual(await look(), [[12, 'dirty-diff-glyph dirty-diff-added primary rocketbrain-fold-carried']], 'one change is enough');
  // The line has marks of its own: a change, or something in the same lane. The marks beside the text and those of the folding are no concern of this one.
  editor.others.push({ line: 12, options: { ...change, linesDecorationsClassName: 'dirty-diff-glyph dirty-diff-deleted primary' } }, { line: 13, options: stop }, { line: 13, options: { glyphMarginClassName: 'codicon-other-glyph' } }, { line: 13, options: { glyphMarginClassName: 'codicon-rocketbrain-mark-recursive', glyphMargin: { position: 3 }, description: 'Rocketbrain gutter mark' } });
  assert.deepEqual(await look(), [[12, 'codicon-debug-breakpoint rocketbrain-fold-carried', 3], [12, 'codicon-other-glyph rocketbrain-fold-carried', 2]]);
  editor.others.push({ line: 12, options: stop }); assert.deepEqual(await look(), [[12, 'codicon-other-glyph rocketbrain-fold-carried', 2]]);
  // What Code OSS offers under the pointer stands in the lane of the breakpoints, and is none.
  editor.others.splice(0, 9, { line: 13, options: stop }, { line: 12, options: { glyphMarginClassName: 'codicon codicon-debug-hint', glyphMargin: { position: 3 }, description: 'breakpoint-helper-decoration' } }); assert.deepEqual(await look(), [[12, 'codicon-debug-breakpoint rocketbrain-fold-carried', 3]]);
  // Beside "{...}" nothing is told of what cannot be read, and an open method has its marks where they are.
  editor.others.splice(0, 9, { line: 13, options: change }); editor.changeSetting('rocketbrain.editor.folding.oneLineMethods', false); await settle(); assert.deepEqual([beside(dresses), shape(dresses.marks()).find(([line]) => line === 12)[3]], [[], '{...}']);
  editor.changeSetting('rocketbrain.editor.folding.oneLineMethods', true); await settle(); assert.equal(beside(dresses).length, 1);
  await part.folds.open(12); await settle(); assert.deepEqual(beside(dresses), []);
});

test('the bar of a bookmark on a hidden statement stands at the line that shows it', async () => {
  const bar = bookmarkBar(), { editor, dresses, part } = await opened(SAMPLE, page => { page.others.push({ line: 13, options: bar }); }), look = async () => { editor.events.decorations.fire(); await settle(); return bars(); };
  const bars = () => dresses.marks().filter(({ options }) => options.isWholeLine).map(({ range, options }) => [range.startLineNumber, options.className]), own = [[12, bar.className]];
  assert.ok(bar.isWholeLine && bar.className && !bar.glyphMarginClassName, 'this is all the editor gets of a bookmark');
  assert.deepEqual(bars(), own); const drawn = dresses.sets; await look(); assert.equal(dresses.sets, drawn, 'it is drawn once');
  // It goes and comes with the bookmark, two of them are one bar, and a line that has its own bar gets none.
  editor.others.length = 0; assert.deepEqual(await look(), []);
  editor.others.push({ line: 13, options: bar }, { line: 14, options: bar }); assert.deepEqual(await look(), own);
  editor.others.push({ line: 12, options: bar }); assert.deepEqual(await look(), []);
  // The colour of a whole line, and what another extension draws there, is nothing the folded line has to tell. All extensions have the same description.
  editor.others.splice(0, 9, { line: 13, options: { ...bar, isWholeLine: false } }, { line: 13, options: { ...bar, overviewRuler: undefined } }, { line: 13, options: { ...bar, overviewRuler: { ...bar.overviewRuler, color: { id: 'charts.red' } } } }, { line: 13, options: { ...bar, overviewRuler: { ...bar.overviewRuler, color: '#3574f0' } } },
    { line: 13, options: { ...bar, overviewRuler: { ...bar.overviewRuler, position: 7 } } }, { line: 13, options: { ...bar, description: 'selection-highlight' } }, { line: 13, options: { description: 'top-stack-frame', isWholeLine: true, className: 'debug-top-stack-frame-line' } }); assert.deepEqual(await look(), []);
  editor.others.splice(0, 9, { line: 13, options: bar }); assert.deepEqual(await look(), own);
  // An open method shows it where it is.
  await part.folds.open(12); await settle(); assert.deepEqual(bars(), []);
});

test('a click on such a mark opens the method', async () => {
  const className = 'cldr dirty-diff-glyph dirty-diff-modified primary rocketbrain-fold-carried', { editor } = await opened(SAMPLE, page => { page.others.push({ line: 13, options: change }); }), method = editor.regions.find(region => region.startLineNumber === 12);
  const press = async (target, leftButton = true) => { method.isCollapsed = true; editor.events.mouse.fire({ event: { leftButton }, target: { position: { lineNumber: 12, column: 1 }, ...target } }); await settle(); return !method.isCollapsed; };
  assert.equal(await press({ type: 4, element: { className, offsetLeft: 60 }, detail: { offsetX: 61 } }), true);
  assert.equal(await press({ type: 2, element: { className: 'cgmr codicon codicon-debug-breakpoint rocketbrain-fold-carried' }, detail: {} }), true);
  // Behind its edge the place belongs to the arrow of the fold, which Code OSS turns itself: twice would be not at all.
  assert.equal(await press({ type: 4, element: { className, offsetLeft: 60 }, detail: { offsetX: 64 } }), false);
  assert.equal(await press({ type: 2, element: { className: 'cgmr codicon codicon-debug-breakpoint' }, detail: {} }), false);
  assert.equal(await press({ type: 2, element: { className: 'cgmr rocketbrain-fold-carried' }, detail: {} }, false), false, 'the right button');
});

test('a statement with an error or a warning is not hidden, unless the user has folded it', async () => {
  const wave = (line, className = 'squiggly-error') => ({ line, options: { className, description: 'marker-decoration' } }), look = async editor => { editor.events.decorations.fire(); await settle(); };
  const hidden = editor => editor._getViewModel().getHiddenAreas().map(area => area.startLineNumber);
  // The problem is known when the folds of opening come, or it comes later.
  const known = await opened(SAMPLE, page => { page.others.push(wave(13)); }); assert.deepEqual([hidden(known.editor), known.editor.restored[0].collapsedRegions.length], [[4], 1]);
  for (const className of ['squiggly-error', 'squiggly-warning']) {
    const { editor } = await opened(); assert.deepEqual(hidden(editor), [4, 13]); editor.others.push(wave(12, className), wave(13, 'squiggly-hint'), wave(13, 'squiggly-info')); await look(editor); assert.deepEqual(hidden(editor), [4, 13], 'on the head it can be seen');
    editor.setScrollTop(150); const above = editor.getTopForLineNumber(20) - editor.getScrollTop(); editor.selections = [selection(20, 1)]; editor.others.push(wave(13, className)); await look(editor); assert.deepEqual(hidden(editor), [4], className);
    assert.equal(editor.getTopForLineNumber(20) - editor.getScrollTop(), above, 'the line of the caret stays where it is');
  }
  // What the user folds stays folded, also when the engine tells its problems anew, and after another tab.
  const { editor, part, model } = await opened(), fold = async () => { const regions = await editor.folding.getFoldingModel(); regions.toggleCollapseState([editor.regions.find(region => region.startLineNumber === 12)]); await settle(); };
  editor.others.push(wave(13)); await look(editor); assert.deepEqual(hidden(editor), [4]);
  await fold(); await look(editor); assert.deepEqual(hidden(editor), [4, 13]);
  editor.others.splice(0, 1, wave(13)); await look(editor); assert.deepEqual(hidden(editor), [4, 13]);
  const state = JSON.parse(JSON.stringify(part.saveViewState())); assert.deepEqual(state.closed, [12]);
  editor.model = fakeModel('file:///depot/Other.txt', 'a\nb', 'plaintext'); editor.regions.length = 0; editor.events.model.fire(); await settle();
  editor.model = model; editor.events.model.fire(); editor.folding.restoreViewState({ collapsedRegions: [{ startLineNumber: 12, endLineNumber: 14, isCollapsed: true, source: 1 }] }); part.restoreViewState(state); await settle(); assert.deepEqual(hidden(editor), [13]);
  // One of opening is opened in a tab that is shown again, when the problem has come meanwhile.
  editor.model = fakeModel('file:///depot/Other.txt', 'a\nb', 'plaintext'); editor.regions.length = 0; editor.events.model.fire(); await settle();
  editor.model = model; editor.events.model.fire(); editor.folding.restoreViewState({ collapsedRegions: [{ startLineNumber: 12, endLineNumber: 14, isCollapsed: true, source: 1 }] }); part.restoreViewState(undefined); await settle(); assert.deepEqual(hidden(editor), []);
});

test('others are told on which line a statement can be read', async () => {
  const { codeFoldLineOf, onCodeFoldLines } = await load(), all = [], listener = onCodeFoldLines(other => { all.push(other); }), { editor, part } = await opened();
  // The editors of the tests before may still tell something of their own.
  const told = () => all.filter(other => other === editor).length;
  assert.deepEqual([12, 13, 14, 4, 17].map(line => codeFoldLineOf(editor, line)), [12, 12, 14, 4, 17]); assert.ok(told() > 0);
  const count = told(); editor.events.scroll.fire(); await settle(); assert.equal(told(), count, 'nothing has changed');
  await part.folds.open(12); await settle(); assert.deepEqual([codeFoldLineOf(editor, 13), told()], [13, count + 1]); assert.equal(codeFoldLineOf({}, 13), 13);
  listener.dispose(); part.dispose(); assert.equal(told(), count + 1);
});

test('commands on the line of a fold take its hidden lines along', async () => {
  const { editor, host, inline } = await opened();
  const run = (commandId, ...selections) => { editor.selections = selections; host.commands.will.fire({ commandId, args: [] });
    return editor.selections.map(item => [item.startLineNumber, item.startColumn, item.endLineNumber, item.endColumn]); };
  // Deleting the line of a folded method deletes the method, copying it copies the method with its line end.
  assert.deepEqual(run('editor.action.deleteLines', selection(12, 9)), [[12, 1, 14, 6]]);
  for (const command of ['editor.action.clipboardCopyAction', 'editor.action.clipboardCutAction', 'editor.action.duplicateSelection', 'rocketbrain.desktop.copyEditorSelection']) {
    assert.deepEqual(run(command, selection(12, 9), selection(3, 1)), [[12, 1, 15, 1], [3, 1, 6, 1]], command);
  }
  // So do the other commands for whole lines, also with a selection that ends in the line of the fold.
  for (const command of ['editor.action.commentLine', 'editor.action.moveLinesUpAction', 'editor.action.moveLinesDownAction']) assert.deepEqual(run(command, selection(12, 9)), [[12, 1, 14, 6]], command);
  for (const command of ['editor.action.commentLine', 'editor.action.deleteLines']) {
    assert.deepEqual(run(command, selection(10, 5, 12, 12)), [[10, 5, 14, 6]], command);
    assert.deepEqual(run(command, selection(12, 9, 12, 12)), [[12, 9, 14, 6]], command);
  }
  // A selection that leaves the line of the fold out, one that is copied, a line without a fold, another command and an editor without the
  // focus stay as they are.
  assert.deepEqual(run('editor.action.commentLine', selection(10, 5, 12, 1)), [[10, 5, 12, 1]]);
  assert.deepEqual(run('editor.action.clipboardCopyAction', selection(12, 9, 12, 12)), [[12, 9, 12, 12]]);
  assert.deepEqual(run('editor.action.deleteLines', selection(10, 3)), [[10, 3, 10, 3]]);
  assert.deepEqual(run('editor.action.joinLines', selection(12, 9)), [[12, 9, 12, 9]]);
  editor.focused = false;
  assert.deepEqual(run('editor.action.deleteLines', selection(12, 9)), [[12, 9, 12, 9]]);
  editor.focused = true;
  // The lines a comparison hides are no fold.
  editor.inComparison = true;
  for (const command of ['editor.action.deleteLines', 'editor.action.clipboardCutAction', 'editor.action.commentLine']) assert.deepEqual(run(command, selection(12, 9)), [[12, 9, 12, 9]], command);
  editor.inComparison = false;
  // The key that opens a fold opens the one inside the line of the caret; Expand All opens all of them.
  run('editor.unfold', selection(10, 1));
  assert.equal(inline.marks().length, 2);
  run('editor.unfold', selection(7, 1));
  assert.deepEqual(shape(inline.marks()).map(row => row[3]), ['<~>']);
  run('editor.unfoldAll', selection(1, 1));
  assert.deepEqual(inline.marks(), []);
});

test('behind such a command the caret is where it was, not a selection the next key would replace', async () => {
  const { editor, host } = await opened(), at = () => editor.selections.map(item => [item.startLineNumber, item.startColumn, item.endLineNumber, item.endColumn]);
  const will = commandId => host.commands.will.fire({ commandId, args: [] }), did = commandId => host.commands.did.fire({ commandId, args: [] });
  editor.selections = [selection(12, 9)];
  // The copy command of the workbench runs the one of the editor inside it: only the outer one gives the caret back.
  will('rocketbrain.desktop.copyEditorSelection'); will('editor.action.clipboardCopyAction');
  assert.deepEqual(at(), [[12, 1, 15, 1]]);
  did('editor.action.clipboardCopyAction');
  assert.deepEqual(at(), [[12, 1, 15, 1]]);
  did('rocketbrain.desktop.copyEditorSelection');
  assert.deepEqual(at(), [[12, 9, 12, 9]]);
  assert.deepEqual(editor.regions.filter(region => region.isCollapsed).map(region => region.startLineNumber), [3, 12], 'the caret came back without opening the fold');
  // A command that failed told nobody that it is done; the next one starts anew.
  will('editor.action.commentLine'); editor.selections = [selection(3, 2)];
  will('editor.action.commentLine'); assert.deepEqual(at(), [[3, 1, 5, 26]]);
  did('editor.action.commentLine'); assert.deepEqual(at(), [[3, 2, 3, 2]]);
});

test('lines that are moved leave a range that begins or ends on the line they pass to the language', async () => {
  const { editor, host } = await opened(), open = editor.restored.length;
  const move = (isDown, ...selections) => { editor.selections = selections; host.commands.will.fire({ commandId: isDown ? 'editor.action.moveLinesDownAction' : 'editor.action.moveLinesUpAction', args: [] });
    return editor.restored.splice(open).map(state => state.collapsedRegions); };
  const left = [[{ startLineNumber: 12, endLineNumber: 14, isCollapsed: false, source: 0 }]];
  // The method on lines 12 to 14 itself moves, so does a line that does not reach it.
  assert.deepEqual([move(true, selection(12, 9)), move(false, selection(12, 9)), move(true, selection(10, 1)), move(false, selection(16, 1))], [[], [], [], []]);
  assert.deepEqual(move(true, selection(11, 1), selection(12, 9)), [], 'both move');
  assert.deepEqual(move(true, selection(11, 1)), left);
  assert.equal(editor.regions.find(region => region.startLineNumber === 12).isCollapsed, false);
  // Also one the user has opened, from above and from below.
  Object.assign(editor.regions.find(region => region.startLineNumber === 12), { source: 1 });
  assert.deepEqual(move(true, selection(9, 3, 12, 1)), left, 'a selection that ends in front of a line leaves it out');
  Object.assign(editor.regions.find(region => region.startLineNumber === 12), { source: 1, isCollapsed: true });
  assert.deepEqual(move(false, selection(15, 1)), left);
  editor.regions.find(region => region.startLineNumber === 12).source = 0;
  assert.deepEqual(move(true, selection(11, 1)), [], 'an open range of the language is none of ours');
});

test('hiding the lines of opening moves neither the line of the caret nor, without the caret in view, the first line', async () => {
  const lines = ['package big;', '', 'class Big {'];
  for (let at = 0; at < 100; at++) lines.push(`    int value${at}() {`, `        return ${at};`, '    }', '');
  lines.push('}');
  // Go to Declaration has put the caret on line 208 into the middle of the window when the folds come.
  const jump = await opened(lines.join('\n'), editor => { editor.selections = [selection(208, 9)]; editor.visible = [{ startLineNumber: 188, endLineNumber: 228 }]; editor.setScrollTop(1870); });
  assert.equal(jump.editor.restored[0].collapsedRegions.length, 100);
  assert.equal(jump.editor.getTopForLineNumber(208) - jump.editor.getScrollTop(), 200);
  const read = await opened(lines.join('\n'), editor => { editor.visible = [{ startLineNumber: 188, endLineNumber: 228 }]; editor.setScrollTop(1875); });
  assert.equal(read.editor.getTopForLineNumber(188) - read.editor.getScrollTop(), -5);
});

test('imports the caret stands in are not left to the import folding of Code OSS', async () => {
  const inImports = await opened(SAMPLE, editor => { editor.selections = [selection(5, 8)]; });
  assert.deepEqual(inImports.editor.restored.map(state => [state.collapsedRegions.map(range => range.startLineNumber), state.foldedImports]), [[[12], true]]);
  // Also when they are the only fold of the file.
  const alone = await opened('import java.util.List;\nimport java.util.Map;\n\nclass A {\n}', editor => { editor.selections = [selection(2, 8)]; });
  assert.deepEqual(alone.editor.restored.map(state => [state.collapsedRegions, state.foldedImports]), [[[], true]]);
});

test('a row of the page changes the look of the folds that are on the screen at once', async () => {
  const { editor, dresses } = await opened(), looks = () => shape(dresses.marks()).filter(row => row[0] === 12).map(row => row[3]);
  assert.deepEqual(looks(), [' { ', 'return limit;']);
  editor.changeSetting(`${FOLD_SETTING}.oneLineMethods`, false); await settle();
  assert.deepEqual(looks(), ['{...}']);
  editor.changeSetting(`${FOLD_SETTING}.oneLineMethods`, true); await settle();
  assert.deepEqual(looks(), [' { ', 'return limit;']);
  editor.changeSetting('editor.wordWrapColumn', 30); await settle();
  assert.deepEqual(looks(), ['{...}'], 'the joined line is longer than the new right margin');
});

test('the folds inside a line travel with the state of a tab and give way to a changed text', async () => {
  const { part, model, host, seen } = await opened();
  const state = JSON.parse(JSON.stringify(part.saveViewState()));
  assert.deepEqual(state.inline.map(row => [row[0], row[3], row[4]]), [[7, '@SuppressWarnings({"unchecked", "serial"})', '/unchecked, serial/'], [9, '<String, List<Long>>', '<~>']]);
  const again = fakeEditor(model, host.commands), next = new seen.parts[0].ctor(again);
  next.restoreViewState(state);
  assert.deepEqual(shape(next.folds.inline.marks()).map(row => row[3]), ['/unchecked, serial/', '<~>']);
  model.edit(SAMPLE.replace('"serial"', '"all"'));
  again.events.model.fire();
  next.restoreViewState(state);
  assert.deepEqual(shape(next.folds.inline.marks()).map(row => row[3]), ['<~>']);
  next.restoreViewState(undefined);
  assert.equal(next.saveViewState().inline.length, 1, 'a tab without a state keeps what it shows');
  next.restoreViewState({ inline: [[99, 1, 2, 'x', 'y'], 'broken'] });
  assert.equal(next.saveViewState(), undefined, 'rows that fit no line are dropped');
  next.restoreViewState(state);
  // An edit that empties a folded place takes its box away.
  next.folds.inline.marks()[0].range.endColumn = next.folds.inline.marks()[0].range.startColumn;
  next.folds.refresh();
  assert.equal(next.saveViewState(), undefined);
});

test('a fold inside a line follows a renamed type and is given up when its lines are replaced as one piece', async () => {
  const { editor, model, inline } = await opened(), boxes = () => shape(inline.marks()).map(row => row[3]), last = inline.marks()[1].range;
  // Both type arguments get another name; the decoration grows with the text.
  model.edit(SAMPLE.replaceAll('<String, List<Long>>', '<Integer, List<Long>>')); last.startColumn++; last.endColumn += 2;
  editor.events.content.fire({ changes: [{ range: selection(9, 20, 9, 26) }] }); await settle(5);
  assert.deepEqual(boxes(), ['/unchecked, serial/', '<~>']);
  // The file changes on disk. A mark that is still on its text stays, the other would hide a piece of another line.
  model.edit(model.text().replace('import java.util.List;', 'import java.util.List;\n').split('\n').map((line, at) => at === 7 ? '@SuppressWarnings({"unchecked", "serial"})' : line).join('\n'));
  Object.assign(inline.marks()[0].range, { startLineNumber: 8, endLineNumber: 8 });
  editor.events.content.fire({ changes: [{ range: selection(4, 1, 12, 1) }] }); await settle(5);
  assert.deepEqual(boxes(), ['/unchecked, serial/']);
});

test('the dress of a folded line follows its text', async () => {
  const { codeFoldDress } = await load();
  const dress = (lines, last = lines.length, oneLine = true, margin = 120) => codeFoldDress(line => lines[line - 1], 1, last, oneLine, margin, 4);
  assert.deepEqual(dress(['import static a.B.c;', 'import a.D;']), { line: 1, from: 8, box: '...' });
  assert.deepEqual(dress(['    int half() {', '        return watts / 2; // rounded down', '    }']),
    { line: 1, from: 15, box: ' { ', text: { line: 2, from: 8, to: 41 }, tail: ' }' });
  // "    int half() { return 1; }" is 28 cells wide.
  assert.equal(dress(['    int half() {', '        return 1;', '    }'], 3, true, 28).box, ' { ');
  assert.equal(dress(['    int half() {', '        return 1;', '    }'], 3, true, 27).box, '{...}');
  assert.equal(dress(['\tint half() {', '\t\treturn 1;', '\t}'], 3, true, 28).box, ' { ', 'a tab counts as its cells');
  assert.deepEqual(dress(['    int half() {', '        return 1;', '    }'], 3, false), { line: 1, from: 16, box: '{...}', text: undefined });
  assert.deepEqual(dress(['    int half() {', '', '    }']), { line: 1, from: 16, box: '{...}', text: undefined }, 'an empty line is no statement');
  // What stands behind the closing brace stays readable.
  assert.deepEqual(dress(['    run(new Task() {', '        public void go() {', '        }', '    });']), { line: 1, from: 20, box: '{...}', text: { line: 4, from: 5, to: 7 } });
  // The range of a provider ends one line above its own brace, on that of a block inside: that brace is no end of this fold.
  assert.equal(dress(['function a() {', '  if (x) {', '    b();', '  }']), undefined);
  assert.equal(dress(['  "a": {', '    "b": {', '      "c": 1', '    }']), undefined);
  assert.equal(dress(['    void spin() {', '        while (limit-- > 0) {', '        }']), undefined, 'and a block of two lines is no statement');
  assert.equal(dress(['\tvoid spin() {', '\t\tgo();', '        }']), undefined, 'eight blanks are deeper than one tab');
  // The brace of a header of several lines stands less deep than its last line.
  assert.deepEqual(dress(['            String b) {', '        run(a, b);', '    }']), { line: 1, from: 22, box: ' { ', text: { line: 2, from: 8, to: 18 }, tail: ' }' });
  // A brace on its own line, with and without its header.
  assert.deepEqual(dress(['    int half()', '    {', '        return 1;', '    }']), { line: 1, from: 15, box: ' { ', text: { line: 3, from: 8, to: 17 }, tail: ' }' });
  assert.equal(dress(['    int half()', '    {', '        return 1;', '    }'], 4, true, 28).box, ' { ');
  assert.equal(dress(['    int half()', '    {', '        return 1;', '    }'], 4, true, 27).box, ' {...}');
  assert.deepEqual(dress(['    {', '        return 1;', '    }']), { line: 1, from: 5, box: '{ ', text: { line: 2, from: 8, to: 17 }, tail: ' }' }, 'the indentation stays');
  assert.deepEqual(dress(['    {', '        go();', '        return 1;', '    }']), { line: 1, from: 5, box: '{...}', text: undefined });
  assert.equal(dress(['    int half()', '    {']), undefined);
  assert.equal(dress(['    /**', '     * Words.', '     */']), undefined, 'a comment keeps the plain look');
  assert.equal(dress(['    int half() {', '        return 1;']), undefined, 'a provider range that leaves the brace on its line');
});

test('the boxes are grey unless the theme has colours for folded text', async () => {
  const { seen, codeFoldStyles } = await load(), rules = [];
  const theme = (type, colours = {}) => ({ type, defines: id => id in colours, getColor: id => colours[id] && { toString: () => colours[id] } });
  seen.themes[0](theme('dark'), { addRule: rule => rules.push(rule) });
  assert.deepEqual(rules, codeFoldStyles('#393b40', '#868a91'));
  assert.match(rules[0], /^\.monaco-editor \.rocketbrain-fold-box, \.monaco-editor \.inline-folded:after \{ background-color: #393b40; color: #868a91; \}$/);
  assert.ok(rules.some(rule => rule.includes('.inline-folded:after { content: "..."')), 'the plain placeholder is three dots in a box too');
  assert.ok(rules.some(rule => rule === '.monaco-editor .rocketbrain-fold-gone { font-size: 0; }'));
  assert.ok(rules.some(rule => rule.includes(':has(.rocketbrain-fold-dress) .inline-folded:after { content: none; }')), 'a dressed line shows no second placeholder, one with a box inside the line does');
  rules.length = 0;
  seen.themes[0](theme('light', { 'editor.foldBackground': 'rgba(1, 2, 3, 0.5)' }), { addRule: rule => rules.push(rule) });
  assert.deepEqual(rules, codeFoldStyles('rgba(1, 2, 3, 0.5)', '#6c707e'));
});

test('a long file is dressed near the visible lines only, and opens as fast as before', async () => {
  const lines = ['package big;', '', 'class Big {'];
  for (let at = 0; at < 4000; at++) lines.push(`    int value${at}() {`, `        return ${at};`, '    }', '');
  lines.push('}');
  const started = process.hrtime.bigint(), { editor, model, dresses, part } = await opened(lines.join('\n'));
  assert.equal(model.getLineCount() > 16000, true);
  assert.equal(editor.restored[0].collapsedRegions.length, 4000);
  assert.equal(dresses.marks().length, 2 * Math.ceil((60 + 100 - 3) / 4), 'the folds of the first 160 lines');
  model.reads = 0;
  editor.visible = [{ startLineNumber: 8000, endLineNumber: 8060 }];
  editor.events.scroll.fire();
  await settle(5);
  assert.equal(dresses.marks()[0].range.startLineNumber >= 7900 && dresses.marks().at(-1).range.startLineNumber <= 8160, true);
  assert.equal(model.reads < 600, true, `${model.reads} lines read for one scroll`);
  // Scrolling inside what is dressed already sets no decoration anew.
  const sets = dresses.sets;
  editor.events.scroll.fire(); await settle(5);
  assert.equal(dresses.sets, sets);
  editor.events.tokens.fire(); await settle(5);
  assert.equal(dresses.sets, sets + 1, 'new colours are drawn');
  assert.equal(Number(process.hrtime.bigint() - started) / 1e6 < 2000, true);
  part.dispose();
  assert.deepEqual(dresses.marks(), []);
});

test('the module is wired into the build, and joined with the others it registers nothing', () => {
  const text = fs.readFileSync(source, 'utf8'), patcher = fs.readFileSync(path.join(root, 'desktop', 'patch-workbench.cjs'), 'utf8');
  assert.match(patcher, /const debugModules = \[.*'CodeFolds'/);
  // The module that the entry of the workbench imports loads it, for what it registers.
  assert.match(fs.readFileSync(path.join(root, 'desktop', 'workbench', 'rocketbrainTitlebar.ts'), 'utf8'), /^import '\.\/rocketbrainCodeFolds\.js';$/m);
  const body = /^\/\/ BEGIN ROCKETBRAIN CODE FOLDS\r?\n([\s\S]+?)^\/\/ END ROCKETBRAIN CODE FOLDS\r?$/m.exec(text)?.[1];
  assert.ok(body && !/^import /m.test(body) && text.indexOf('// BEGIN ROCKETBRAIN CODE FOLDS') > text.lastIndexOf('\nimport '));
  const code = esbuild.transformSync(body.replaceAll('\r\n', '\n').replace(/^export /gm, ''), { loader: 'ts', target: 'es2022' }).code;
  let asked = 0;
  const parts = new Function('Registry', `${code}\nreturn { CodeFolds, codeFoldDress };`)({ as() { asked++; return {}; } });
  assert.deepEqual([typeof parts.CodeFolds, typeof parts.codeFoldDress, asked], ['function', 'function', 0]);
});

test('every live row of the page has its setting, with the default of the original', async () => {
  const { codeFoldOneLineKey, codeFoldCommand } = await load();
  const properties = [].concat(require('../package.json').contributes.configuration).flatMap(part => Object.entries(part.properties ?? {})).filter(([key]) => key.startsWith(`${FOLD_SETTING}.`));
  // Imports is the setting of Code OSS; every other kind the extension reads is a setting of this group.
  assert.deepEqual(Object.fromEntries(properties.map(([key, value]) => [key.slice(FOLD_SETTING.length + 1), value.default])),
    { ...Object.fromEntries(Object.entries(DEFAULT_FOLDS).filter(([kind]) => kind !== 'imports')), jsonKeyCount: true, jsonFirstKey: false, xmlEntities: true, xmlTags: false, numericUnderscores: false });
  for (const [key, value] of properties) assert.deepEqual([value.type, value.scope, value.description.startsWith('Editor | General | Code Folding: ')], ['boolean', 'application', true], key);
  const catalog = fs.readFileSync(path.join(root, 'desktop', 'workbench', 'rocketbrainSettingsCatalog.ts'), 'utf8');
  const live = [...catalog.matchAll(/\blive\('(?:General|Java|XML|JSON|SQL)', '(\w+)', '([^']+)'/g)].map(match => match[1]);
  assert.deepEqual(live.sort(), properties.map(([key]) => key.slice(FOLD_SETTING.length + 1)).sort());
  assert.ok(catalog.includes("key: `rocketbrain.editor.folding.${key}`"));
  assert.equal(codeFoldOneLineKey, `${FOLD_SETTING}.oneLineMethods`);
  assert.equal(codeFoldCommand, 'rocketbrain.java.defaultFolds');
});
