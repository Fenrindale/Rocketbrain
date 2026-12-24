'use strict';

// Highlight Usages in File, Reindent Lines and the sources of a Java library ask through commands of the editor, which answer "nothing" for an
// engine that failed and for nothing alike. The real src/java/index.js with the real client library (helpers/engine-wire.js).

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { failure, startEngine } = require('./helpers/engine-wire');
const { TOKEN, askingCommands } = require('./helpers/asking-commands');
const { registerDesktopEditorShortcuts } = require('../src/desktop-editor-shortcuts');
const { registerLibrarySources } = require('../src/java/library-source-vscode');

const NOT_DONE = 'The Java engine could not do this. The reason is in the Rocketbrain Java output.', STARTING = 'The Java engine is still starting.', NO_CLASS = 'The definition provider did not resolve a Java library class here.';
const TEXT = 'class Spare {\n int size;\n}\n// The size.\n', HIGHLIGHT = 'textDocument/documentHighlight', REFERENCES = 'textDocument/references', FORMAT = 'textDocument/formatting';
const lsp = (line, from, to) => ({ start: { line, character: from }, end: { line, character: to } });

/** A Java file in the editor with the caret at its field, and an engine that fails in the requests named in `state.fails`. */
async function opened(t) {
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'rb-keys-told-'))); t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const state = { fails: [], found: {}, status: undefined, isKnown: true }, hints = [], edits = [], marks = [];
  const run = await startEngine({ parts: ['format-vscode'], prepare: ({ vscode }) => { vscode.workspace.getWorkspaceFolder = () => ({ uri: vscode.Uri.file(root), name: 'told', index: 0 }); },
    initialize: () => ({ capabilities: { textDocumentSync: { openClose: true, change: 2 }, documentFormattingProvider: true, referencesProvider: true, documentHighlightProvider: true, workspaceSymbolProvider: true } }),
    answer(method) { if (state.fails.includes(method)) throw failure(-32603, 'Internal error.', 'java.lang.NullPointerException\n\tat engine.Look.run(Look.java:7)'); return state.found[method] ?? (method === HIGHLIGHT ? [] : null); } });
  t.after(() => run.stop()); const { editor } = run, { vscode, providers } = editor;
  vscode.Position.prototype.compareTo ??= function (other) { return this.line - other.line || this.character - other.character; }; vscode.Range.prototype.contains ??= function (at) { return this.start.compareTo(at) <= 0 && this.end.compareTo(at) >= 0; };
  const ask = async (kind, call) => { for (const [, provider] of (providers[kind] ?? []).map(item => item.length > 1 ? item : [undefined, ...item])) { const found = await Promise.resolve().then(() => call(provider)).catch(() => undefined); if (found?.length) return found; } return []; };
  // Where nobody has a list, not even an empty one, Code OSS gives every place with the word at the caret.
  const equalWords = at => { const lines = document.text.split('\n'), word = [...lines[at.line].matchAll(/\w+/gu)].find(({ 0: text, index }) => index <= at.character && at.character <= index + text.length)?.[0];
    return word ? lines.flatMap((text, line) => [...text.matchAll(new RegExp(`\\b${word}\\b`, 'gu'))].map(({ index }) => ({ range: new vscode.Range(line, index, line, index + word.length), kind: 0 }))) : []; };
  const highlights = async at => { for (const [, provider] of state.isKnown ? providers.registerDocumentHighlightProvider ?? [] : []) { const found = await Promise.resolve().then(() => provider.provideDocumentHighlights(document, at, TOKEN)).catch(() => undefined); if (Array.isArray(found)) return found; } return equalWords(at); };
  const commands = askingCommands(editor, { run: {
    'rocketbrain.java.status': () => state.status ?? run.java.getState(), 'rocketbrain.desktop.refactoring.hint': ({ message }) => { hints.push(message); },
    'vscode.executeDocumentHighlights': (_, position) => highlights(position),
    'vscode.executeWorkspaceSymbolProvider': query => ask('registerWorkspaceSymbolProvider', provider => provider.provideWorkspaceSymbols(query, TOKEN)) } });
  const file = path.join(root, 'Spare.java'); fs.writeFileSync(file, TEXT); const document = commands.add(editor.open(file, TEXT)); await run.settle();
  const at = Object.assign(new vscode.Position(1, 6), { isEqual: other => other === at }), selection = { start: at, end: at, active: at, isEmpty: true, isEqual: other => other === selection };
  document.offsetAt = place => editor.offsetAt(document.text, place); document.positionAt = offset => { const before = document.text.slice(0, offset).split('\n'); return new vscode.Position(before.length - 1, before.at(-1).length); };
  vscode.window.activeTextEditor = { document, selection, selections: [selection], options: { tabSize: 4, insertSpaces: true }, setDecorations: (_, ranges) => { marks.push(...ranges); }, edit: async build => { build({ replace: (range, text) => edits.push(text) }); return true; } };
  registerDesktopEditorShortcuts(vscode, { subscriptions: [], globalStorageUri: vscode.Uri.file(root) });
  const press = async id => { for (const list of [hints, edits, marks]) list.length = 0; await editor.commands[id](); return { hints: [...hints], edits: [...edits], marks: marks.length }; };
  return { ...run, state, vscode, document, root, press };
}
const SILENT = { hints: [], edits: [], marks: 0 }, OFF = 'The Java engine is switched off.', NO_KOTLIN = 'No Kotlin engine is running for this project.';

