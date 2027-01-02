'use strict';

const { createDocumentCatalogs } = require('./document-catalog');
const { insertValueColumnHints } = require('./sql-inlay-hints');
const { sqlHints } = require('./sql-hints');
const { SqlModel } = require('../inspections/sql/model');
const { catalogFor: withSchema } = require('../inspections/sql-live');
const { analysisOf } = require('./sql-vscode');

// Each kind of hint with its setting. In MySQL and MariaDB the values of an INSERT have rules of their own (sql-inlay-hints.js), for a wrong column there would be a wrong promise.
const SETTINGS = { values: 'insertValues', select: 'insertSelect', arguments: 'arguments', INNER: 'joinInner', LEFT: 'joinLeft', RIGHT: 'joinRight', FULL: 'joinFull' };
// A longer text would hold up the other extensions while it is read.
const MAX_TEXT = 500000;
const hasAnsiQuotes = catalog => Boolean(catalog.sqlMode?.some?.(mode => /^ANSI(?:_QUOTES)?$/iu.test(mode)));
const isMysql = catalog => ['mysql', 'mariadb'].includes(catalog.dialect);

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
  const enabled = document => config(document).get('enabled', true) !== false;
  /** The kinds that are wanted and whose words stand in the text. */
  const wantedIn = (document, text) => { const settings = config(document), has = { values: /\binsert\b[^]*\bvalues?\b/iu, select: /\binsert\b[^]*\bselect\b/iu, arguments: /\(/u }; return Object.entries(SETTINGS).filter(([kind, key]) => settings.get(key, true) && (has[kind] ?? /\bjoin\b/iu).test(text)).map(([kind]) => kind); };
  // Each part of the text that comes into view asks for itself, and all of them have the same trees. A table may have its schema before its name.
  let read; const modelOf = (document, text, catalog) => { if (read?.text !== text || read.catalog !== catalog || read.document !== document) read = { document, text, catalog, model: new SqlModel(text, { dialect: catalog.dialect, catalog: withSchema(catalog, catalog.dialect), ansiQuotes: hasAnsiQuotes(catalog) }) }; return read.model; };
  function hintsOf(document, text, catalog, kinds, from, to) {
    const isStrict = isMysql(catalog), hints = isStrict && kinds.includes('values') ? insertValueColumnHints(text, catalog).filter(hint => hint.offset >= from && hint.offset <= to) : [], others = isStrict ? kinds.filter(kind => kind !== 'values') : kinds;
    return others.length && text.length <= MAX_TEXT ? [...hints, ...sqlHints(modelOf(document, text, catalog), { kinds: others, from, to })].sort((a, b) => a.offset - b.offset) : hints;
  }
  const refresh = () => { if (!disposed) changes.fire(); };
  const invalidate = () => { profileCatalogs.clear(); read = undefined; refresh(); };

  async function catalogFor(document, text) {
    if (isProfileSql?.(document)) {
      // The checks of a console keep its catalog and renew it when the schema changes, so the hints read none of their own after each
      // statement that ran. Only where the mode of the session decides what is shown, the session is asked.
      if (analysis) {
        const catalog = analysis.consoleCatalog(document);
        if (!catalog || !isMysql(catalog) || sameInEachMode(text, catalog)) return catalog;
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
    // Where nothing can have a hint, nothing is read for it.
    const kinds = wantedIn(document, text); if (!kinds.length) return [];
    try {
      const catalog = await catalogFor(document, text);
      if (!active(document) || !enabled(document) || token?.isCancellationRequested ||
          document.version !== version || !catalog) return [];
      const start = range ? document.offsetAt(range.start) : 0;
      const end = range ? document.offsetAt(range.end) : text.length;
      return hintsOf(document, text, catalog, kinds, start, end)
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
