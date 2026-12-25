'use strict';

const { insert } = require('./report');

// Tables that do not fit together: columns behind USING, a join of DELETE without a condition, columns that an index needs, and functions of PostgreSQL whose columns nobody told.

/** A column behind USING that one of the two sides does not have. */
const SqlCheckUsingColumnsInspection = {
  dialects: ['sqlite', 'mysql', 'mariadb', 'postgresql', 'cockroach', 'oracle'],
  check({ model, report }) {
    /** Whether a side of the join is known to have no such column. As in the original a table that does not exist has none. */
    const lacks = (side, key) => model.relationsIn(side).every(relation => !relation.column(key) && (relation.isUnknown || !relation.isOpen && !relation.table?.mayHave(key)));
    for (const join of model.all('join')) if (join.type !== 'CROSS' || model.isMysql || model.dialect === 'sqlite') for (const column of join.using ?? []) {
      const key = model.key(column.parts[0]), side = ['left', 'right'].find(name => lacks(join[name], key)); if (side) report(column, `USING needs ${model.textOf(column)} on both sides, and the ${side} side of this join has no such column.`);
    }
  }
};

/** DELETE a FROM a JOIN b of MySQL without a condition takes every row of a away. */
const SqlJoinWithoutOnInspection = {
  dialects: ['mysql', 'mariadb'],
  check({ model, report }) {
    const isPlain = join => !join.comma && !join.natural && join.type !== 'CROSS' && join.type !== 'FULL' && join.tokens.at(-1).upper === 'JOIN', isFrom = ({ token }) => token.upper === 'FROM';
    const hasCondition = node => node.kind === 'nested' ? hasCondition(node.inner) : node.kind === 'join' && Boolean(node.on || node.using || hasCondition(node.left) || hasCondition(node.right));
    for (const { targets, target, where } of model.all('delete')) {
      const [join, ...others] = target.items; if (!targets?.items.every(({ kind }) => kind === 'table') || !isFrom(target) || others.length || join.kind !== 'join' || !isPlain(join) || hasCondition(join)) continue;
      // Only the first table behind DELETE counts for the original, only when it is known, and in WHERE only a column with its name before it.
      const [first] = targets.items, relation = model.relationOf(first); if (relation.source === 'table' && !relation.table) continue; let isNamed = false;
      if (where) model.walk(where, node => { if (node.kind === 'name' && node.parts.length > 1 && model.key(node.parts.at(-2)) === relation.key) isNamed = true; });
      if (!isNamed) report(join.tokens.at(-1), `Nothing says which rows of ${model.textOf(first.parts.at(-1))} the join needs, so DELETE takes all of them.`);
    }
  }
};

/** ALTER TABLE … DROP COLUMN of SQL Server fails while an index or a key has the column. */
const SqlDropIndexedColumnInspection = {
  dialects: ['sqlserver'],
  check({ model, report }) {
    const drops = model.all('alter-table').flatMap(({ target, actions }) => actions.filter(action => action.word === 'DROP' && action.what === 'COLUMN').map(action => ({ action, target }))); if (!drops.length) return;
    const has = (columns, key) => Boolean(columns?.some(column => column.parts && model.key(column.parts.at(-1)) === key)), nameOf = token => token && model.textOf(token), indexes = new Map(), add = (table, index) => { if (indexes.has(table)) indexes.get(table).push(index); else indexes.set(table, [index]); };
    // An index that a routine makes is there only after it ran.
    for (const node of model.all('create-index')) if (!model.routineAround(node)) { const table = model.schema.find(node.table.parts, node); if (table) add(table, { name: nameOf(node.isFullText ? node.keyIndex : node.name?.parts.at(-1)), isFullText: node.isFullText, columns: node.items }); }
    for (const { action, target } of drops) {
      const table = model.schema.find(target.parts, target), key = model.key(action.name); if (!table) continue; const { columns = [], constraints = [] } = table.node?.kind === 'create-table' ? table.node : {}, own = constraints.filter(rule => rule.word === 'INDEX'), all = [...indexes.get(table) ?? [], ...own.map(rule => ({ name: nameOf(rule.name), columns: rule.columns }))];
      const needs = (what, name) => report(action.name, `${what}${name ? ` ${name}` : ''} needs ${model.textOf(action.name)} and has to go before the column can.`);
      for (const index of all) if (has(index.columns, key)) needs(index.isFullText ? 'The full-text index of the table' : 'The index', index.isFullText ? undefined : index.name);
      for (const { name, columns: of = [] } of table.indexes ?? []) if (of.some(column => model.keyOf(typeof column === 'string' ? column : column?.name ?? '') === key)) needs('The index', name);
      // The original looks at the keys only where the table has an index, too.
      if (!all.length) continue; const isKey = rule => rule.word === 'PRIMARY KEY' || rule.word === 'UNIQUE';
      for (const rule of columns.find(column => model.key(column.name) === key)?.constraints.filter(isKey) ?? []) needs(rule.name ? 'The key' : 'A key of the table', nameOf(rule.name));
      for (const rule of constraints) if (isKey(rule) && has(rule.columns, key)) needs(rule.name ? 'The key' : 'A key of the table', nameOf(rule.name));
    }
  }
};

