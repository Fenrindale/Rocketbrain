'use strict';

const { childrenOf, mysqlLike, parseSql } = require('./sql-tree');
const { FUNCTIONS: MYSQL, FIRST, MERGED, NONE } = require('./sql-extract-routine');
const { expressionLabel } = require('../type-info');

// Type Info (Ctrl+Shift+P) of a SQL editor in DataGrip 2026.3 (docs/desktop-04850-editor-keys.md): the expressions around the caret,
// the smallest first, and the type of each. A table or a query has the names and types of its columns in place of one type.

const UNKNOWN = 'unknown', NULL = '<null>';
const SECOND = Symbol('type of the second argument');
const kinds = (type, names) => names.split(' ').map(name => [name, type]);
// What DataGrip gave for the functions of SQLite, seen with an integer and a text column. A function that is not here is unknown.
const SQLITE = new Map([
  ...kinds('integer', 'changes count dense_rank instr json_array_length json_valid last_insert_rowid length ntile random rank row_number total_changes unicode'),
  ...kinds('text', 'char date datetime format group_concat json_type julianday lower ltrim printf replace rtrim soundex sqlite_version strftime substr substring time trim typeof unixepoch upper'),
  ...kinds('real', 'abs ceil ceiling cume_dist floor percent_rank pow power round sqrt'), ...kinds('numeric', 'json json_array json_extract json_object'), ...kinds('any', 'concat timediff zeroblob'),
  ...kinds(FIRST, 'avg first_value hex lag last_value lead likely nth_value quote sign sum total unlikely'), ...kinds(MERGED, 'coalesce ifnull max min nullif'), ['iif', SECOND]
]);
// How a dialect names the types of what is written out. SQLite and MySQL were seen, the others only with whole numbers.
const NAMES = {
  sqlite: { whole: 'integer', part: 'real', text: 'text', truth: 'integer', merged: 'real', now: { CURRENT_DATE: 'numeric', CURRENT_TIME: 'numeric', CURRENT_TIMESTAMP: 'numeric' }, functions: SQLITE },
  mysql: { whole: 'int', part: 'decimal', text: 'varchar', truth: 'tinyint', merged: 'decimal', now: { CURRENT_DATE: 'date', CURRENT_TIME: 'time', CURRENT_TIMESTAMP: 'timestamp' }, functions: MYSQL },
  other: { whole: 'integer', part: 'numeric', text: 'varchar', truth: 'boolean', merged: 'numeric', now: { CURRENT_DATE: 'date', CURRENT_TIME: 'time', CURRENT_TIMESTAMP: 'timestamp' }, functions: new Map([['count', 'integer'], ...kinds(FIRST, 'avg max min sum'), ...kinds('varchar', 'lower trim upper'), ['length', 'integer']]) }
};
const NUMBER = /^(?:tinyint|smallint|mediumint|int|integer|bigint|decimal|numeric|float|double|real)(?:\(|\s|$)/u, ARITHMETIC = new Set(['+', '-', '*', '/', '%']), LOGIC = new Set(['AND', 'OR', 'XOR', 'DIV', 'MOD', '&', '|', '^', '<<', '>>']);
const same = (a, b) => String(a).toLowerCase() === String(b).toLowerCase();
const written = type => typeof type === 'string' ? type : type ? `${type.name ?? ''}(${type.columns.map(column => `${column.name}:${column.type}`).join(', ')})` : UNKNOWN;

function pathAt(node, at) {
  const path = [node];
  for (;;) { const next = childrenOf(path.at(-1)).find(child => child.start <= at && at < child.end); if (!next) return path; path.push(next); }
}

/**
 * [{ start, end, label, type }] of the expressions around the caret. `columnsOf({ schema, table })` answers the columns of a table or
 * view of the data source, [{ name, type }], or nothing when it has none of that name.
 */
function typeHints(text, caret, { dialect, columnsOf } = {}) {
  const names = NAMES[mysqlLike(dialect) ? 'mysql' : dialect === 'sqlite' ? 'sqlite' : 'other'], mysql = names === NAMES.mysql;
  // Right behind a name or a closing parenthesis the caret still belongs to it.
  const at = caret > 0 && !/[\p{L}\p{N}_$]/u.test(text[caret] ?? '') && /[\p{L}\p{N}_$)\]]/u.test(text[caret - 1]) ? caret - 1 : caret;
  let tree; try { tree = parseSql(text, { dialect: dialect === 'mariadb' ? 'mysql' : dialect }); } catch { return []; }
  const statement = tree.statements.find(item => item.start <= at && at < item.end); if (!statement?.tree || tree.comments?.some(item => item.start <= at && at < item.end)) return [];
  const found = [], known = new Map();
  const add = (start, end, type) => found.push({ start, end, label: expressionLabel(text.slice(start, end)), type: written(type) });

  // ---- tables
  const relation = (columns, name) => ({ columns, name });
  function common(node, name) {
    for (let up = node.parent, inside = node; up; inside = up, up = up.parent) {
      const items = up.kind === 'with' ? up.items.slice(0, up.recursive ? undefined : Math.max(0, up.items.indexOf(inside))) : up.with?.items ?? [];
      const own = up.with === inside ? undefined : items.find(item => same(item.name.value, name)); if (own) return own;
    }
    return undefined;
  }
  function tableOf(node) {
    if (known.has(node)) return known.get(node); known.set(node, undefined); let made;
    if (node.kind === 'join') { const [left, right] = [tableOf(node.left), tableOf(node.right)]; made = relation([...left?.columns ?? [], ...right?.columns ?? []]); }
    else if (node.kind === 'nested') made = tableOf(node.inner);
    else if (node.kind === 'derived') made = relation(renamed(queryOf(node.query).columns, node.columns), node.alias?.value);
    else if (node.kind === 'table') {
      const name = node.parts.at(-1).value, own = node.parts.length === 1 ? common(node, name) : undefined;
      if (own) made = relation(renamed(queryOf(own.query).columns, own.columns), node.alias?.value ?? own.name.value);
      else { const columns = columnsOf?.({ schema: node.parts.at(-2)?.value, table: name }); made = relation(renamed((columns ?? []).map(column => ({ name: column.name, type: column.type ? String(column.type).toLowerCase() : UNKNOWN })), node.columns), node.alias?.value ?? (columns ? undefined : name)); }
    }
    known.set(node, made); return made;
  }
  const renamed = (columns, given) => given?.length ? columns.map((column, index) => ({ ...column, name: given[index]?.value ?? column.name })) : columns;
  const tablesOf = node => node.kind === 'join' ? [...tablesOf(node.left), ...tablesOf(node.right)] : node.kind === 'nested' ? tablesOf(node.inner) : [node];
  /** The tables a name can come from: those of its own query, then those of the queries around it. */
  function* scopes(node) {
    for (let up = node; up; up = up.parent) {
      if (up.kind === 'select') yield { select: up, tables: (up.from?.items ?? []).flatMap(tablesOf) };
      // ORDER BY and LIMIT stand beside the query they belong to.
      else if (up.kind === 'query' && up.body.kind === 'select' && !(up.body.start <= node.start && node.end <= up.body.end) && !(up.with && node.end <= up.with.end)) yield { select: up.body, isOrder: true, tables: (up.body.from?.items ?? []).flatMap(tablesOf) };
      else if (up.kind === 'update' || up.kind === 'delete') yield { tables: [...up.target.items, ...up.from?.items ?? []].flatMap(tablesOf) };
      else if (up.kind === 'insert') yield { tables: [up.target] };
    }
  }
  const isNamed = (table, name) => same(table.alias?.value ?? table.parts?.at(-1).value ?? '', name);
  function sourceOf(node, name) { for (const { tables } of scopes(node)) { const own = tables.find(table => isNamed(table, name)); if (own) return own; } return undefined; }
  function columnOf(node) {
    const name = node.parts.at(-1).value, qualifier = node.parts.at(-2)?.value;
    for (const { select, isOrder, tables } of scopes(node)) {
      const item = isOrder && qualifier === undefined ? select.items.find(entry => entry.alias && same(entry.alias.value, name)) : undefined; if (item) return scalar(typeOf(item.expression));
      for (const table of tables) { if (qualifier !== undefined && !isNamed(table, qualifier)) continue; const own = tableOf(table)?.columns.find(column => same(column.name, name)); if (own) return own.type; }
    }
    return UNKNOWN;
  }

  // ---- queries
  function starOf(node) {
    const select = node.parent?.parent, tables = (select?.from?.items ?? []).flatMap(tablesOf), chosen = node.parts.length ? tables.filter(table => isNamed(table, node.parts.at(-1).value)) : tables;
    return chosen.length === 1 ? tableOf(chosen[0]) ?? relation([]) : relation(chosen.flatMap(table => tableOf(table)?.columns ?? []));
  }
  function queryOf(node) {
    if (node.kind === 'query') return queryOf(node.body); if (node.kind === 'group') return queryOf(node.query); if (node.kind === 'set') return queryOf(node.left); if (node.kind === 'values') return rowOf(node.rows[0]);
    if (node.kind !== 'select') return relation([]); if (known.has(node)) return known.get(node); known.set(node, relation([]));
    const made = relation(node.items.flatMap(({ expression, alias }) => expression.kind === 'star' ? starOf(expression).columns
      : [{ name: alias?.value ?? (expression.kind === 'column' ? expression.parts.at(-1).value : text.slice(expression.start, expression.end)), type: scalar(typeOf(expression)) }]));
    known.set(node, made); return made;
  }
  const rowOf = node => relation((node?.items ?? []).map((item, index) => ({ name: `column${index + 1}`, type: scalar(typeOf(item)) })));

  // ---- expressions
  /** One type: a query in place of a value has that of its only column. */
  const scalar = type => typeof type === 'string' ? type : type?.columns?.length === 1 ? type.columns[0].type : UNKNOWN;
  function callOf(node) {
    const name = node.parts.at(-1).value.toLowerCase();
    if (name === 'cast' || name === 'convert' || name === 'try_cast') {
      const inside = text.slice(node.start, node.end), target = /\bas\s+([^]*)\)\s*$/iu.exec(inside)?.[1] ?? /,\s*([^,]*)\)\s*$/u.exec(inside)?.[1];
      return target ? target.trim().replace(/\s+/gu, ' ').toLowerCase() : UNKNOWN;
    }
    const type = names.functions.get(name), first = () => node.items[0] ? scalar(typeOf(node.items[0])) : UNKNOWN, merged = own => NUMBER.test(own) ? names.merged : own;
    return type === FIRST ? first() : type === MERGED ? merged(first()) : type === SECOND ? merged(node.items[1] ? scalar(typeOf(node.items[1])) : UNKNOWN) : type === undefined || type === NONE ? UNKNOWN : type;
  }
  function binaryOf(node) {
    const { upper } = node; if (LOGIC.has(upper) || mysql && upper === '||') return UNKNOWN; if (upper === '||') return names.text;
    if (ARITHMETIC.has(upper)) { const left = scalar(typeOf(node.left)); return left === NULL ? scalar(typeOf(node.right)) : left; }
    return /[>@#]/u.test(upper) && /->|#>|@/u.test(upper) ? UNKNOWN : names.truth;
  }
  function typeOf(node) {
    switch (node.kind) {
      case 'number': return /^\d+$/u.test(node.token.value) ? names.whole : names.part;
      case 'string': return /^(date|time|timestamp)\b/iu.exec(text.slice(node.start, node.start + 10))?.[1].toLowerCase() ?? names.text;
      case 'constant': return node.token.upper === 'NULL' ? NULL : ['TRUE', 'FALSE', 'UNKNOWN'].includes(node.token.upper) ? names.truth : names.now[node.token.upper] ?? (node.token.upper === 'CURRENT_USER' ? names.text : UNKNOWN);
      case 'column': return columnOf(node);
      case 'star': return starOf(node);
      case 'paren': return typeOf(node.value);
      case 'interval': return typeOf(node.value);
      case 'unary': return node.operator === '-' || node.operator === '+' ? scalar(typeOf(node.value)) : UNKNOWN;
      case 'not': case 'is': case 'in': case 'between': case 'exists': return names.truth;
      case 'binary': return binaryOf(node);
      case 'call': return callOf(node);
      case 'postfix': return /^\s*::\s*([^]+)$/u.exec(text.slice(node.value.end, node.end))?.[1].trim().toLowerCase() ?? UNKNOWN;
      case 'subquery': return queryOf(node.query);
      case 'row': case 'tuple': return rowOf(node);
      default: return UNKNOWN;
    }
  }

  const VALUES = new Set(['number', 'string', 'parameter', 'paren', 'tuple', 'row', 'interval', 'unary', 'not', 'is', 'in', 'between', 'binary', 'case', 'postfix', 'subquery']);
  const path = pathAt(statement.tree, at), partAt = node => node.parts.findIndex(part => part.start <= at && at < part.end);
  for (let index = path.length - 1; index >= 0; index--) {
    const node = path[index], { kind } = node, up = path[index - 1];
    if (VALUES.has(kind)) add(node.start, node.end, typeOf(node));
    else if (kind === 'constant') {
      // Words such as CURRENT_DATE are calls of a function of that name.
      if (names.now[node.token.upper]) add(node.start, node.end, typeOf(node)); add(node.start, node.end, typeOf(node));
    } else if (kind === 'column' || kind === 'star') {
      const part = partAt(node); if (part >= 0 && part < node.parts.length - (kind === 'star' ? 0 : 1)) { const own = sourceOf(node, node.parts[part].value); add(node.parts[0].start, node.parts[part].end, own ? tableOf(own) : UNKNOWN); }
      add(node.start, node.end, typeOf(node));
    } else if (kind === 'call') { if (partAt(node) >= 0) add(node.start, node.parts.at(-1).end, typeOf(node)); add(node.start, node.end, typeOf(node)); }
    else if (kind === 'exists') { if (at < node.start + 6) add(node.start, node.start + 6, typeOf(node)); add(node.start, node.end, typeOf(node)); }
    else if (kind === 'item' && node.alias) add(node.start, node.end, scalar(typeOf(node.expression)));
    else if (kind === 'table') {
      if (at < node.named && node.alias) { const own = tableOf(node); add(node.start, node.named, node.parts.length === 1 && common(node, node.parts[0].value) ? relation(own.columns, node.parts[0].value) : own.columns.length ? relation(own.columns) : relation([], node.parts.at(-1).value)); }
      if (at >= node.start) add(node.start, node.alias ? node.end : node.named, tableOf(node));
    } else if (kind === 'derived') {
      const { open } = node; if (at < open.close.end) add(open.start, open.close.end, queryOf(node.query)); if (node.alias) add(node.start, node.end, tableOf(node));
    } else if (kind === 'join' || kind === 'nested') add(node.start, node.end, tableOf(node));
    else if (kind === 'cte') add(node.start, node.end, relation(renamed(queryOf(node.query).columns, node.columns), node.name.value));
    else if (kind === 'select' || kind === 'values') {
      // FROM with all that narrows it down is one table as well.
      const end = node.from && Math.max(...[node.from, node.where, node.group, node.having].filter(Boolean).map(part => part.end));
      if (node.from && node.from.start <= at && at < end) add(node.from.start, end, node.from.items.length === 1 ? tableOf(node.from.items[0]) : relation(node.from.items.flatMap(item => tableOf(item)?.columns ?? [])));
      if (up?.kind === 'set') add(node.start, node.end, queryOf(node));
    } else if (kind === 'group') add(node.start, node.end, queryOf(node));
    else if (kind === 'query') { if (node.with && at >= node.bodyStart) add(node.bodyStart, node.end, queryOf(node)); add(node.start, node.end, queryOf(node)); }
    else if (kind === 'insert') {
      const rows = node.rows; if (node.columns && node.target.start <= at && at < node.headEnd) add(node.target.start, node.headEnd, relation(node.columns.map(column => ({ name: column.parts.at(-1).value, type: columnOf(column) }))));
      else if (rows && node.values.start <= at && at < rows.at(-1).end) add(node.values.start, rows.at(-1).end, rowOf(rows[0]));
    }
  }
  return found;
}

