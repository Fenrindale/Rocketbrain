'use strict';

// A run of several statements in a console: Cancel ends it at any moment, and what is typed meanwhile goes to the editor.
// The real workbench runs here with a real SQLite console on a file of its own. No server is started.

const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const fs = require('node:fs/promises'), os = require('node:os'), path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { registerDatabaseWorkbench } = require('../src/database-workbench');
const { createManagedConsoleFiles } = require('../src/db/managed-console-files');
const { createLiveConsoles } = require('../src/db/live/live-consoles');
const { workstation } = require('./sql-file-profiles-host');

class Tree { refresh() {} dispose() {} onDidChangeTreeData() { return { dispose() {} }; } }

async function sqliteConsole(t, text) {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'rb-console-runs-')), shell = workstation(folder, new Map()), { vscode } = shell, id = randomUUID();
  const edited = new vscode.EventEmitter(), calls = [], contexts = new Map(), drawn = new Map();
  vscode.workspace.onDidChangeTextDocument = edited.event;
  Object.assign(vscode, { Range: class { constructor(start, end) { Object.assign(this, { start, end }); } }, Selection: class { constructor(start, end) { Object.assign(this, { start, end, active: end, isEmpty: true }); } }, ThemeColor: class {} });
  // The parts of the editor this host lacks do nothing here.
  const nothing = () => new Proxy({}, { get: (_, key) => key === 'then' || typeof key === 'symbol' ? undefined : () => ({ dispose() {} }) });
  const quiet = part => new Proxy(part, { get: (target, key) => key in target ? target[key] : typeof key === 'string' && /^(?:on|register|create)[A-Z]/u.test(key) ? () => nothing() : undefined });
  shell.context.extensionUri = vscode.Uri.file(folder);
  vscode.Uri.joinPath = (root, ...parts) => vscode.Uri.file(path.join(root.fsPath, ...parts));
  Object.assign(vscode, { workspace: quiet(vscode.workspace), window: quiet(vscode.window), languages: quiet(vscode.languages) });
  vscode.window.createStatusBarItem = vscode.window.createTreeView = nothing;
  vscode.window.createTextEditorDecorationType = options => ({ options, dispose() {} });
  const show = vscode.window.showTextDocument;
  vscode.window.showTextDocument = async function (...given) { calls.push('editor'); return show.apply(this, given); };
  // A result takes the tab of the one before it, so those that are done are gathered as they come.
  const execute = vscode.commands.executeCommand, watching = [], done = new Set();
  const finished = () => { for (const item of api?.results() ?? []) if (item.state === 'done') done.add(item.id); return done.size; };
  let api;
  vscode.commands.executeCommand = (command, ...args) => {
    // The desktop draws the marks itself.
    if (command === 'rocketbrain.desktop.consoleMarks') { drawn.set('done', args[0].done); return Promise.resolve(true); }
    if (command === 'setContext') { finished(); contexts.set(args[0], args[1]); for (const each of [...watching]) each(); }
    if (command === 'rocketbrain.results.focus') calls.push(args[0]?.preserveFocus ? 'output' : 'output with the focus');
    return execute(command, ...args);
  };
  const file = path.join(folder, 'one.sqlite'), db = new DatabaseSync(file); db.exec('CREATE TABLE crate(id INTEGER)'); db.close();
  api = await registerDatabaseWorkbench(shell.context, vscode, require('../src/project-tree').ProjectTree, Tree, undefined, undefined, { desktop: true, sampleData: false, datasetWorkflows: false });
  t.after(async () => { await api.dispose(); await fs.rm(folder, { recursive: true, force: true }); });
  const consoles = createLiveConsoles({ execute: async () => {}, database: api, sqliteAdapter: { list: () => [{ id, revision: 1, profile: { name: 'one', file } }] }, sqliteTree: { forget() {} } });
  const own = await createManagedConsoleFiles({ scheme: 'file', fsPath: path.join(folder, 'global-storage') }).createConsole(id);
  await fs.writeFile(own, text);
  const uri = vscode.Uri.file(own); await consoles.openConsole(consoles.find(id), { fileUri: uri.toString() });
  const document = await vscode.workspace.openTextDocument(uri), editor = await vscode.window.showTextDocument(document);
  document.lineAt = line => { const text = document.text.split('\n')[line]; return { text, range: { end: { line, character: text.length } } }; };
  editor.setDecorations = (type, list) => drawn.set(Object.keys(type.options).join(), list);
  editor.selection = { isEmpty: false, start: 0, end: text.length, active: text.length };
  calls.length = 0;
  return { shell, api, contexts, calls, drawn, document, file, watching, finished,
    run: () => shell.run('rocketbrain.runQuery'),
    /** Puts text at an offset as a key does. */
    type(at, added) {
      const place = document.positionAt(at);
      document.text = document.text.slice(0, at) + added + document.text.slice(at); document.version++;
      edited.fire({ document, contentChanges: [{ range: { start: place, end: place }, rangeOffset: at, rangeLength: 0, text: added }] });
    } };
}
const lines = count => Array.from({ length: count }, (_, at) => `select ${at + 1};`).join('\n');

