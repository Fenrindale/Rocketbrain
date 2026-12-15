'use strict';

const { parseSql } = require('./sql-tree');
const { NAME, CARET, sqlIntentions } = require('./sql-intentions');

const LANGUAGES = { sql: 'mysql', 'rocketbrain-sqlite': 'sqlite', 'duckdb-sql': 'duckdb', 'rocketbrain-jdbc': 'generic' };
const RUN = { sql: 'rocketbrain.runQuery', 'rocketbrain-sqlite': 'rocketbrain.sqlite.run', 'duckdb-sql': 'rocketbrain.duckdb.run', 'rocketbrain-jdbc': 'rocketbrain.jdbc.run' };
const PROVIDERS = { sqlserver: 'mssql', oracle: 'oracle', clickhouse: 'clickhouse', jdbc: 'generic' };
const command = 'rocketbrain.sql.applyIntention';

// Alt+Enter in SQL files and consoles. The catalog of a console is the one of its own session; a SQLite console has the one of the open snapshot.
function registerSqlIntentions(vscode, { database, consoleCatalog, sqliteCatalog, providerConsole, readOnly = () => false }) {
  const parsed = new WeakMap(), kind = vscode.CodeActionKind.RefactorRewrite;
  function contextOf(document) {
    const provider = document.languageId === 'sql' ? providerConsole?.(document.uri) : undefined, session = document.languageId === 'sql' && !provider && database.isProfileSql?.(document);
    const catalog = document.languageId === 'rocketbrain-sqlite' ? sqliteCatalog?.() ?? undefined : document.languageId !== 'sql' || provider ? undefined : session ? consoleCatalog?.(document) : database.catalogSnapshot?.() ?? undefined;
    const dialect = provider ? PROVIDERS[provider] ?? 'generic' : catalog?.dialect ?? LANGUAGES[document.languageId], ansiQuotes = (catalog?.sqlMode ?? []).includes?.('ANSI_QUOTES') === true;
    let entry = parsed.get(document); if (entry?.version !== document.version || entry.dialect !== dialect || entry.ansiQuotes !== ansiQuotes) { entry = { version: document.version, dialect, ansiQuotes, value: parseSql(document.getText(), { dialect, ansiQuotes }) }; parsed.set(document, entry); }
    return { dialect, catalog, ansiQuotes, parsed: entry.value, runnable: !provider && document.languageId === 'sql' && database.canRunSql?.(document) === true };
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
  return { dispose() { for (const item of subscriptions) item.dispose(); } };
}

module.exports = { registerSqlIntentions };
