'use strict';

// The keys and clicks of an editor, its find bar, the terminal and a comparison: their rows in desktop/keyboard-defaults.cjs and
// what the workbench does for them (desktop/workbench/rocketbrainEditKeys.ts), on small stand-ins for the editor of Code OSS. With a
// checkout of the pinned Code OSS in ROCKETBRAIN_CODEOSS_SOURCE the folds and the links of the editor are its own.

const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const esbuild = require('esbuild');
const { patchKeyboardDefaults, terminalIdeCommands } = require('../desktop/keyboard-defaults.cjs');
const { clickCommand: clickCommandId } = require('../desktop/editor-clicks.cjs');

// ----- The rows

const chord = label => ({ label, equals: other => label === other?.label });
const native = (key, command, weight1, when) => ({ keybinding: chord(key), command, extensionId: null, weight1, ...(when && { when: { serialize: () => when } }) });
const hints = 'editorFocus && parameterHintsVisible', overloads = hints + ' && parameterHintsMultipleSignatures';
// What Code OSS 1.143.1 has on the keys of this file, the lightest first, as its registry hands the rules to the resolver.
const natives = [
  native('escape', 'cancelSelection', 0, 'textInputFocus && editorHasSelection'), native('ctrl+up', 'scrollLineUp', 0, 'textInputFocus'), native('ctrl+down', 'scrollLineDown', 0, 'textInputFocus'),
  native('escape', 'removeSecondaryCursors', 1, 'textInputFocus && editorHasMultipleSelections'),
  native('ctrl+c', 'editor.action.clipboardCopyAction', 100), native('ctrl+insert', 'editor.action.clipboardCopyAction', 100), native('alt+down', 'editor.action.moveLinesDownAction', 100, 'editorTextFocus && !editorReadonly'),
  native('escape', 'closeFindWidget', 105, 'editorFocus && findWidgetVisible && !isComposing'), native('escape', 'leaveSnippet', 130, 'textInputFocus && inSnippetMode'),
  native('escape', 'notifications.hideToasts', 150, 'notificationToastsVisible'),
  native('escape', 'closeParameterHints', 175, hints), native('up', 'showPrevParameterHint', 175, overloads), native('down', 'showNextParameterHint', 175, overloads), native('alt+down', 'showNextParameterHint', 175, overloads),
  native('ctrl+c', 'workbench.action.terminal.copyAndClearSelection', 200, '(terminalTextSelected && terminalFocus) || terminalTextSelectedInFocused'),
  native('ctrl+shift+tab', 'workbench.action.quickOpenLeastRecentlyUsedEditorInGroup', 200), native('ctrl+tab', 'workbench.action.quickOpenPreviousRecentlyUsedEditorInGroup', 200),
  native('ctrl+shift+t', 'workbench.action.reopenClosedEditor', 200), native('ctrl+t', 'workbench.action.showAllSymbols', 200), native('ctrl+shift+`', 'workbench.action.terminal.new', 200),
];
const resolver = `({ userKeybindings: { keybindings: [] }, _resolveKeybindingItems: bindings => bindings, _resolveUserKeybindingItems: bindings => bindings,
  resolve() { return new Resolver(this._resolveKeybindingItems(KeybindingsRegistry.getDefaultKeybindings(), true), this._resolveUserKeybindingItems(this.userKeybindings.keybindings, false)); } }).resolve()`;
const table = vm.runInNewContext(patchKeyboardDefaults(resolver), { Resolver: class { constructor(defaults) { this.defaults = defaults; } }, KeybindingsRegistry: { getDefaultKeybindings: () => natives.slice() },
  KeybindingParser: { parseKeybinding: chord }, ContextKeyExpr: { deserialize: when => ({ serialize: () => when }) } }).defaults;