test('Highlight Usages in File says at the caret that the engine failed, and stays silent where there is nothing', async t => {
  const page = await opened(t), { state } = page, press = () => page.press('rocketbrain.editor.highlightUsages');
  assert.deepEqual(await press(), SILENT, 'nothing here has usages');
  for (const fails of [[HIGHLIGHT], [REFERENCES], [HIGHLIGHT, REFERENCES]]) { state.fails = fails; assert.deepEqual(await press(), { ...SILENT, hints: [NOT_DONE] }, fails.join()); }
  // What the references give is marked all the same, and an answer of the first request needs no second one.
  const uri = String(page.document.uri); state.fails = [HIGHLIGHT]; state.found[REFERENCES] = [{ uri, range: lsp(1, 5, 9) }]; page.document.getWordRangeAtPosition = () => new page.vscode.Range(1, 5, 1, 9); assert.equal((await press()).hints.length, 0);
  state.fails = [REFERENCES]; state.found = { [HIGHLIGHT]: [{ range: lsp(1, 5, 9), kind: 3 }] }; assert.deepEqual((await press()).hints, []);
  state.fails = []; state.found = {}; state.status = { state: 'starting' }; assert.deepEqual(await press(), { ...SILENT, hints: [STARTING] });
  // Whoever moved on meanwhile hears nothing of it.
  state.status = undefined; state.fails = [REFERENCES]; const pressed = press(); page.document.version++; assert.deepEqual(await pressed, SILENT); assert.deepEqual(page.editor.shown, []);
});

test('Highlight Usages in File says why no engine answers, and marks no equal words in its place', async t => {
  const page = await opened(t), { state } = page, press = () => page.press('rocketbrain.editor.highlightUsages');
  // The editor does not know the engine yet, or no longer: nobody is asked.
  state.isKnown = false;
  for (const [status, reason] of [[{ state: 'starting' }, STARTING], [{ state: 'running', indexingPending: true }, STARTING], [{ state: 'disabled' }, OFF], [{ state: 'error', message: 'Java server exited.' }, 'Java server exited.']]) { state.status = status; assert.deepEqual(await press(), { ...SILENT, hints: [reason] }, JSON.stringify(status)); }
  // Whoever moved on meanwhile hears nothing of it.
  state.status = { state: 'starting' }; const pressed = press(); page.document.version++; assert.deepEqual(await pressed, SILENT);
  // Text belongs to no engine, and there the equal words are all there is.
  page.document.languageId = 'plaintext'; assert.deepEqual(await press(), { ...SILENT, marks: 2 }); page.document.languageId = 'java';
  // An engine that is there and failed is no reason for them either.
  state.isKnown = true; state.status = undefined; state.fails = [HIGHLIGHT]; assert.deepEqual(await press(), { ...SILENT, hints: [NOT_DONE] });
  state.fails = []; state.found[HIGHLIGHT] = [{ range: lsp(1, 5, 9), kind: 3 }]; assert.deepEqual(await press(), { ...SILENT, marks: 1 });
});

