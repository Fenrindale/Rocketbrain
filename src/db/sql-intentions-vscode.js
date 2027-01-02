'use strict';

const { createDocumentCatalogs } = require('./document-catalog');
const { parseSql } = require('./sql-tree');
const { NAME, CARET, sqlIntentions } = require('./sql-intentions');
const { isEvaluateField } = require('./evaluate-field');

const LANGUAGES = { sql: 'mysql', 'rocketbrain-sqlite': 'sqlite', 'duckdb-sql': 'duckdb', 'rocketbrain-jdbc': 'generic' };
const RUN = { sql: 'rocketbrain.runQuery', 'rocketbrain-sqlite': 'rocketbrain.sqlite.run', 'duckdb-sql': 'rocketbrain.duckdb.run', 'rocketbrain-jdbc': 'rocketbrain.jdbc.run' };
const command = 'rocketbrain.sql.applyIntention', REFACTOR_ROWS = 'rocketbrain.sql.refactorRows';

// Alt+Enter in SQL files and consoles. The catalog of a console is the one of its own session; a SQLite console has the one of the open snapshot.
function registerSqlIntentions(vscode, { database, consoleCatalog, sqliteCatalog, consoleDialect, readOnly = () => false, sources, virtualObjects }) {
  const parsed = new WeakMap(), kind = vscode.CodeActionKind.RefactorRewrite;
  // This is asked at every caret move. The catalog of a console comes from the checks, any other text has the one of the source in front.
  const documents = createDocumentCatalogs({ sources, catalogSnapshot: () => database.catalogSnapshot?.(), onDidChangeDatabase: database.onDidChangeDatabase });
  function contextOf(document) {
    const live = document.languageId === 'sql' ? consoleDialect?.(document.uri) : undefined, session = document.languageId === 'sql' && (live || database.isProfileSql?.(document));
    const catalog = document.languageId === 'rocketbrain-sqlite' ? sqliteCatalog?.() ?? undefined : document.languageId !== 'sql' ? undefined : session ? consoleCatalog?.(document) : documents.front();
    const dialect = live ?? catalog?.dialect ?? LANGUAGES[document.languageId], ansiQuotes = (catalog?.sqlMode ?? []).includes?.('ANSI_QUOTES') === true;
    let entry = parsed.get(document); if (entry?.version !== document.version || entry.dialect !== dialect || entry.ansiQuotes !== ansiQuotes) { entry = { version: document.version, dialect, ansiQuotes, value: parseSql(document.getText(), { dialect, ansiQuotes }) }; parsed.set(document, entry); }
    // A relation is stored for the data source of the text, so only one that is known can have it.
    const id = virtualObjects && vscode.workspace.isTrusted && catalog?.tables ? database.consoleSourceId?.(document) ?? catalog.sourceId : undefined, relations = id === undefined ? undefined : relationsOf(virtualObjects.withKeys(catalog, id));
    return { dialect, catalog, ansiQuotes, ...(relations && { relations, sourceId: id }), parsed: entry.value, runnable: document.languageId === 'sql' && database.canRunSql?.(document) === true };
  }
  const tablesOf = new WeakMap(), relationsOf = catalog => { if (!tablesOf.has(catalog)) tablesOf.set(catalog, [...catalog.tables, ...catalog.views ?? []].map(({ name, schema, columns, foreignKeys }) => ({ name, schema: schema ?? catalog.database, columns, foreignKeys }))); return tablesOf.get(catalog); };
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
  const subscriptions = [vscode.commands.registerCommand(command, async ({ uri, version, title, choices, sql, relation } = {}) => {
    const document = vscode.workspace.textDocuments.find(item => item.uri.toString() === uri); if (!supported(document) || document.version !== version) return false;
    if (sql) return database.runSqlText(document, sql);
    if (relation) { try { return await virtualObjects.storeRelation(contextOf(document).sourceId, relation); } catch (error) { void vscode.window.showErrorMessage(error.message); return false; } }
    // The list opens under the caret, as in the originals.
    const picked = await vscode.commands.executeCommand('rocketbrain.desktop.newListPopup', { title, rows: choices.map((item, index) => ({ id: String(index), label: item.label, icon: 'table' })) });
    const choice = typeof picked === 'string' ? choices[Number(picked)] : undefined;
    return choice && document.version === version ? vscode.workspace.applyEdit(edit(document, choice.edits, '')) : false;
  }), vscode.commands.registerCommand('rocketbrain.sql.refactorAtCaret', async name => {
    // Edit > Refactor of DataGrip has some of these actions as rows. They work on the caret, as Alt+Enter does.
    const editor = vscode.window.activeTextEditor, document = editor?.document, wanted = String(name).toLowerCase();
    const named = title => wanted === 'flip expression' ? title.startsWith('Flip ') : title.toLowerCase() === wanted;
    const item = supported(document) ? sqlIntentions(document.getText(), document.offsetAt(editor.selection.active), contextOf(document)).find(item => named(item.title)) : undefined;
    if (!item || item.relation) { vscode.window.setStatusBarMessage(`${name}: nothing at the caret to change.`, 4000); return false; }
    const own = { uri: document.uri.toString(), version: document.version };
    return item.choices ? vscode.commands.executeCommand(command, { ...own, title: 'Qualify With…', choices: item.choices }) : vscode.workspace.applyEdit(edit(document, item.edits, item.name ?? ''));
  }), vscode.languages.registerCodeActionsProvider(Object.keys(LANGUAGES).map(language => ({ language })), {
    provideCodeActions(document, range, context) {
      if (!supported(document) || !range.isEmpty || context?.only && !context.only.contains(kind)) return [];
      const frame = contextOf(document);
      return sqlIntentions(document.getText(), document.offsetAt(range.start), frame).flatMap(item => {
        // What runs from the field of the Evaluate window would be the statement of the editor behind it.
        if ((item.execute || item.run) && (isEvaluateField(document) || !vscode.workspace.isTrusted) || item.run && !frame.runnable) return [];
        const action = new vscode.CodeAction(item.title, kind), own = { uri: document.uri.toString(), version: document.version };
        if (item.execute) action.command = { command: RUN[document.languageId], title: item.title };
        else if (item.run) action.command = { command, title: item.title, arguments: [{ ...own, sql: item.run }] };
        else if (item.relation) action.command = { command, title: item.title, arguments: [{ ...own, relation: item.relation }] };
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
  subscriptions.push(documents);
  return { dispose() { for (const item of subscriptions) item.dispose(); } };
}

module.exports = { REFACTOR_ROWS, registerSqlIntentions };
