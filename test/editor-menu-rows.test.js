'use strict';

// Copy as Plain Text, Compare with Clipboard and Open In > Open in Associated Application of the editor menu and of the menu of an editor
// tab (src/editor-menu-rows-vscode.js, docs/desktop-04970-trust-menus-execute.md). The clipboard and the other application are stand-ins.
const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { createWorkbench } = require('./support/desktop-workbench-harness.js');
const { registerEditorMenuRows, selectedText } = require('../src/editor-menu-rows-vscode');
const { openInAssociatedApplication, windowsLaunch } = require('../src/associated-application');
const { createProjectCompare } = require('../src/project-compare-vscode');

const title = item => item.command?.title ?? (typeof item.title === 'string' ? item.title : item.title?.value);

/** The menus of a window for an editor: `row` gives the row at a path of labels, with whether it is on, or nothing where the menu lacks it. */
function menusOf(mode) {
  const workbench = createWorkbench(mode, false, 1), registry = workbench.menuRegistry, expr = workbench.contextKeyExpr;
  // package.json offers Compare with Clipboard in the editor of the Java mode only.
  const [offered] = require('../package.json').contributes.menus['editor/context'].filter(item => item.command === 'rocketbrain.project.compareWithClipboard');
  registry.appendMenuItem('editor-context', { group: 'compare', order: 1, command: { id: offered.command, title: 'Compare with Clipboard' }, when: expr.deserialize(offered.when) });
  const row = (menu, labels, keys) => {
    const context = { getValue: key => key in keys ? keys[key] : workbench.contextValue(key) };
    const shown = registry.getMenuItems(menu).filter(item => title(item) === labels[0] && (!item.when || item.when.evaluate(context)));
    if (!shown.length) return undefined;
    assert.equal(shown.length, 1, `${labels[0]} once`);
    if (labels.length > 1) return row(shown[0].submenu, labels.slice(1), keys);
    return { command: shown[0].command.id, isOn: shown[0].command.precondition?.evaluate(context) !== false };
  };
  return row;
}
const file = { resourceScheme: 'file', isWorkspaceTrusted: true, editorHasSelection: false };
const paste = 'Copy / Paste Special', plain = 'Copy as Plain Text', application = 'Open in Associated Application', compare = 'Compare with Clipboard';

for (const mode of ['intellij', 'datagrip']) test(`the rows run their commands and are off where they can do nothing: ${mode}`, () => {
  const row = menusOf(mode), selected = { ...file, editorHasSelection: true };
  const run = { command: 'rocketbrain.editor.openInApplication', isOn: true }, clipboard = { command: 'rocketbrain.project.compareWithClipboard', isOn: true };
  // Copy as Plain Text is there with selected text only, as in both originals (docs/original-context-menus-20261210.md).
  assert.deepEqual(row('editor-context', [paste, plain], selected), { command: 'rocketbrain.editor.copyAsPlainText', isOn: true });
  assert.equal(row('editor-context', [paste, plain], file), undefined);
  // With selected text Explorer and Terminal leave Open In, and this row stays.
  for (const [menu, keys] of [['editor-context', file], ['editor-context', selected], ['editor-title-context', file]]) assert.deepEqual(row(menu, ['Open In', application], keys), run, menu);
  assert.equal(row('editor-context', ['Open In', 'Explorer'], selected), undefined);
  for (const keys of [file, selected, { ...file, resourceScheme: 'untitled' }, { ...file, isWorkspaceTrusted: false }]) assert.deepEqual(row('editor-context', [compare], keys), clipboard);
  // A text without a file has no application, and nothing of a folder nobody trusts is started.
  for (const menu of ['editor-context', 'editor-title-context']) for (const more of [{ resourceScheme: 'untitled' }, { resourceScheme: 'jdt' }, { isWorkspaceTrusted: false }]) assert.deepEqual(row(menu, ['Open In', application], { ...file, ...more }), { ...run, isOn: false });
  assert.equal(row('editor-context', [compare], { ...file, resourceScheme: 'jdt' }).isOn, false);
});

test('without an editor the Edit menu shows Copy as Plain Text switched off, as both originals did', () => {
  for (const mode of ['intellij', 'datagrip']) {
    const row = menusOf(mode);
    assert.equal(row('edit', [plain], { editorIsOpen: false }).isOn, false, mode); assert.equal(row('edit', [plain], { editorIsOpen: true }), undefined, mode);
  }
});

