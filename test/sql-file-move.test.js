'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { test } = require('node:test');
const { setImmediate: tick } = require('node:timers/promises');
const { registerSqlRunConfigurations } = require('../src/db/sql-run-configurations-vscode');
const { registerSqlFileMove, moveSqlFileCommand } = require('../src/db/sql-file-move');

function uri(file) {
  const url = pathToFileURL(file);
  return { scheme: 'file', authority: '', path: decodeURIComponent(url.pathname), fsPath: file, toString: () => url.href };
}

function fixture(t, name = 'report.sql') {
  const rootPath = fs.mkdtempSync(path.join(os.tmpdir(), 'rocketbrain-sql-move-test-'));
  t.after(() => fs.rmSync(rootPath, { recursive: true, force: true }));
  const root = uri(rootPath), directory = uri(path.join(rootPath, 'destination'));
  fs.mkdirSync(directory.fsPath);
  const from = uri(path.join(rootPath, name)), to = uri(path.join(directory.fsPath, name));
  const sql = 'SELECT 47 AS report;\r\n';
  fs.writeFileSync(from.fsPath, sql);
  const oldDocument = { uri: from, isDirty: false, isClosed: false, version: 1 };
  const target = { schema: 'branch_db', connection: 'same-owned-connection' };
  let rows = [{ id: 'known', name: 'Saved report', target, files: [from.toString()] },
    { id: 'other', name: 'Different report', target, files: [uri(path.join(rootPath, 'another.sql')).toString()] }];
  const commands = new Map(), errors = [], shown = [], dialogs = [], renameEvents = new Set();
  let writes = 0, released = 0, mode = 'datagrip';
  const context = { workspaceState: {
    get: () => rows, async update(_key, value) { writes++; rows = structuredClone(value); }
  } };
  const vscode = {
    Uri: { file: uri, joinPath: (folder, name) => uri(path.join(folder.fsPath, name)) },
    WorkspaceEdit: class { renameFile(source, dest, options) { this.change = { source, dest, options }; } },
    workspace: {
      isTrusted: true, textDocuments: [oldDocument],
      getWorkspaceFolder: resource => resource.fsPath.startsWith(rootPath + path.sep) ? { uri: root } : undefined,
      asRelativePath: resource => path.relative(rootPath, resource.fsPath),
      async openTextDocument(resource) { return { uri: resource }; },
      async applyEdit({ change }) {
        assert.deepEqual(change.options, { overwrite: false, ignoreIfExists: false });
        fs.renameSync(change.source.fsPath, change.dest.fsPath);
        fireRename(change.source, change.dest);
        return true;
      },
      onDidRenameFiles(listener) { renameEvents.add(listener); return { dispose: () => renameEvents.delete(listener) }; }
    },
    window: {
      activeTextEditor: { document: oldDocument },
      async showOpenDialog(options) { dialogs.push(options); return [directory]; },
      async showInformationMessage(title, options, button) { dialogs.push({ title, ...options }); return button; },
      async showTextDocument(document) { shown.push(document.uri); },
      async showErrorMessage(error) { errors.push(error); }
    },
    commands: { registerCommand(name, callback) { commands.set(name, callback); return { dispose: () => commands.delete(name) }; } }
  };
  const database = { reserveSqlFileMove: () => ({ dispose() { released++; } }) };
  const configurations = registerSqlRunConfigurations(context, vscode, { database, dbConnections: {}, sqlScripts: {} });
  const moves = registerSqlFileMove(vscode, { database, configurations, getMode: () => mode });
  t.after(() => { moves.dispose(); configurations.dispose(); });
  function fireRename(oldUri, newUri) { for (const listener of renameEvents) listener({ files: [{ oldUri, newUri }] }); }
  return { vnode: vscode, from, to, directory, oldDocument, sql, errors, shown, dialogs, fireRename, database, target,
    counters: () => ({ writes, released }), getRows: () => rows, setMode: value => { mode = value; },
    invoke: (...args) => commands.get(moveSqlFileCommand)(...args) };
}

test('F6 workspace edit physically moves the saved file and retains its exact configuration target and other paths', async t => {
  const host = fixture(t);
  const result = await host.invoke();
  assert.deepEqual(result, { state: 'moved', destination: host.to.toString(), configurations: 1 });
  assert.equal(fs.existsSync(host.from.fsPath), false);
  assert.equal(fs.readFileSync(host.to.fsPath, 'utf8'), host.sql);
  assert.deepEqual(host.getRows()[0].files, [host.to.toString()]);
  assert.deepEqual(host.getRows()[0].target, host.target);
  assert.match(host.getRows()[1].files[0], /another\.sql$/);
  assert.match(host.dialogs[1].detail, /Saved report/);
  assert.deepEqual(host.shown.map(resource => resource.toString()), [host.to.toString()]);
  assert.deepEqual(host.counters(), { writes: 1, released: 1 });

  // The file-rename event from the editor's undo flow also follows the persisted association.
  fs.renameSync(host.to.fsPath, host.from.fsPath);
  host.fireRename(host.to, host.from);
  await tick();
  assert.deepEqual(host.getRows()[0].files, [host.from.toString()]);
});

