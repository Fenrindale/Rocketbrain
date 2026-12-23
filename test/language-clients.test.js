'use strict';

// What people see when the Kotlin, Scala or Python engine or the engine of a reviewed source index fails: the real modules with the real
// client library (helpers/engine-wire.js). Only what looks for a program and would start it is replaced.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { pathToFileURL } = require('node:url');
const { askingCommands } = require('./helpers/asking-commands');
const { connectEngine, createEditor, failure, loadModule } = require('./helpers/engine-wire');
const { createProjectReformat } = require('../src/project-reformat-vscode');

const STACK = 'java.util.concurrent.CompletionException: java.lang.IllegalStateException: closed\n\tat engine.Hover.find(Hover.java:41)';
const TOKEN = { isCancellationRequested: false, onCancellationRequested: () => ({ dispose() {} }) };
const rejection = promise => promise.then(() => assert.fail('expected a rejection'), error => error);

const program = root => ({ command: 'engine', args: [], options: {}, root, version: '1' });
/** Of each: its folder, the parts that would start a program, how it is registered and started, and what its features are asked with. */
const CLIENTS = {
  Kotlin: { output: 'Rocketbrain Kotlin Editor', module: 'java/kotlin-editor-vscode.js', language: 'kotlin', files: { 'build.gradle': '', 'src/Main.kt': 'class Main\n' },
    parts: root => ({ './kotlin-editor-runtime': { kotlinEditorLaunch: async () => ({ ...program(root), buildTool: 'gradle', async dispose() {} }) } }),
    register: ({ exports }, vscode, java, storage) => exports.registerKotlinEditor({ storageUri: { fsPath: storage }, subscriptions: [] }, vscode, java),
    start: (service, folder) => service.start({ projectUri: folder.uri.toString() }), state: service => service.getState().state, ended: 'error' },
  Scala: { output: 'Rocketbrain Scala Language', module: 'java/scala-editor-vscode.js', language: 'scala', files: { 'build.sbt': '', 'project/build.properties': 'sbt.version=1.10.7\n', 'src/Main.scala': 'class Main\n' },
    parts: root => ({ './scala-editor-runtime': { scalaEditorLaunch: async () => program(root) } }),
    register: ({ exports }, vscode, java) => exports.registerScalaEditor(vscode, java), command: 'rocketbrain.scala.startLanguage', before: 'Rocketbrain Scala: ',
    start: (service, folder) => service.start({ folder, allowProjectExecution: true }), state: service => service.getState().state, ended: 'stopped' },
  Python: { output: 'Rocketbrain Python Analysis', module: 'python/pyright-vscode.js', language: 'python', files: { 'main.py': 'size = 1\n' },
    parts: root => ({ './pyright-runtime': { pyrightLaunch: async () => program(root) } }),
    register: ({ exports }, vscode) => exports.registerPythonTypes(vscode, () => {}), command: 'rocketbrain.python.startTypes', before: '',
    start: (service, folder) => service.start(folder), state: service => service.state()?.state, ended: undefined }
};

/** One of the clients in a folder of its own, not started yet. */
function clientOf(t, name, options) {
  const kind = CLIENTS[name], base = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'rb-language-client-'))), root = path.join(base, 'shop');
  t.after(() => fs.rmSync(base, { recursive: true, force: true }));
  for (const [file, text] of Object.entries(kind.files)) { fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true }); fs.writeFileSync(path.join(root, file), text); }
  const editor = createEditor(), { vscode } = editor, folder = { uri: vscode.Uri.file(root), name: 'shop', index: 0 };
  Object.assign(vscode.workspace, { workspaceFolders: [folder], getWorkspaceFolder: () => folder, getConfiguration: () => ({ get: (key, fallback) => fallback ?? 'C:\\engine' }) });
  const wire = connectEngine(vscode, { initialize: () => ({ capabilities: { textDocumentSync: { openClose: true, change: 2 }, hoverProvider: true } }), ...options });
  const loaded = loadModule(kind.module, vscode, wire.library, kind.parts(root)), java = { getState: () => ({ javaHome: 'C:\\jdk' }), codeHints: { available: () => false, refresh() {} } };
  const service = kind.register(loaded, vscode, java, path.join(base, 'storage'));
  t.after(async () => { loaded.restore(); await service.dispose(); wire.end(); });
  const file = path.join(root, Object.keys(kind.files).at(-1));
  return { editor, wire, kind, service, start: () => kind.start(service, folder), state: () => kind.state(service), open: () => editor.open(file, fs.readFileSync(file, 'utf8'), kind.language) };
}

