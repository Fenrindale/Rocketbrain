'use strict';

const { createDocumentCatalogs } = require('./document-catalog');
const { insertValueColumnHints } = require('./sql-inlay-hints');
const { analysisOf } = require('./sql-vscode');

// The SQL mode of a session decides how " and \ are read, and a statement may have set another one.
const MODES = [[], ['ANSI_QUOTES'], ['NO_BACKSLASH_ESCAPES'], ['ANSI_QUOTES', 'NO_BACKSLASH_ESCAPES']];
function sameInEachMode(text, catalog) {
  if (!/["\\]/.test(text)) return true;
  const [first, ...others] = MODES.map(sqlMode => JSON.stringify(insertValueColumnHints(text, { ...catalog, sqlMode })));
  return others.every(other => other === first);
}

function registerSqlInlayHints(vscode, { getMode, catalogSnapshot, isProfileSql,
  captureProfileSqlCatalog, onDidChangeDatabase, onDidChangeProfileSessions,
  onDidChangeSqlFileProfile, sources } = {}) {
  const changes = new vscode.EventEmitter();
  // The consoles are those of the analysis, so only what is in front is asked for here.
  const documents = createDocumentCatalogs({ sources, catalogSnapshot, onDidChangeDatabase });
  const subscriptions = [changes, documents];
  const profileCatalogs = new Map(), analysis = analysisOf(vscode);
  let disposed = false;
  const active = document => !disposed && getMode?.() === 'datagrip' &&
    vscode.workspace.isTrusted && document?.languageId === 'sql' && !document.isClosed &&
    vscode.window.activeTextEditor?.document === document;
  const config = document => vscode.workspace.getConfiguration('rocketbrain.sql.inlayHints', document.uri);
  const enabled = document => config(document).get('enabled', true) && config(document).get('insertValues', true);
  const refresh = () => { if (!disposed) changes.fire(); };
  const invalidate = () => { profileCatalogs.clear(); refresh(); };

  async function catalogFor(document, text) {
    if (isProfileSql?.(document)) {
      // The checks of a console keep its catalog and renew it when the schema changes, so the hints read none of their own after each
      // statement that ran. Only where the mode of the session decides what is shown, the session is asked.
      if (analysis) {
        const catalog = analysis.consoleCatalog(document);
        if (!catalog || sameInEachMode(text, catalog)) return catalog;
      }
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
    return document.uri.scheme === 'untitled' ? documents.front() : undefined;
  }

  async function provideInlayHints(document, range, token) {
    if (!active(document) || !enabled(document) || token?.isCancellationRequested) return [];
    const version = document.version, text = document.getText();
    // Without an INSERT there is nothing to hint, and nothing is read for it.
    if (!/insert/iu.test(text) || !/values/iu.test(text)) return [];
    try {
      const catalog = await catalogFor(document, text);
      if (!active(document) || !enabled(document) || token?.isCancellationRequested ||
          document.version !== version || !catalog) return [];
      const start = range ? document.offsetAt(range.start) : 0;
      const end = range ? document.offsetAt(range.end) : text.length;
      return insertValueColumnHints(text, catalog)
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
  if (analysis) subscriptions.push(analysis.onDidChange(refresh));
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
