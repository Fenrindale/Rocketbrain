'use strict';

const { parseSql } = require('./sql-tree');

// Evaluate Expression… (Alt+F8) of a console in DataGrip 2026.3 (docs/desktop-04780-evaluate-expression.md): what its Expression field
// starts with at the caret, and the Result tree of an answer.

// What is evaluated on its own. A name that is no column, CASE and BETWEEN are not: what stands around them is.
const EXPRESSIONS = new Set(['string', 'number', 'unary', 'binary', 'call', 'in', 'row', 'constant', 'not', 'parameter', 'exists']);
// DataGrip asked for 51 rows of a table; these dialects have no LIMIT, and the rows read stop there anyway.
const NO_LIMIT = new Set(['oracle', 'mssql', 'sqlserver', 'db2', 'informix', 'sybase']);

// The nodes that hold the character after the caret, from the outermost down.
function pathAt(node, caret, path = []) {
  if (!node || typeof node !== 'object') return path;
  let best = path;
  if (Array.isArray(node)) {
    for (const item of node) { const found = pathAt(item, caret, path); if (found.length > best.length) best = found; }
    return best;
  }
  if (typeof node.kind !== 'string' || !(node.start <= caret && caret < node.end)) return path;
  const here = best = [...path, node];
  for (const [key, value] of Object.entries(node)) {
    if (key === 'parent' || key === 'tokens' || !value || typeof value !== 'object') continue;
    const found = pathAt(value, caret, here);
    if (found.length > best.length) best = found;
  }
  return best;
}