test('the rows of query consoles are there only where the editor has a data source', () => {
  const row = menusOf('datagrip'), plainFile = { ...file, editorIsOpen: true, editorTextFocus: true, editorLangId: 'sql' };
  for (const label of ['Jump to Query Console…', 'Browse Query History']) { assert.equal(row('go', [label], plainFile), undefined, label); for (const key of ['rocketbrain.dbFiles.managedConsoleActive', 'rocketbrain.profileConsole', 'rocketbrain.sqlToolbarDataSource']) assert.ok(row('go', [label], { ...plainFile, [key]: true }), `${label} ${key}`); }
  assert.deepEqual(row('editor-context', ['Search with Google'], { ...file, editorHasSelection: true }), { command: 'rocketbrain.editor.searchWithGoogle', isOn: true }); assert.equal(row('editor-context', ['Search with Google'], file), undefined);
});

const at = (line, character) => ({ line, character });
/** A document of lines with selections, as the editor gives them. */
function editorOf(lines, places, { eol = 1, uri } = {}) {
  const end = eol === 2 ? '\r\n' : '\n';
  const getText = ({ start, end: last }) => lines.slice(start.line, last.line + 1).map((text, index) => text.slice(index ? 0 : start.character, start.line + index === last.line ? last.character : undefined)).join(end);
  return { document: { uri, eol, getText }, selections: places.map(([start, last]) => ({ start, end: last, isEmpty: start.line === last.line && start.character === last.character })) };
}
function host({ editor, tab, trusted = true, open } = {}) {
  const commands = new Map(), copied = [], opened = [], warnings = [], errors = [];
  const vscode = { env: { clipboard: { writeText: async text => { copied.push(text); } }, openExternal: async uri => { opened.push(uri.fsPath); return true; } },
    commands: { registerCommand(id, action) { commands.set(id, action); return { dispose: () => commands.delete(id) }; } }, workspace: { isTrusted: trusted },
    window: { activeTextEditor: editor, tabGroups: { activeTabGroup: { activeTab: tab && { input: { uri: tab } } } }, showWarningMessage: async text => { warnings.push(text); }, showErrorMessage: async text => { errors.push(text); } },
    Uri: { file: fsPath => ({ scheme: 'file', fsPath }), parse: fsPath => ({ fsPath }) } };
  const context = { subscriptions: [] }; registerEditorMenuRows(context, vscode, { open });
  return { vscode, copied, opened, warnings, errors, context, commands, run: (id, ...given) => commands.get(`rocketbrain.editor.${id}`)(...given) };
}

test('Copy as Plain Text joins the selections in the order of the text', async () => {
  const lines = ['select *', 'from lamp', 'where id = 1'], places = [[at(2, 0), at(2, 5)], [at(0, 0), at(1, 4)], [at(1, 9), at(1, 9)]];
  assert.equal(selectedText(editorOf(lines, places), false), 'select *\nfrom\nwhere');
  assert.equal(selectedText(editorOf(lines, places, { eol: 2 }), false), 'select *\r\nfrom\r\nwhere');
  assert.equal(selectedText(editorOf(lines, places), true), 'select *\r\nfrom\r\nwhere', 'Windows has its own line ends on the clipboard, as with Copy');
  const chosen = host({ editor: editorOf(lines, [[at(1, 5), at(1, 9)]]) }); await chosen.run('copyAsPlainText'); assert.deepEqual(chosen.copied, ['lamp']);
  // The clipboard keeps what it holds when nothing is selected, and without an editor.
  const caret = host({ editor: editorOf(lines, [[at(1, 5), at(1, 5)]]) }), none = host(); await caret.run('copyAsPlainText'); await none.run('copyAsPlainText');
  assert.deepEqual([caret.copied, none.copied], [[], []]);
  for (const item of chosen.context.subscriptions) item.dispose(); assert.equal(chosen.commands.size, 0);
});

test('Open in Associated Application hands over the file of the tab or of the editor, also one outside the project', async () => {
  const uri = name => ({ scheme: 'file', authority: '', fsPath: path.join(path.sep, 'elsewhere', name) }), front = editorOf(['a'], [], { uri: uri('front.txt') });
  const view = host({ editor: front });
  await view.run('openInApplication', uri('tab.html'), { groupId: 1, editorIndex: 0 }); await view.run('openInApplication');
  const picture = host({ tab: uri('lamp.png') }); await picture.run('openInApplication');
  assert.deepEqual([view.opened, picture.opened], [[uri('tab.html').fsPath, uri('front.txt').fsPath], [uri('lamp.png').fsPath]]);
  // The tab of a text without a file does not open the file of the editor instead, and without any editor there is nothing to open.
  await view.run('openInApplication', { scheme: 'untitled', fsPath: 'Untitled-1' }); assert.equal(view.opened.length, 2); await host().run('openInApplication');
  const safe = host({ editor: front, trusted: false }); await safe.run('openInApplication'); assert.deepEqual([safe.opened, safe.warnings.length], [[], 1]);
  const failed = host({ editor: front, open: async () => { throw Error('front.txt could not be opened.'); } }); await failed.run('openInApplication'); assert.deepEqual(failed.errors, ['front.txt could not be opened.']);
});

