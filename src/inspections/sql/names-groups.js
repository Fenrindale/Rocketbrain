'use strict';

const { isOtherAggregate } = require('./model/aggregates');
const { hasFunction } = require('./names-functions');
const { insert } = require('./report');

// Names in a query with GROUP BY and with aggregates: what stands in its list and in HAVING must have one value for a whole group.

// The other functions that look at many rows, as the original knows them. Those that aggregates.js has are not repeated.
const WINDOW = new Set('ROW_NUMBER RANK DENSE_RANK PERCENT_RANK CUME_DIST NTILE LAG LEAD FIRST_VALUE LAST_VALUE NTH_VALUE'.split(' '));
const isWindow = (node, dialect) => { if (node.parts?.length !== 1 || node.parts[0].quoted || node.within) return false; const { upper } = node.parts[0]; return WINDOW.has(upper) && !(node.items?.length && /^(?:ROW_NUMBER|\w*RANK|CUME_DIST)$/u.test(upper)) && (dialect !== 'h2' || upper === 'ROW_NUMBER') && (dialect !== 'sqlserver' || upper !== 'NTH_VALUE'); };
/** Whether a call works on many rows, with OVER or without. */
const looksAtRows = (model, node) => node.kind === 'call' && (model.isAggregate(node, true) || isWindow(node, model.dialect));
const QUERIES = new Set(['subquery', 'exists', 'query']);
/** Words of our own in capitals where the query has its words so. */
const inCase = (select, words) => select.token.value === select.token.value.toUpperCase() ? words.toUpperCase() : words;
const TAKES_SETS = new Set(['postgresql', 'cockroach', 'oracle', 'sqlserver']);
/** What stands in GROUP BY, with ROLLUP (a, b), CUBE (…) and GROUPING SETS (…) taken apart. */
function groupItems(group, dialect) {
  return group.items.flatMap(({ expression }) => expression.isGrouping || TAKES_SETS.has(dialect) && expression.kind === 'call' && expression.parts?.length === 1 && /^(?:ROLLUP|CUBE)$/u.test(expression.parts[0].upper) ? expression.items ?? [] : [expression]);
}
/** Whether GROUP BY gives rows for the totals, too, which only HAVING can take away. */
const hasTotals = (group, dialect) => group.rollup || group.items.some(({ expression }) => expression.isGrouping || TAKES_SETS.has(dialect) && expression.kind === 'call' && /^(?:ROLLUP|CUBE)$/u.test(expression.parts?.[0].upper));
/** The column of the result that GROUP BY 2 means. */
const resultAt = (model, select, node) => node.kind === 'number' ? model.columnsOf(select).columns[Number(model.textOf(node)) - 1] : undefined;
/** The column of the table itself: a table can stand twice in a query, and every relation of it gives columns of its own. */
const originOf = column => column.table?.column(column.key) ?? column;

// ---- Columns in the select list

