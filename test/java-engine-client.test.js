'use strict';

// What people see when the Java engine fails, and which text the engine has of a document whose file went away and came back:
// src/java/index.js and src/java/engine-client.js with the real client library (helpers/engine-wire.js).

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { NOT_DONE, NOT_STARTED, plainAnswers, reopenWhenBack } = require('../src/java/engine-client');
const { failure, startEngine } = require('./helpers/engine-wire');

const STACK = 'java.util.concurrent.CompletionException: java.lang.NullPointerException: Cannot invoke "Node.accept(Visitor)" because "found" is null\n\tat engine.Assist.find(Assist.java:41)';
const TOKEN = { isCancellationRequested: false, onCancellationRequested: () => ({ dispose() {} }) };
const rejection = promise => promise.then(() => assert.fail('expected a rejection'), error => error);

async function engineFor(t, options) { const run = await startEngine(options); t.after(() => run.stop()); return run; }

test('a request that the engine cannot answer is not shown, and its text goes to the output', async t => {
  let fails;
  const { editor, java, given, settle } = await engineFor(t, { answer: () => { if (fails) throw fails; return null; } });
  const { vscode, shown, lines } = editor, document = editor.open(path.resolve('Spare.java'), 'class Spare {\n    int size;\n}\n');
  await settle();
  const actions = () => editor.providers.registerCodeActionsProvider.at(-1)[1].provideCodeActions(document, new vscode.Range(1, 4, 1, 4), { diagnostics: [], triggerKind: 1 }, TOKEN);
  fails = failure(-32603, 'Internal error.', STACK);
  // A feature of the editor: the light bulb asks on its own.
  const light = await rejection(actions());
  assert.equal(light.message, NOT_DONE); assert.equal(light.code, -32603, 'the library still sees what kind of failure it was');
  assert.equal(lines.filter(line => line.includes('Assist.java:41')).length, 1, 'written down once');
  assert.match(lines.at(-1), /^Request textDocument\/codeAction failed\./u);
  // A request of Rocketbrain itself: what fails shows this sentence.
  lines.length = 0;
  const own = await rejection(given.request('java/getRefactorEdit', { command: 'extractField' }));
  assert.equal(own.message, NOT_DONE); assert.equal(lines.length, 1); assert.match(lines[0], /^Request java\/getRefactorEdit failed\.\n {2}Message: Internal error\.\n[^]*Assist\.java:41/u);
  // A command answers with the text of the exception, whether Rocketbrain runs it or a command that the library made of it.
  fails = failure(-32603, 'Cannot invoke "Project.name()" because "project" is null', { message: 'Cannot invoke "Project.name()" because "project" is null' });
  for (const run of [() => java.executeWorkspaceCommand('engine.command'), () => editor.commands['engine.command']()]) {
    lines.length = 0; assert.equal((await rejection(run())).message, NOT_DONE); assert.match(lines.join('\n'), /Project\.name/u);
  }
  assert.deepEqual(shown, []);
});

test('the engine hears of one problem alone when its fixes are asked for', async t => {
  const asked = [], { editor, settle } = await engineFor(t, { answer: (method, params) => { if (method === 'textDocument/codeAction') asked.push(params.context.diagnostics.map(item => item.message)); return null; } }), { vscode } = editor;
  const document = editor.open(path.resolve('Spare.java'), 'class Spare {\n    void go() { lamp(; }\n}\n'); await settle();
  const problem = (message, from, to) => ({ message, range: new vscode.Range(1, from, 1, to) }), call = problem('No such method', 16, 20), bracket = problem('A bracket is missing', 20, 21);
  const ask = range => editor.providers.registerCodeActionsProvider.at(-1)[1].provideCodeActions(document, range, { diagnostics: [call, bracket], triggerKind: 1 }, TOKEN);
  for (const range of [call.range, bracket.range, new vscode.Range(1, 20, 1, 20)]) await ask(range);
  assert.deepEqual(asked, [['No such method'], ['A bracket is missing'], ['No such method', 'A bracket is missing']]);
});