const RECORDS = new Set(['DBLINK', 'JSON_TO_RECORD', 'JSONB_TO_RECORD', 'JSON_TO_RECORDSET', 'JSONB_TO_RECORDSET']);
// Functions of the server that tell their columns themselves. Others may give rows of any shape, so nothing is said about them.
const TOLD = new Set(('GENERATE_SERIES GENERATE_SUBSCRIPTS UNNEST REGEXP_MATCHES REGEXP_SPLIT_TO_TABLE STRING_TO_TABLE JSON_EACH JSON_EACH_TEXT JSONB_EACH JSONB_EACH_TEXT JSON_ARRAY_ELEMENTS JSON_ARRAY_ELEMENTS_TEXT JSONB_ARRAY_ELEMENTS JSONB_ARRAY_ELEMENTS_TEXT '
  + 'JSON_OBJECT_KEYS JSONB_OBJECT_KEYS JSONB_PATH_QUERY JSONB_PATH_QUERY_TZ PG_LS_DIR PG_LOGICAL_SLOT_GET_CHANGES PG_LOGICAL_SLOT_PEEK_CHANGES PG_GET_KEYWORDS PG_TIMEZONE_NAMES PG_LOCK_STATUS NOW UPPER LOWER').split(' '));
/** A function of PostgreSQL that returns RECORD needs its columns with their types behind the alias, and no other function may have them. */
const PgSelectFromProcedureInspection = {
  dialects: ['postgresql', 'cockroach'],
  check({ model, report }) {
    /** true: a record, false: something with columns of its own, undefined: cannot be told. */
    const givesRecord = parts => {
      const routines = model.schema.routinesNamed(parts.at(-1)), own = routines.filter(({ origin, node }) => origin === 'file' && (parts.length < 2 ? node.target.parts.length < 2 : node.target.parts.length < 2 || model.same(node.target.parts.at(-2), parts.at(-2)))); if (!own.length) {
        const word = parts.at(-1).value.toUpperCase(), isOfServer = parts.length > 1 && model.key(parts[0]) === 'pg_catalog'; if (routines.length) return undefined; return RECORDS.has(word) && !isOfServer ? true : TOLD.has(word) && (parts.length < 2 || isOfServer) ? false : undefined;
      }
      const isRecord = ({ node }) => node.returns?.name === 'RECORD' && !node.parameters?.some(({ mode }) => mode && mode !== 'IN' && mode !== 'VARIADIC');
      // The original takes SETOF RECORD for a function with columns of its own, and its fix breaks the statement then.
      if (own.some(item => isRecord(item) && item.node.returns.isSet)) return undefined; return own.some(isRecord);
    };
    for (const relation of model.all('table-function')) {
      const { call, alias, columns, definitions, parent } = relation; if (!call.parts || model.tokenAfter(call)?.upper === 'WITH' || model.ancestor(relation, 'derived', 'cte') || parent.kind === 'merge') continue;
      const isRecord = givesRecord(call.parts); if (isRecord === undefined) continue; const name = model.textOf(call.parts.at(-1));
      if (!isRecord) {
        for (const { start, end, name: column, type } of definitions ?? []) if (type) report([start, end], `${name} tells the types of its columns itself, so ${model.textOf(column)} cannot get one here.`, { fixes: [alias && { name: 'Remove type element', edits: withoutType(model, column, end) }] });
      // Where the first has its type the original asks for no other.
      } else if (columns || definitions && !definitions[0].type) for (const column of columns ?? definitions.filter(({ type }) => !type).map(item => item.name)) report(column, `${name} returns a record: ${model.textOf(column)} needs its type here.`, { fixes: [{ name: 'Add type element', edits: [insert(column.end, ' int')] }] });
      // Without an alias the original sees a function only when it stands alone behind FROM.
      else if (!definitions && (alias || parent.kind === 'from' && parent.items.length === 1 && parent.token.upper === 'FROM')) report(call, `${name} returns a record, so its columns need names and types behind an alias: ${name}(…) AS t(a int).`);
    }
  }
};
/** The edits that take a type away and leave the comments before it. */
function withoutType(model, name, end) { const edits = []; let from = name.end; for (const comment of model.commentsIn(name.end, end)) { if (comment.start > from) edits.push([/\S/u.test(model.text.slice(from, comment.start)) ? from : comment.start, comment.start, '']); from = comment.end; } edits.push([from, end, '']); return edits.filter(([at, to]) => to > at); }

module.exports = { PgSelectFromProcedureInspection, SqlCheckUsingColumnsInspection, SqlDropIndexedColumnInspection, SqlJoinWithoutOnInspection };