/** The column of a table that a name of a derived table or a WITH query hands on, undefined where the query has made it or has given it another name in its select list. */
function handedOn(model, column) {
  let now = column; for (let turn = 0; !now.table && !now.node && now.expression; turn++) { if (turn > 50 || now.isNamed || now.expression.kind !== 'name') return undefined; const said = model.resolve(now.expression); if (said.is !== 'column') return undefined; now = said.column; } return originOf(now);
}
/** Whether the original looks at a query: at one in parentheses only where it reads one table without an alias, but at every one behind EXISTS, ARRAY and LATERAL and at the branches of a UNION. */
function isLookedAt(select, dialect) {
  const { parent: query } = select, holder = query?.parent; if (query?.kind !== 'query' || !holder || query.with && dialect === 'sqlserver' || holder.kind === 'exists' || holder.kind === 'subquery' && holder.parent?.kind === 'exists') return true;
  if (!(holder.kind === 'group' && holder.parent?.parent?.kind !== 'return' || holder.kind === 'subquery' || holder.kind === 'derived' && !holder.lateral)) return true; const { items } = select.from; return items.length === 1 && items[0].kind === 'table' && !items[0].alias;
}
/** Whether a query makes one value of all its rows: it has an aggregate in its list, though no GROUP BY. */
function isGrouped(model, select) {
  let found = false; const look = node => {
    if (found || QUERIES.has(node.kind)) return;
    // The original does not count COUNT (*) FILTER (…) and the like of PostgreSQL there.
    if (model.isAggregate(node)) { if (!model.isPostgres || !node.filter && !node.within) found = true; return; } for (const child of model.childrenOf(node)) look(child);
  }; for (const item of select.items) look(item.expression); return found;
}
const SqlShouldBeInGroupByInspection = {
  dialects: ['postgresql', 'cockroach', 'oracle', 'sqlserver', 'h2'],
  check({ model, dialect, text, report }) {
    const { isPostgres } = model, normal = node => model.tokens.slice(model.tokenAt(node.start), model.tokenAt(node.end - 1) + 1).map(token => token.upper || token.value).join(' ');
    for (const select of model.all('select')) {
      const { group } = select; if (!select.from || group?.all || !isLookedAt(select, dialect) || (group ? dialect === 'h2' : !isGrouped(model, select))) continue; const own = model.relationsIn(select.from), keys = new Set(), fields = new Set(); let isKeyed = false;
      const use = node => model.walk(node, name => {
        if (name.kind === 'field') { fields.add(normal(name)); return; } if (name.kind !== 'name') return; const said = model.resolve(name); if (said.is === 'column') keys.add(handedOn(model, said.column)); if (said.is === 'ambiguous') for (const { column } of said.found) if (column) keys.add(handedOn(model, column));
        // PostgreSQL: an alias of the select list, too.
        if (isPostgres && name.parts.length === 1 && model.ancestor(name, 'group-by') === group) for (const { alias, expression } of select.items) if (alias && model.same(alias, name.parts[0])) use(expression);
      });
      for (const { expression } of group?.items ?? []) { const column = isPostgres ? resultAt(model, select, expression) : undefined; if (!column) use(expression); else if (column.item.expression.kind === 'star') keys.add(handedOn(model, column)); else use(column.item.expression); }
      // PostgreSQL: with the primary key in GROUP BY the other columns have one value, too.
      if (isPostgres && group) for (const { expression } of group.items) for (const node of expression.kind === 'call' && !expression.isGrouping ? groupItems({ items: [{ expression }] }, dialect) : [expression]) if (node.kind === 'name') { const said = model.resolve(node); if (said.is === 'column' && mayBeKey(handedOn(model, said.column))) isKeyed = true; } if (isKeyed) continue;
      const misses = column => { const origin = handedOn(model, column); return origin !== undefined && !keys.has(origin); };
      const tell = (node, names, columns) => report(node, columns.length === 1 && node.kind !== 'star' ? `The column ${names} has more than one value in a group: put it into GROUP BY or into an aggregate.` : `These columns have more than one value in a group: ${columns.map(column => column.name).join(', ')}. Put them into GROUP BY or into an aggregate.`, { shown: 'error', fixes: [{ name: 'Add to GROUP BY clause', edits: [addTo(select, names, text)] }] });
      const look = node => {
        if (model.isAggregate(node) || node.over || node.within || node.kind === 'case' || QUERIES.has(node.kind) || mayBeAggregate(model, node)) return;
        if (node.kind === 'star') {
          if (node.parent.kind !== 'item') return; const from = node.parts.length ? [model.resolve(node).relation].filter(Boolean) : own, missing = from.flatMap(relation => relation.columns.filter(misses).map(column => ({ column, relation }))); if (!missing.length) return;
          // A name that two tables have needs that of its table before it.
          const names = missing.map(({ column, relation }) => { const isShared = own.filter(other => other.column(column.key)).length > 1, word = column.node && column.node.value === column.name ? model.textOf(column.node) : column.name; return isShared && relation.name ? `${relation.alias ? model.textOf(relation.alias) : relation.name}.${word}` : word; }); tell(node, names.join(', '), missing.map(({ column }) => column)); return;
        }
        if (node.kind === 'field') { let { value } = node; while (value.kind === 'paren') ({ value } = value); const said = value.kind === 'name' ? model.resolve(value) : undefined, column = model.resolve(node).column; if (said?.is === 'relation' && column) { if (!fields.has(normal(node)) && misses(column)) tell(node, model.textOf(node), [column]); return; } }
        if (node.kind === 'name') {
          // With its schema before it the original does not look at a column.
          const { is, column, relation } = model.resolve(node); if (is !== 'column' || !relation || node.parts.length > 2 || relation.source === 'function' && column.key === relation.key && node.parts.length === 1) return; if (misses(column)) tell(node, model.textOf(node), [column]); return;
        }
        for (const child of model.childrenOf(node)) look(child);
      }; for (const item of select.items) look(item.expression);
    }
  }
};