test('a package that is SQL by its name takes its run configuration along, and one whose type was changed does not', async t => {
  const host = fixture(t, 'report.PKS');
  assert.deepEqual(await host.invoke(), { state: 'moved', destination: host.to.toString(), configurations: 1 });
  assert.deepEqual(host.getRows()[0].files, [host.to.toString()]);
  fs.renameSync(host.to.fsPath, host.from.fsPath); host.fireRename(host.to, host.from); await tick();
  assert.deepEqual(host.getRows()[0].files, [host.from.toString()]);
  const text = fixture(t, 'report.pks'); text.vnode.workspace.getConfiguration = () => ({ get: () => ({ '*.pks': 'plaintext' }) });
  assert.equal((await text.invoke()).configurations, 0);
});

test('moving a regular binary file from Files preserves bytes and leaves SQL configuration state alone', async t => {
  const host = fixture(t);
  const source = uri(path.join(path.dirname(host.from.fsPath), 'fixture.dat'));
  const destination = uri(path.join(host.directory.fsPath, 'fixture.dat'));
  const bytes = Buffer.from([0, 255, 65, 32, 10]);
  fs.writeFileSync(source.fsPath, bytes);
  const result = await host.invoke(source);
  assert.deepEqual(result, { state: 'moved', destination: destination.toString(), configurations: 0 });
  assert.equal(fs.existsSync(source.fsPath), false);
  assert.deepEqual(fs.readFileSync(destination.fsPath), bytes);
  assert.deepEqual(host.getRows()[0].files, [host.from.toString()]);
  assert.deepEqual(host.counters(), { writes: 0, released: 0 });
  assert.deepEqual(host.errors, []);
});

test('a failed resource edit rolls back the saved URI before allowing script runs again', async t => {
  const host = fixture(t);
  host.vnode.workspace.applyEdit = async () => false;
  await host.invoke(host.from);
  assert.deepEqual(host.getRows()[0].files, [host.from.toString()]);
  assert.equal(fs.existsSync(host.from.fsPath), true);
  assert.equal(fs.existsSync(host.to.fsPath), false);
  assert.match(host.errors[0], /could not move the reviewed file/);
  assert.deepEqual(host.counters(), { writes: 2, released: 1 });
});

test('stale source, destination collision, or a dedicated session stop before the file and saved paths change', async t => {
  const host = fixture(t);
  host.oldDocument.isDirty = true;
  await host.invoke();
  assert.match(host.errors.at(-1), /Save this file/);
  host.oldDocument.isDirty = false;
  fs.writeFileSync(host.to.fsPath, 'other file');
  await host.invoke();
  assert.match(host.errors.at(-1), /already exists/);
  fs.unlinkSync(host.to.fsPath);
  host.vnode.window.showInformationMessage = async (_title, _options, button) => {
    host.oldDocument.version++;
    return button;
  };
  await host.invoke();
  assert.match(host.errors.at(-1), /changed/);
  host.vnode.window.showInformationMessage = async (_title, _options, button) => button;
  host.database.reserveSqlFileMove = () => { throw Error('Detach the file’s dedicated database association.'); };
  await host.invoke();
  assert.match(host.errors.at(-1), /dedicated database association/);
  assert.equal(fs.readFileSync(host.from.fsPath, 'utf8'), host.sql);
  assert.deepEqual(host.counters(), { writes: 0, released: 0 });
});

test('an explicit Files resource wins over the open editor and leaving Database mode cancels the review', async t => {
  const host = fixture(t);
  host.vnode.window.activeTextEditor = { document: { uri: uri(path.join(host.directory.fsPath, 'unrelated.sql')) } };
  host.vnode.window.showInformationMessage = async (_title, _options, button) => {
    host.setMode('intellij');
    return button;
  };
  await host.invoke(host.from);
  assert.match(host.errors.at(-1), /trusted Database workspace/);
  host.setMode('datagrip');
  host.vnode.window.showInformationMessage = async (_title, _options, button) => button;
  assert.equal((await host.invoke(host.from)).state, 'moved');
  assert.equal(fs.existsSync(host.to.fsPath), true);
});

test('a destination reached through a linked ancestor cannot redirect the move', async t => {
  const host = fixture(t);
  const sibling = path.join(path.dirname(host.from.fsPath), 'linked');
  fs.symlinkSync(host.directory.fsPath, sibling, process.platform === 'win32' ? 'junction' : 'dir');
  fs.mkdirSync(path.join(host.directory.fsPath, 'nested'));
  host.vnode.window.showOpenDialog = async () => [uri(path.join(sibling, 'nested'))];
  await host.invoke();
  assert.match(host.errors.at(-1), /without an intermediate file-system link/);
  assert.equal(fs.readFileSync(host.from.fsPath, 'utf8'), host.sql);
  assert.deepEqual(host.counters(), { writes: 0, released: 0 });
});
