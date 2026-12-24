'use strict';

// What a command says that people gave and an engine could not do, where the editor answers "nothing" for a failure and for nothing alike:
// Reformat Code and Optimize Imports on rows of the Project tree, Ctrl+B and F4. The real src/java/index.js with the real client library
// (helpers/engine-wire.js); the commands of the editor drop the errors of a provider as Code OSS does (helpers/asking-commands.js).

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { failure, startEngine } = require('./helpers/engine-wire');
const { askingCommands } = require('./helpers/asking-commands');
const { NOT_STARTED, askEditor, hearEngines, plainAnswers } = require('../src/java/engine-client');
const { createDeclarationOrUsages, createJumpToSource } = require('../src/declaration-or-usages');
const { createProjectReformat } = require('../src/project-reformat-vscode');

const NOT_DONE = 'The Java engine could not do this. The reason is in the Rocketbrain Java output.', TEXT = 'class Spare {int size;}\n', TIDY = 'class Spare {\n    int size;\n}\n';
const fault = () => failure(-32603, 'Internal error.', 'java.lang.NullPointerException\n\tat engine.Rewrite.run(Rewrite.java:41)');
const FORMAT = 'textDocument/formatting', ACTIONS = 'textDocument/codeAction', RESOLVE = 'codeAction/resolve';

/**
 * Java files in a folder, and an engine that fails where `fails(method, file name)` says so. `style`: the .editorconfig of the folder. isReading: the
 * engine still reads the project; as the real one it tells the editor only behind that, with hasRead, what it can be asked.
 */
async function project(t, { files = ['Spare.java'], fails = () => false, style, status, isReading = false } = {}) {
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'rb-told-'))); t.after(() => fs.rmSync(root, { recursive: true, force: true })); if (style) fs.writeFileSync(path.join(root, '.editorconfig'), style);
  const whole = { start: { line: 0, character: 0 }, end: { line: 1, character: 0 } }, state = { fails, found: {}, starts: true }; let resolving = 0;
  const run = await startEngine({ parts: ['format-vscode'], prepare: ({ vscode }) => { vscode.workspace.getWorkspaceFolder = () => ({ uri: vscode.Uri.file(root), name: 'told', index: 0 }); },
    initialize: () => { if (!state.starts) throw fault(); return { capabilities: { textDocumentSync: { openClose: true, change: 2 }, ...!isReading && { documentFormattingProvider: true, referencesProvider: true, codeActionProvider: { resolveProvider: true } } } }; },
    answer(method, params) {
      // An edit of a code action names its document only in what the engine gave it to keep.
      const name = path.posix.basename(params?.textDocument?.uri ?? params?.data?.of ?? ''); if (state.fails(method, name)) throw fault();
      if (method === FORMAT) return params.textDocument.uri.includes('Tidy') ? [] : [{ range: whole, newText: TIDY }]; if (method === ACTIONS) return [{ title: 'Organize imports', kind: 'source.organizeImports', data: { of: name } }];
      if (method === RESOLVE) { resolving++; return { ...params, edit: { changes: { [`file:///${name}`]: [{ range: whole, newText: 'x' }] } } }; } return state.found[method] ?? null;
    } });
  const { editor } = run, { vscode } = editor, answers = [], commands = askingCommands(editor, { run: { 'rocketbrain.desktop.projectItemDialog': () => answers.shift(), 'rocketbrain.java.status': () => status ?? run.java.getState() } });
  // The library makes an edit of the answer to a resolve with classes of the editor; the document that is edited is all that counts here.
  const documents = files.map(name => { const file = path.join(root, name); fs.writeFileSync(file, TEXT); return commands.add(editor.open(file, TEXT)); }); await run.settle(); t.after(() => run.stop());
  const hasRead = async () => {
    if (isReading) await run.engine.sendRequest('client/registerCapability', { registrations: [FORMAT, ACTIONS].map(method => ({ id: method, method, registerOptions: { documentSelector: null, resolveProvider: true } })) });
    await run.engine.sendNotification('language/status', { type: 'ServiceReady', message: 'ServiceReady' }); await run.settle();
  }; if (!isReading) await hasRead();
  const rows = Object.fromEntries([...documents.map(document => [path.basename(document.uri.fsPath), document.uri]), ['', Object.assign(vscode.Uri.file(root), { authority: '' })]].map(([name, uri]) => [name, { resourceUri: uri, viewMode: 'project', contextValue: `rocketbrain.project.${name ? 'file' : 'directory'}` }]));
  const reformat = createProjectReformat(vscode, { project: { viewMode: 'project', containingFolder: () => ({}) }, projectView: { visible: true, selection: [] }, isDisposed: () => false });
  /** What the status bar says in the end. */
  const say = async work => { editor.status.length = 0; await work(); return editor.status.at(-1); };
  return { ...run, ...commands, state, documents, vscode, hasRead, resolved: () => resolving, code: (name, checks = ['subdirectories']) => { answers.push({ action: 'ok', checks }); return say(() => reformat.reformatCode(rows[name])); }, imports: name => { if (!name) answers.push({ action: 'ok', checks: [] }); return say(() => reformat.optimizeImports(rows[name])); } };
}