/** One more name for GROUP BY: behind its last one, or a new clause behind FROM and WHERE. */
function addTo(select, names, text) {
  const { group, from } = select; if (group) return insert(group.items.at(-1).end, `, ${names}`); const { end } = select.connect?.at(-1) ?? select.where ?? from, line = text.lastIndexOf('\n', from.start - 1) + 1, before = text.slice(line, from.start);
  return insert(end, `${line && !before.trim() ? `${text[line - 2] === '\r' ? '\r' : ''}\n${before}` : ' '}${inCase(select, 'group by')} ${names}`);
}

// ---- Aggregates

/**
 * A call that is an aggregate which the original does not know, or may be one of somebody's own: the catalog has its name, or the catalog does not tell the routines, as that of most
 * consoles, and neither the server nor the text has such a function.
 */
function mayBeAggregate(model, node) {
  if (node.kind !== 'call' || !node.parts || model.isAggregate(node, true)) return false; const { catalog, dialect } = model, name = node.parts.at(-1), known = model.schema.routinesNamed(name); if (known.length) return known.some(({ origin }) => origin === 'catalog');
  if (node.parts.length < 2 && isOtherAggregate(name.value, dialect)) return true;
  return Boolean(catalog) && dialect !== 'sqlite' && catalog.coverage?.routines !== 'loaded' && !(hasFunction(dialect, name) && (node.parts.length < 2 || /^(?:pg_catalog|sys)$/iu.test(node.parts[0].value)));
}
const NOT_LOOKED_AT = new Set(['update', 'delete', 'merge', 'pivot']);
/** Where a call with rows to look at must not stand: in WHERE, ON, GROUP BY and LIMIT of a query. The original leaves UPDATE, DELETE and MERGE alone. */
function isMisplaced(model, node) {
  for (let child = node, up = node.parent; up; child = up, up = up.parent) { if (up.kind === 'select') return child === up.where || child === up.from || child === up.group; if (up.kind === 'query') return !model.isMysql && Boolean(up.limits?.includes(child)); if (NOT_LOOKED_AT.has(up.kind)) return false; } return false;
}
/** Whether a call stands in the arguments of another aggregate. */
function isNested(model, node) {
  for (let child = node, up = node.parent; up && !QUERIES.has(up.kind); child = up, up = up.parent) if (up.kind === 'call' && (up.items?.includes(child) || child === up.order) && !up.over && model.isAggregate(up)) return true; return false;
}
/**
 * What GROUP BY makes one value of, as HAVING and ORDER BY may use it: { columns, items }, items of the select list for an alias or a number. Undefined where any column may be used
 * because of a primary key, and where the original does not judge: with a calculation, with a name that is not known, or with a column of a WITH query that is not made there.
 */
