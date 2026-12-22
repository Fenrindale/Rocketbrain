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
 * What the Expression field holds when Evaluate Expression… opens: the selected text (a query as it is, anything else after SELECT),
 * at a table or a column of the data source the first rows of it, at an expression the smallest one there after SELECT, and anywhere
 * else in a query the innermost query there. After the statement and in a comment there is nothing.
 *
 * `objectAt(offset)` answers what the catalog has there: { kind: 'table' | 'view' | 'column', schema?, table, column? }. The schema
 * `current` of the console is not written before a table.
 */
function evaluateExpressionAt(text, start, end = start, { dialect, objectAt, current } = {}) {
  const chosen = text.slice(Math.min(start, end), Math.max(start, end)).trim().replace(/;\s*$/u, '').trim();
  if (chosen) return /^(?:select|with|values)\b/iu.test(chosen) ? chosen : `SELECT ${chosen}`;
  const caret = Math.min(start, end), same = (a, b) => String(a).toLowerCase() === String(b).toLowerCase();
  const rowsOf = object => {
    const table = `${object.schema && !(current && same(object.schema, current)) ? `${quoted(object.schema, dialect)}.` : ''}${quoted(object.table, dialect)}`;
    const limit = NO_LIMIT.has(String(dialect ?? '').toLowerCase()) ? '' : ' LIMIT 51';
    return `SELECT t.${object.kind === 'column' ? quoted(object.column, dialect) : '*'} FROM ${table} t${limit}`;
  };
  const object = objectAt?.(caret);
  if (object?.table) return rowsOf(object);
  let tree;
  try { tree = parseSql(text, { dialect: dialect === 'mariadb' ? 'mysql' : dialect }); } catch { return ''; }
  const statement = tree.statements.find(item => item.start <= caret && caret < item.end);
  if (!statement || tree.comments?.some(item => item.start <= caret && caret < item.end)) return '';
  const path = pathAt(statement.tree, caret), of = node => text.slice(node.start, node.end).trim();
  for (let at = path.length - 1; at >= 0; at--) {
    const node = path[at];
    // At the alias a table was given, the table.
    if (node.kind === 'table' && node.alias && node.alias.start <= caret && caret < node.alias.end) {
      const named = objectAt?.(node.parts.at(-1).start);
      if (named?.table) return rowsOf(named);
    }
    if (EXPRESSIONS.has(node.kind)) return `SELECT ${of(node)}`;
    if (node.kind === 'paren') return `SELECT ${of(node.value)}`;
    if (node.kind === 'subquery') return of(node.query);
    if (path[at - 1]?.kind === 'set' && ['select', 'values', 'query'].includes(node.kind)) return of(node);
    // In a query with WITH, the part after WITH is a query of its own.
    if (node.kind === 'query') return text.slice(caret < node.bodyStart ? node.start : node.bodyStart, node.end).trim();
  }
  return of(statement);
}

// SQLite gives a computed column no type; the value then says it. Its numbers come as text in a column marked numeric.
const typeOf = (field, value) => {
  const declared = String(field?.type ?? '').trim().toLowerCase();
  if (declared) return declared;
  if (value === null || value === undefined) return 'null';
  if (field?.numeric === true && typeof value === 'string') return /^-?\d+$/u.test(value) ? 'integer' : 'real';
  if (typeof value === 'number') return Number.isInteger(value) ? 'integer' : 'real';
  if (typeof value === 'bigint') return 'integer';
  if (typeof value === 'boolean') return 'boolean';
  return 'text';
};
const shown = value => value === null || value === undefined ? 'null' : typeof value === 'object' ? JSON.stringify(value) : String(value);

/**
 * The Result tree of an answer { columns, fields, rows }: one value is `result = {type} value`; anything else is `result (n rows)` with
 * its columns and a node for each row, as DataGrip showed for two rows of two columns.
 */
function evaluationTree({ columns = [], fields = [], rows = [] } = {}) {
  const names = fields.length ? fields.map(field => String(field.name)) : columns.map(String);
  if (rows.length === 1 && names.length === 1) return [{ name: 'result', type: typeOf(fields[0], rows[0][0]), value: shown(rows[0][0]) }];
  const sample = index => rows.find(row => row[index] !== null && row[index] !== undefined)?.[index];
  return [{ name: 'result', note: `(${rows.length} ${rows.length === 1 ? 'row' : 'rows'})`, icon: 'table', open: true, children: [
    { name: 'columns', note: `{${names.join(', ')}}`, children: names.map((name, index) => ({ name, note: `{${typeOf(fields[index], sample(index))}}`, icon: 'column' })) },
    ...rows.map((row, at) => ({ name: String(at + 1), note: `{${row.map(shown).join(', ')}}`,
      children: names.map((name, index) => ({ name, type: typeOf(fields[index], row[index]), value: shown(row[index]) })) }))
  ] }];
}

module.exports = { evaluateExpressionAt, evaluationTree };
