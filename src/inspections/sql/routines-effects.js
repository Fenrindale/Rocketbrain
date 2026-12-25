'use strict';

// Statements that change something, looked for only in a data source that lets nothing be changed.

const CHANGES = new Set(['insert', 'insert-all', 'update', 'delete', 'merge', 'truncate', 'drop', 'alter-table', 'rename', 'package', 'load-data']);

const SqlSideEffectsInspection = {
  check({ model, report }) {
    if (!model.isReadOnly) return;
    // Of statements in each other only the outer one is told, so the body of a routine that is made here is not looked at: nothing of it runs.
    const look = node => {
      if (node.kind === 'explain') { const { statement } = node; return Boolean(statement) && model.isPostgres && /\banaly[sz]e\b/iu.test(model.text.slice(node.start, statement.start)); }
      const target = node.kind === 'into' ? node.table : node.target; if (!isChange(node) || isOfSession(model, node, target)) return true;
      report(node.kind === 'into' ? model.ancestor(node, 'select') : node, `This ${wordOf(model, node)} changes data or structure, but the data source is read-only.`); return false;
    };
    for (const { tree } of model.statements) if (tree) model.walk(tree, look);
  }
};
const isChange = node => CHANGES.has(node.kind) || node.kind.startsWith('create-') || node.kind === 'into' && Boolean(node.table) && !node.isFile;
/** Temporary tables and the table variables of SQL Server live in the session alone. */
function isOfSession(model, node, target) {
  if (node.temporary || node.kind === 'into' && /\btemp(?:orary)?\s/iu.test(model.text.slice(node.start, node.table.start))) return true; if (model.dialect !== 'sqlserver') return false;
  const table = target?.kind === 'from' ? target.items[0] : target; return /^[@#]/u.test(table?.parts?.at(-1)?.value ?? '');
}
const wordOf = (model, node) => node.kind === 'into' ? 'SELECT INTO' : (node.token ?? model.tokens[model.tokenAt(node.start)]).value.toUpperCase();

module.exports = { SqlSideEffectsInspection };