test('Reformat Code says that the engine could not format, on a file and on a directory, with and without an .editorconfig', async t => {
  for (const style of [undefined, 'root = true\n[*.java]\nindent_size = 2\nindent_style = space\n']) {
    const page = await project(t, { style, fails: method => method === FORMAT }), about = style ? 'with an .editorconfig' : 'without';
    for (const row of ['Spare.java', '']) assert.equal(await page.code(row), NOT_DONE, about); assert.deepEqual([page.documents[0].text, page.saved, page.editor.shown], [TEXT, [], []]); assert.match(page.editor.lines.join('\n'), /Rewrite\.java:41/u); assert.equal(/Java formatter: /u.test(page.editor.lines.join('\n')), Boolean(style), 'the style of an .editorconfig has a way of its own to the engine');
    // The same engine, well again: the file changes, and nothing of the failure is left over.
    page.state.fails = () => false; assert.equal(await page.code('Spare.java'), 'Reformatted 1 file', about); assert.deepEqual(page.saved, ['Spare.java']); assert.notEqual(page.documents[0].text, TEXT);
  }
  const tidy = await project(t, { files: ['Tidy.java'] }); assert.equal(await tidy.code('Tidy.java'), 'All files are well formatted');
});

test('Optimize Imports says that the engine failed in the list of actions or in the edit of one, on a file row too', async t => {
  for (const failing of [ACTIONS, RESOLVE]) {
    const page = await project(t, { fails: method => method === failing }); for (const row of ['Spare.java', '']) assert.equal(await page.imports(row), NOT_DONE, `${failing} ${row}`); assert.deepEqual(page.saved, []);
    // Formatting goes on without the imports, and the file still counts as one that could not be done.
    assert.equal(await page.code('Spare.java', ['imports']), NOT_DONE); assert.equal(page.documents[0].text, TIDY); assert.deepEqual(page.saved, ['Spare.java'], 'what did change is saved');
  }
  const none = await project(t); none.vscode.commands.executeCommand = (own => async (id, ...args) => id === 'vscode.executeCodeActionProvider' ? [] : own(id, ...args))(none.vscode.commands.executeCommand);
  assert.equal(await none.imports(''), 'Imports are already optimized'); assert.equal(await none.imports('Spare.java'), undefined, 'a file row says nothing when nothing is wrong');
});

test('a run that did some of the files says how many it could not do', async t => {
  const page = await project(t, { files: ['Spare.java', 'Other.java', 'Third.java', 'Tidy.java'], fails: (method, name) => method === FORMAT && name === 'Other.java' });
  assert.equal(await page.code(''), 'Reformatted 2 files, 1 could not be done'); assert.deepEqual([page.saved, page.documents.map(item => item.text === TIDY)], [['Spare.java', 'Third.java'].toSorted(), [true, false, true, false]]);
  page.state.fails = (method, name) => method === FORMAT && name !== 'Spare.java'; assert.equal(await page.code(''), 'Reformatted 1 file, 3 could not be done');
  // An edit that the editor does not take is no file that is well formatted.
  page.state.fails = () => false; page.vscode.workspace.applyEdit = async () => false; assert.equal(await page.code('Spare.java'), 'The code could not be changed.');
});

