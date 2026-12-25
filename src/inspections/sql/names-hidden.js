'use strict';

const { insert } = require('./report');

// Names that hide others: an alias with the name of a column, and a column with the name of a parameter.

/** The keyword AS as the query around it is written. */
const wordAs = select => select.token.value === select.token.value.toUpperCase() ? 'AS' : 'as';
/** Whether an item of a select list is nothing but a name, so that the word behind it may be the next column. */
function isName(node, dialect) {
  switch (node.kind) {
    // MySQL reads "x" as a text, but it is written like a name.
    case 'string': return node.token.quote === '"';
    case 'name': return node.parts.length > 1 || node.parts[0].quoted || !((dialect === 'oracle' || dialect === 'h2') && node.parts[0].upper === 'ROWNUM' || node.parts[0].value.startsWith('$'));
    case 'variable': return !node.token.value.startsWith('@@') || dialect === 'mysql' || dialect === 'mariadb'; case 'star': return node.parts.length > 0; case 'parameter': return /^\$\d/u.test(node.token.value); case 'field': return true; default: return false;
  }
}
const SqlShadowingAliasInspection = {
  check({ model, dialect, report }) {
    for (const select of model.all('select')) {
      // A query inside another one the original leaves alone; those of a WITH and the branches of a UNION it looks at.
      if (!select.from || model.ancestor(select, 'select', 'order-by')) continue; let columns;
      for (const { expression, as, alias, target } of select.items) {
        // SQL Server also writes SELECT alias = value.
        if (!alias || as || target || alias.start < expression.start || !isName(expression, dialect)) continue; columns ??= new Set(model.relationsIn(select.from).flatMap(relation => relation.columns.map(column => column.key))); if (!columns.has(model.key(alias))) continue; const { start, end } = alias;
        report(alias, `The alias ${model.textOf(alias)} hides a column with this name, maybe because a comma is missing before it.`, { fixes: [{ name: 'Insert comma', edits: [insert(expression.end, ',')] }, { name: 'Add AS keyword', edits: [insert(start, `${wordAs(select)} `)] }, { name: 'Rename element', action: 'rename', data: { start, end } }] });
      }
    }
  }
};

/** The parameter with a key of a routine, a method or a cursor around a place, whatever variables lie between. */
function parameterAround(model, node, key) {
  for (let up = node.parent; up; up = up.parent) { const found = (up.kind === 'create-routine' || up.kind === 'cursor-definition') && up.parameters?.find(item => item.name && model.key(item.name) === key); if (found) return found; } return undefined;
}
/** Whether a name means, or in INTO could mean, a column of the tables that a SELECT or a DELETE reads. In UPDATE and MERGE the original says nothing. */
function isRead(model, node) {
  if (node.parent.kind === 'into') { const key = model.key(node.parts[0]); return model.relationsIn(model.ancestor(node, 'select')?.from).some(relation => relation.column(key)); }
  const said = model.resolve(node); if (said.is !== 'column' && said.is !== 'ambiguous') return false; const relation = said.relation ?? said.found[0].relation, level = model.levels(node).find(item => item.relations.includes(relation)); if (!level || model.ancestor(node, 'returning')) return false;
  // ORDER BY means a column of the result first.
  if (level.select) return isOfTable(model, said.is === 'column' ? said : said.found[0]) && (level.clause !== 'order' || !model.columnsOf(level.select).columns.some(column => column.key === model.key(node.parts[0]))); for (let up = level.node; up; up = up.parent) if (OWNERS.has(up.kind)) return up.kind === 'select' || up.kind === 'delete'; return false;
}
/** Whether a column comes from a table or a view: a name that only a query within the statement gives counts for nothing here. */
function isOfTable(model, { column, relation }) {
  if (relation.source === 'table') return true; if (column.isRenamed) return false; if (!column.expression) return true; if (column.isNamed || column.expression.kind !== 'name') return false; const said = model.resolve(column.expression); return said.is === 'column' && isOfTable(model, said);
}
const OWNERS = new Set(['select', 'delete', 'update', 'merge', 'insert', 'create-trigger']);
const SqlMisleadingReferenceInspection = {
  // Elsewhere the original knows only one meaning of such a name.
  dialects: ['oracle'],
  check({ model, report }) {
    if (!model.all('parameter-definition').length) return;
    for (const node of model.all('name')) {
      if (node.parts.length > 1 || !model.routineAround(node)) continue; const parameter = parameterAround(model, node, model.key(node.parts[0])); if (!parameter || !isRead(model, node)) continue; const { start, end } = parameter.name, name = model.textOf(node);
      report(node, `${name} is the column here, not the parameter with the same name.`, { fixes: [{ name: 'Rename element', action: 'rename', data: { start, end } }] });
    }
  }
};

module.exports = { SqlMisleadingReferenceInspection, SqlShadowingAliasInspection };
