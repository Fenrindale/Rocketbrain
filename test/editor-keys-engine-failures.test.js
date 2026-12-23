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
const TEXT = 'class Spare {\n int size;\n}\n', HIGHLIGHT = 'textDocument/documentHighlight', REFERENCES = 'textDocument/references', FORMAT = 'textDocument/formatting';
const lsp = (line, from, to) => ({ start: { line, character: from }, end: { line, character: to } });

/** A Java file in the editor with the caret at its field, and an engine that fails in the requests named in `state.fails`. */
async function opened(t) {
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'rb-keys-told-'))); t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const state = { fails: [], found: {}, status: undefined }, hints = [], edits = [], marks = [];
  const run = await startEngine({ parts: ['format-vscode'], prepare: ({ vscode }) => { vscode.workspace.getWorkspaceFolder = () => ({ uri: vscode.Uri.file(root), name: 'told', index: 0 }); },
    initialize: () => ({ capabilities: { textDocumentSync: { openClose: true, change: 2 }, documentFormattingProvider: true, referencesProvider: true, documentHighlightProvider: true, workspaceSymbolProvider: true } }),
    answer(method) { if (state.fails.includes(method)) throw failure(-32603, 'Internal error.', 'java.lang.NullPointerException\n\tat engine.Look.run(Look.java:7)'); return state.found[method] ?? null; } });
  t.after(() => run.stop()); const { editor } = run, { vscode, providers } = editor;
  const ask = async (kind, call) => { for (const [, provider] of (providers[kind] ?? []).map(item => item.length > 1 ? item : [undefined, ...item])) { const found = await Promise.resolve().then(() => call(provider)).catch(() => undefined); if (found?.length) return found; } return []; };
  const commands = askingCommands(editor, { run: {
    'rocketbrain.java.status': () => state.status ?? run.java.getState(), 'rocketbrain.desktop.refactoring.hint': ({ message }) => { hints.push(message); },
    'vscode.executeDocumentHighlights': (_, position) => ask('registerDocumentHighlightProvider', provider => provider.provideDocumentHighlights(document, position, TOKEN)),
    'vscode.executeWorkspaceSymbolProvider': query => ask('registerWorkspaceSymbolProvider', provider => provider.provideWorkspaceSymbols(query, TOKEN)) } });
  const file = path.join(root, 'Spare.java'); fs.writeFileSync(file, TEXT); const document = commands.add(editor.open(file, TEXT)); await run.settle();
  const at = Object.assign(new vscode.Position(1, 6), { isEqual: other => other === at }), selection = { start: at, end: at, active: at, isEmpty: true, isEqual: other => other === selection };
  document.offsetAt = place => editor.offsetAt(document.text, place); document.positionAt = offset => { const before = document.text.slice(0, offset).split('\n'); return new vscode.Position(before.length - 1, before.at(-1).length); };
  vscode.window.activeTextEditor = { document, selection, selections: [selection], options: { tabSize: 4, insertSpaces: true }, setDecorations: (_, ranges) => { marks.push(...ranges); }, edit: async build => { build({ replace: (range, text) => edits.push(text) }); return true; } };
  registerDesktopEditorShortcuts(vscode, { subscriptions: [], globalStorageUri: vscode.Uri.file(root) });
  const press = async id => { for (const list of [hints, edits, marks]) list.length = 0; await editor.commands[id](); return { hints: [...hints], edits: [...edits], marks: marks.length }; };
  return { ...run, state, vscode, document, root, press };
}
const SILENT = { hints: [], edits: [], marks: 0 };

test('Highlight Usages in File says at the caret that the engine failed, and stays silent where there is nothing', async t => {
  const page = await opened(t), { state } = page, press = () => page.press('rocketbrain.editor.highlightUsages');
  assert.deepEqual(await press(), SILENT, 'nothing here has usages');
  for (const fails of [[HIGHLIGHT], [REFERENCES], [HIGHLIGHT, REFERENCES]]) { state.fails = fails; assert.deepEqual(await press(), { ...SILENT, hints: [NOT_DONE] }, fails.join()); }
  // What the references give is marked all the same, and an answer of the first request needs no second one.
  const uri = String(page.document.uri); state.fails = [HIGHLIGHT]; state.found[REFERENCES] = [{ uri, range: lsp(1, 5, 9) }]; assert.equal((await press()).hints.length, 0);
  state.fails = [REFERENCES]; state.found = { [HIGHLIGHT]: [{ range: lsp(1, 5, 9), kind: 3 }] }; assert.deepEqual((await press()).hints, []);
  state.fails = []; state.found = {}; state.status = { state: 'starting' }; assert.deepEqual(await press(), { ...SILENT, hints: [STARTING] });
  // Whoever moved on meanwhile hears nothing of it.
  state.status = undefined; state.fails = [REFERENCES]; const pressed = press(); page.document.version++; assert.deepEqual(await pressed, SILENT); assert.deepEqual(page.editor.shown, []);
});

test('Reindent Lines says at the caret that the engine gave no layout, and stays silent where the lines are right', async t => {
  const page = await opened(t), { state } = page, press = () => page.press('rocketbrain.editor.reindentLines');
  assert.deepEqual(await press(), SILENT, 'the engine has nothing to change');
  state.fails = [FORMAT]; assert.deepEqual(await press(), { ...SILENT, hints: [NOT_DONE] });
  state.fails = []; state.found[FORMAT] = [{ range: lsp(1, 0, 1), newText: '    ' }]; assert.deepEqual(await press(), { ...SILENT, edits: ['    '] });
  state.found = {}; state.status = { state: 'error', message: 'Java server exited.' }; assert.deepEqual(await press(), { ...SILENT, hints: ['Java server exited.'] });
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