const quoted = (name, dialect) => /^[A-Za-z_][A-Za-z0-9_$]*$/u.test(name) ? name
  : ['mysql', 'mariadb'].includes(dialect) ? `\`${String(name).replaceAll('`', '``')}\`` : `"${String(name).replaceAll('"', '""')}"`;

/**
 * What Evaluate Expression… takes at the caret or from the selection, with its place in the text: the selected text (a query as it is,
 * anything else after SELECT), at a table or a column of the data source the first rows of it, at an expression the smallest one there
 * after SELECT, and anywhere else in a query the innermost query there. After the statement and in a comment there is nothing.
 *
 * `objectAt(offset)` answers what the catalog has there: { kind: 'table' | 'view' | 'column', schema?, table, column? }. The schema
 * `current` of the console is not written before a table.
 */
function evaluationAt(text, start, end = start, { dialect, objectAt, current } = {}) {
  const from = Math.min(start, end), to = Math.max(start, end), chosen = text.slice(from, to).trim().replace(/;\s*$/u, '').trim();
  if (chosen) return { expression: /^(?:select|with|values)\b/iu.test(chosen) ? chosen : `SELECT ${chosen}`, start: from, end: to };
  const caret = from, same = (a, b) => String(a).toLowerCase() === String(b).toLowerCase();
  const rowsOf = object => {
    const table = `${object.schema && !(current && same(object.schema, current)) ? `${quoted(object.schema, dialect)}.` : ''}${quoted(object.table, dialect)}`;
    const limit = NO_LIMIT.has(String(dialect ?? '').toLowerCase()) ? '' : ' LIMIT 51';
    return `SELECT t.${object.kind === 'column' ? quoted(object.column, dialect) : '*'} FROM ${table} t${limit}`;
  };
  const word = () => ({ start: caret - /[\p{L}\p{N}_$]*$/u.exec(text.slice(0, caret))[0].length, end: caret + /^[\p{L}\p{N}_$]*/u.exec(text.slice(caret))[0].length });
  const object = objectAt?.(caret);
  if (object?.table) return { expression: rowsOf(object), ...word() };
  let tree;
  try { tree = parseSql(text, { dialect: dialect === 'mariadb' ? 'mysql' : dialect }); } catch { return undefined; }
  const statement = tree.statements.find(item => item.start <= caret && caret < item.end);
  if (!statement || tree.comments?.some(item => item.start <= caret && caret < item.end)) return undefined;
  const path = pathAt(statement.tree, caret), of = (node, begin = node.start, before = '') => ({ expression: before + text.slice(begin, node.end).trim(), start: begin, end: node.end });
  for (let at = path.length - 1; at >= 0; at--) {
    const node = path[at];
    // At the alias a table was given, the table.
    if (node.kind === 'table' && node.alias && node.alias.start <= caret && caret < node.alias.end) {
      const named = objectAt?.(node.parts.at(-1).start);
      if (named?.table) return { expression: rowsOf(named), start: node.alias.start, end: node.alias.end };
    }
    if (EXPRESSIONS.has(node.kind)) return of(node, node.start, 'SELECT ');
    if (node.kind === 'paren') return of(node.value, node.value.start, 'SELECT ');
    if (node.kind === 'subquery') return of(node.query);
    if (path[at - 1]?.kind === 'set' && ['select', 'values', 'query'].includes(node.kind)) return of(node);
    // In a query with WITH, the part after WITH is a query of its own.
    if (node.kind === 'query') return of(node, caret < node.bodyStart ? node.start : node.bodyStart);
  }
  return of(statement);
}
/** What the Expression field holds when Evaluate Expression… opens. */
const evaluateExpressionAt = (...values) => evaluationAt(...values)?.expression ?? '';

// MySQL and MariaDB number the types of a result. The numbers of text have a binary type of their own in character set 63.
const MYSQL_TYPES = { 0: 'decimal', 1: 'tinyint', 2: 'smallint', 3: 'int', 4: 'float', 5: 'double', 6: 'null', 7: 'timestamp', 8: 'bigint', 9: 'mediumint', 10: 'date', 11: 'time', 12: 'datetime', 13: 'year', 14: 'date', 15: 'varchar',
  16: 'bit', 242: 'vector', 245: 'json', 246: 'decimal', 247: 'enum', 248: 'set', 249: 'tinytext', 250: 'mediumtext', 251: 'longtext', 252: 'text', 253: 'varchar', 254: 'char', 255: 'geometry' };
const MYSQL_BINARY = { 249: 'tinyblob', 250: 'mediumblob', 251: 'longblob', 252: 'blob', 253: 'varbinary', 254: 'binary' };
// ENUM and SET come as text with a flag.
const mysqlType = ({ type, flags = 0, characterSet }) => flags & 0x100 ? 'enum' : flags & 0x800 ? 'set' : characterSet === 63 && MYSQL_BINARY[type] || MYSQL_TYPES[type] || String(type);

// SQLite gives a computed column no type; the value then says it, with the names DataGrip 2026.3 showed: integer, float, text, and
// numeric for nothing but null. Its numbers come as text in a column marked numeric.
const typeOf = (field, value) => {
  if (typeof field?.type === 'number') return mysqlType(field);
  const declared = String(field?.type ?? '').trim().toLowerCase();
  if (declared) return declared;
  if (value === null || value === undefined) return 'numeric';
  if (field?.numeric === true && typeof value === 'string') return /^-?\d+$/u.test(value) ? 'integer' : 'float';
  if (typeof value === 'number') return Number.isInteger(value) ? 'integer' : 'float';
  if (typeof value === 'bigint') return 'integer';
  if (typeof value === 'boolean') return 'boolean';
  return 'text';
};
const shown = value => value === null || value === undefined ? 'null' : typeof value === 'object' ? JSON.stringify(value) : String(value);
const columnsOf = ({ columns = [], fields = [], rows = [] }) => (fields.length ? fields.map(field => String(field.name)) : columns.map(String))
  .map((name, index) => ({ name, type: typeOf(fields[index], rows.find(row => row[index] !== null && row[index] !== undefined)?.[index]) }));

/**
 * The Result tree of an answer { columns, fields, rows, truncated }: one value is `result = {type} value`; anything else is
 * `result (n rows)` with its columns and a node for each row. `more`: the data source has more rows than were read, as (50+ rows).
 */
function evaluationTree(answer = {}) {
  const { rows = [], truncated } = answer, columns = columnsOf(answer);
  if (rows.length === 1 && columns.length === 1) return [{ name: 'result', type: columns[0].type, value: shown(rows[0][0]) }];
  return [{ name: 'result', note: `(${rows.length}${truncated ? '+' : ''} ${rows.length === 1 && !truncated ? 'row' : 'rows'})`, ...truncated && { more: true }, icon: 'table', open: true, children: [
    { name: 'columns', note: `{${columns.map(column => column.name).join(', ')}}`, children: columns.map(({ name, type }) => ({ name, note: `{${type}}`, icon: 'column' })) },
    ...rows.map((row, at) => ({ name: String(at + 1), note: `{${row.map(shown).join(', ')}}`,
      children: columns.map(({ name, type }, index) => ({ name, type, value: shown(row[index]) })) }))
  ] }];
}

/** What the popup of Quick Evaluate Expression shows of an answer: one value with its type, or the columns and rows. */
function quickEvaluation(answer = {}) {
  const { rows = [], truncated } = answer, columns = columnsOf(answer);
  if (rows.length === 1 && columns.length === 1) return { value: { type: columns[0].type, text: shown(rows[0][0]) } };
  return { columns, rows: rows.map(row => row.map(shown)), ...truncated && { more: true } };
}

module.exports = { evaluateExpressionAt, evaluationAt, evaluationTree, quickEvaluation };
