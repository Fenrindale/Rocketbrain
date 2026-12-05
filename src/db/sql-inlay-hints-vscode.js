'use strict';

const { insertValueColumnHints } = require('./sql-inlay-hints');

function registerSqlInlayHints(vscode, { getMode, catalogSnapshot, isProfileSql,
  captureProfileSqlCatalog, onDidChangeDatabase, onDidChangeProfileSessions,
  onDidChangeSqlFileProfile } = {}) {
  const changes = new vscode.EventEmitter();
  const subscriptions = [changes];
  const profileCatalogs = new Map();
  let disposed = false;
  const active = document => !disposed && getMode?.() === 'datagrip' &&
    vscode.workspace.isTrusted && document?.languageId === 'sql' && !document.isClosed &&
    vscode.window.activeTextEditor?.document === document;
  const config = document => vscode.workspace.getConfiguration('rocketbrain.sql.inlayHints', document.uri);
  const enabled = document => config(document).get('enabled', true) && config(document).get('insertValues', true);
  const refresh = () => { if (!disposed) changes.fire(); };
  const invalidate = () => { profileCatalogs.clear(); refresh(); };

  async function catalogFor(document) {
    if (isProfileSql?.(document)) {
      const key = document.uri.toString();
      let frame = profileCatalogs.get(key);
      try { frame?.assertCurrent(); }
      catch { profileCatalogs.delete(key); frame = undefined; }
      if (!frame) {
        frame = await captureProfileSqlCatalog?.(document);
        if (!frame) return;
        frame.assertCurrent();
        profileCatalogs.set(key, frame);
      }
      return frame.catalog;
    }
    // The ordinary query console is an untitled SQL editor bound to the active data source.
    if (document.uri.scheme !== 'untitled') return;
    return catalogSnapshot?.();
  }

  async function provideInlayHints(document, range, token) {
    if (!active(document) || !enabled(document) || token?.isCancellationRequested) return [];
    const version = document.version;
    try {
      const catalog = await catalogFor(document);
      if (!active(document) || !enabled(document) || token?.isCancellationRequested ||
          document.version !== version || !catalog) return [];
      const start = range ? document.offsetAt(range.start) : 0;
      const end = range ? document.offsetAt(range.end) : document.getText().length;
      return insertValueColumnHints(document.getText(), catalog)
        .filter(hint => hint.offset >= start && hint.offset <= end)
        .map(hint => {
          const item = new vscode.InlayHint(document.positionAt(hint.offset), hint.label,
            vscode.InlayHintKind.Parameter);
          item.paddingRight = true;
          return item;
        });
    } catch { return []; }
  }

  subscriptions.push(vscode.languages.registerInlayHintsProvider({ language: 'sql' }, {
    provideInlayHints, onDidChangeInlayHints: changes.event
  }));
  subscriptions.push(vscode.workspace.onDidChangeConfiguration(event => {
    if (event.affectsConfiguration('rocketbrain.sql.inlayHints')) refresh();
  }));
  if (onDidChangeDatabase) subscriptions.push(onDidChangeDatabase(invalidate));
  if (onDidChangeProfileSessions) subscriptions.push(onDidChangeProfileSessions(invalidate));
  if (onDidChangeSqlFileProfile) subscriptions.push(onDidChangeSqlFileProfile(invalidate));
  if (vscode.window.onDidChangeActiveTextEditor) subscriptions.push(vscode.window.onDidChangeActiveTextEditor(refresh));
  if (vscode.workspace.onDidCloseTextDocument) subscriptions.push(vscode.workspace.onDidCloseTextDocument(document => {
    profileCatalogs.delete(document.uri.toString());
  }));
  return { refresh, dispose() {
    disposed = true;
    profileCatalogs.clear();
    for (const subscription of subscriptions) subscription.dispose();
  } };
}

module.exports = { registerSqlInlayHints };