for (const [name, { output, ended, command, before }] of Object.entries(CLIENTS)) {
  const notDone = `The ${name} engine could not do this. The reason is in the ${output} output.`, notStarted = `The ${name} engine could not start. The reason is in the ${output} output.`;

  test(`a request that the ${name} engine cannot answer is not shown, and its text goes to the output`, async t => {
    let fails; const { editor, wire, start, open } = clientOf(t, name, { answer: () => { if (fails) throw fails; return null; } }), { vscode, lines, shown, providers } = editor;
    await start(); const document = open(); await wire.settle();
    const ask = () => providers.registerHoverProvider.at(-1)[1].provideHover(document, new vscode.Position(0, 1), TOKEN);
    // The text of a Java exception, and that of a Node program.
    for (const [text, data] of [['Internal error.', STACK], ['Request textDocument/hover failed with message: Hover.java:41', undefined]]) {
      fails = failure(-32603, text, data); lines.length = 0;
      const error = await rejection(ask()); assert.equal(error.message, notDone); assert.equal(error.code, -32603);
      assert.match(lines.join('\n'), /Hover\.java:41/u);
    }
    assert.deepEqual(shown, []);
  });

  if (name !== 'Python') test(`Reformat Code in the Project tree says that the ${name} engine could not do it`, async t => {
    let fails; const { editor, wire, start, open } = clientOf(t, name, { initialize: () => ({ capabilities: { textDocumentSync: { openClose: true, change: 2 }, documentFormattingProvider: true } }), answer: method => { if (fails && method === 'textDocument/formatting') throw fails; return null; } }), { vscode, status } = editor;
    const commands = askingCommands(editor, { run: { 'rocketbrain.desktop.projectItemDialog': () => ({ action: 'ok', checks: [] }) } }); await start(); const { uri } = commands.add(open()); await wire.settle();
    const row = { resourceUri: uri, viewMode: 'project', contextValue: 'rocketbrain.project.file' }, { reformatCode } = createProjectReformat(vscode, { project: { viewMode: 'project', containingFolder: () => ({}) }, projectView: { visible: true, selection: [] }, isDisposed: () => false });
    await reformatCode(row); fails = failure(-32603, 'Internal error.', STACK); await reformatCode(row); assert.deepEqual(status.slice(-2), ['All files are well formatted', notDone]); assert.deepEqual(editor.shown, []);
  });

  if (name !== 'Python') test(`Reformat Code and Optimize Imports say so where no ${name} engine was asked`, async t => {
    const { editor, wire, service, start, open } = clientOf(t, name, { initialize: () => ({ capabilities: { textDocumentSync: { openClose: true, change: 2 }, documentFormattingProvider: true } }), answer: () => null }), { vscode, status, lines } = editor, absent = `No ${name} engine is running for this project.`;
    const commands = askingCommands(editor, { run: { 'rocketbrain.desktop.projectItemDialog': request => ({ action: 'ok', checks: request.checks.filter(item => item.id === 'imports' && isWithImports && !item.off).map(item => item.id) }) } }), document = commands.add(open()), other = editor.open(document.uri.fsPath + '.txt', 'loose', 'plaintext'); let isWithImports = false; commands.add(other);
    const { reformatCode, optimizeImports } = createProjectReformat(vscode, { project: { viewMode: 'project', containingFolder: () => ({}) }, projectView: { visible: true, selection: [] }, isDisposed: () => false });
    const said = async (command, { uri } = document, what = 'file') => { status.length = 0; await command({ resourceUri: uri, viewMode: 'project', contextValue: `rocketbrain.project.${what}` }); return status.at(-1); };
    assert.equal(await said(reformatCode), absent, 'not started yet'); assert.equal(await said(reformatCode, other), 'All files are well formatted', 'nobody would format this one');
    await start(); await wire.settle(); assert.equal(await said(reformatCode), 'All files are well formatted', 'asked, and there is nothing to change');
    // Nobody puts the imports of the language in order, with its engine or without; a file that has none is done.
    assert.equal(await said(optimizeImports), undefined); document.text = `package shop\n\nimport shop.parts.Shelf\n${document.text}`; assert.equal(await said(optimizeImports), 'Imports are optimized in Java files only.');
    isWithImports = true; assert.equal(await said(reformatCode), 'All files are well formatted', 'the window of a file does not offer the imports'); const folder = { uri: Object.assign(vscode.Uri.file(path.dirname(document.uri.fsPath)), { authority: '' }) };
    assert.equal(await said(reformatCode, folder, 'directory'), 'Imports are optimized in Java files only.'); assert.equal(await said(optimizeImports, folder, 'directory'), 'Imports are optimized in Java files only.'); isWithImports = false;
    await service.stop(); assert.equal(await said(reformatCode), absent, 'stopped again'); assert.deepEqual([editor.shown, lines.filter(line => /failed/u.test(line))], [[], []]);
  });

  test(`a ${name} engine that cannot start says so in a sentence, once`, async t => {
    const { editor, start, state } = clientOf(t, name, { initialize: () => { throw failure(-32603, 'Internal error.', STACK); } });
    assert.equal((await rejection(start())).message, notStarted); assert.deepEqual(editor.shown, []);
    assert.match(editor.lines.join('\n'), /Hover\.java:41/u); assert.equal(state(), ended);
    if (command) { await editor.commands[command](); assert.deepEqual(editor.shown.map(item => [item.level, item.text]), [['error', before + notStarted]]); }
  });

  // A broken connection makes the library shut the engine down; one that is closed is just gone.
  for (const isBroken of [false, true]) test(`a ${name} engine ${isBroken ? 'whose connection breaks' : 'that ends'} shows no notification of the library, and can be started again`, async t => {
    const { editor, wire, service, start, state } = clientOf(t, name, { answer: method => method === 'engine/wait' ? new Promise(() => {}) : null });
    await start(); const running = state(), waits = rejection(wire.client().sendRequest('engine/wait')); await wire.settle();
    if (isBroken) { await wire.client().handleConnectionError(Error('write EPIPE'), undefined, 1); assert.match(editor.lines.join('\n'), /write EPIPE/u); assert.equal(state(), ended); }
    await wire.client().handleConnectionClosed();
    assert.equal((await waits).message, `The ${name} engine ended before it answered.`);
    assert.equal(state(), ended); assert.notEqual(running, ended); assert.deepEqual(editor.shown, []);
    // Start does something: it asks for a program again, which this test no longer has.
    const first = wire.client(); await start().catch(() => {}); assert.notEqual(wire.client(), first); await Promise.resolve(service.stop()).catch(() => {});
  });
}