test('the reason is in the output for the requests that the library does not write down, and a chosen action does not fail in silence', async t => {
  let fails;
  const { editor, settle } = await engineFor(t, { answer: () => { if (fails) throw fails; return null; } }), { vscode, lines, providers } = editor;
  const document = editor.open(path.resolve('Spare.java'), 'class Spare {}\n'); await settle(); fails = failure(-32603, 'Internal error.', STACK);
  assert.equal((await rejection(providers.registerRenameProvider.at(-1)[1].prepareRename(document, new vscode.Position(0, 7), TOKEN))).message, NOT_DONE);
  assert.match(lines.at(-1), /^Request textDocument\/prepareRename failed\.\n {2}Message: Internal error\.\n[^]*Assist\.java:41/u); assert.deepEqual(editor.status, []);
  // The editor asks for the edit of an action when it is chosen, and says nothing when that fails.
  const { resolveCodeAction } = providers.registerCodeActionsProvider.at(-1)[1], action = { title: 'Add import', kind: vscode.CodeActionKind.QuickFix };
  assert.equal((await rejection(resolveCodeAction(action, TOKEN))).message, NOT_DONE); assert.deepEqual(editor.status, [NOT_DONE]);
  fails = failure(-32800, 'Cancelled'); await rejection(resolveCodeAction(action, TOKEN)); assert.deepEqual(editor.status, [NOT_DONE], 'nobody waits for a cancelled one');
  assert.deepEqual(editor.shown, []);
});

test('only an exception gets the sentence: what an engine says to people, and what the code around it reads, stays', async () => {
  const ask = async error => { const lines = [], answer = await rejection(plainAnswers({ error: line => lines.push(line) })('java/move', {}, undefined, () => Promise.reject(error))); assert.equal(answer, error); return [answer.message, lines.length]; };
  for (const text of ['Internal error.', '', 'null', 'Cannot read field "unit" because "context" is null', 'Index 4 out of bounds for length 2', 'begin 0, end -1, length 3', 'String index out of range: -1',
    'class a.Left cannot be cast to class a.Right (a.Left and a.Right are in unnamed module)', 'java.lang.IllegalStateException: closed', 'Spare.java [in demo [in src [in project]]] does not exist',
    'Resource \'/demo/src/Spare.java\' does not exist.', 'No value present', 'Request textDocument/hover failed with message: Cannot read properties of undefined', 'Request textDocument/hover failed unexpectedly without providing any details.']) {
    for (const code of [-32603, -32001]) assert.deepEqual(await ask(failure(code, text)), [NOT_DONE, 1], text);
  }
  // workbench.js and index.js wait for a project that isn't imported yet by this text.
  for (const [code, text] of [[-32001, 'Path must include project and resource name: /demo'], [-32603, 'A type with this name exists.'], [-32001, 'The project does not exist.'], [-32800, 'Internal error.'], [-32801, '']]) assert.deepEqual(await ask(failure(code, text)), [text, 0]);
  assert.deepEqual(await ask(Error('null')), ['null', 0], 'not an answer of the engine');
  assert.equal(await plainAnswers({})('java/move', { a: 1 }, TOKEN, async (...given) => given.length), 3);
});

test('a message that the engine sends to be read is still shown', async t => {
  const { editor, engine, settle } = await engineFor(t);
  await engine.sendNotification('window/showMessage', { type: 1, message: 'No source folder exists in the project.' });
  await settle();
  assert.deepEqual(editor.shown.map(item => item.text), ['No source folder exists in the project.']);
});

test('an engine that ends or stumbles shows in the state of Java, not in a notification of the library', async t => {
  const { editor, java, client, given, settle } = await engineFor(t, { answer: method => method === 'java/move' ? new Promise(() => {}) : null });
  const waits = rejection(given.request('java/move', {})); await settle();
  await client().handleConnectionError(Error('write EPIPE'), undefined, 1);
  assert.match(editor.lines.at(-1), /write EPIPE/u);
  await client().handleConnectionClosed();
  assert.deepEqual([java.getState().state, java.getState().message], ['error', 'Java server exited. Check Rocketbrain Java output, then restart.']);
  assert.equal((await waits).message, 'The Java engine ended before it answered.', 'a request that still waited');
  assert.deepEqual(editor.shown, []);
});

test('an engine that cannot start says so in a sentence', async t => {
  const { editor, java } = await engineFor(t, { start: false, initialize: () => { throw failure(-32603, 'Internal error.', STACK); } });
  assert.equal((await rejection(java.start())).message, NOT_STARTED);
  assert.deepEqual([java.getState().state, java.getState().message], ['error', NOT_STARTED]);
  assert.ok(editor.lines.some(line => line.includes('Assist.java:41')), 'the reason is in the output');
  assert.deepEqual(editor.shown, []);
});