// Functions that completion names too. Type Info says nothing of what they give.
const MORE = {
  sqlite: ('acos acosh asin asinh atan atan2 atanh concat_ws cos cosh degrees exp glob if json_error_position json_group_array json_group_object json_insert json_object json_patch json_quote json_remove json_replace json_set jsonb like likelihood ln log log10 log2 mod ' +
    'octet_length pi radians randomblob sin sinh sqlite_source_id string_agg tan tanh trunc unhex unistr unistr_quote').split(' '),
  mysql: [], other: 'abs avg ceil ceiling char_length coalesce concat current_date current_time current_timestamp dense_rank exp extract first_value floor greatest lag last_value lead least length ln localtime localtimestamp ltrim mod nth_value ntile nullif overlay position power rank replace round row_number rtrim sign sqrt substring'.split(' ')
};
/** The functions of a dialect in the alphabet with what they give: [[name, type]]. */
const functionsOf = (dialect, family = mysqlLike(dialect) ? 'mysql' : dialect === 'sqlite' ? 'sqlite' : 'other') => [...new Map([...MORE[family].map(name => [name, 'any']), ...NAMES[family].functions])].map(([name, type]) => [name.toLowerCase(), type === FIRST || type === MERGED || typeof type !== 'string' ? 'any' : type]).sort((a, b) => a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0);

module.exports = { functionsOf, typeHints };
