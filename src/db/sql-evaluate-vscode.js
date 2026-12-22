'use strict';

const { evaluateExpressionAt, evaluationTree } = require('./sql-evaluate');
const { catalogObjectAt } = require('./sql-catalog-object');

const OPEN = 'rocketbrain.sql.evaluateExpression', RUN = 'rocketbrain.sql.evaluateRun';

// Evaluate Expression… of a console, from Alt+F8 and the menu of the SQL editor, as DataGrip 2026.3 has it
// (docs/desktop-04780-evaluate-expression.md). The Evaluate window starts with the expression at the caret; its Evaluate runs what the
// field holds in the session of the console and shows the answer under Result.
function registerSqlEvaluate(vscode, { database, sqlAnalysis, dialectOf = () => undefined }) {
  let disposed = false;
  const tree = (items, prefix = '') => items.map((item, at) => {
    const key = `${prefix}${prefix ? '/' : ''}${item.name}#${at}`;
    return { key, icon: item.icon ?? 'none', name: item.name, ...item.note && { note: item.note }, ...item.value !== undefined && { value: item.value, valueType: item.type },
      ...item.open && { open: true }, ...item.children && { children: tree(item.children, key) } };
  });
  function open() {
    const document = vscode.window.activeTextEditor?.document, selection = vscode.window.activeTextEditor?.selection;
    if (document?.languageId !== 'sql' || !selection) throw Error('Open a console of a data source to evaluate an expression.');
    const text = document.getText(), start = document.offsetAt(selection.start), end = document.offsetAt(selection.end);
    let catalog;
    try { catalog = sqlAnalysis.consoleCatalog?.(document); } catch { catalog = undefined; }
    const objectAt = offset => { try { return catalogObjectAt(text, offset, catalog) ?? undefined; } catch { return undefined; } };
    const expression = evaluateExpressionAt(text, start, end, { dialect: dialectOf(document), objectAt, current: catalog?.database });
    // The window asks for the answer by the uri of its console: the console it was opened from, even after another editor is chosen.
    return vscode.commands.executeCommand('rocketbrain.desktop.sqlEvaluate', { expression, evaluate: RUN, uri: String(document.uri) });
  }
  async function run(uri, expression) {
    const document = vscode.workspace.textDocuments.find(item => String(item.uri) === uri);
    if (!document || document.isClosed) throw Error('The console of this window was closed.');
    const sql = String(expression ?? '').trim().replace(/;\s*$/u, '');
    if (!sql) return [];
    const answer = await database.evaluateInConsole(document, sql);
    return answer ? tree(evaluationTree(answer)) : [];
  }
  const subscriptions = [
    vscode.commands.registerCommand(OPEN, async () => {
      try { return await open(); } catch (error) { if (!disposed) return vscode.window.showErrorMessage(error.message); }
    }),
    // The window shows the error of an answer under Result.
    vscode.commands.registerCommand(RUN, async (uri, expression) => {
      try { return { items: await run(uri, expression) }; } catch (error) { return { error: error?.message ?? String(error) }; }
    })
  ];
  return { dispose() { disposed = true; for (const subscription of subscriptions) subscription.dispose(); } };
}

module.exports = { registerSqlEvaluate };