test('a Java engine that ended or still starts is no reason to call the files well formatted', async t => {
  const page = await project(t, { files: ['Spare.java', 'Other.java'] }), { vscode, client } = page, own = vscode.commands.executeCommand; let state;
  vscode.commands.executeCommand = async (id, ...args) => id === 'rocketbrain.java.status' ? state ?? page.java.getState() : id.startsWith('vscode.execute') ? undefined : own(id, ...args);
  assert.equal(await page.code(''), 'All files are well formatted', 'an engine that is there had nothing to change'); state = { state: 'starting', message: 'Starting.' }; assert.equal(await page.code(''), 'The Java engine is still starting.'); assert.equal(await page.imports(''), 'The Java engine is still starting.');
  state = { state: 'stopped', message: 'Java server is stopped.' }; assert.equal(await page.code(''), 'The Java engine is not running.', 'nor is one that is stopped or was not started yet'); assert.equal(await page.imports(''), 'The Java engine is not running.');
  state = undefined; await client().handleConnectionClosed(); assert.equal(await page.code(''), 'Java server exited. Check Rocketbrain Java output, then restart.');
});

test('an engine that runs and still reads the project was not asked either', async t => {
  // It is said to run as soon as it answers, and a large project takes minutes from there. The editor has nobody to ask until then.
  const page = await project(t, { files: ['Spare.java', 'Tidy.java'], isReading: true }), asked = []; page.state.fails = method => { asked.push(method); return false; };
  assert.equal(page.java.getState().state, 'running'); for (const work of [() => page.code(''), () => page.code('Tidy.java'), () => page.code('', ['imports']), () => page.imports(''), () => page.imports('Tidy.java')]) assert.equal(await work(), 'The Java engine is still starting.');
  assert.deepEqual([page.saved, page.editor.shown, asked.filter(method => [FORMAT, ACTIONS].includes(method))], [[], [], []]);
  await page.hasRead(); assert.equal(await page.code('Tidy.java'), 'All files are well formatted'); assert.equal(await page.code(''), 'Reformatted 1 file'); assert.deepEqual([page.saved, asked.filter(method => method === FORMAT).length], [['Spare.java'], 3]);
  page.state.fails = method => method === ACTIONS; assert.equal(await page.imports(''), NOT_DONE, 'now it is asked for the imports too');
});

test('where no Java engine was asked, the files are not called well formatted, whatever keeps the engine away', async t => {
  // The real part for Java goes through its states here. The second file is no Java file, and there is nothing to do in it.
  const page = await project(t, { files: ['Tidy.java', 'notes.txt'] }), { java, vscode, documents } = page, settings = {}, read = vscode.workspace.getConfiguration; documents[1].languageId = 'plaintext';
  vscode.workspace.getConfiguration = (...asked) => { const own = read(...asked); return { ...own, get: (key, fallback) => Object.hasOwn(settings, key) ? settings[key] : own.get(key, fallback) }; };
  const said = async state => { assert.equal(java.getState().state, state); const all = [await page.code(''), await page.code('Tidy.java'), await page.imports(''), await page.imports('Tidy.java')]; assert.deepEqual(all, Array(4).fill(all[0]), state); return all[0]; };
  assert.equal(await page.code(''), 'All files are well formatted', 'the engine is asked and changes nothing');
  await java.stop(); assert.equal(await said('stopped'), 'The Java engine is not running.');
  settings.enabled = false; await java.start(); assert.equal(await said('disabled'), 'The Java engine is switched off.');
  Object.assign(settings, { enabled: true, serverPath: '', javaHome: '' }); await java.start(); assert.equal(await said('configuration-required'), java.getState().message); assert.match(java.getState().message, /serverPath/u);
  const session = await java.suspendForContainer(); assert.equal(await said('container'), 'The Java engine cannot change the code of this project.'); session.dispose();
  // A file that no engine is there for is as well formatted as before, and with others it does not count as one that could not be done.
  assert.equal(await page.code('notes.txt'), 'All files are well formatted'); assert.deepEqual([page.saved, page.editor.shown], [[], []]);
  // It counts beside files that did change: here another formatter has Java files, as an extension brings one, but not for all of them.
  const mixed = await project(t, { files: ['Spare.java', 'Tidy.java', 'Other.java'] }), one = mixed.vscode.commands.executeCommand; await mixed.java.stop();
  mixed.vscode.commands.executeCommand = async (id, uri, ...args) => id === 'vscode.executeFormatDocumentProvider' ? /Spare/u.test(uri.fsPath) ? [{ newText: TIDY }] : [] : one(id, uri, ...args);
  assert.equal(await mixed.code(''), 'Reformatted 1 file, 2 could not be done');
});

