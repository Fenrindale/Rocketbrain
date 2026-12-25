'use strict';

const { valuesOf } = require('./select-values');

// Statements that take more than they need: rows that nobody chose, and columns that nobody reads.

const SqlWithoutWhereInspection = {
  options: { myDontWarnForLimit: true, myDontWarnForSelfRefs: true, myDontWarnForJoins: true, myDontWarnForTemporaryTable: true, myDontWarnForTrivialConditions: true },
  check({ model, dialect, option, report }) {
    for (const node of model.all('update', 'delete')) {
      const isUpdate = node.kind === 'update', { where } = node; if (node.parent?.kind === 'cte' || node.current || where && (option('myDontWarnForTrivialConditions') || valuesOf(model).truthOf(where) !== true)) continue;
      // The rows that RETURNING hands on are wanted as they are. An UPDATE with it the original reports all the same, and one that sets several columns at once only in SQLite and H2.
      if (!isUpdate && node.returning || isUpdate && !['sqlite', 'h2'].includes(dialect) && node.sets?.some(({ target }) => target?.kind === 'tuple')) continue; if (isUpdate && dialect === 'sqlserver' && node.target.items?.[0]?.kind === 'table-function') continue; const [target, ...others] = [...model.relationsIn(node.target)]; if (isUpdate && others.length && !model.isMysql) continue;
      if (option('myDontWarnForLimit') && node.limits?.length || option('myDontWarnForSelfRefs') && isUpdate && node.sets?.some(item => readsItself(model, item)) || option('myDontWarnForTemporaryTable') && dialect !== 'sqlserver' && !others.length && target?.table?.isTemporary) continue;
      if (option('myDontWarnForJoins') && (isUpdate ? node.from : hasJoin(model, node.target))) continue;
      report(node.with ?? node.token, `This ${isUpdate ? 'UPDATE' : 'DELETE'} has no WHERE, so it takes every row that it can reach.`);
    }
  }
};
/** Whether a new value is made of the old one: n = n + 1. A column that its table does not have may be anything. */
function readsItself(model, { target, value }) {
  const column = target?.parts?.at(-1); if (!column || !value) return false; const { is, relation } = model.resolve(target); if (is !== 'column') return is === 'unknown'; const key = model.key(column); let isFound = false;
  const isSame = other => other?.key === relation.key || Boolean(relation.table) && other?.table === relation.table;
  model.walk(value, node => { if (!isFound && node.kind === 'name' && model.key(node.parts.at(-1)) === key && (node.parts.length === 1 || isSame(model.resolve(node).relation))) isFound = true; return !isFound; }); return isFound;
}
/** Whether a condition joins the tables. USING and NATURAL do not count in the original. */
function hasJoin(model, from) { let isFound = false; model.walk(from, node => { if (node.kind === 'join' && node.on) isFound = true; return !isFound; }); return isFound; }

const SqlUnusedSubqueryItemInspection = {
  check({ model, dialect, report }) {
    let stars, names;
    for (const node of model.all('derived')) {
      const { parent } = node, select = parent.parent; if (node.columns || node.source || parent.kind !== 'from' || parent.items.length > 1 || select.kind !== 'select' || isUnderWith(node)) continue; const { inner, isUnion } = firstSelect(node.query); if (!inner || inner.distinct || inner.distinctOn) continue;
      // A star takes all there is. As in the original one farther outside counts, too.
      stars ??= new Set([...model.all('star'), ...model.all('call').filter(call => call.star)].map(star => model.ancestor(star, 'select'))); let isAll = false; for (let up = select; up && !isAll; up = model.ancestor(up, 'select')) isAll = stars.has(up); if (isAll) continue;
      names ??= namesByKey(model); const order = select.parent.kind === 'query' ? select.parent.order : undefined, isOutside = name => name.end <= node.start || name.start >= node.end, isNear = name => name.start >= select.start && name.end <= select.end || Boolean(order) && name.start >= order.start && name.end <= order.end;
      const isRowUsed = model.isPostgres && node.alias && names.get(model.key(node.alias))?.some(other => { if (other.parts.length > 1 || !isOutside(other) || !isNear(other)) return false; let up = other.parent; while (up.kind === 'paren') up = up.parent; return up.kind !== 'field' && model.resolve(other).is === 'relation'; });
      for (const item of inner.items) {
        const { alias, expression } = item, name = alias ?? (expression.kind === 'name' ? expression.parts.at(-1) : undefined); if (!name || !alias && model.resolve(expression).is !== 'column') continue;
        // A name alone may mean this column wherever the query says it, and so may another table with the very same column.
        const own = alias ? undefined : model.resolve(expression).relation?.table, isMeant = other => { if (other.parts.length === 1) return true; const table = own && model.resolve(other).relation?.table; return Boolean(table) && table === own; };
        if (names.get(model.key(name))?.some(other => isOutside(other) && isNear(other) && isMeant(other)) || isRowUsed || model.usagesOf(item).some(use => alias || isOutside(use) || isUnion && dialect !== 'sqlserver') || !alias && isReadBeside(model, inner, item)) continue;
        report(item, `Nothing reads the column ${model.textOf(name)} of this subquery.`, { shown: 'unused' });
      }
    }
  }
};
/** Whether a query around has a WITH: there the original says nothing. */
function isUnderWith(node) { for (let up = node.parent; up; up = up.parent) if (up.kind === 'query' && up.with) return true; return false; }
/** The SELECT that gives a subquery the names of its columns. */
function firstSelect(query) { let now = query, isUnion = false; for (;;) switch (now?.kind) { case 'query': if (now.with) return {}; now = now.body; break; case 'group': if (isUnion) return {}; now = now.query; break; case 'union': isUnion = true; now = now.left; break; case 'select': return { inner: now, isUnion }; default: return {}; } }
/** All names by the key of their last part. */
function namesByKey(model) { const found = new Map(); for (const node of model.all('name')) { const key = model.key(node.parts.at(-1)), list = found.get(key); if (list) list.push(node); else found.set(key, [node]); } return found; }
/** Whether another item with an alias is made of the same column: then the original leaves the column alone. */
function isReadBeside(model, select, item) {
  const { column, relation } = model.resolve(item.expression); let isFound = false;
  for (const { alias, expression } of select.items) if (alias && !isFound) model.walk(expression, node => { if (isFound || node.kind === 'subquery') return false; if (node.star) isFound = true; else if (node.kind === 'name') { const other = model.resolve(node); if (other.is === 'column' && other.column.key === column.key && other.relation === relation) isFound = true; } return true; }); return isFound;
}

module.exports = { SqlUnusedSubqueryItemInspection, SqlWithoutWhereInspection };