test('Highlight Usages in File marks no usages of the code around a name that the engine cannot resolve', async t => {
  const page = await opened(t), { state, vscode, document } = page, uri = String(document.uri), press = async (...ranges) => { state.found[REFERENCES] = ranges.map(range => ({ uri, range })); const { hints, marks } = await page.press('rocketbrain.editor.highlightUsages'); return [marks, ...hints]; };
  const { getText } = document, words = [[1, 5, 9]]; document.getText = range => range ? getText.call(document).slice(document.offsetAt(range.start), document.offsetAt(range.end)) : getText.call(document);
  document.getWordRangeAtPosition = at => words.filter(([line, from, to]) => line === at.line && from <= at.character && at.character <= to).map(([line, from, to]) => new vscode.Range(line, from, line, to))[0];
  assert.deepEqual(await press(lsp(1, 5, 9)), [1], 'the name itself'); assert.deepEqual(await press(lsp(0, 6, 11)), [0], 'the class is called Spare, the word at the caret size'); assert.deepEqual(await press(lsp(0, 6, 11), lsp(1, 5, 9)), [2], 'the caret is at one of them');
  words.length = 0; assert.deepEqual(await press(lsp(0, 6, 11)), [0], 'there is no name at the caret');
  // The place of a type goes from its first package on, so the caret can stand in it at a package that is only on the way to the type.
  document.text = '\n a.size.Inner one;\n'; words.push([1, 3, 7]); assert.deepEqual(await press(lsp(1, 1, 13)), [0], 'the usages of Inner, asked for at its package'); assert.deepEqual(await press(lsp(1, 1, 7)), [1], 'the package itself');
});

test('Reindent Lines says at the caret that the engine gave no layout, and stays silent where the lines are right', async t => {
  const page = await opened(t), { state } = page, press = () => page.press('rocketbrain.editor.reindentLines');
  assert.deepEqual(await press(), SILENT, 'the engine has nothing to change');
  state.fails = [FORMAT]; assert.deepEqual(await press(), { ...SILENT, hints: [NOT_DONE] });
  state.fails = []; state.found[FORMAT] = [{ range: lsp(1, 0, 1), newText: '    ' }]; assert.deepEqual(await press(), { ...SILENT, edits: ['    '] });
  state.found = {}; state.status = { state: 'error', message: 'Java server exited.' }; assert.deepEqual(await press(), { ...SILENT, hints: ['Java server exited.'] });
});

test('Reformat Code and Optimize Imports say at the caret why nobody can do it', async t => {
  const page = await opened(t), { state, vscode, root } = page, editor = vscode.window.activeTextEditor, ask = async what => { let answer; page.editor.commands.asked = async () => { answer = await page.editor.commands['rocketbrain.editor.missingEngine'](what); }; const { hints } = await page.press('asked'); return [answer, ...hints]; };
  for (const what of [undefined, 'imports']) {
    for (const [status, reason] of [[{ state: 'disabled' }, OFF], [{ state: 'starting' }, STARTING], [{ state: 'running', indexingPending: true }, STARTING], [{ state: 'error', message: 'Java server exited.' }, 'Java server exited.']]) { state.status = status; assert.deepEqual(await ask(what), [true, reason], `${what} ${status.state}`); }
    state.status = { state: 'running' }; assert.deepEqual(await ask(what), [false], 'the engine is there and has nothing to do');
  }
  // A Kotlin file is laid out by its own engine, and nobody orders its imports. Text belongs to no engine.
  const file = (name, languageId, text) => { vscode.window.activeTextEditor = { ...editor, document: { languageId, uri: vscode.Uri.file(path.join(root, name)), getText: () => text } }; };
  file('Sum.kt', 'kotlin', 'import a.b\nfun sum() = 1\n'); assert.deepEqual(await ask(), [true, NO_KOTLIN]); assert.deepEqual(await ask('imports'), [true, 'Imports are optimized in Java files only.']);
  file('Sum.kt', 'kotlin', 'fun sum() = 1\n'); assert.deepEqual(await ask('imports'), [false]); file('notes.txt', 'plaintext', 'import me\n'); assert.deepEqual([await ask(), await ask('imports')], [[false], [false]]);
  vscode.window.activeTextEditor = undefined; assert.deepEqual(await ask(), [false]);
});