test('a Java file too large to be read is not called well formatted, and a large file that is no code is left out', async t => {
  const page = await project(t, { files: ['Large.java', 'Tidy.java', 'photo.png'] }), { vscode, documents } = page, large = documents.filter(item => !/Tidy/u.test(item.uri.fsPath)).map(item => String(item.uri)), { stat } = vscode.workspace.fs; documents[2].languageId = 'plaintext';
  vscode.workspace.fs.stat = async uri => large.includes(String(uri)) ? { size: 2 * 1024 * 1024 + 1 } : stat(uri);
  assert.equal(await page.code(''), 'Files over 2 MB are left as they are.'); assert.equal(await page.code('Large.java'), 'Files over 2 MB are left as they are.'); assert.equal(await page.code('photo.png'), 'All files are well formatted');
});

test('Ctrl+B and F4 say that the engine failed, and not that a name has no declaration or usages', async t => {
  const page = await project(t), { vscode, said, state } = page, [document] = page.documents, declared = { uri: String(document.uri), range: { start: { line: 0, character: 17 }, end: { line: 0, character: 21 } } }, at = new vscode.Position(0, 18);
  // Definitions are answered by a provider of Rocketbrain before the engine's (java-definition-provider.js), which no test of this file is about.
  const define = () => page.client().sendRequest('textDocument/definition', { textDocument: { uri: String(document.uri) }, position: at }); let defined = 0; const place = new vscode.Range(0, 17, 0, 21); place.contains = () => true;
  page.editor.providers.registerDefinitionProvider = [['java', { provideDefinition: async () => { defined++; return (await define() ?? []).map(({ uri }) => new vscode.Location(vscode.Uri.parse(uri), place)); } }]];
  vscode.window.activeTextEditor = { document, selection: { active: at } }; const press = async command => { said.length = 0; await command(vscode)(); return said; }; state.found['textDocument/definition'] = [declared];
  assert.deepEqual(await press(createDeclarationOrUsages), ['No declarations or usages found.'], 'the engine answered, and there are none'); state.fails = method => method === 'textDocument/references'; assert.deepEqual(await press(createDeclarationOrUsages), [NOT_DONE]);
  const asked = []; state.fails = method => { asked.push(method); return method === 'textDocument/definition'; }; assert.deepEqual(await press(createDeclarationOrUsages), [NOT_DONE]); assert.ok(!asked.includes('textDocument/references'), 'a call must not open its usages because its declaration could not be read');
  assert.deepEqual(await press(createJumpToSource), [NOT_DONE]); state.fails = () => false; assert.deepEqual(await press(createJumpToSource), [], 'at the declaration itself nothing happens'); assert.ok(defined >= 4); assert.deepEqual(page.editor.shown, []);
});

test('Ctrl+B at a name that the engine cannot resolve does not show the usages of the code around it', async t => {
  const page = await project(t, { files: ['Spare.java', 'Other.java'] }), { vscode, said, state } = page, [document, other] = page.documents, place = (from, to) => ({ start: { line: 0, character: from }, end: { line: 0, character: to } }), at = new vscode.Position(0, 8);
  page.editor.providers.registerDefinitionProvider = [['java', { provideDefinition: async () => [] }]]; vscode.window.activeTextEditor = { document, selection: { active: at } };
  vscode.Range.prototype.contains = function ({ line, character }) { return line === this.start.line && this.start.character <= character && character <= this.end.character; };
  for (const item of page.documents) { const { getText } = item; item.getText = range => range ? getText.call(item).slice(range.start.character, range.end.character) : getText.call(item); item.getWordRangeAtPosition = ({ character }) => { const word = [...TEXT.matchAll(/\w+/gu)].find(({ index, 0: text }) => index <= character && character <= index + text.length); return word && new vscode.Range(0, word.index, 0, word.index + word[0].length); }; }
  const press = async (...found) => { state.found['textDocument/references'] = found.map(([{ uri }, from, to]) => ({ uri: String(uri), range: place(from, to) })); said.length = 0; await createDeclarationOrUsages(vscode)(); return said.map(item => Array.isArray(item) ? item.map(({ uri, range }) => `${path.basename(uri.fsPath)} ${range.start.character}`) : item); };
  // The engine looks for the field or the method around the caret then. The word at the caret is Spare, and what it finds is called size.
  assert.deepEqual(await press([document, 17, 21], [other, 17, 21]), ['No declarations or usages found.']);
  // A package has no declaration either, and its usages are its own.
  assert.deepEqual(await press([other, 6, 11]), [['Other.java 6']]); assert.deepEqual(await press([document, 6, 11], [other, 6, 11]), [['Other.java 6']], 'the place of the caret says that the name is known');
  vscode.window.activeTextEditor.selection.active = new vscode.Position(0, 12); assert.deepEqual(await press([other, 17, 21]), ['No declarations or usages found.'], 'there is no name at the caret');
});

