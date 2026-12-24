'use strict';

// How often the interpreter is started for the structure and the syntax errors of a Python file (src/python/python-vscode.js).

const assert = require('node:assert/strict');
const processes = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { countedDisk } = require('./helpers/counted-disk');
const { cancelSource } = require('./helpers/web-project');

// Node answers in place of the interpreter: the classes of the text it gets, after as long as the text says.
const INTERPRETER = `let text = ''; process.stdin.on('data', part => { text += part; }).on('end', () => setTimeout(() => {
  const at = [[0, 0], [0, 1]], symbols = [...text.matchAll(/^class (\\w+)/gmu)].map(found => ({ kind: 'class', name: found[1], range: at, selection: at, children: [] }));
  console.log(JSON.stringify(/broken/u.test(text) ? { symbols: [], error: { message: 'invalid syntax', position: [0, 0] } } : { symbols })); }, Number(/wait (\\d+)/u.exec(text)?.[1] ?? 0)));`;
const started = [], { execFile } = processes;
processes.execFile = (file, args, options, done) => { const child = execFile(process.execPath, ['-e', INTERPRETER], options, done); const start = { file, child, at: Date.now() }; child.once('exit', () => { start.time = Date.now() - start.at; }); started.push(start); return child; };
const { registerPython } = require('../src/python/python-vscode');
processes.execFile = execFile;

function setup(t, text) {
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'rb-python-kept-'))); t.after(() => fs.rmSync(root, { recursive: true, force: true })); for (const name of ['python.exe', 'other.exe']) fs.writeFileSync(path.join(root, name), 'x'); fs.writeFileSync(path.join(root, 'shop.py'), text);
  const view = countedDisk(root), settings = { path: path.join(root, 'python.exe') }, problems = [], plain = { dispose() {} }; let provider; started.length = 0;
  const document = { uri: view.uri(view.at('shop.py')), languageId: 'python', version: 1, isClosed: false, getText: () => text, validatePosition: at => at, type(next) { text = next; document.version++; } };
  class Position { constructor(line, character) { Object.assign(this, { line, character }); } }
  const vscode = { Position, Range: class {}, Diagnostic: class { constructor(range, message) { this.message = message; } }, DiagnosticSeverity: {}, SymbolKind: {}, DocumentSymbol: class { constructor(name) { this.name = name; } }, Uri: { file: view.uri }, window: { createOutputChannel: () => plain }, commands: { registerCommand: () => plain }, tasks: {}, debug: { registerDebugConfigurationProvider: () => plain, registerDebugAdapterDescriptorFactory: () => plain },
    languages: { createDiagnosticCollection: () => ({ set: (uri, rows) => problems.push(rows[0].message), delete: () => problems.push('none'), clear() {}, dispose() {} }), registerDocumentSymbolProvider: (selector, made) => { provider = made; return plain; } },
    workspace: { ...view.workspace, isTrusted: true, textDocuments: [document], getWorkspaceFolder: () => view.workspace.workspaceFolders[0], getConfiguration: () => ({ get: name => settings[name] }), onDidOpenTextDocument: view.on('opened'), onDidSaveTextDocument: view.on('saved'), onDidChangeTextDocument: view.on('changed'), onDidCloseTextDocument: view.on('closed') } };
  const python = registerPython(vscode); t.after(() => python.dispose()); const names = async (token = cancelSource().token) => (await provider.provideDocumentSymbols(document, token)).map(item => item.name).join();
  const told = async count => { for (let turn = 0; problems.length < count && turn < 400; turn++) await new Promise(resolve => { setTimeout(resolve, 25); }); return problems; };
  return { ...view, document, names, python, settings, told };
}
// Every start ends after 12 seconds. One that was stopped ends long before.
const wasStopped = async start => { const { child } = start; if (child.exitCode === null && child.signalCode === null) await new Promise(resolve => { child.once('exit', resolve); }); return child.signalCode === 'SIGTERM' && start.time < 9000; };

