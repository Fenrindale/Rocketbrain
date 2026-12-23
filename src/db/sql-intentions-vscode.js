'use strict';

const { parseSql } = require('./sql-tree');
const { NAME, CARET, sqlIntentions } = require('./sql-intentions');

const LANGUAGES = { sql: 'mysql', 'rocketbrain-sqlite': 'sqlite', 'duckdb-sql': 'duckdb', 'rocketbrain-jdbc': 'generic' };
const RUN = { sql: 'rocketbrain.runQuery', 'rocketbrain-sqlite': 'rocketbrain.sqlite.run', 'duckdb-sql': 'rocketbrain.duckdb.run', 'rocketbrain-jdbc': 'rocketbrain.jdbc.run' };
const command = 'rocketbrain.sql.applyIntention', REFACTOR_ROWS = 'rocketbrain.sql.refactorRows';

// Alt+Enter in SQL files and consoles. The catalog of a console is the one of its own session; a SQLite console has the one of the open snapshot.
function registerSqlIntentions(vscode, { database, consoleCatalog, sqliteCatalog, consoleDialect, readOnly = () => false }) {
  const parsed = new WeakMap(), kind = vscode.CodeActionKind.RefactorRewrite;
  // The workbench hands out a copy of the whole catalog each time, and this is asked at every caret move: one is kept for each state of the
  // database, as src/db/sql-editing-vscode.js does. Nothing here changes it.
  let activeCatalog;
  const databaseCatalog = () => (database.onDidChangeDatabase ? activeCatalog ??= database.catalogSnapshot?.() : database.catalogSnapshot?.()) ?? undefined;
  function contextOf(document) {
    const live = document.languageId === 'sql' ? consoleDialect?.(document.uri) : undefined, session = document.languageId === 'sql' && (live || database.isProfileSql?.(document));
    const catalog = document.languageId === 'rocketbrain-sqlite' ? sqliteCatalog?.() ?? undefined : document.languageId !== 'sql' ? undefined : session ? consoleCatalog?.(document) : databaseCatalog();
    const dialect = live ?? catalog?.dialect ?? LANGUAGES[document.languageId], ansiQuotes = (catalog?.sqlMode ?? []).includes?.('ANSI_QUOTES') === true;
    let entry = parsed.get(document); if (entry?.version !== document.version || entry.dialect !== dialect || entry.ansiQuotes !== ansiQuotes) { entry = { version: document.version, dialect, ansiQuotes, value: parseSql(document.getText(), { dialect, ansiQuotes }) }; parsed.set(document, entry); }
    return { dialect, catalog, ansiQuotes, parsed: entry.value, runnable: document.languageId === 'sql' && database.canRunSql?.(document) === true };
  }
  function edit(document, edits, name) {
    const change = new vscode.WorkspaceEdit(), range = item => new vscode.Range(document.positionAt(item.start), document.positionAt(item.end));
    const typed = edits.some(item => item.text.includes(NAME) || item.text.includes(CARET)), snippet = text => text.replace(/[\\$}]/gu, '\\$&');
    change.set(document.uri, edits.map(item => {
      if (!typed) return new vscode.TextEdit(range(item), item.text);
      const result = new vscode.SnippetTextEdit(range(item), new vscode.SnippetString(snippet(item.text).replaceAll(NAME, () => `\${1:${snippet(name)}}`).replaceAll(CARET, '$0'))); result.keepWhitespace = true; return result;
    }));
    return change;
  }
  const supported = document => Object.hasOwn(LANGUAGES, document?.languageId) && !document.isClosed && !readOnly(document);
  const subscriptions = [vscode.commands.registerCommand(command, async ({ uri, version, title, choices, sql } = {}) => {
    const document = vscode.workspace.textDocuments.find(item => item.uri.toString() === uri); if (!supported(document) || document.version !== version) return false;
    if (sql) return database.runSqlText(document, sql);
    // The list opens under the caret, as in the originals.
    const picked = await vscode.commands.executeCommand('rocketbrain.desktop.newListPopup', { title, rows: choices.map((item, index) => ({ id: String(index), label: item.label, icon: 'table' })) });
    const choice = typeof picked === 'string' ? choices[Number(picked)] : undefined;
    return choice && document.version === version ? vscode.workspace.applyEdit(edit(document, choice.edits, '')) : false;
  }), vscode.commands.registerCommand('rocketbrain.sql.refactorAtCaret', async name => {
    // Edit > Refactor of DataGrip has some of these actions as rows. They work on the caret, as Alt+Enter does.
    const editor = vscode.window.activeTextEditor, document = editor?.document, wanted = String(name).toLowerCase();
    const named = title => wanted === 'flip expression' ? title.startsWith('Flip ') : title.toLowerCase() === wanted;
    const item = supported(document) ? sqlIntentions(document.getText(), document.offsetAt(editor.selection.active), contextOf(document)).find(item => named(item.title)) : undefined;
    if (!item) { vscode.window.setStatusBarMessage(`${name}: nothing at the caret to change.`, 4000); return false; }
    const own = { uri: document.uri.toString(), version: document.version };
    return item.choices ? vscode.commands.executeCommand(command, { ...own, title: 'Qualify With…', choices: item.choices }) : vscode.workspace.applyEdit(edit(document, item.edits, item.name ?? ''));
  }), vscode.languages.registerCodeActionsProvider(Object.keys(LANGUAGES).map(language => ({ language })), {
    provideCodeActions(document, range, context) {
      if (!supported(document) || !range.isEmpty || context?.only && !context.only.contains(kind)) return [];
      const frame = contextOf(document);
      return sqlIntentions(document.getText(), document.offsetAt(range.start), frame).flatMap(item => {
        if ((item.execute || item.run) && !vscode.workspace.isTrusted || item.run && !frame.runnable) return [];
        const action = new vscode.CodeAction(item.title, kind), own = { uri: document.uri.toString(), version: document.version };
        if (item.execute) action.command = { command: RUN[document.languageId], title: item.title };
        else if (item.run) action.command = { command, title: item.title, arguments: [{ ...own, sql: item.run }] };
        else if (item.choices) action.command = { command, title: item.title, arguments: [{ ...own, title: 'Qualify With…', choices: item.choices }] };
        else action.edit = edit(document, item.edits, item.name ?? '');
        return [action];
      });
    }
  }, { providedCodeActionKinds: [kind] })];
  // Edit ▸ Refactor of DataGrip 2026.3 has its SQL rows on only where they change something at the caret
  // (docs/desktop-04770-refactor-rows.md). The key names those rows, as |qualify-identifier|quote-identifier|.
  let rowsShown, rowsTimer;
  const rowsAt = () => {
    const editor = vscode.window.activeTextEditor, document = editor?.document;
    if (!supported(document) || editor.selections?.length > 1) return '';
    const titles = sqlIntentions(document.getText(), document.offsetAt(editor.selection.active), contextOf(document)).map(item => item.title.toLowerCase().replace(/\s+/gu, '-'));
    return titles.length ? `|${titles.join('|')}|` : '';
  };
  const showRows = () => {
    clearTimeout(rowsTimer);
    rowsTimer = setTimeout(() => {
      let value = '';
      try { value = rowsAt(); } catch { /* A closed or changing editor has no rows. */ }
      if (value === rowsShown) return;
      rowsShown = value;
      Promise.resolve(vscode.commands.executeCommand('setContext', REFACTOR_ROWS, value)).catch(() => {});
    }, 100);
  };
  if (vscode.window.onDidChangeTextEditorSelection) {
    subscriptions.push(vscode.window.onDidChangeTextEditorSelection(showRows), vscode.window.onDidChangeActiveTextEditor(showRows), { dispose: () => clearTimeout(rowsTimer) });
    showRows();
  }
  if (database.onDidChangeDatabase) subscriptions.push(database.onDidChangeDatabase(() => { activeCatalog = undefined; }));
  return { dispose() { activeCatalog = undefined; for (const item of subscriptions) item.dispose(); } };
}

module.exports = { REFACTOR_ROWS, registerSqlIntentions };