test('Ctrl+B at a package of a library, where the engine fails each time, says that there is nothing', async t => {
  const page = await project(t), { vscode, said, state } = page, [document] = page.documents; page.editor.providers.registerDefinitionProvider = [['java', { provideDefinition: async () => [] }]];
  const press = async (text, word, line = 0) => { document.text = text; vscode.window.activeTextEditor = { document, selection: { active: new vscode.Position(line, text.split('\n')[line].indexOf(word) + 1) } }; said.length = 0; await createDeclarationOrUsages(vscode)(); return said.at(-1); };
  state.fails = method => method === 'textDocument/references'; const none = 'No declarations or usages found.', code = 'import java.util.function.Supplier;\nimport static java.lang.Math.*;\nclass Spare {int size;}\n';
  for (const word of ['java', 'util', 'function']) assert.equal(await press(code, word), none, word); assert.equal(await press(code, 'lang', 1), none); assert.equal(await press('package shop.names;\n', 'names'), none); assert.equal(await press('  package e;\n', 'e;'), none);
  // The name of a type or of a field has usages, and that the engine could not look is said.
  assert.equal(await press(code, 'Supplier'), NOT_DONE); assert.equal(await press(code, 'size', 2), NOT_DONE); assert.equal(await press(code, 'Math', 1), NOT_DONE);
  assert.equal(await press('import static shop.Lamps.dim;\n', 'Lamps'), NOT_DONE); assert.equal(await press('import static shop.Lamps.dim;\n', 'shop'), none); assert.equal(await press('import Lamps;\n', 'Lamps'), NOT_DONE);
  // So it is said at a package as well when there is no engine.
  state.fails = () => { throw failure(-32097, 'Pending response rejected'); }; assert.equal(await press(code, 'util'), 'The Java engine ended before it answered.');
});

test('Ctrl+B and F4 say that the Java engine is not there, as nothing was searched then', async t => {
  // Here the definitions come from the provider of index.js: it starts an engine that has ended, and swallows it when that fails.
  const page = await project(t), { vscode, said, state, client, java } = page, [document] = page.documents; assert.equal(page.editor.providers.registerDefinitionProvider.length, 1); state.starts = false; await client().handleConnectionClosed();
  vscode.window.activeTextEditor = { document, selection: { active: new vscode.Position(0, 18) } }; const press = async command => { said.length = 0; await command(vscode)(); return [...said]; };
  // The first press tries to start it, the next one comes too soon for another try.
  for (const command of [createDeclarationOrUsages, createJumpToSource, createDeclarationOrUsages]) { assert.deepEqual(await press(command), [NOT_STARTED]); assert.equal(java.getState().state, 'error'); }
  // What another provider found is shown all the same, and a file of another language has nothing to do with this engine.
  const usage = new vscode.Location(vscode.Uri.parse('file:///other/Use.kt'), { contains: () => false }); page.editor.providers.registerReferenceProvider = [['java', { provideReferences: async () => [usage] }]]; assert.deepEqual(await press(createDeclarationOrUsages), [[usage]]);
  document.languageId = 'kotlin'; assert.deepEqual(await press(createJumpToSource), []); assert.deepEqual(page.editor.shown, []);
});

