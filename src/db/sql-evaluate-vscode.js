'use strict';

const { evaluationAt, evaluationTree, quickEvaluation } = require('./sql-evaluate');
const { catalogObjectAt } = require('./sql-catalog-object');

const OPEN = 'rocketbrain.sql.evaluateExpression', RUN = 'rocketbrain.sql.evaluateRun', COUNT = 'rocketbrain.sql.evaluateCount', QUICK = 'rocketbrain.sql.quickEvaluateExpression';

// Evaluate Expression… of a console, from Alt+F8 and the menu of the SQL editor, as DataGrip 2026.3 has it
// (docs/desktop-04780-evaluate-expression.md). The Evaluate window starts with the expression at the caret; its Evaluate runs what the
// field holds in the session of the console and shows the answer under Result. Quick Evaluate Expression (Ctrl+Alt+F8) runs that
// expression at once and shows the answer in a popup at the caret (docs/desktop-04800-quick-evaluate.md).
function registerSqlEvaluate(vscode, { database, sqlAnalysis, dialectOf = () => undefined }) {
  let disposed = false, marked;
  const tree = (items, prefix = '') => items.map((item, at) => {
    const key = `${prefix}${prefix ? '/' : ''}${item.name}#${at}`;
    return { key, icon: item.icon ?? 'none', name: item.name, ...item.note && { note: item.note }, ...item.more && { more: true }, ...item.value !== undefined && { value: item.value, valueType: item.type },
      ...item.open && { open: true }, ...item.children && { children: tree(item.children, key) } };
  });
  function atCaret() {
    const document = vscode.window.activeTextEditor?.document, selection = vscode.window.activeTextEditor?.selection;
    if (document?.languageId !== 'sql' || !selection) throw Error('Open a console of a data source to evaluate an expression.');
    const text = document.getText(), start = document.offsetAt(selection.start), end = document.offsetAt(selection.end);
    let catalog;
    try { catalog = sqlAnalysis.consoleCatalog?.(document); } catch { catalog = undefined; }
    const objectAt = offset => { try { return catalogObjectAt(text, offset, catalog) ?? undefined; } catch { return undefined; } };
    return { document, found: evaluationAt(text, start, end, { dialect: dialectOf(document), objectAt, current: catalog?.database }) };
  }
  function open() {
    const { document, found } = atCaret();
    // The window asks for the answer by the uri of its console: the console it was opened from, even after another editor is chosen.
    return vscode.commands.executeCommand('rocketbrain.desktop.sqlEvaluate', { expression: found?.expression ?? '', evaluate: RUN, count: COUNT, uri: String(document.uri) });
  }
  // The evaluated text stays marked while the popup is open. Where Evaluate Expression… starts with an empty field, nothing happens.
  async function quick() {
    const { document, found } = atCaret(), editor = vscode.window.activeTextEditor, { version } = document, uri = String(document.uri);
    if (!found) return undefined;
    let answer;
    try { const read = await database.evaluateInConsole(document, found.expression); if (!read) return undefined; answer = quickEvaluation(read); }
    catch (error) { answer = { error: error?.message ?? String(error) }; }
    if (disposed || document.version !== version || vscode.window.activeTextEditor !== editor) return undefined;
    marked ??= vscode.window.createTextEditorDecorationType({ backgroundColor: new vscode.ThemeColor('editor.selectionHighlightBackground') });
    editor.setDecorations(marked, [new vscode.Range(document.positionAt(found.start), document.positionAt(found.end))]);
    try { return await vscode.commands.executeCommand('rocketbrain.desktop.sqlQuickEvaluate', { uri, expression: found.expression, answer, count: COUNT }); }
    finally { editor.setDecorations(marked, []); }
  }
  const consoleOf = uri => {
    const document = vscode.workspace.textDocuments.find(item => String(item.uri) === uri);
    if (!document || document.isClosed) throw Error('The console of this window was closed.');
    return document;
  };
  async function run(uri, expression) {
    const document = consoleOf(uri), sql = String(expression ?? '').trim().replace(/;\s*$/u, '');
    if (!sql) return [];
    const answer = await database.evaluateInConsole(document, sql);
    return answer ? tree(evaluationTree(answer)) : [];
  }
  const subscriptions = [
    vscode.commands.registerCommand(OPEN, async () => {
      try { return await open(); } catch (error) { if (!disposed) return vscode.window.showErrorMessage(error.message); }
    }),
    vscode.commands.registerCommand(QUICK, async () => {
      try { return await quick(); } catch (error) { if (!disposed) return vscode.window.showErrorMessage(error.message); }
    }),
    // The number of all rows, for the link of an answer that was not read to its end.
    vscode.commands.registerCommand(COUNT, async (uri, expression) => {
      try { return { count: await database.countInConsole(consoleOf(uri), String(expression ?? '').trim().replace(/;\s*$/u, '')) }; } catch (error) { return { error: error?.message ?? String(error) }; }
    }),
    // The window shows the error of an answer under Result.
    vscode.commands.registerCommand(RUN, async (uri, expression) => {
      try { return { items: await run(uri, expression) }; } catch (error) { return { error: error?.message ?? String(error) }; }
    })
  ];
  return { dispose() { disposed = true; marked?.dispose(); for (const subscription of subscriptions) subscription.dispose(); } };
}

module.exports = { registerSqlEvaluate };