test('Cancel ends a run of many statements, also between two of them', async t => {
  const host = await sqliteConsole(t, lines(12).replaceAll('select', 'insert into crate values').replace(/values (\d+)/gu, 'values ($1)')), { shell, watching, contexts, api } = host;
  let stopped, seen;
  // Told right after a statement: nothing runs on the connection then.
  watching.push(() => {
    if (stopped || host.finished() !== 3 || api.profileSessionList()[0]?.busy === undefined) return;
    seen = { button: contexts.get('rocketbrain.sqlToolbarCanCancel'), run: contexts.get('rocketbrain.sqlToolbarRunnable'), busy: api.profileSessionList()[0].busy };
    stopped = shell.run('rocketbrain.cancelQuery');
  });
  const ids = await host.run(); await stopped;
  assert.deepEqual(shell.errors, []);
  const rows = () => { const db = new DatabaseSync(host.file); try { return db.prepare('SELECT count(*) AS n FROM crate').get().n; } finally { db.close(); } };
  assert.deepEqual([ids.length, host.finished(), rows()], [3, 3, 3], 'no statement ran after Cancel');
  assert.deepEqual(seen, { button: true, run: false, busy: true });
  assert.deepEqual([contexts.get('rocketbrain.sqlToolbarCanCancel'), contexts.get('rocketbrain.sqlToolbarRunnable'), contexts.get('rocketbrain.sqlRunning')], [false, true, false]);
  // The console is ready for the next run.
  assert.equal((await host.run()).length, 12);
  assert.equal(rows(), 15);
});

test('Commit and Begin Transaction between two statements leave the run alone', async t => {
  for (const command of ['rocketbrain.commit', 'rocketbrain.beginTransaction']) {
    const host = await sqliteConsole(t, lines(6)), { shell, watching } = host; let pressed;
    watching.push(() => { if (!pressed && host.finished() === 2) pressed = shell.run(command); });
    assert.equal((await host.run()).length, 6, command); await pressed;
    assert.equal(host.finished(), 6, command);
    assert.deepEqual(shell.errors, ['Rocketbrain: Cancel or finish the query in this console first.'], command);
  }
});

test('a console that works on a run takes no second one', async t => {
  const host = await sqliteConsole(t, lines(4)), { shell } = host, first = host.run();
  await host.run();
  assert.equal((await first).length, 4);
  assert.equal(host.finished(), 4);
  assert.deepEqual(shell.errors, ['Rocketbrain: This console already has a running query.']);
});

test('the results of a run open once and leave the focus to the editor', async t => {
  const host = await sqliteConsole(t, lines(6));
  assert.equal((await host.run()).length, 6);
  assert.deepEqual(host.calls, ['output', 'editor']);
  // The next run may find the tool window closed.
  host.calls.length = 0; await host.run();
  assert.deepEqual(host.calls, ['output', 'editor']);
});

test('text that is typed during a run neither stops it nor moves its marks to other lines', async t => {
  const host = await sqliteConsole(t, lines(5)), { watching, document } = host;
  let typed = false;
  watching.push(() => { if (!typed && host.finished() === 2) { typed = true; host.type(0, '-- a note\n'); } });
  assert.equal((await host.run()).length, 5);
  assert.deepEqual([host.shell.errors, typed, host.finished()], [[], true, 5]);
  await new Promise(resolve => setTimeout(resolve, 600));
  // Typing clears the marks of what ran before it. Those after it stand at their own statements.
  const marked = host.drawn.get('done');
  assert.deepEqual(marked.map(line => document.text.split('\n')[line]), ['select 3;', 'select 4;', 'select 5;']);
});

test('a statement that fails ends the run as before', async t => {
  const host = await sqliteConsole(t, 'select 1;\nselect * from nothing_here;\nselect 3;');
  await host.run();
  assert.deepEqual(host.api.results().map(item => item.state).sort(), ['done', 'error']);
  assert.deepEqual(host.shell.errors, []);
});