/** The engine of a reviewed source index, which has no feature of the editor: src/java/index.js asks it for definitions. */
function sourceIndex(t, options = {}) {
  const base = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'rb-language-client-'))), at = (...names) => path.join(base, ...names);
  t.after(() => fs.rmSync(base, { recursive: true, force: true }));
  for (const folder of ['shop/src', 'shadow/sources']) fs.mkdirSync(at(...folder.split('/')), { recursive: true });
  const file = at('shop', 'src', 'Main.java'); fs.writeFileSync(file, 'class Main {}\n');
  const editor = createEditor(), projects = [pathToFileURL(at('shadow', 'sources')).href], { answer } = options;
  const wire = connectEngine(editor.vscode, { ...options, answer: (method, params) => [params].flat()[0]?.command === 'java.project.getAll' ? projects : answer?.(method) ?? null }), exits = [];
  const { createGradleSourceFallbackClient } = require('../src/java/gradle-source-fallback-client');
  const service = createGradleSourceFallbackClient({ vscode: editor.vscode, output: editor.vscode.window.createOutputChannel(), record: { root: at('shop'), shadowRoot: at('shadow'), projectRoot: at('shadow', 'sources'), projectName: 'sources', sourceRoots: [at('shop', 'src')] },
    storagePath: at('cache'), javaHome: base, serverPath: base, protocol: () => wire.library, launchFactory: () => ({ command: 'java', args: [], options: {} }), onExit: () => exits.push(wire.client()) });
  t.after(async () => { await service.stop().catch(() => {}); wire.end(); });
  return { editor, wire, service, exits, document: editor.open(file, 'class Main {}\n') };
}

test('the engine of a source index fails in the words of the Java engine', async t => {
  let fails; const { editor, service, document } = sourceIndex(t, { answer: () => { if (fails) throw fails; return null; } }); await service.start(); editor.lines.length = 0;
  fails = failure(-32603, 'Internal error.', STACK);
  assert.equal((await rejection(service.definition(document, { line: 0, character: 7 }))).message, 'The Java engine could not do this. The reason is in the Rocketbrain Java output.');
  assert.match(editor.lines.join('\n'), /Hover\.java:41/u); assert.deepEqual(editor.shown, []);
});

test('the engine of a source index that cannot start or ends is told by a sentence and by onExit', async t => {
  const failing = sourceIndex(t, { initialize: () => { throw failure(-32603, 'Internal error.', STACK); } });
  assert.equal((await rejection(failing.service.start())).message, 'The Java engine could not start. The reason is in the Rocketbrain Java output.');
  assert.deepEqual([failing.editor.shown, failing.exits], [[], []]); assert.match(failing.editor.lines.join('\n'), /Hover\.java:41/u);
  const { editor, wire, service, exits } = sourceIndex(t); await service.start(); const first = wire.client();
  await first.handleConnectionClosed(); assert.deepEqual(exits, [first]); assert.deepEqual(editor.shown, []);
  // One that ends while it is given the open documents has not started.
  const early = sourceIndex(t), { document } = early, text = document.getText(); document.getText = () => { void early.wire.client().handleConnectionClosed(); return text; };
  assert.equal((await rejection(early.service.start())).message, 'The Java engine could not start. The reason is in the Rocketbrain Java output.'); assert.deepEqual(early.exits, []);
});