test('Ctrl+B and F4 say so where the Java engine is switched off, and a session that finds declarations is believed', async t => {
  const page = await project(t), { vscode, said, java } = page, [document] = page.documents, read = vscode.workspace.getConfiguration, own = vscode.commands.executeCommand; let isEnabled = false, state;
  vscode.workspace.getConfiguration = (...asked) => { const found = read(...asked); return { ...found, get: (key, fallback) => key === 'enabled' ? isEnabled : found.get(key, fallback) }; };
  vscode.window.activeTextEditor = { document, selection: { active: new vscode.Position(0, 18) } }; const press = async command => { said.length = 0; await command(vscode)(); return [...said]; };
  await java.restart(); assert.equal(java.getState().state, 'disabled'); for (const command of [createDeclarationOrUsages, createJumpToSource]) assert.deepEqual(await press(command), ['The Java engine is switched off.']);
  // The session of an Eclipse project and that of a container answer for declarations: where they find none there is none.
  isEnabled = true; vscode.commands.executeCommand = async (id, ...args) => id === 'rocketbrain.java.status' ? state : own(id, ...args); page.editor.providers.registerDefinitionProvider = [];
  for (const name of ['eclipse-isolated', 'container']) { state = { state: name, message: 'Ready.' }; assert.deepEqual(await press(createDeclarationOrUsages), ['No declarations or usages found.'], name); assert.deepEqual(await press(createJumpToSource), [], name); assert.equal(await page.code('Spare.java'), 'The Java engine cannot change the code of this project.', name); }
});

test('who asks through the editor hears only of its own document, its own requests and its own time', async () => {
  const lines = [], hook = plainAnswers({ error: text => lines.push(text) }), fail = (method, uri, error = fault()) => hook(method, uri && { textDocument: { uri } }, undefined, async () => { throw error; }).catch(() => {}), one = 'file:///d%3A/work/One.java';
  const heard = work => askEditor({ toString: () => one }, [FORMAT, RESOLVE], work); await fail(FORMAT, one);
  assert.deepEqual(await heard(async () => 'text'), { answer: 'text', failure: undefined }); assert.equal((await heard(() => fail(FORMAT, 'file:///d%3A/work/Two.java'))).failure, undefined); assert.equal((await heard(() => fail(ACTIONS, one))).failure, undefined);
  assert.equal((await heard(() => fail(FORMAT, one))).failure, NOT_DONE); assert.equal((await heard(() => fail(RESOLVE))).failure, NOT_DONE, 'the edit of an action names no document');
  // The engine for Kotlin gets the address of a file in another spelling.
  if (process.platform === 'win32') assert.equal((await heard(() => fail(FORMAT, 'file:///D:/work/One.java'))).failure, NOT_DONE);
  // Nothing failed where the request was given up, and a lost connection has a sentence of its own.
  for (const code of [-32800, -32801, -32802]) assert.equal((await heard(() => fail(FORMAT, one, failure(code, 'Cancelled')))).failure, undefined, String(code)); assert.equal((await heard(() => fail(FORMAT, one, failure(-32097, 'Pending response rejected')))).failure, 'The Java engine ended before it answered.');
  assert.equal((await heard(() => fail(FORMAT, one, failure(-32602, 'params')))).failure, NOT_DONE, 'other words of the protocol are not for people'); assert.equal((await heard(() => fail(FORMAT, one, failure(-32603, 'The file is too large.')))).failure, 'The file is too large.');
  // Whether an engine was asked at all is another question. A request that failed was asked as well.
  const asked = async work => (await hearEngines({ toString: () => one }, [FORMAT, RESOLVE], work)).isAsked, tell = (method, uri) => hook(method, uri && { textDocument: { uri } }, undefined, async () => null);
  assert.deepEqual([await asked(async () => {}), await asked(() => tell(FORMAT, one)), await asked(() => fail(FORMAT, one)), await asked(() => tell(RESOLVE)), await asked(() => tell(ACTIONS, one)), await asked(() => tell(FORMAT, 'file:///d%3A/work/Two.java'))], [false, true, true, true, false, false]);
  await assert.rejects(heard(async () => { throw Error('own'); }), /own/u); assert.equal((await heard(async () => {})).failure, undefined);
});