test('no key of these is silent in a Java file while the engine is off or still starting', () => {
  const { newBindings } = require('../desktop/keyboard-defaults.cjs'), holds = (when, state) => new Function('state', 'return ' + when.replace(/[A-Za-z][\w.]*/gu, word => `state[${JSON.stringify(word)}]`).replace(/([!=])= state\[("[^"]+")\]/gu, '$1== $2'))(state);
  const runs = (key, more) => newBindings.filter(([name, , when]) => name === key && holds(when, { editorTextFocus: true, inputFocus: true, editorFocus: true, textInputFocus: true, resourceScheme: 'file', isWorkspaceTrusted: true, workspaceFolderCount: 1, 'rocketbrain.workspaceMode': 'intellij', ...more })).map(([, command]) => command);
  const java = { editorLangId: 'java', editorHasCodeActionsProvider: true }, ready = { ...java, editorHasDocumentFormattingProvider: true, editorHasDocumentSelectionFormattingProvider: true, editorHasReferenceProvider: true }, FILE = 'rocketbrain.desktop.reformatFileDialog', USAGES = 'rocketbrain.editor.highlightUsages', IMPORTS = 'rocketbrain.desktop.optimizeImports', LAYOUT = 'rocketbrain.desktop.reformat';
  for (const [state, ...expected] of [[ready, 'editor.action.formatDocument', FILE, IMPORTS, USAGES, USAGES], [{ ...ready, editorHasSelection: true }, 'editor.action.formatSelection', FILE, IMPORTS, USAGES, USAGES], [java, LAYOUT, FILE, IMPORTS, USAGES, USAGES], [{ ...java, editorHasSelection: true }, LAYOUT, FILE, IMPORTS, USAGES, USAGES]])
    assert.deepEqual(['ctrl+alt+l', 'ctrl+alt+shift+l', 'ctrl+alt+o', 'ctrl+shift+f7', 'ctrl+f7'].flatMap(key => runs(key, state)), expected, JSON.stringify(state));
  for (const editorLangId of ['kotlin', 'scala']) assert.deepEqual(runs('ctrl+alt+l', { editorLangId }), [LAYOUT]); assert.deepEqual(runs('ctrl+alt+o', { editorLangId: 'kotlin' }), [IMPORTS]);
  // Text has nobody for its layout and never will, and a file that is only read stays as it is. The Database mode has no Java engine.
  for (const more of [{ editorLangId: 'plaintext' }, { ...java, editorReadonly: true }, { ...java, 'rocketbrain.workspaceMode': 'datagrip' }]) assert.deepEqual(['ctrl+alt+l', 'ctrl+alt+shift+l', 'ctrl+alt+o'].flatMap(key => runs(key, more)), [], JSON.stringify(more));
  for (const more of [{ editorLangId: 'plaintext' }, { ...java, 'rocketbrain.workspaceMode': 'datagrip' }]) assert.deepEqual(runs('ctrl+shift+f7', more), []);
});

test('the sources of a library class say why the class was not found', async t => {
  const page = await opened(t), { state, vscode } = page, shown = page.editor.shown, define = () => page.client().sendRequest('textDocument/definition', { textDocument: { uri: String(page.document.uri) }, position: { line: 1, character: 6 } });
  page.editor.providers.registerDefinitionProvider = [['java', { provideDefinition: define }]]; const lines = [], service = registerLibrarySources(vscode, { java: {}, readContent: async () => '', output: { appendLine: line => lines.push(line) } }); t.after(() => service.dispose());
  const press = async (id, request) => { shown.length = 0; await page.editor.commands[id](request); return shown.map(item => item.text); }, manage = () => press('rocketbrain.java.manageLibrarySources');
  assert.deepEqual(await manage(), [NO_CLASS]); state.fails = ['textDocument/definition']; assert.deepEqual(await manage(), [NOT_DONE]);
  state.fails = []; state.status = { state: 'starting' }; assert.deepEqual(await manage(), [STARTING]); state.status = undefined;
  // A class below External Libraries is searched by its name.
  const jar = path.join(page.root, 'spare.jar'), end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50); fs.writeFileSync(jar, end);
  const { identity } = await require('../src/java/library-source').archiveFile(jar), open = () => press('rocketbrain.java.openProjectLibraryClass', { libraryPath: jar, classPath: 'org/example/Service.class', expectedIdentity: identity });
  assert.match((await open())[0], /^JDT did not resolve this class/u); state.fails = ['workspace/symbol']; assert.deepEqual(await open(), [NOT_DONE]);
});