/**
 * The text that the engine has of a file, by the rules read in its code: a deletion of the file or of a folder above it takes one use of
 * its copy away, a change without a copy is dropped, one without a range is the whole text, an opening counts one use more and sets the text. File
 * changes are handled by another thread, so they are taken where they were sent or (late) after everything else.
 */
function engineCopy(wire, uri, offsetAt, late = false) {
  let uses = 0, text; const files = wire.filter(item => item.method === 'workspace/didChangeWatchedFiles');
  const close = () => { if (uses && !--uses) text = undefined; };
  for (const { method, params } of late ? [...wire.filter(item => !files.includes(item)), ...files] : wire) {
    if (method === 'workspace/didChangeWatchedFiles') { for (const gone of new Set(params.changes.filter(item => item.type === 3).map(item => item.uri))) if (uri === gone || uri.startsWith(`${gone}/`)) close(); }
    else if (params?.textDocument?.uri !== uri) continue;
    else if (method === 'textDocument/didOpen') { uses++; text = params.textDocument.text; }
    else if (method === 'textDocument/didClose') close();
    else if (method === 'textDocument/didChange' && uses) for (const { range, text: added } of params.contentChanges) text = range ? text.slice(0, offsetAt(text, range.start)) + added + text.slice(offsetAt(text, range.end)) : added;
  }
  return { uses, text };
}

const OLD = 'class Spare { int old; }\n', NEW = 'class Spare {\n    int size;\n    String label;\n}\n';

/** A folder with one Java file, the editor's document of it, and what the engine was told since. */
async function project(t) {
  const run = await engineFor(t), folder = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-engine-client-')), file = path.join(folder, 'demo', 'Spare.java');
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  const { editor, wire } = run, write = text => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); };
  write(OLD); wire.length = 0;
  const told = () => wire.filter(item => item.method.startsWith('textDocument/did')).map(item => item.method.split('/')[1]);
  const isSame = document => { for (const late of [false, true]) assert.deepEqual(engineCopy(wire, document.uri.toString(), editor.offsetAt, late), { uses: 1, text: document.text }, late ? 'the engine is late with the files' : 'in order'); };
  return { ...run, file, write, told, isSame, remove: () => fs.rmSync(path.dirname(file), { recursive: true, force: true }) };
}

test('a document that the editor kept while its file was deleted and created again reaches the engine again', async t => {
  const { editor, file, write, remove, told, isSame, wire, settle, gathered } = await project(t), document = editor.open(file, OLD);
  await settle(); remove(); editor.seen('Delete', file); await gathered();
  write(NEW); editor.seen('Create', file); editor.edit(document, undefined, NEW); await gathered();
  editor.edit(document, 'label;', 'label;\n    int more;'); editor.edit(document, 'size', 'height'); await settle();
  assert.deepEqual(told(), ['didOpen', 'didChange', 'didOpen', 'didChange', 'didChange']); isSame(document);
  assert.equal(document.text, 'class Spare {\n    int height;\n    String label;\n    int more;\n}\n');
  // Closing it gives the engine's copy back, so the file on disk counts again.
  editor.close(document); await settle(); assert.equal(told().at(-1), 'didClose');
  for (const late of [false, true]) assert.equal(engineCopy(wire, document.uri.toString(), editor.offsetAt, late).uses, 0);
});

test('the same for a file that is written by deleting and creating it at once, and for one whose folder went', async t => {
  for (const [gone, wait] of [[file => file, false], [file => path.dirname(file), true]]) {
    const { editor, file, write, remove, told, isSame, settle, gathered } = await project(t), document = editor.open(file, OLD);
    await settle(); remove(); editor.seen('Delete', gone(file)); if (wait) await gathered();
    // Of a folder that is back the file may still be missing.
    if (wait) { fs.mkdirSync(path.dirname(file)); editor.seen('Create', path.dirname(file)); await gathered(); assert.deepEqual(told(), ['didOpen']); }
    write(NEW); editor.seen('Create', file); await gathered(); editor.edit(document, undefined, NEW); await settle();
    assert.deepEqual(told(), ['didOpen', 'didOpen', 'didChange']); isSame(document);
  }
});