/** Whether a context holds in a state of keys. A key that is compared stands for its value, any other one for yes or no. */
function holds(when, state) {
  if (!when) return true;
  const tested = when.replace(/([\w.]+) =~ \/((?:\\.|[^/\\])+)\//g, (_all, name, pattern) => String(new RegExp(pattern).test(state[name] ?? '')));
  const words = tested.match(/&&|\|\||==|!=|[!()><]|[\w.]+(?:-[\w.]+)*/g) ?? []; assert.equal(words.join(''), tested.replace(/\s+/g, ''), when);
  const compares = word => ['==', '!=', '>', '<'].includes(word), signs = ['&&', '||', '!', '(', ')'];
  return Boolean(Function(`return (${words.map((word, at) => signs.includes(word) || compares(word) || /^(?:true|false|\d+)$/.test(word) ? word
    : compares(words[at - 1]) ? JSON.stringify(word) : compares(words[at + 1]) ? JSON.stringify(state[word] ?? null) : String(Boolean(state[word]))).join(' ')});`)());
}
/**
 * The command of a key in a state. The application takes the last row that fits; the helper of the other key tests takes the
 * heaviest and then the first. A row is only right when both say the same.
 */
function pressed(key, state) {
  const fitting = table.filter(row => row.keybinding.label === key && holds(row.when?.serialize(), state)), last = fitting.at(-1), heaviest = [...fitting].sort((left, right) => (right.weight1 ?? 0) - (left.weight1 ?? 0))[0];
  assert.equal(heaviest?.command, last?.command, `${key} has two answers in ${JSON.stringify(state)}`); assert.deepEqual(heaviest?.commandArgs, last?.commandArgs);
  // The arguments come from the resolver's own realm.
  return last && (last.commandArgs === undefined ? last.command : [last.command, JSON.parse(JSON.stringify(last.commandArgs))]);
}
const java = { 'rocketbrain.workspaceMode': 'intellij', isWorkspaceTrusted: true, workspaceFolderCount: 1, isWindows: true }, database = { ...java, 'rocketbrain.workspaceMode': 'datagrip' };
const typing = { editorTextFocus: true, editorFocus: true, textInputFocus: true, inputFocus: true }, inJava = { ...java, ...typing, editorLangId: 'java', resourceScheme: 'file' }, inSql = { ...database, ...typing, editorLangId: 'sql', resourceScheme: 'file' };
const tree = { listFocus: true, sideBarFocus: true, focusedView: 'rocketbrain.project' }, shell = { terminalFocus: true, inputFocus: true, panelFocus: true };

test('Ctrl+Shift+Tab opens the Switcher wherever Ctrl+Tab opens it', () => {
  const switcher = 'rocketbrain.desktop.switchEditorOrTool';
  for (const state of [inJava, inSql, { ...java, ...tree }, { ...database, ...tree }, { ...java, ...shell }, { ...database, ...shell }, java]) {
    assert.equal(pressed('ctrl+shift+tab', state), switcher); assert.equal(pressed('ctrl+tab', state), switcher);
  }
  // In a comparison the key is Select Opposite Diff Pane, as in both keymaps.
  assert.equal(pressed('ctrl+shift+tab', { ...inJava, isInDiffEditor: true }), 'workbench.action.compareEditor.focusOtherSide');
  assert.equal(pressed('ctrl+shift+tab', { ...inJava, inQuickInput: true }), undefined, 'the list of editors of Code OSS is gone');
});

test('Escape closes Parameter Info, and Ctrl+Up and Ctrl+Down go through the overloads in the Java mode', () => {
  for (const state of [inJava, inSql]) {
    assert.equal(pressed('escape', { ...state, parameterHintsVisible: true }), 'closeParameterHints');
    assert.equal(pressed('escape', { ...state, parameterHintsVisible: true, editorHasSelection: true }), 'closeParameterHints', 'the hint goes before the selection');
    assert.equal(pressed('escape', { ...state, editorHasSelection: true }), 'cancelSelection');
  }
  const several = { parameterHintsVisible: true, parameterHintsMultipleSignatures: true };
  assert.deepEqual([pressed('ctrl+up', { ...inJava, ...several }), pressed('ctrl+down', { ...inJava, ...several })], ['showPrevParameterHint', 'showNextParameterHint']);
  // One signature, no hint, or the Database mode, whose keymap has no such action: the text scrolls.
  for (const state of [inJava, { ...inJava, parameterHintsVisible: true }, { ...inSql, ...several }, inSql]) assert.deepEqual([pressed('ctrl+up', state), pressed('ctrl+down', state)], ['scrollLineUp', 'scrollLineDown']);
  assert.equal(pressed('ctrl+up', { ...inJava, ...several, 'rocketbrain.editor.cloneCaret': true }), 'editor.action.insertCursorAbove');
});

test('the terminal copies a selection with Ctrl+C and Ctrl+Insert and leaves Ctrl+C to the shell without one', () => {
  // A key goes to the workbench when its command is one the terminal hands over; any other key is typed into the shell.
  const handsOver = command => command !== undefined && (command.startsWith('workbench.action.terminal.') || terminalIdeCommands.includes(command) || command === 'rocketbrain.desktop.switchEditorOrTool');
  for (const mode of [java, database]) {
    const plain = { ...mode, ...shell }, selected = { ...plain, terminalTextSelected: true };
    assert.equal(pressed('ctrl+c', selected), 'workbench.action.terminal.copyAndClearSelection'); assert.equal(pressed('ctrl+insert', selected), 'workbench.action.terminal.copyAndClearSelection');
    assert.equal(handsOver(pressed('ctrl+c', plain)), false, 'Ctrl+C interrupts'); assert.equal(handsOver(pressed('ctrl+insert', plain)), false);
    assert.equal(pressed('ctrl+shift+t', plain), 'workbench.action.terminal.new'); assert.equal(pressed('shift shift', plain), 'rocketbrain.searchEverywhere');
    for (const key of ['ctrl+shift+t', 'shift shift', 'ctrl+shift+tab']) assert.equal(handsOver(pressed(key, plain)), true, key);
  }
  // Outside the terminal the keys are what they were.
  assert.equal(pressed('ctrl+shift+t', inJava), 'rocketbrain.java.goToTest'); assert.equal(pressed('ctrl+shift+t', inSql), undefined);
  assert.equal(pressed('ctrl+insert', inJava), 'editor.action.clipboardCopyAction'); assert.equal(pressed('ctrl+c', inJava), 'rocketbrain.editor.copyWithHistory');
});

test('Go to Symbol opens Search Everywhere on Symbols, also in a SQL editor', () => {
  const symbols = ['rocketbrain.desktop.searchEverywhereDialog', { tab: 'symbols' }];
  for (const state of [{ ...database, ...tree, focusedView: 'rocketbrain.databases' }, database, { ...database, ...typing, editorLangId: 'json' }, { ...database, ...typing, editorLangId: 'java' }, inSql, inJava, { ...java, ...tree }]) {
    assert.deepEqual(pressed('ctrl+alt+shift+n', state), symbols, JSON.stringify(state));
  }
  assert.equal(table.some(row => row.command === 'rocketbrain.sql.goToSymbol'), false, 'no input of its own in a SQL editor');
  // What is open in the SQL editor does not make another place of it, as with Ctrl+N and Ctrl+Shift+N.
  for (const open of ['suggestWidgetVisible', 'codeActionMenuVisible', 'parameterHintsVisible', 'editorHasSelection']) {
    assert.deepEqual(pressed('ctrl+alt+shift+n', { ...inSql, [open]: true }), symbols, open);
    assert.deepEqual([pressed('ctrl+n', { ...inSql, [open]: true }), pressed('ctrl+shift+n', { ...inSql, [open]: true })], [pressed('ctrl+n', inSql), pressed('ctrl+shift+n', inSql)], open);
  }
  // The field of Rename and the lists of the workbench are no such place.
  assert.equal(pressed('ctrl+alt+shift+n', { ...inSql, editorTextFocus: false, renameInputVisible: true }), undefined); assert.equal(pressed('ctrl+alt+shift+n', { ...inSql, inQuickOpen: true }), undefined);
  assert.equal(table.some(row => row.command === 'workbench.action.showAllSymbols'), false, 'no key opens the symbol list of Code OSS');
});

test('Alt+Down in the find bar asks for Search History', () => {
  const finding = { editorFocus: true, inputFocus: true, findWidgetVisible: true, findInputFocussed: true };
  for (const mode of [{ ...java, editorLangId: 'java', resourceScheme: 'file' }, { ...database, editorLangId: 'sql' }]) assert.equal(pressed('alt+down', { ...mode, ...finding }), 'rocketbrain.desktop.findHistory');
  // The replace field has no such list, and in the text the key stays what it was.
  assert.equal(pressed('alt+down', { ...java, ...finding, findInputFocussed: false, replaceInputFocussed: true }), undefined);
  assert.equal(pressed('alt+down', inJava), 'rocketbrain.java.nextMethod'); assert.equal(pressed('alt+down', inSql), 'rocketbrain.sql.nextRoutine');
});

test('Ctrl+Alt+Z asks the workbench for the lines while the gutter marks changes, and opens Rollback elsewhere', () => {
  const versioned = { gitOpenRepositoryCount: 1, 'rocketbrain.git.fileChanged': true };
  for (const state of [inJava, inSql]) {
    assert.equal(pressed('ctrl+alt+z', { ...state, ...versioned, quickDiffDecorationCount: 2 }), 'rocketbrain.desktop.rollbackLines');
    // No marks in the gutter: a file that was added, or the marks are switched off.
    for (const count of [0, undefined]) assert.deepEqual(pressed('ctrl+alt+z', { ...state, ...versioned, quickDiffDecorationCount: count }), ['rocketbrain.desktop.git', 'rollbackFile']);
    assert.equal(pressed('ctrl+alt+z', { ...state, ...versioned, quickDiffDecorationCount: 2, isInDiffEditor: true }), undefined);
    assert.equal(pressed('ctrl+alt+z', { ...state, quickDiffDecorationCount: 2 }), undefined, 'no repository');
  }
  assert.deepEqual(pressed('ctrl+alt+z', { ...java, ...tree, gitOpenRepositoryCount: 1, 'rocketbrain.git.hasChanges': true, quickDiffDecorationCount: 2 }), ['rocketbrain.desktop.git', 'rollback']);
});

test('Escape closes a comparison that a tool window opened, after what Escape ends in the editor itself', () => {
  const compared = { ...inJava, isInDiffEditor: true, 'rocketbrain.diffFromTool': true };
  assert.equal(pressed('escape', compared), 'rocketbrain.desktop.closeToolDiff'); assert.equal(pressed('escape', { ...inSql, isInDiffEditor: true, 'rocketbrain.diffFromTool': true }), 'rocketbrain.desktop.closeToolDiff');
  for (const [key, command] of [['findWidgetVisible', 'closeFindWidget'], ['parameterHintsVisible', 'closeParameterHints'], ['editorHasSelection', 'cancelSelection'], ['editorHasMultipleSelections', 'removeSecondaryCursors'],
    ['inSnippetMode', 'leaveSnippet'], ['notificationToastsVisible', 'notifications.hideToasts'], ['rocketbrain.usagesHighlighted', 'rocketbrain.editor.clearUsages']]) assert.equal(pressed('escape', { ...compared, [key]: true }), command, key);
  // The hover is a popup too. It is gone by the time the key is resolved, and then rocketbrain.hoverOnKey says that it was there.
  for (const popup of ['editorHoverVisible', 'rocketbrain.hoverOnKey']) for (const state of [compared, { ...compared, 'rocketbrain.usagesHighlighted': true }, { ...inJava, 'rocketbrain.usagesHighlighted': true }]) {
    assert.equal(pressed('escape', { ...state, [popup]: true }), undefined, popup);
  }
  // Another comparison, and another editor while the key of the workbench still stands, keep Escape as it was.
  assert.equal(pressed('escape', { ...compared, 'rocketbrain.diffFromTool': false }), undefined); assert.equal(pressed('escape', { ...compared, isInDiffEditor: false }), undefined);
});

// ----- The workbench

// What the module imports from Code OSS: the names of the services, and the few values it reads.
const codeOss = `export const ICodeEditorService = 'code', IContextKeyService = 'contexts', IConfigurationService = 'settings', IStorageService = 'storage', IEditorService = 'editors', IQuickDiffModelService = 'diffs', IQuickDiffService = 'quick';
export const FindWidgetSearchHistory = { getOrCreate: storage => storage.searches };
export const CommandsRegistry = { registerCommand: (id, run) => registerCommand(id, run) }, isDiffEditorInput = input => !!input?.original && !!input?.modified;`;
const stubs = { name: 'code-oss', setup(build) { build.onResolve({ filter: /^\.\.\// }, () => ({ path: 'all', namespace: 'code-oss' })); build.onLoad({ filter: /.*/, namespace: 'code-oss' }, () => ({ contents: codeOss, loader: 'js' })); } };
const registered = new Map();
const loaded = (async () => {
  const built = await esbuild.build({ entryPoints: [path.join(__dirname, '..', 'desktop', 'workbench', 'rocketbrainEditKeys.ts')], bundle: true, write: false, format: 'cjs', plugins: [stubs], logLevel: 'silent' });
  const module = { exports: {} }; Function('module', 'exports', 'registerCommand', built.outputFiles[0].text)(module, module.exports, (id, run) => { registered.set(id, run); return { dispose: () => registered.delete(id) }; });
  return module.exports;
})();
const event = () => { const runs = new Set(); return [run => { runs.add(run); return { dispose: () => runs.delete(run) }; }, value => { for (const run of [...runs]) run(value); }]; };

/** A text of lines that takes edits the way the model of an editor does. */
function textOf(value, uri = 'file:///sample') {
  let lines = value.split('\n'), version = 1;
  return { uri, getVersionId: () => version, getLineCount: () => lines.length, getLineMaxColumn: line => lines[line - 1].length + 1, getLineContent: line => lines[line - 1], getEOL: () => '\n', value: () => lines.join('\n'),
    apply(edits) {
      const offset = (line, column) => lines.slice(0, line - 1).reduce((sum, text) => sum + text.length + 1, 0) + column - 1; let text = lines.join('\n');
      // From the end, so that the places before stay right; of two edits at one place the first one given stands first.
      const start = edit => offset(edit.range.startLineNumber, edit.range.startColumn);
      for (const { range, text: put } of edits.map((edit, at) => ({ ...edit, at })).sort((left, right) => start(right) - start(left) || right.at - left.at)) {
        text = text.slice(0, offset(range.startLineNumber, range.startColumn)) + put + text.slice(offset(range.endLineNumber, range.endColumn));
      }
      lines = text.split('\n'); version++;
    } };
}
/** The changes between two texts as the gutter of Code OSS counts them: an end of 0 where a side has no lines. */
function changesOf(before, now) {
  const a = before.split('\n'), b = now.split('\n'), same = Array.from({ length: a.length + 1 }, () => Array(b.length + 1).fill(0)), changes = [];
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) same[i][j] = a[i] === b[j] ? same[i + 1][j + 1] + 1 : Math.max(same[i + 1][j], same[i][j + 1]);
  for (let i = 0, j = 0; i < a.length || j < b.length;) {
    if (i < a.length && j < b.length && a[i] === b[j]) { i++; j++; continue; }
    const fromA = i, fromB = j; while (i < a.length || j < b.length) { if (i < a.length && j < b.length && a[i] === b[j]) break; if (j < b.length && (i === a.length || same[i][j + 1] >= same[i + 1][j])) j++; else i++; }
    changes.push({ originalStartLineNumber: i > fromA ? fromA + 1 : fromA, originalEndLineNumber: i > fromA ? i : 0, modifiedStartLineNumber: j > fromB ? fromB + 1 : fromB, modifiedEndLineNumber: j > fromB ? j : 0 });
  }
  return changes;
}

/**
 * A workbench with one editor. `before` is what the file was and `now` what the editor shows; `lines` are the selections, each
 * [first line, last line] or [first, last, column of the end]. `context` holds the keys of the window and of the editor; `field`
 * those of a field that is an editor too and has the focus. `folded` are the hidden lines, and `links` the addresses that the editor
 * found, each [line, first column, column behind it]. `page` is an editor of the sources of Code OSS to stand in for all of this.
 */
async function workbench({ before = '', now = before, lines = [[1, 1]], context = {}, settings = {}, searches = [], extra = [], hidden = [], known = true, field, folded = [], links = [], page } = {}) {
  const { connectEditKeys } = await loaded; registered.clear();
  const keys = { ...context }, ran = [], menus = [], log = [], model = page?.model ?? textOf(now), original = textOf(before, 'git:/sample');
  const [onWillOpen, willOpen] = event(), [onActive, activeChanged] = event(), [onClose, closedEditor] = event();
  // An element knows the places it stands in: a part of the window, or the field of the find bar.
  const around = { getBoundingClientRect: () => ({ left: 40, bottom: 90 }) }, element = (inside, name) => ({ name, isConnected: true, checkVisibility: () => true, closest: selector => inside.some(one => selector.split(', ').includes(one)) ? around : null, focus() { document.activeElement = this; } });
  const document = { activeElement: element([], 'text') };
  // The gutter knows the changes against the file as it was, first among its comparisons.
  const diff = { changes: [...changesOf(before, now).map(change => ({ providerId: 'working', original: 'git:/sample', change })), ...extra], quickDiffs: [{ id: 'staged', kind: 'secondary' }, { id: 'working', kind: 'primary' }],
    changesVersionId: model.getVersionId(), getDiffEditorModel: uri => uri === 'git:/sample' ? { original } : undefined };
  let selections = lines, held = 0; const finder = { state: undefined, getState: () => ({ change: (state, move) => { finder.state = [state, move]; } }) };
  const contexts = { createKey: (name, value) => { keys[name] = value; return { set: next => { keys[name] = next; } }; }, getContextKeyValue: name => keys[name] };
  // The part of the editor that finds addresses in the text and opens them.
  const detector = { getLinkOccurrence: at => links.find(([line, from, to]) => at?.lineNumber === line && at.column >= from && at.column <= to) ?? null };
  const editor = page ? new Proxy(page.editor, { get: (own, key) => key === 'invokeWithinContext' ? run => run({ get: () => contexts }) : own[key] }) : { getModel: () => model, getSelections: () => selections.map(([first, last, column = 2]) => ({ startLineNumber: first, startColumn: 1, endLineNumber: last, endColumn: column })),
    pushUndoStop: () => log.push('stop'), executeEdits: (source, edits) => { log.push(source); model.apply(edits); },
    getPosition: () => ({ lineNumber: selections[0][1], column: selections[0][2] ?? 2 }), _getViewModel: () => ({ getHiddenAreas: () => folded.map(([startLineNumber, endLineNumber]) => ({ startLineNumber, startColumn: 1, endLineNumber, endColumn: 1 })) }),
    invokeWithinContext: run => run({ get: () => contexts }), getContribution: id => ({ 'editor.contrib.findController': finder, 'editor.linkDetector': detector })[id] ?? null, getContainerDomNode: () => ({ contains: () => true }) };
  const editors = { activeEditor: undefined, activeEditorPane: undefined, closed: [], onWillOpenEditor: onWillOpen, onDidActiveEditorChange: onActive, onDidCloseEditor: onClose,
    open(input) { willOpen({ editor: input, groupId: 3 }); editors.show(input); }, show(input) { editors.activeEditor = input; editors.activeEditorPane = input && { input, group: { id: 3 } }; activeChanged(); },
    // The tab behind opens in its own time, after the promise is kept, and takes the focus unless it is told not to.
    behind: undefined, async closeEditor(identifier, options) { editors.closed.push(identifier); closedEditor({ editor: identifier.editor, groupId: identifier.groupId }); editors.show(editors.behind?.input);
      if (editors.behind && !options?.preserveFocus) setTimeout(() => editors.behind.text.focus()); } };
  const input = field && { isSimpleWidget: true, invokeWithinContext: run => run({ get: () => ({ getContextKeyValue: name => ({ ...context, ...field })[name] }) }) };
  const services = { code: { getFocusedCodeEditor: () => input ?? editor, getActiveCodeEditor: () => editor }, contexts, storage: { searches: new Set(searches) }, editors, settings: { getValue: key => settings[key] },
    quick: { isQuickDiffProviderVisible: id => !hidden.includes(id) }, diffs: { createQuickDiffModelReference: uri => { if (!known || uri !== model.uri) return undefined; held++; return { object: diff, dispose: () => { held--; } }; } } };
  const clicks = []; contexts.getContext = () => ({ getValue: name => keys[name] });
  connectEditKeys({ get: id => services[id] }, { root: { ownerDocument: document, addEventListener: (type, heard, isFirst) => clicks.push([type, heard, isFirst]), removeEventListener() {} }, run: async (command, ...args) => { ran.push([command, ...args]); }, menu: (point, label, rows) => menus.push({ point, label, rows }), keep() {} });
  return { keys, ran, menus, log, model, editors, element, document, finder, diff, clicks, command: (id, ...args) => registered.get(id)({}, ...args), text: () => page ? model.getValue() : model.value(), held: () => held, select(...next) { selections = next; } };
}

test('the workbench answers the command that a click of the build asks for', async () => {
  await workbench(); assert.ok(registered.has(clickCommandId), clickCommandId);
  assert.deepEqual([...registered.keys()].sort(), ['rocketbrain.desktop.clickDocumentation', 'rocketbrain.desktop.clickNavigation', 'rocketbrain.desktop.closeToolDiff', 'rocketbrain.desktop.editorFileStructure', 'rocketbrain.desktop.findHistory', 'rocketbrain.desktop.rollbackLines']);
});

test('a click runs the command of the key of its action', async () => {
  const { clickCommand } = await loaded, providers = { editorHasDefinitionProvider: true, editorHasReferenceProvider: true, editorHasTypeDefinitionProvider: true, editorHasImplementationProvider: true };
  const keyOf = { declaration: 'ctrl+b', implementation: 'ctrl+alt+b', type: 'ctrl+shift+b' }, modes = [java, database, { ...java, isWorkspaceTrusted: false }, { ...database, workspaceFolderCount: 0 }];
  for (const mode of modes) for (const editorLangId of ['java', 'sql', 'typescript']) for (const resourceScheme of ['file', 'untitled']) for (const offered of [providers, {}, { editorHasDefinitionProvider: true }, { editorHasReferenceProvider: true }]) {
    const state = { ...mode, ...typing, editorLangId, resourceScheme, ...offered };
    for (const kind of Object.keys(keyOf)) {
      // The key of a declaration in other languages runs the action of Code OSS that the click itself falls back to. In SQL the key of an implementation is Related Symbol, and the click stays with the implementation.
      const key = pressed(keyOf[kind], state), expected = kind === 'declaration' && key === 'editor.action.revealDefinition' ? undefined : key === 'rocketbrain.sql.relatedSymbol' ? state.editorHasImplementationProvider ? 'editor.action.goToImplementation' : undefined : key;
      assert.equal(clickCommand(kind, name => state[name]), expected, `${kind} ${JSON.stringify(state)}`);
    }
  }
  assert.equal(clickCommand('declaration', name => ({ ...inJava, ...providers })[name]), 'rocketbrain.goToDeclarationOrUsages'); assert.equal(clickCommand('declaration', name => ({ ...inSql, ...providers })[name]), 'rocketbrain.goToDeclarationOrUsages');
  assert.equal(clickCommand('implementation', name => ({ ...inJava, ...providers })[name]), 'rocketbrain.java.goToImplementation'); assert.equal(clickCommand('type', name => ({ ...inSql, ...providers })[name]), 'editor.action.goToTypeDefinition');
});

test('the workbench takes a click when it has a command for it', async () => {
  const providers = { editorHasDefinitionProvider: true, editorHasTypeDefinitionProvider: true };
  const javaFile = await workbench({ context: { ...inJava, ...providers } });
  assert.equal(await javaFile.command(clickCommandId, 'declaration'), true); assert.equal(await javaFile.command(clickCommandId, 'type'), true); assert.equal(await javaFile.command(clickCommandId, 'implementation'), true);
  assert.deepEqual(javaFile.ran, [['rocketbrain.goToDeclarationOrUsages'], ['editor.action.goToTypeDefinition'], ['rocketbrain.java.goToImplementation']]);
  // Another language: Code OSS opens the declaration itself, and a click for what the language cannot find does nothing.
  const script = await workbench({ context: { ...java, ...typing, editorLangId: 'typescript', editorHasDefinitionProvider: true } });
  assert.equal(await script.command(clickCommandId, 'declaration'), false); assert.equal(await script.command(clickCommandId, 'type'), true); assert.equal(await script.command(clickCommandId, 'implementation'), true); assert.deepEqual(script.ran, []);
});

test('a click on an address in the text only opens the address', async () => {
  const providers = { editorHasDefinitionProvider: true, editorHasReferenceProvider: true, editorHasTypeDefinitionProvider: true, editorHasImplementationProvider: true };
  const now = 'select 1;\n-- https://example.com/notes on rows', links = [[2, 4, 29]], kinds = ['declaration', 'type', 'implementation'];
  for (const context of [inJava, inSql, { ...java, ...typing, editorLangId: 'typescript' }]) {
    const bench = await workbench({ now, links, lines: [[2, 2, 12]], context: { ...context, ...providers } });
    for (const kind of kinds) assert.equal(await bench.command(clickCommandId, kind), true, `${context.editorLangId} ${kind}`);
    assert.deepEqual(bench.ran, [], context.editorLangId);
  }
  // Beside the address, and where the editor found none, a click goes where it always went.
  for (const [lines, found] of [[[[2, 2, 34]], links], [[[1, 1, 3]], links], [[[2, 2, 12]], []]]) {
    const bench = await workbench({ now, links: found, lines, context: { ...inJava, ...providers } }); for (const kind of kinds) assert.equal(await bench.command(clickCommandId, kind), true);
    assert.deepEqual(bench.ran, [['rocketbrain.goToDeclarationOrUsages'], ['editor.action.goToTypeDefinition'], ['rocketbrain.java.goToImplementation']]);
  }
});

test('Alt with the middle button shows what Ctrl+Q shows, in every language and mode', async () => {
  const { documentationCommand } = await loaded, seen = new Set();
  for (const mode of [java, database, { ...java, workspaceFolderCount: 0 }]) for (const isWorkspaceTrusted of [true, false]) for (const resourceScheme of ['file', 'untitled']) for (const editorLangId of ['java', 'kotlin', 'sql', 'json', 'plaintext']) {
    const state = { ...mode, isWorkspaceTrusted, ...typing, resourceScheme, editorLangId }, command = documentationCommand(name => state[name]); seen.add(command); assert.equal(command, pressed('ctrl+q', state), JSON.stringify(state));
  }
  assert.deepEqual([...seen].sort(), ['editor.action.showHover', 'rocketbrain.desktop.editorSourceDocumentation', 'rocketbrain.editor.quickDocumentation']);
  const bench = await workbench({ context: inJava }); await bench.command('rocketbrain.desktop.clickDocumentation'); assert.deepEqual(bench.ran, [['rocketbrain.editor.quickDocumentation']]);
});

test('Alt with a double click opens a file of the Project and the Files window at the right, as Shift+Enter does', async () => {
  const { splitCommand } = await loaded, files = { listFocus: true, sideBarFocus: true, focusedView: 'rocketbrain.dbFiles' };
  const states = [{ ...java, ...tree, 'rocketbrain.project.fileSelected': true }, { ...java, ...tree, 'rocketbrain.project.specialFileSelected': true }, { ...database, ...files, 'rocketbrain.dbFiles.fileSelected': true }, { ...database, ...files, 'rocketbrain.dbFiles.consoleSelected': true }];
  for (const state of states) { const [command, ...args] = splitCommand(name => state[name]), key = pressed('shift+enter', state); assert.deepEqual(args.length ? [command, ...args] : command, key, JSON.stringify(state)); }
  for (const state of [{ ...java, ...tree }, { ...database, ...files }, { ...java, ...files, 'rocketbrain.dbFiles.fileSelected': true }, { ...states[0], focusedView: 'rocketbrain.databases' }, { ...states[1], isWorkspaceTrusted: false }]) assert.equal(splitCommand(name => state[name]), undefined, JSON.stringify(state));
  // The tree hears nothing of it, or the file would open a second time in the same split.
  const bench = await workbench({ context: states[0] }), [[type, heard, isFirst], ...more] = bench.clicks; assert.deepEqual([type, isFirst, more.length], ['dblclick', true, 0]);
  const click = (given = {}, inRow = true) => { const stopped = []; heard({ target: { closest: () => inRow ? {} : null }, button: 0, altKey: true, ctrlKey: false, shiftKey: false, metaKey: false, ...given, preventDefault: () => stopped.push('default'), stopImmediatePropagation: () => stopped.push('others') }); return stopped.length; };
  assert.equal(click(), 2); assert.deepEqual(bench.ran, [['rocketbrain.project.openInRightSplit']]); for (const [given, inRow] of [[{ altKey: false }], [{ ctrlKey: true }], [{ button: 1 }], [{}, false]]) assert.equal(click(given, inRow), 0); bench.keys['rocketbrain.project.fileSelected'] = false; assert.equal(click(), 0, 'a folder opens as it always did'); assert.equal(bench.ran.length, 1);
});

// The folds and the links of an editor as Code OSS makes them; without its sources the stand-ins above speak for them.
const checkout = process.env.ROCKETBRAIN_CODEOSS_SOURCE, real = { skip: checkout ? false : 'set ROCKETBRAIN_CODEOSS_SOURCE to a checkout of the pinned Code OSS' };
let foldsOfCodeOss;
const realPage = async (text, options) => { const { loadFolds, openFolds } = require('./helpers/folds-editor.js'); return openFolds(await (foldsOfCodeOss ??= loadFolds(checkout)), text, options); };

test('the link detector of Code OSS opens the address of the click that the workbench leaves to it', real, async () => {
  const page = await realPage('select 1;\n-- https://example.com/notes on rows', { language: 'sql' }), opened = [], heard = new Map(), vs = path.join(path.resolve(checkout), 'src', 'vs');
  const styles = { name: 'styles', setup(build) { build.onResolve({ filter: /\.css$/ }, args => ({ path: args.path, namespace: 'empty' })); build.onLoad({ filter: /.*/, namespace: 'empty' }, () => ({ contents: '', loader: 'js' })); } };
  const { outputFiles: [built] } = await esbuild.build({ stdin: { contents: "export { LinkDetector } from './editor/contrib/links/browser/links.js'; export { computeLinks } from './editor/common/languages/linkComputer.js';", resolveDir: vs, loader: 'ts' }, bundle: true, write: false, format: 'cjs', platform: 'node',
    logLevel: 'silent', plugins: [styles], tsconfigRaw: { compilerOptions: { experimentalDecorators: true, useDefineForClassFields: false, target: 'ES2022' } } });
  const module = { exports: {} }; Function('module', 'exports', 'require', built.text)(module, module.exports, require); const { LinkDetector, computeLinks } = module.exports;
  const provider = { provideLinks: model => ({ links: computeLinks({ getLineCount: () => model.getLineCount(), getLineContent: line => model.getLineContent(line) }) }) };
  // The editor of the page tells of no mouse and no keys; here it does.
  const editor = new Proxy(page.editor, { get: (own, key) => key === 'getContribution' ? id => id === LinkDetector.ID ? detector : null : typeof key === 'string' && (/^on(?:Mouse|Key)/u.test(key) || /^on[A-Z]/u.test(key) && !own[key]) ? run => { heard.set(key, run); return { dispose() {} }; } : own[key] });
  const detector = new LinkDetector(editor, { open: async uri => { opened.push(String(uri)); } }, { warn() {} }, { linkProvider: { onDidChange: () => ({ dispose() {} }), has: () => true, ordered: () => [provider] } }, { for: () => ({ get: () => 0, update() {} }) }); await page.settle();
  const bench = await workbench({ page: { ...page, editor }, now: page.model.getValue(), context: { ...inSql, editorHasDefinitionProvider: true } });
  /** The click as both parts hear it: the caret goes there first, as desktop/editor-clicks.cjs does it. */
  const click = async column => {
    const position = page.place(2, column).getPosition(), event = { target: { type: 6, position }, event: { leftButton: true, middleButton: false, rightButton: false, ctrlKey: true, altKey: false, shiftKey: false, metaKey: false, detail: 1 } };
    opened.length = bench.ran.length = 0; heard.get('onMouseDown')(event); heard.get('onMouseUp')(event); editor.setSelections([page.place(2, column)]); await bench.command(clickCommandId, 'declaration'); await page.settle(); return [[...opened], [...bench.ran]];
  };
  for (const column of [4, 12, 29]) assert.deepEqual(await click(column), [['https://example.com/notes'], []], `column ${column}`);
  for (const column of [2, 34]) assert.deepEqual(await click(column), [[], [['rocketbrain.goToDeclarationOrUsages']]], `column ${column}`);
  detector.dispose(); page.close();
});

test('File Structure of the menu opens what Ctrl+F12 opens, for every file in both modes', async () => {
  const { structureCommand } = await loaded, seen = new Set();
  for (const mode of [java, database]) for (const isWorkspaceTrusted of [true, false]) for (const resourceScheme of ['file', 'untitled', 'jdt']) for (const editorLangId of ['java', 'kotlin', 'sql', 'json', 'html', 'plaintext']) {
    const state = { ...mode, isWorkspaceTrusted, ...typing, resourceScheme, editorLangId }, command = structureCommand(name => state[name]); seen.add(command);
    assert.equal(command, pressed('ctrl+f12', state), JSON.stringify(state));
  }
  assert.deepEqual([...seen].sort(), ['rocketbrain.files.fileStructure', 'rocketbrain.java.fileStructure', 'rocketbrain.sql.fileStructure']);
  // The menu has the focus then, so the editor in front is asked what it holds.
  for (const [context, command] of [[inJava, 'rocketbrain.java.fileStructure'], [inSql, 'rocketbrain.sql.fileStructure'], [{ ...inJava, editorLangId: 'json' }, 'rocketbrain.files.fileStructure'], [{ ...inSql, editorLangId: 'java' }, 'rocketbrain.files.fileStructure']]) {
    const bench = await workbench({ context }); await bench.command('rocketbrain.desktop.editorFileStructure'); assert.deepEqual(bench.ran, [[command]]);
    // The input of a console that had the focus before the menu has it again by then, and is no file.
    const console = await workbench({ context, field: { editorLangId: 'java', resourceScheme: 'rb-console' } }); await console.command('rocketbrain.desktop.editorFileStructure'); assert.deepEqual(console.ran, [[command]]);
  }
});

test('Search History lists the texts of the find bar, the last one first', async () => {
  const bench = await workbench({ searches: ['select', 'from', 'where'] }); bench.document.activeElement = bench.element(['.find-part .monaco-findInput'], 'find');
  bench.command('rocketbrain.desktop.findHistory'); const [menu, ...more] = bench.menus;
  assert.deepEqual(more, []); assert.equal(menu.label, 'Search History'); assert.deepEqual(menu.point, { x: 40, y: 90 }, 'below the field'); assert.deepEqual(menu.rows.map(row => row.title), ['where', 'from', 'select']);
  menu.rows[1].run(); assert.deepEqual(bench.finder.state, [{ searchString: 'from' }, true], 'the find bar goes to the first match, as after typing the text');
  const many = await workbench({ searches: Array.from({ length: 30 }, (_, at) => `text ${at}`) }); many.document.activeElement = many.element(['.find-part .monaco-findInput'], 'find');
  many.command('rocketbrain.desktop.findHistory'); assert.deepEqual(many.menus[0].rows.map(row => row.title), Array.from({ length: 20 }, (_, at) => `text ${29 - at}`));
});

test('Search History stays away without texts, outside the find field and when the texts are not kept', async () => {
  const shown = async (given, inside = ['.find-part .monaco-findInput']) => { const bench = await workbench(given); bench.document.activeElement = bench.element(inside, 'field'); bench.command('rocketbrain.desktop.findHistory'); return bench.menus.length; };
  assert.equal(await shown({ searches: ['a'] }), 1); assert.equal(await shown({ searches: [] }), 0); assert.equal(await shown({ searches: ['a'] }, ['.replace-part .monaco-findInput']), 0);
  assert.equal(await shown({ searches: ['a'] }, []), 0); assert.equal(await shown({ searches: ['a'], settings: { 'editor.find.history': 'never' } }), 0);
});

const was = 'one\ntwo\nthree\nfour\nfive\nsix', rollbackOfFile = ['rocketbrain.desktop.git', 'rollbackFile'];

test('Rollback Lines takes back the change under the caret and nothing else', async () => {
  // Line 2 was changed, a line was added behind four, and six is gone.
  const now = 'one\nTWO\nthree\nfour\nnew\nfive', bench = await workbench({ before: was, now, lines: [[2, 2]], context: { 'rocketbrain.git.fileChanged': true } });
  bench.command('rocketbrain.desktop.rollbackLines'); assert.equal(bench.text(), 'one\ntwo\nthree\nfour\nnew\nfive');
  assert.deepEqual(bench.log, ['stop', 'rocketbrain.rollbackLines', 'stop'], 'one step for Undo'); assert.deepEqual(bench.ran, [], 'no window'); assert.equal(bench.held(), 0, 'the comparison of the gutter is given back');
  for (const [line, text] of [[5, 'one\nTWO\nthree\nfour\nfive'], [6, 'one\nTWO\nthree\nfour\nnew\nfive\nsix']]) {
    const other = await workbench({ before: was, now, lines: [[line, line]] }); other.command('rocketbrain.desktop.rollbackLines'); assert.equal(other.text(), text, `line ${line}`);
  }
});

test('on a line that is as it was, the key opens Rollback… of the file', async () => {
  const now = 'one\nTWO\nthree\nfour\nnew\nfive';
  for (const key of ['rocketbrain.git.fileChanged', 'rocketbrain.git.fileAdded']) for (const lines of [[[1, 1]], [[3, 4]], [[1, 2, 1]]]) {
    const bench = await workbench({ before: was, now, lines, context: { [key]: true } }); bench.command('rocketbrain.desktop.rollbackLines');
    assert.equal(bench.text(), now); assert.deepEqual(bench.log, []); assert.deepEqual(bench.ran, [rollbackOfFile], `${key} ${JSON.stringify(lines)}`); assert.equal(bench.held(), 0);
  }
  // The caret goes on, and the same key means the lines again.
  const bench = await workbench({ before: was, now, lines: [[4, 4]], context: { 'rocketbrain.git.fileChanged': true } }); bench.command('rocketbrain.desktop.rollbackLines'); bench.select([5, 5]); bench.command('rocketbrain.desktop.rollbackLines');
  assert.deepEqual(bench.ran, [rollbackOfFile]); assert.equal(bench.text(), 'one\nTWO\nthree\nfour\nfive');
  // Without a change of the file there is nothing to roll back.
  const clean = await workbench({ before: was, now: was }); clean.command('rocketbrain.desktop.rollbackLines'); assert.deepEqual([clean.ran, clean.log], [[], []]);
});

test('Rollback Lines takes back every change of the selected lines', async () => {
  const now = 'one\nTWO\nthree\nfour\nnew\nfive', bench = await workbench({ before: was, now, lines: [[1, 5]] }); bench.command('rocketbrain.desktop.rollbackLines');
  assert.equal(bench.text(), 'one\ntwo\nthree\nfour\nfive'); assert.deepEqual(bench.log, ['stop', 'rocketbrain.rollbackLines', 'stop']);
  // A selection that ends before the first sign of a line does not reach that line; several carets count each.
  const edge = await workbench({ before: was, now, lines: [[1, 2, 1]] }); edge.command('rocketbrain.desktop.rollbackLines'); assert.equal(edge.text(), now);
  const carets = await workbench({ before: was, now, lines: [[2, 2], [6, 6]] }); carets.command('rocketbrain.desktop.rollbackLines'); assert.equal(carets.text(), 'one\ntwo\nthree\nfour\nnew\nfive\nsix');
});

test('Rollback Lines takes the lines of a fold along with the row that shows them', async () => {
  // Lines 3 to 5 stand behind line 2, and line 7 behind line 6. Four was changed.
  const before = 'one\ntwo\nthree\nfour\nfive\nsix\nseven\neight', now = before.replace('four', 'FOUR'), folded = [[3, 5], [7, 7]], context = { 'rocketbrain.git.fileChanged': true };
  const after = async (lines, more = {}) => { const bench = await workbench({ before, now, lines, folded, context, ...more }); bench.command('rocketbrain.desktop.rollbackLines'); assert.equal(bench.held(), 0); return [bench.text(), bench.ran]; };
  // The caret on the row, a word selected in it, a selection down to it, and one that ends before the row behind the fold.
  for (const lines of [[[2, 2]], [[2, 2, 4]], [[1, 2]], [[2, 6, 1]]]) assert.deepEqual(await after(lines), [before, []], JSON.stringify(lines));
  // A row whose fold holds no change, and the rows beside a fold, still mean the file. Opened, only the changed line itself has the change.
  for (const lines of [[[6, 6]], [[1, 1]], [[1, 2, 1]], [[8, 8]]]) assert.deepEqual(await after(lines), [now, [rollbackOfFile]], JSON.stringify(lines));
  assert.deepEqual(await after([[2, 2]], { folded: [] }), [now, [rollbackOfFile]]); assert.deepEqual(await after([[4, 4]], { folded: [] }), [before, []]);
  // Each caret has its own fold, and what no caret stands on stays.
  const both = now.replace('seven', 'SEVEN'); assert.deepEqual(await after([[2, 2], [6, 6]], { now: both }), [before, []]); assert.deepEqual(await after([[6, 6]], { now: both }), [now, []]);
  // Lines that are gone from behind the fold, and lines that were added there.
  assert.deepEqual(await after([[2, 2]], { now: before.replace('four\n', ''), folded: [[3, 4], [6, 6]] }), [before, []]); assert.deepEqual(await after([[2, 2]], { now: before.replace('four', 'four\nnew'), folded: [[3, 6]] }), [before, []]);
});

test('on the folds of opening, Rollback Lines puts back what the row of the caret hides', real, async () => {
  const before = ['package depot;', '', 'import java.util.List;', 'import java.util.Map;', 'import java.util.Set;', '', 'class Shelf {', '    int rows;', '', '    int rows() {', '        return rows;', '    }', '', '    int half() {', '        return rows / 2;', '    }', '}', ''].join('\n');
  const change = { rows: ['return rows;', 'return rows + 1;'], half: ['rows / 2', 'rows / 3'], map: ['util.Map', 'util.Queue'] }, changed = (...names) => names.reduce((text, name) => text.replace(...change[name]), before);
  for (const [name, now, carets, left] of [['the body of a method', changed('rows'), [10], before], ['an import', changed('map'), [3], before], ['one of two methods', changed('rows', 'half'), [10], changed('half')],
    ['both of them', changed('rows', 'half'), [10, 14], before], ['a method that is as it was', changed('rows'), [14], undefined]]) {
    const page = await realPage(now); const hidden = () => page.view.getHiddenAreas().map(area => [area.startLineNumber, area.endLineNumber]);
    await page.select(carets.map(line => page.place(line, 5))); assert.deepEqual(hidden(), [[4, 5], [11, 12], [15, 16]], 'opened with its folds');
    const bench = await workbench({ page, before, now, context: { 'rocketbrain.git.fileChanged': true } }); bench.command('rocketbrain.desktop.rollbackLines'); await page.settle();
    assert.equal(bench.text(), left ?? now, name); assert.deepEqual(bench.ran, left === undefined ? [rollbackOfFile] : [], name); assert.deepEqual(hidden(), [[4, 5], [11, 12], [15, 16]], 'the folds stay'); page.close();
  }
});

test('rolled back from end to end, a text is what it was', async () => {
  const texts = ['', 'one', 'one\n', 'one\ntwo', 'one\ntwo\n', 'zero\none\ntwo', 'one\ntwo\nthree\n', 'two\nthree', 'one\nthree', 'ONE\ntwo\nTHREE', 'a\nb\nc\nd\ne\nf\ng', 'b\nc\nX\ne\nf\nY\nZ', 'x\n\n\ny', '\n\nx'];
  for (const before of texts) for (const now of texts) {
    const bench = await workbench({ before, now, lines: [[1, now.split('\n').length]] }); bench.command('rocketbrain.desktop.rollbackLines');
    assert.equal(bench.text(), before, `${JSON.stringify(now)} back to ${JSON.stringify(before)}`); assert.equal(bench.log.length, before === now ? 0 : 3);
  }
});

test('each single change goes back by itself, wherever it stands in the text', async () => {
  const { rollbackEdit, touchesChange } = await loaded, texts = ['one\ntwo\nthree', 'zero\none\ntwo\nthree', 'one\ntwo\nthree\nfour', 'one\nthree', 'two\nthree', 'one\ntwo', 'one\nTWO\nthree', 'ONE\ntwo\nthree\nlast'];
  for (const before of texts) for (const now of texts) for (const change of changesOf(before, now)) {
    const model = textOf(now), old = before.split('\n'); model.apply([rollbackEdit(change, old.slice(change.originalStartLineNumber - 1, change.originalEndLineNumber || change.originalStartLineNumber - 1), model)]);
    // The text is nearer to what it was by exactly this change.
    assert.equal(changesOf(before, model.value()).length, changesOf(before, now).length - 1, `${JSON.stringify(now)} to ${JSON.stringify(before)} at ${JSON.stringify(change)}`);
  }
  // Removed lines count at the line they followed, and at the first line when they stood before it.
  const gone = { originalStartLineNumber: 4, originalEndLineNumber: 5, modifiedStartLineNumber: 3, modifiedEndLineNumber: 0 };
  assert.deepEqual([2, 3, 4].map(line => touchesChange(gone, line, line)), [false, true, false]); assert.equal(touchesChange({ ...gone, modifiedStartLineNumber: 0 }, 1, 1), true);
  assert.deepEqual([[1, 2], [2, 4], [6, 9], [7, 8]].map(([first, last]) => touchesChange({ ...gone, modifiedStartLineNumber: 4, modifiedEndLineNumber: 6 }, first, last)), [false, true, true, false]);
});

test('Rollback Lines waits while the gutter has not compared the text that is there', async () => {
  const now = 'one\nTWO\nthree\nfour\nfive\nsix', bench = await workbench({ before: was, now, lines: [[2, 2]], context: { 'rocketbrain.git.fileChanged': true } });
  bench.model.apply([{ range: { startLineNumber: 1, startColumn: 1, endLineNumber: 1, endColumn: 1 }, text: 'typed\n' }]); bench.command('rocketbrain.desktop.rollbackLines');
  assert.equal(bench.text(), 'typed\n' + now); assert.deepEqual([bench.log, bench.ran], [[], []]); assert.equal(bench.held(), 0);
});

test('a line counts as changed only where the gutter shows it and the text can be written', async () => {
  const now = 'one\nTWO\nthree\nfour\nfive\nsix', given = { before: was, now, lines: [[2, 2]], context: { 'rocketbrain.git.fileChanged': true } };
  // A comparison that is hidden in the gutter, a file that the gutter does not compare, and a text that is read only.
  for (const more of [{ hidden: ['working'] }, { known: false }, { context: { ...given.context, editorReadonly: true } }]) {
    const bench = await workbench({ ...given, ...more }); bench.command('rocketbrain.desktop.rollbackLines'); assert.equal(bench.text(), now, JSON.stringify(more)); assert.deepEqual(bench.ran, [rollbackOfFile]);
  }
});

test('two comparisons of the gutter put a line back once, from the first of them', async () => {
  // The second comparison of the gutter knows line 2 against an older text.
  const older = { providerId: 'staged', original: 'git:/older', change: { originalStartLineNumber: 2, originalEndLineNumber: 2, modifiedStartLineNumber: 2, modifiedEndLineNumber: 2 } };
  const bench = await workbench({ before: was, now: 'one\nTWO\nthree\nfour\nfive\nsix', lines: [[2, 2]], extra: [older] }); bench.command('rocketbrain.desktop.rollbackLines'); assert.equal(bench.text(), was);
});

test('Escape closes a comparison that a tool window opened and gives the tool window the focus again', async () => {
  const bench = await workbench(), row = bench.element(['.part.sidebar'], 'row'), compare = name => ({ name, original: {}, modified: {}, isDisposed: () => false, matches(other) { return other === this || other?.name === name; } });
  bench.document.activeElement = row; const first = compare('first'); bench.editors.open(first); assert.equal(bench.keys['rocketbrain.diffFromTool'], true);
  bench.document.activeElement = bench.element([], 'text'); await bench.command('rocketbrain.desktop.closeToolDiff');
  assert.deepEqual(bench.editors.closed, [{ editor: first, groupId: 3 }]); assert.equal(bench.document.activeElement, row); assert.equal(bench.keys['rocketbrain.diffFromTool'], false);
  // The panel and the other side bar count as well; a comparison that is found again is the same one.
  for (const place of ['.part.panel', '.part.auxiliarybar']) { bench.document.activeElement = bench.element([place], place); bench.editors.open(compare(place)); assert.equal(bench.keys['rocketbrain.diffFromTool'], true, place); bench.editors.show(compare(place)); assert.equal(bench.keys['rocketbrain.diffFromTool'], true); }
});

test('the tab behind a comparison leaves the focus to the tool window, and takes it when the window is gone', async () => {
  for (const [name, more, holder] of [['shown', {}, 'row'], ['hidden', { checkVisibility: () => false }, 'next'], ['drawn anew', { isConnected: false }, 'next']]) {
    const bench = await workbench(), row = Object.assign(bench.element(['.part.auxiliarybar'], 'row'), more), tool = { name: 'tool', original: {}, modified: {}, isDisposed: () => false, matches(other) { return other === this; } };
    bench.document.activeElement = row; bench.editors.open(tool); bench.document.activeElement = bench.element([], 'text'); bench.editors.behind = { input: { name: 'next', isDisposed: () => false }, text: bench.element([], 'next') };
    await bench.command('rocketbrain.desktop.closeToolDiff'); await new Promise(done => setTimeout(done, 5));
    assert.equal(bench.document.activeElement.name, holder, name); assert.equal(bench.editors.closed.length, 1);
  }
});

test('Escape leaves every other editor open', async () => {
  const bench = await workbench(), compare = name => ({ name, original: {}, modified: {}, isDisposed: () => false, matches(other) { return other === this; } });
  // Opened from the editor itself.
  const own = compare('own'); bench.editors.open(own); assert.equal(bench.keys['rocketbrain.diffFromTool'], false); await bench.command('rocketbrain.desktop.closeToolDiff'); assert.deepEqual(bench.editors.closed, []);
  // A file that a tool window opened is no comparison.
  bench.document.activeElement = bench.element(['.part.sidebar'], 'row'); const file = { name: 'file', isDisposed: () => false, matches(other) { return other === this; } }; bench.editors.open(file); assert.equal(bench.keys['rocketbrain.diffFromTool'], false);
  // Coming back to the tab of a comparison of a tool window keeps it one; closing it forgets it.
  const tool = compare('tool'); bench.editors.open(tool); bench.editors.show(file); assert.equal(bench.keys['rocketbrain.diffFromTool'], false);
  bench.document.activeElement = bench.element([], 'tab'); bench.editors.open(tool); assert.equal(bench.keys['rocketbrain.diffFromTool'], true);
  await bench.editors.closeEditor({ editor: tool, groupId: 3 }); bench.editors.show(tool); assert.equal(bench.keys['rocketbrain.diffFromTool'], false);
});

test('a comparison that stays open keeps the focus', async () => {
  const bench = await workbench(), row = bench.element(['.part.panel'], 'row'), tool = { name: 'tool', original: {}, modified: {}, isDisposed: () => false, matches(other) { return other === this; } };
  bench.document.activeElement = row; bench.editors.open(tool); const text = bench.element([], 'text'); bench.document.activeElement = text;
  // The file asks whether it is saved, and the answer is Cancel.
  bench.editors.closeEditor = async () => {}; await bench.command('rocketbrain.desktop.closeToolDiff'); assert.equal(bench.document.activeElement, text);
});