function groupedBy(model, select) {
  const { dialect } = model, columns = new Set(), items = new Set(), byNumber = new Set(), takesNumbers = !['sqlserver', 'oracle', 'h2'].includes(dialect); if (select.group.all || !TAKES_SETS.has(dialect) && select.group.items.some(item => item.expression.isGrouping)) return undefined;
  for (const node of groupItems(select.group, dialect)) {
    if (node.kind === 'number' && takesNumbers) { const column = resultAt(model, select, node); if (!column) return undefined; if (column.item.expression.kind !== 'star') items.add(column.item); if (!column.isNamed && column.expression?.kind === 'name') { const said = model.resolve(column.expression); if (said.column) byNumber.add(ownColumn(model, said.column)); } continue; }
    if (node.kind !== 'name') return undefined; const said = meant(model, node); if (said.is === 'alias') { items.add(said.item); continue; }
    const [first] = said.is === 'column' ? [said] : said.is === 'ambiguous' ? said.found : []; if (!first?.column || first.relation?.source === 'cte' && !first.column.isNamed) return undefined; columns.add(ownColumn(model, first.column));
  }
  // The original looks for a primary key only among the names that stand there.
  if (hasAllKeys(model, select, columns)) return undefined; for (const column of byNumber) columns.add(column); return { columns, items };
}
/** What a name means. In MySQL a variable of the routine hides a column. */
const meant = (model, node) => { const said = model.resolve(node); return model.isMysql && said.variable ? { is: 'variable' } : said; };
/** The column a name means in the end: one that a derived table hands on under its own name is that of the table. */
const ownColumn = (model, column) => handedOn(model, column) ?? column;
/** Whether a column is a primary key, or may be one: many catalogs do not name the keys, and then each column that is never NULL may be it. */
const mayBeKey = column => Boolean(column?.primaryKey || column?.isKeyUntold);
/** Whether GROUP BY has, or may have, the whole primary key of every table in FROM: then all their columns have one value. */
function hasAllKeys(model, select, columns) {
  const relations = model.relationsIn(select.from); return relations.length > 0 && relations.every(({ source, table }) => {
    const own = source === 'table' && table?.kind !== 'view' ? table?.columns ?? [] : [], keys = own.filter(column => column.primaryKey), isIn = column => columns.has(originOf(column)); return keys.length ? keys.every(isIn) : own.some(column => column.isKeyUntold && isIn(column));
  });
}
const SqlAggregatesInspection = {
  check({ model, dialect, report }) {
    const isWeak = dialect === 'sqlite' || dialect === 'h2', hasAlias = isWeak || model.isMysql;
    // SQLite: the original reads no HAVING without GROUP BY.
    const isUnread = node => { if (dialect !== 'sqlite') return false; for (let child = node, up = node.parent; up; child = up, up = up.parent) if (up.kind === 'select' && child === up.having && !up.group) return true; return false; };
    for (const call of model.all('call')) {
      if (!looksAtRows(model, call) || isUnread(call)) continue; const [first] = call.parts, place = [first.start, call.parts.at(-1).end], name = model.textOf({ start: place[0], end: place[1] });
      if (isMisplaced(model, call) && !(model.isPostgres && call.within)) report(place, `${name} looks at many rows and cannot stand here, where only one row is known.`, { shown: 'error' });
      if (dialect !== 'oracle' && !call.over && model.isAggregate(call) && isNested(model, call)) report(place, `${name} stands inside another aggregate: there are no groups of groups.`, { shown: 'error' });
    }
    for (const select of model.all('select')) {
      if (dialect === 'oracle' && !select.from) continue; const { group, having } = select, isAggregated = item => item !== undefined && item.expression.kind === 'call' && looksAtRows(model, item.expression);
      // GROUP BY with the alias or the number of an aggregate.
      if (group && !['sqlserver', 'oracle'].includes(dialect)) for (const { expression } of group.items) { const said = expression.kind === 'name' ? model.resolve(expression) : undefined, item = said?.is === 'alias' ? said.item : dialect === 'h2' ? undefined : resultAt(model, select, expression)?.item; if (isAggregated(item) && (said || !item.alias)) report(expression, `${model.textOf(expression)} stands for ${model.textOf(item.expression.parts.at(-1))}, which looks at many rows: no group can be made of it.`, { shown: 'error' }); }
      const order = select.parent?.kind === 'query' ? select.parent.order : undefined, isRead = having && !isUnread(having); if (!isRead && !(group && order)) continue; const grouped = group && groupedBy(model, select), names = []; let found = false;
      const isLoose = column => Boolean(grouped) && !grouped.columns.has(ownColumn(model, column)), miss = (node, column) => { if (isLoose(column)) names.push(node); };
      const look = (node, isOrder = false) => {
        if (QUERIES.has(node.kind)) return; if (looksAtRows(model, node) || mayBeAggregate(model, node)) { found = true; return; }
        if (node.kind === 'field') { let { value } = node; while (value.kind === 'paren') ({ value } = value); const { column } = model.resolve(node); if (column && value.kind === 'name' && model.resolve(value).is === 'relation') { miss(node, column); return; } }
        if (node.kind === 'name') {
          const said = meant(model, node); if (said.is === 'column') { miss(node, said.column); return; } if (said.is !== 'alias' || !isOrder && !hasAlias) return; const { item } = said; if (isAggregated(item)) { found = true; return; }
          // In HAVING an alias counts only where GROUP BY has the alias itself, in ORDER BY also where it has the column.
          if (grouped && item.expression.kind === 'name' && !grouped.items.has(item)) { const { column } = isOrder ? model.resolve(item.expression) : {}; if (!isOrder || column && isLoose(column)) names.push(node); } return;
        }
        for (const child of model.childrenOf(node)) look(child, isOrder);
      }; if (isRead) { look(having); if (!found && !(group && hasTotals(group, dialect))) report(select.havingToken, 'No condition of this HAVING needs a group. In WHERE it would keep the rows out before they are grouped.'); } if (group && order) look(order, true);
      for (const node of names) report(node, `${model.textOf(node)} has more than one value in a group: put it into GROUP BY or into an aggregate.`, isWeak ? {} : { shown: 'error' });
    }
  }
};

module.exports = { SqlAggregatesInspection, SqlShouldBeInGroupByInspection };
