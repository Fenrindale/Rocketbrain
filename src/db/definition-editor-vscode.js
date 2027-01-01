'use strict';

// The tab of a definition that can be changed: a local draft, Compare, Roll back and Submit with the Object Migration window. What the statements are and how they are run is
// for the `migration` of the object: { id, plan(base, draft), submit(base, draft, edited, guard, signal), toConsole(text), open(saved) }. Rename puts drafts here as well (docs/desktop-05800-rename-usages.md).

const scheme = 'rocketbrain-object-edit', original = 'rocketbrain-object-base';
const plain = text => text.replaceAll('\r\n', '\n');
const different = (a, b) => plain(a) !== plain(b);
const missing = 'The data source or the editor changed. Open the object again.';
/** The dialect of each open definition by its address, for whatever reads the text of an editor. */
const dialects = new Map(), dialectOf = uri => uri?.scheme === scheme ? dialects.get(uri.toString()) ?? 'sqlite' : undefined;

// Ctrl+S saves a local draft for the lifetime of this workspace window.
// The provider knows only files issued by the definition editor. No file
// operation, including a save by an extension, can submit SQL to a server.
function registerDefinitionEditors(vscode, documents, command, subscriptions, forget) {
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
      mark(record);
    }
  };
  const dirty = record => Boolean(record?.base && different(record.document?.isClosed === false ? record.document.getText() : record.saved, record.source));
  // The name of an object with changes that were not submitted has the colour of a changed file, in its tab and in Database Explorer.
  const decorations = new vscode.EventEmitter(), marked = new WeakSet();
  function mark(record) {
    if (!record?.base || dirty(record) === marked.has(record)) return;
    if (marked.has(record)) marked.delete(record); else marked.add(record);
    decorations.fire(record.uri);
  }
  const decorator = {
    onDidChangeFileDecorations: decorations.event,
    provideFileDecoration(uri) {
      const record = uri.scheme === scheme ? documents.get(uri.toString()) : undefined;
      return valid(record) && dirty(record) ? { color: new vscode.ThemeColor('charts.blue'), tooltip: 'Not submitted' } : undefined;
    }
  };
  let enabled = false;
  function update() {
    const document = window.activeTextEditor?.document;
    const record = document?.uri.scheme === scheme && documents.get(document.uri.toString());
    const next = Boolean(record && record.document === document && !record.busy && valid(record) && dirty(record));
    if (record) mark(record);
    if (enabled !== next) {
      enabled = next;
      void execute('setContext', 'rocketbrain.db.objectChanged', enabled);
    }
  }
  async function act(action, uri = window.activeTextEditor?.document.uri) {
    const record = uri && documents.get(uri.toString()), editor = window.activeTextEditor;
    if (!valid(record) || !editor || editor.document !== record.document || record.busy) throw Error(missing);
    if (action !== 'refresh' && !dirty(record)) return;
    const document = editor.document, version = document.version, draft = document.getText(), { base, external: { migration } } = record;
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
    let saved = base, committed = false, warning;
    try {
      if (action === 'refresh') {
        if (dirty(record) && !await execute('rocketbrain.desktop.question', {
          title: 'Refresh', message: 'Discard the local changes and read this object again?', ok: 'Refresh', cancel: 'Cancel'
        })) return;
        guard();
        const latest = await record.external.read({ isRefresh: true });
        if (latest.base?.name !== base.name || latest.base.kind !== base.kind) throw Error(missing);
        saved = latest.base;
      } else if (action === 'submit') {
        const { preview } = migration.plan(base, draft);
        if (!preview) { void window.showInformationMessage('The database keeps nothing of these changes.'); return; }
        const answer = await execute('rocketbrain.desktop.objectMigration', { preview });
        if (!answer || typeof answer.text !== 'string') return;
        guard();
        if (answer.console) {
          if (migration.toConsole) return void await migration.toConsole(answer.text);
          const target = await execute('rocketbrain.db.files.newConsole', { profileId: migration.id });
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
            return await migration.submit(base, draft, answer.text, guard, stop.signal);
          } catch (error) {
            committed = error.committed === true;
            if (error.rescue) await migration.toConsole(error.rescue);
            throw error;
          } finally { listener.dispose(); }
        });
        if (saved.saved) ({ saved, warning } = saved);
        committed = true;
        if (warning) void window.showWarningMessage(warning);
        if (saved.name !== base.name) return void await renamed(record, uri, document, saved);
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
      void window.showWarningMessage(`The database applied the migration. Refresh the definition before submitting again.${error.committed ? ` ${error.message}` : ''}`);
    } finally {
      record.busy = false;
      mark(record); update();
    }
  }
  /** An object with another name is another tab. The draft is no longer one, so that closing its tab asks nothing. */
  async function renamed(record, uri, document, saved) {
    const key = uri.toString(), { external: { migration } } = record;
    if (document.isDirty) await document.save();
    forget(key);
    const tabs = (window.tabGroups?.all ?? []).flatMap(group => group.tabs).filter(tab => tab.input?.uri?.toString() === key);
    if (tabs.length) await window.tabGroups.close(tabs);
    await migration.open(saved);
  }
  /** A draft that Rename made: `base` is what the server has now and `text` what is to be submitted. Nobody's own changes are written over. */
  function stage(record, base, text) {
    const { uri } = record; if (!valid(record) || record.busy || dirty(record)) throw Error(missing);
    Object.assign(record, { base, source: base.text, rawSource: base.text, saved: text, mtime: Math.max(Date.now(), record.mtime + 1) });
    comparison.fire(uri.with({ scheme: original })); changes.fire([{ uri, type: vscode.FileChangeType.Changed }]);
    mark(record); update();
  }
  const comparison = new vscode.EventEmitter(), decorating = window.registerFileDecorationProvider?.(decorator);
  subscriptions.push(changes, comparison, decorations, ...decorating ? [decorating] : [], workspace.registerFileSystemProvider(scheme, provider, { isCaseSensitive: true }),
    workspace.registerTextDocumentContentProvider(original, {
      onDidChange: comparison.event,
      provideTextDocumentContent(uri) { return find(uri.with({ scheme })).source; }
    }), window.onDidChangeActiveTextEditor(update), workspace.onDidChangeTextDocument(event => {
      if (event.document.uri.scheme === scheme) { mark(documents.get(event.document.uri.toString())); update(); }
    }), command('rocketbrain.db.submitObjectSource', uri => act('submit', uri)),
    command('rocketbrain.db.rollbackObjectSource', uri => act('rollback', uri)),
    command('rocketbrain.db.compareObjectSource', uri => act('compare', uri)));
  return { dirty, update, stage, refresh: uri => act('refresh', uri) };
}

module.exports = { scheme, dialectOf, dialects, registerDefinitionEditors };