test('on Windows a file whose path the editor would garble is opened by the path itself', async () => {
  const started = [], { vscode, opened } = host(), start = async file => { started.push(file); };
  const open = (file, more) => openInAssociatedApplication(vscode, file, { windows: true, start, ...more });
  // The editor writes blanks and percent signs so that Windows finds the file again; letters outside ASCII and # it does not.
  const plain = ['D:\\work\\lamp.txt', 'D:\\my work\\100% (done), a&b.txt'], other = ['D:\\업무 자료\\램프.txt', 'D:\\C#\\lamp.txt', 'D:\\work\\naïve.txt'];
  for (const file of [...plain, ...other]) await open(file);
  assert.deepEqual([opened, started], [plain, other]);
  await assert.rejects(open(other[0], { start: async () => { throw Error('Exit code 1'); } }), /^Error: 램프\.txt could not be opened\./u);
  // Other systems take the address of any file.
  await open('/srv/files/램프 #1.txt', { windows: false }); assert.equal(opened.at(-1), '/srv/files/램프 #1.txt');
});

test('the path is no part of the command line, and the application is started as from the Explorer, not as a process of the editor', () => {
  const file = "D:\\업무\\a'; & \"b\" $(c) `d.txt", own = { SystemRoot: 'C:\\Windows', Path: 'C:\\tools', TEMP: 'C:\\t' };
  const { program, args, options } = windowsLaunch(file, { ...own, ELECTRON_RUN_AS_NODE: '1', VSCODE_PID: '7', NODE_OPTIONS: '--inspect', PSModulePath: 'C:\\pwsh7' });
  assert.equal(program, 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe');
  assert.equal(args.join(' ').includes('업무'), false); assert.ok(args.includes('-NoProfile'));
  assert.deepEqual(options.env, { ...own, ROCKETBRAIN_OPENED_FILE: file }); assert.equal(options.cwd, 'D:\\업무');
  assert.equal(options.windowsHide, true);
  // Windows may ask which application to take, and nobody has to answer that within a time.
  assert.equal('timeout' in options, false);
});

test('Compare with Clipboard takes the editor in front, with a file or without one', async () => {
  const native = [], said = [], clipboard = { text: 'copied text', readText: async () => clipboard.text };
  const vscode = { env: { clipboard }, commands: { executeCommand: async (...call) => { native.push(call); } }, window: { showInformationMessage: async text => { said.push(text); } }, workspace: {} };
  const compareOf = createProjectCompare(vscode, { isDisposed: () => false });
  const show = (scheme, fsPath) => { vscode.window.activeTextEditor = { document: { uri: { scheme, fsPath, path: fsPath } } }; };
  show('file', path.join(path.sep, 'work', 'App.java')); await compareOf.compareWithClipboard();
  show('untitled', 'Untitled-1'); await compareOf.compareWithClipboard();
  assert.deepEqual(native, [['workbench.files.action.compareWithClipboard'], ['workbench.files.action.compareWithClipboard']]);
  clipboard.text = ''; await compareOf.compareWithClipboard(); assert.deepEqual([native.length, said.length], [2, 1]);
  show('jdt', '/App.class'); await assert.rejects(compareOf.compareWithClipboard(), /local file/u);
  vscode.window.activeTextEditor = undefined; await assert.rejects(compareOf.compareWithClipboard(), /local file/u);
});

test('Search with Google opens the browser with the chosen text, and with nothing chosen it does nothing', async () => {
  const some = host({ editor: editorOf(['select a & b', '  from "c+d"'], [[at(0, 0), at(1, 12)]]) }); await some.run('searchWithGoogle'); assert.deepEqual(some.opened, ['https://www.google.com/search?q=select%20a%20%26%20b%20from%20%22c%2Bd%22']);
  const none = host({ editor: editorOf(['select 1'], [[at(0, 3), at(0, 3)]]) }); await none.run('searchWithGoogle'); assert.deepEqual(none.opened, []);
});