test('a file that goes and comes back twice in one message, or while its type is another, leaves no copy behind', async t => {
  const { editor, file, write, remove, told, isSame, wire, settle, gathered } = await project(t), document = editor.open(file, OLD), left = () => engineCopy(wire, document.uri.toString(), editor.offsetAt).uses;
  await settle(); for (const text of [NEW, OLD]) { remove(); editor.seen('Delete', file); await settle(); write(text); editor.seen('Create', file); editor.edit(document, undefined, text); await settle(); }
  await gathered(); assert.equal(wire.filter(item => item.method === 'workspace/didChangeWatchedFiles').length, 1); isSame(document);
  assert.deepEqual(told(), ['didOpen', 'didChange', 'didChange', 'didOpen']);
  // As plain text it is no longer the engine's, and as Java again the library opens it.
  remove(); editor.seen('Delete', file); await gathered(); editor.setLanguage(document, 'plaintext'); await settle(); write(OLD); editor.seen('Create', file); await gathered(); assert.equal(left(), 0);
  editor.setLanguage(document, 'java'); await settle(); remove(); editor.seen('Delete', file); await gathered(); editor.setLanguage(document, 'plaintext'); editor.setLanguage(document, 'java'); await settle();
  write(OLD); editor.seen('Create', file); await gathered(); assert.equal(left(), 1);
  editor.close(document); await settle(); assert.equal(left(), 0);
});

test('a document that the library opens or closes while the message about its file is on its way is not opened once more', async t => {
  const { editor, file } = await project(t), opened = [], hook = reopenWhenBack(editor.vscode, [{ scheme: 'file', language: 'java' }], async document => { opened.push(document.uri.toString()); }), uri = editor.vscode.Uri.file(file).toString();
  const tell = async (between = () => {}) => { let written; const sent = hook('workspace/didChangeWatchedFiles', () => new Promise(resolve => { written = resolve; }), { changes: [{ uri, type: 3 }, { uri, type: 1 }] }); between(); written(); await sent; };
  let document; await tell(() => { document = editor.open(file, OLD); }); assert.deepEqual(opened, []);
  await tell(); assert.deepEqual(opened, [uri]);
  await tell(() => editor.close(document)); assert.deepEqual(opened, [uri]);
});

test('files that a refactoring reports itself count as well, and what is typed meanwhile is not lost', async t => {
  const { editor, file, remove, write, given, isSame, settle } = await project(t), document = editor.open(file, OLD);
  await settle(); remove(); const uri = document.uri.toString(); await given.synchronizeFiles([{ uri, type: 3 }]);
  write(OLD); const reported = given.synchronizeFiles([{ uri, type: 1 }]);
  for (let count = 0; count < 12; count++) { editor.edit(document, 'old', 'old' + count); await Promise.resolve(); }
  await reported; editor.edit(document, 'int', 'long'); await settle(); isSame(document);
});

test('nothing is opened twice: a closed document, one opened since, a file that stays away, and files that are not Java', async t => {
  const { editor, file, write, remove, told, wire, settle, gathered } = await project(t), first = editor.open(file, OLD), build = path.join(path.dirname(file), 'pom.xml'), pom = editor.open(build, '<project/>', 'xml');
  await settle(); remove(); editor.seen('Delete', file); editor.seen('Delete', build); await gathered();
  editor.edit(first, 'old', 'older'); await settle(); assert.deepEqual(told(), ['didOpen', 'didChange'], 'the file is away');
  editor.close(first); await settle(); write(NEW); fs.writeFileSync(build, '<project/>'); editor.seen('Create', file); editor.seen('Create', build); await gathered();
  assert.deepEqual(told(), ['didOpen', 'didChange', 'didClose']);
  const second = editor.open(file, NEW); await settle(); editor.seen('Change', file); await gathered(); editor.edit(second, 'size', 'height'); await settle();
  assert.deepEqual(told(), ['didOpen', 'didChange', 'didClose', 'didOpen', 'didChange']); assert.equal(pom.isClosed, false);
  assert.ok(wire.filter(item => item.method === 'textDocument/didOpen').every(item => item.params.textDocument.languageId === 'java'));
  assert.equal(engineCopy(wire, second.uri.toString(), editor.offsetAt).text, second.text);
});

test('a file that is opened before the engine heard of its deletion is given to it again', async t => {
  const { editor, file, write, remove, isSame, told, settle, gathered } = await project(t), first = editor.open(file, OLD);
  await settle(); editor.close(first); await settle(); remove(); editor.seen('Delete', file); write(NEW); editor.seen('Create', file);
  const second = editor.open(file, NEW); await gathered(); editor.edit(second, 'size', 'height'); await settle();
  assert.deepEqual(told(), ['didOpen', 'didClose', 'didOpen', 'didOpen', 'didChange']); isSame(second);
});