test('everybody who asks for the same text is answered by one start of the interpreter', async t => {
  const { document, fire, names, told } = setup(t, 'class Shop: pass\n'); assert.deepEqual(await Promise.all([names(), names()]), ['Shop', 'Shop']); fire('opened', document); fire('saved', document); assert.deepEqual(await told(2), ['none', 'none']); assert.equal(await names(), 'Shop'); assert.equal(started.length, 1);
  document.type('class Store: pass\n'); assert.equal(await names(), 'Store'); fire('saved', document); await told(3); assert.equal(started.length, 2); document.type('broken'); assert.equal(await names(), ''); fire('saved', document); assert.equal((await told(4))[3], 'invalid syntax'); assert.equal(started.length, 3);
});

test('a later text stops the interpreter that reads an earlier one, and so does the last one who gives up', async t => {
  const { document, names, python } = setup(t, '# wait 60000\n'), first = names(); document.type('class Shop: pass\n'); assert.equal(await names(), 'Shop'); assert.equal(await first, ''); assert.equal(await wasStopped(started[0]), true); assert.equal(started.length, 2);
  document.type('# wait 1000\nclass Slow: pass\n'); const one = cancelSource(), other = names(one.token), stays = names(); one.cancel(); assert.equal(await stays, 'Slow'); assert.equal(await other, ''); assert.equal(started.length, 3, 'the other one still wanted it');
  document.type('# wait 60000\nclass Late: pass\n'); const last = cancelSource(), given = names(last.token); last.cancel(); assert.equal(await given, ''); assert.equal(await wasStopped(started[3]), true); assert.equal(await names({ isCancellationRequested: true }), ''); assert.equal(started.length, 4);
  document.type('# wait 60001\n'); const end = names(); python.dispose(); assert.equal(await end, ''); assert.equal(await wasStopped(started[4]), true);
});

test('a file that another program corrects loses its mark, and typed text waits for the save', async t => {
  const { document, fire, told } = setup(t, 'broken'); const change = (text, isDirty) => { document.type(text); document.isDirty = isDirty; fire('changed', { document, contentChanges: [{}] }); }, rest = () => new Promise(resolve => { setTimeout(resolve, 300); });
  fire('opened', document); assert.deepEqual(await told(1), ['invalid syntax']); change('class Shop: pass\n', false); assert.deepEqual(await told(2), ['invalid syntax', 'none']); assert.equal(started.length, 2);
  // The editor tells of the first key while the file still counts as saved, and right after it that it does not.
  change('b', false); document.isDirty = true; fire('changed', { document, contentChanges: [] }); for (const text of ['br', 'broken']) change(text, true); await rest(); assert.equal(started.length, 2);
  // Taken back, the state of the file comes in an event of its own without a change of the text.
  change('class Store: pass\n', true); document.isDirty = false; fire('changed', { document, contentChanges: [] }); assert.deepEqual(await told(3), ['invalid syntax', 'none', 'none']); assert.equal(started.length, 3);
});

test('another interpreter, also under the same name, reads the text again', async t => {
  const { at, names, settings } = setup(t, 'class Shop: pass\n'); await names(); settings.path = at('other.exe'); await names(); assert.deepEqual(started.map(item => path.basename(item.file)), ['python.exe', 'other.exe']); fs.writeFileSync(at('other.exe'), 'newer'); assert.equal(await names(), 'Shop'); assert.equal(started.length, 3); await names(); assert.equal(started.length, 3);
});

test('who asked before another interpreter was chosen still gets the structure', async t => {
  const { at, document, fire, names, settings } = setup(t, '# wait 1000\nclass Shop: pass\n'), first = names(); settings.path = at('other.exe'); fire('saved', document); assert.equal(started.length, 2); assert.equal(await first, 'Shop'); assert.equal(await names(), 'Shop'); assert.equal(started.length, 2);
});
