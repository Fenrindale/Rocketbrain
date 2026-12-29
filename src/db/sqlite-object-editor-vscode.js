'use strict';

const { objectMigration, submitSqliteObject, readSqliteObject } = require('./sqlite-object-migration');

const scheme = 'rocketbrain-object-edit', original = 'rocketbrain-object-base';
const plain = text => text.replaceAll('\r\n', '\n');
const different = (a, b) => plain(a) !== plain(b);
const missing = 'The SQLite source or editor changed. Open the object again.';

function sqliteObjectSource(live, id, revision, file, name, options) {
  return {
    read: async () => ({ ...await readSqliteObject(file, name, options), dialect: 'sqlite' }),
    migration: {
      id,
      submit(base, draft, preview, guard, signal) {
        const item = live.find(id);
        if (item?.engine !== 'sqlite' || item.revision !== revision || item.route().file !== file) throw Error(missing);
        return submitSqliteObject(file, (statements, how) => live.run(item, statements, how), base, draft, preview, guard, signal);
      }
    }
  };
}

// Ctrl+S saves a local draft for the lifetime of this workspace window.
// The provider knows only files issued by the definition editor. No file
// operation, including a save by an extension, can submit SQL to SQLite.
function registerSqliteObjectEditors(vscode, documents, command, subscriptions) {
  const { workspace, window } = vscode;
  const changes = new vscode.EventEmitter(), execute = (id, ...args) => vscode.commands.executeCommand(id, ...args);
  const valid = record => workspace.isTrusted && record?.base && !record.invalidated && record.sourceAlive();
  const find = uri => {
    const record = documents.get(uri.toString());
    if (uri.scheme !== scheme || !valid(record)) throw vscode.FileSystemError.FileNotFound(uri);
    return record;
  };
  const denied = uri => { throw vscode.FileSystemError.NoPermissions(uri); };
  const watch = () => ({ dispose() {} });
  const provider = {
    onDidChangeFile: changes.event, watch, createDirectory: denied, delete: denied, rename: denied, readDirectory: denied,
    stat(uri) {
      const { saved, ctime, mtime } = find(uri);
      return { type: vscode.FileType.File, size: Buffer.byteLength(saved), ctime, mtime };
    },
    readFile: uri => Buffer.from(find(uri).saved),
    writeFile(uri, bytes, options) {
      const record = find(uri);
      if (!options?.overwrite || bytes.byteLength > 1024 * 1024) return denied(uri);
      record.saved = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
      record.mtime = Math.max(Date.now(), record.mtime + 1);
      changes.fire([{ uri, type: vscode.FileChangeType.Changed }]);
    }
  };
  const dirty = record => Boolean(record?.base && different(record.document?.isClosed === false ? record.document.getText() : record.saved, record.source));
  let enabled = false;
  function update() {
    const document = window.activeTextEditor?.document;
    const record = document?.uri.scheme === scheme && documents.get(document.uri.toString());
    const next = Boolean(record && record.document === document && !record.busy && valid(record) && dirty(record));
    if (enabled !== next) {
      enabled = next;
      void execute('setContext', 'rocketbrain.db.objectChanged', enabled);
    }
  }
  async function act(action, uri = window.activeTextEditor?.document.uri) {
    const record = uri && documents.get(uri.toString()), editor = window.activeTextEditor;
    if (!valid(record) || !editor || editor.document !== record.document || record.busy) throw Error(missing);
    if (action !== 'refresh' && !dirty(record)) return;
    const document = editor.document, version = document.version, draft = document.getText(), base = record.base;
    function guard() {
      if (!valid(record) || record.base !== base || documents.get(uri.toString()) !== record || document.isClosed ||
          document.version !== version || window.activeTextEditor?.document !== document) throw Error(missing);
    }
    if (action === 'compare') {
      const left = uri.with({ scheme: original });
      return execute('vscode.diff', left, uri, `${record.object.name} [${record.sourceLabel}]`, { preview: false });
    }
    record.busy = true;
    update();
    let saved = base, committed = false;
    try {
      if (action === 'refresh') {
        if (dirty(record) && !await execute('rocketbrain.desktop.question', {
          title: 'Refresh', message: 'Discard the local changes and reload this object from SQLite?', ok: 'Refresh', cancel: 'Cancel'
        })) return;
        guard();
        const latest = await record.external.read({ isRefresh: true });
        if (latest.base?.name !== base.name || latest.base.kind !== base.kind) throw Error(missing);
        saved = latest.base;
      } else if (action === 'submit') {
        const { preview } = objectMigration(base, draft);
        const answer = await execute('rocketbrain.desktop.objectMigration', { preview });
        if (!answer || typeof answer.text !== 'string') return;
        guard();
        if (answer.console) {
          const target = await execute('rocketbrain.db.files.newConsole', { profileId: record.external.migration.id });
          if (!target) return;
          const consoleFile = await workspace.openTextDocument(target);
          const consoleEditor = await window.showTextDocument(consoleFile, { preview: false });
          if (!valid(record) || consoleFile.getText() || !await consoleEditor.edit(edit => edit.insert(consoleFile.positionAt(0), answer.text)))
            throw Error('Could not put the migration in an empty query console.');
          return;
        }
        saved = await window.withProgress({ title: 'Object Migration', location: vscode.ProgressLocation.Notification, cancellable: true }, async (_, token) => {
          const stop = new AbortController(), listener = token.onCancellationRequested(() => stop.abort());
          try {
            if (token.isCancellationRequested) stop.abort();
            return await record.external.migration.submit(base, draft, answer.text, guard, stop.signal);
          } finally { listener.dispose(); }
        });
        committed = true;
      }
      guard();
      if (different(draft, saved.text)) {
        const range = new vscode.Range(document.positionAt(0), document.positionAt(draft.length));
        if (!await editor.edit(edit => edit.replace(range, saved.text))) throw Error(missing);
      }
      record.base = saved;
      record.source = record.rawSource = saved.text;
      comparison.fire(uri.with({ scheme: original }));
      if (different(document.getText(), saved.text)) throw Error(missing);
      if (document.isDirty && !await document.save()) throw Error('The local draft could not be saved.');
      return { object: record.object, source: saved.text, documentUri: uri.toString() };
    } catch (error) {
      if (!committed) throw error;
      void window.showWarningMessage('SQLite applied the migration. Refresh the definition before submitting again.');
    } finally {
      record.busy = false;
      update();
    }
  }
  const comparison = new vscode.EventEmitter();
  subscriptions.push(changes, comparison, workspace.registerFileSystemProvider(scheme, provider, { isCaseSensitive: true }),
    workspace.registerTextDocumentContentProvider(original, {
      onDidChange: comparison.event,
      provideTextDocumentContent(uri) { return find(uri.with({ scheme })).source; }
    }), window.onDidChangeActiveTextEditor(update), workspace.onDidChangeTextDocument(event => {
      if (event.document.uri.scheme === scheme) update();
    }), command('rocketbrain.db.submitObjectSource', uri => act('submit', uri)),
    command('rocketbrain.db.rollbackObjectSource', uri => act('rollback', uri)),
    command('rocketbrain.db.compareObjectSource', uri => act('compare', uri)));
  return { dirty, update, refresh: uri => act('refresh', uri) };
}

module.exports = { scheme, sqliteObjectSource, registerSqliteObjectEditors };