test('what the engine says of its projects by itself is told, but not while it starts', async t => {
  const { java, engine, editor, settle } = await engineFor(t), said = [], heard = java.onDidChangeProjects(what => said.push(what));
  const status = type => engine.sendNotification('language/status', { type, message: 'OK' }), event = eventType => engine.sendNotification('language/eventNotification', { eventType, data: 'file:///shop' });
  await status('ProjectStatus'); await event(100); await settle(); assert.deepEqual(said, []);
  await status('ServiceReady'); await settle(); assert.deepEqual(said, [], 'the projects are read then anyway');
  // An import: the old projects go, the new ones come with a classpath each, and the last word is the status of the projects.
  for (const type of [210, 200, 100, 100]) await event(type); await status('ProjectStatus'); await settle();
  assert.deepEqual(said, ['changed', 'changed', 'changed', 'changed', 'done']); said.length = 0;
  // Other words of the engine are not about the projects.
  await event(500); await event(300); await status('Message'); await settle(); assert.deepEqual(said, []);
  heard.dispose(); await status('ProjectStatus'); await settle(); assert.deepEqual(said, []); assert.deepEqual(editor.shown, []);
});

test('the engine is told of a changed .project and .classpath before it has asked for watchers of its own', async t => {
  const { editor } = await engineFor(t), pattern = editor.watchers.map(item => item.pattern).find(item => typeof item === 'string' && item.includes('pom.xml'));
  for (const name of ['.project', '.classpath', '*.java']) assert.ok(pattern.replace(/^.*\{(.*)\}$/u, '$1').split(',').includes(name), name);
});

test('what was said about one word goes with the next editor, after a while and with the engine', async t => {
  const items = [], moved = []; let found = [];
  const run = await engineFor(t, { initialize: () => ({ capabilities: { textDocumentSync: { openClose: true, change: 2 }, definitionProvider: true } }), answer: method => method === 'textDocument/definition' ? found : null,
    prepare: ({ vscode }) => { vscode.workspace.workspaceFolders = [{ uri: vscode.Uri.file(path.resolve('.')), name: 'shop', index: 0 }]; vscode.window.createStatusBarItem = () => { const item = { show() {}, hide() {}, dispose() {} }; items.push(item); return item; };
      vscode.window.onDidChangeActiveTextEditor = heard => { moved.push(heard); return { dispose() {} }; }; } });
  const { editor, engine, java, settle, client } = run, { vscode } = editor, document = editor.open(path.resolve('Spare.java'), 'class Spare {}'), said = () => items.find(item => /Java ·/u.test(item.text)).text.replace(/^\$\([a-z]+\) (?:Rocketbrain )?/u, '');
  engine.sendNotification('language/status', { type: 'ServiceReady', message: 'OK' }); await settle(); assert.equal(said(), 'Java · Ready');
  const ask = async () => { for (const [, provider] of editor.providers.registerDefinitionProvider) await provider.provideDefinition(document, new vscode.Position(0, 7), TOKEN); };
  await ask(); assert.equal(said(), 'Java · No declaration');
  for (const heard of moved) heard(undefined); assert.equal(said(), 'Java · Ready', 'another editor is in front');
  await ask(); await new Promise(resolve => setTimeout(resolve, 5300)); assert.equal(said(), 'Java · Ready', 'after a while');
  found = null; await ask(); await client().handleConnectionClosed(); assert.deepEqual([java.getState().state, said()], ['error', 'Java · Engine error']);
  await java.stop(); assert.equal(said(), 'Java · Not running');
});

