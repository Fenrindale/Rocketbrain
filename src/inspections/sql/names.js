'use strict';

const groups = require('./names-groups');
const hidden = require('./names-hidden');
const { remove, removeItem } = require('./report');

// Inspections of names: what they stand for, whether they are used, and what they hide.

// Where the original does not expect a WITH: in the query of a subquery, of EXISTS, of another WITH, of the second half of a UNION. In SKIPPED it does not look at such a WITH,
// and in CLOSED the names inside are not taken for those of the WITH outside.
const SKIPPED = { h2: ['derived', 'subquery', 'exists'], oracle: ['cte', 'union'], sqlserver: ['exists'] }, CLOSED = { ...SKIPPED, sqlserver: ['exists', 'subquery', 'union'] };
// Whether a WITH query may name itself, or one behind it, without the word RECURSIVE.
const NAMES_ITSELF = new Set(['sqlite', 'oracle', 'sqlserver']), NAMES_LATER = new Set(['sqlite']);
// Where a name alone may mean a whole row: SELECT x FROM y, and in Oracle x (1).
const MAY_BE_ROW = { postgresql: 'name', cockroach: 'name', oracle: 'call' }, CHANGES = new Set(['insert', 'update', 'delete', 'merge']);
/** What a query stands in: derived, subquery, exists, cte, union … */
function placeOfQuery(query) { let up = query.parent; if (up?.kind === 'subquery' && up.parent?.kind === 'exists') return 'exists'; while (up?.kind === 'group' || up?.kind === 'query' && !up.with) up = up.parent; return up?.kind; }
/** The names in a query that may mean a table, by their keys: { node, token }. token alone: in a part that is not read. */
function tableNames(model, query) {
  const found = new Map(), row = MAY_BE_ROW[model.dialect], add = (token, node) => { const key = model.key(token), list = found.get(key); if (list) list.push(node); else found.set(key, [node]); };
  model.walk(query, node => { const { parts } = node; if (node.kind === 'table') { if (parts.length === 1) add(parts[0], node); } else if (node.kind === 'name' && parts.length > 1) add(parts.at(-2), node); else if (node.kind === 'star' && parts.length) add(parts.at(-1), node); else if (node.kind === row && parts?.length === 1) add(parts[0], node); else if (node.hidden) for (const token of node.hidden) add(token, undefined); }); return found;
}
/** Whether a name in a query means a query of its WITH clause. One of an inner WITH with the same name does not hide it, as in the original. */
function meansCte(dialect, node, clause, cte) {
  if (!node) return true; const { items } = clause; let up = node; for (; up.parent !== clause && up !== clause.parent; up = up.parent) if (up.kind === 'query' && up.with && CLOSED[dialect]?.includes(placeOfQuery(up))) return false;
  if (up === clause.parent || clause.recursive) return true; const from = items.indexOf(up), to = items.indexOf(cte); return from > to || (from === to ? NAMES_ITSELF : NAMES_LATER).has(dialect);
}
const SqlUnusedCteInspection = {
  check({ model, dialect, report, text }) {
    for (const clause of model.all('with')) {
      // Only the WITH of a query is looked at, not that of an INSERT, UPDATE or DELETE.
      const { parent: query, items } = clause; if (query.kind !== 'query' || SKIPPED[dialect]?.includes(placeOfQuery(query))) continue; const names = tableNames(model, query), queries = items.filter(item => item.kind === 'cte');
      for (const cte of items) {
        // One that changes rows does its work without being read.
        if (cte.kind !== 'cte' || CHANGES.has(cte.query?.kind) || names.get(model.key(cte.name))?.some(node => meansCte(dialect, node, clause, cte))) continue;
        // With the only one goes the word WITH as well: the original leaves it there, and the statement is broken.
        // The functions of Oracle, which stand before the queries without a comma, keep the word.
        const edits = queries.length > 1 ? [removeItem(text, queries, queries.map(item => item.comma).filter(Boolean), cte)] : items.length > 1 ? [remove(text, cte)] : [remove(text, [clause.token.start, (clause.recursive ?? clause.token).end]), remove(text, cte)];
        report(cte.name, `Nothing uses the query ${model.textOf(cte.name)}.`, { shown: 'unused', fixes: [{ name: 'Delete query definition', edits }] });
      }
    }
  }
};

module.exports = { ...groups, ...hidden, ...require('./names-quotes'), ...require('./names-resolve'), ...require('./names-tables'), SqlUnusedCteInspection };