test('a question about a word that the editor called off says nothing of the engine or of the word', async t => {
  const items = []; let answers;
  const { editor, engine, settle } = await engineFor(t, { initialize: () => ({ capabilities: { textDocumentSync: { openClose: true, change: 2 }, definitionProvider: true } }), answer: method => method === 'textDocument/definition' ? new Promise(resolve => { answers = resolve; }) : null,
    prepare: ({ vscode }) => { vscode.workspace.workspaceFolders = [{ uri: vscode.Uri.file(path.resolve('.')), name: 'shop', index: 0 }]; vscode.window.createStatusBarItem = () => { const item = { show() {}, hide() {}, dispose() {} }; items.push(item); return item; }; } });
  const { vscode, lines, providers } = editor, document = editor.open(path.resolve('Spare.java'), 'class Spare {}'), said = () => items.find(item => /Java ·/u.test(item.text)).text.replace(/^\$\([a-z]+\) (?:Rocketbrain )?/u, '');
  // Ctrl goes down with the mouse on a name, and up again before there is an answer.
  const ask = async during => { const source = new vscode.CancellationTokenSource(), asked = providers.registerDefinitionProvider.map(([, provider]) => provider.provideDefinition(document, new vscode.Position(0, 7), source.token)); await during(); source.cancel(); answers?.(null); await Promise.all(asked); };
  const before = said(); await ask(settle); assert.equal(said(), before, 'the engine is still starting'); assert.ok(lines.some(line => line.startsWith('definition cancelled;'))); assert.ok(!lines.some(line => /startup-incomplete/u.test(line)));
  engine.sendNotification('language/status', { type: 'ServiceReady', message: 'OK' }); await settle(); assert.equal(said(), 'Java · Ready');
  await ask(async () => { for (const end = Date.now() + 5000; !answers && Date.now() < end;) await settle(); assert.ok(answers); }); assert.equal(said(), 'Java · Ready', 'the engine was asked');
});

test('what is said of an import is over with it, whatever name the last of its work has', async t => {
  const { java, engine, settle } = await engineFor(t, { prepare: ({ vscode }) => { vscode.workspace.workspaceFolders = [{ uri: vscode.Uri.file(path.resolve('.')), name: 'shop', index: 0 }]; } });
  const status = type => engine.sendNotification('language/status', { type, message: 'OK' }), report = (id, task, workDone, complete = false) => engine.sendNotification('language/progressReport', { id, task, totalWork: 1000, workDone, complete });
  const now = async () => { await settle(); const { phase, percent } = java.getState().projectAnalysis; return [phase, percent]; };
  // At the start one job follows the other, until the engine is ready.
  await report('a', 'Importing Maven project(s)', 250); await report('a', 'Resolve plugin dependency', 1000, true); assert.deepEqual(await now(), ['analyzing', 25]);
  await status('ProjectStatus'); assert.deepEqual(await now(), ['analyzing', 25]); await status('ServiceReady'); assert.deepEqual(await now(), ['ready', null]);
  // A module came back: its import goes on under other names, and ends under one of them.
  await report('b', 'Importing Maven project(s)', 82); assert.deepEqual(await now(), ['analyzing', 8]); await report('c', 'Build', 1000, true); assert.deepEqual(await now(), ['analyzing', 8], 'another job');
  await report('b', 'Resolve plugin dependency', 400); assert.deepEqual(await now(), ['analyzing', 40]); await report('b', 'Resolve plugin dependency', 1000, true); assert.deepEqual(await now(), ['ready', null]);
  // The end of a job may be missing. What the engine says at the end of every import is enough.
  await report('d', 'Importing Maven project(s)', 250); await status('ProjectStatus'); assert.deepEqual(await now(), ['ready', null]); await report('d', 'Resolve plugin dependency', 1000, true); assert.deepEqual(await now(), ['ready', null]);
  await report('e', 'Scanning files', 1000, true); assert.deepEqual(await now(), ['ready', null], 'nothing follows it now');
});

test('the rest of a row of the list before is asked for in vain, and nobody hears of it', async t => {
  const row = { label: 'size() : int', data: { pid: '12' } }; let fails;
  const { client, editor } = await engineFor(t, { answer: method => { if (method === 'completionItem/resolve') throw fails; return null; } }), { lines } = editor;
  // The words of the engine come as its message or behind it, with a trace.
  for (fails of [failure(-32603, 'Internal error.', 'java.util.concurrent.CompletionException: java.lang.IllegalStateException: Invalid completion proposal\n\tat engine.Rows.resolve(Rows.java:88)'), failure(-32603, 'Invalid completion proposal')]) {
    lines.length = 0; assert.deepEqual([await client().sendRequest('completionItem/resolve', row), lines], [row, []]);
  }
  fails = failure(-32603, 'Internal error.', STACK); assert.equal((await rejection(client().sendRequest('completionItem/resolve', row))).message, NOT_DONE); assert.match(lines.join('\n'), /Assist\.java:41/u);
});
