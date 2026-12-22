'use strict';

// The table, view or column of the data source that the caret names in a query, read with the catalog of the file's data source.
// DataGrip 2026.3 put Modify Table…, Modify View… or Modify Column… (Ctrl+F6) in the editor's Refactor menu at those and at
// nothing else it was tried at: keywords, calls, aliases and their qualifiers, schema names (docs/desktop-04690-editor-modify-rows.md).
const { scanSql } = require('./sql-subquery-cte');
const { fromItems } = require('./sql-inline');

const MAX_SQL_BYTES = 256 * 1024;
const upper = token => token?.kind === 'word' ? token.value.toUpperCase() : '';
const named = token => token?.kind === 'word' || token?.kind === 'quoted';
const same = (a, b) => String(a).toLowerCase() === String(b).toLowerCase();
const WORDS = new Set(('SELECT FROM WHERE AND OR NOT AS ON JOIN INNER LEFT RIGHT FULL CROSS OUTER NATURAL USING GROUP ORDER BY HAVING LIMIT OFFSET ' +
  'UNION ALL DISTINCT INSERT INTO VALUES UPDATE SET DELETE WITH RECURSIVE CASE WHEN THEN ELSE END IS NULL IN EXISTS BETWEEN LIKE ASC DESC ' +
  'TRUE FALSE CAST INTERVAL OVER PARTITION WINDOW').split(' '));

/**
 * @param {{ database?: string, tables?: { name: string, columns?: { name: string }[] }[], views?: { name: string, columns?: { name: string }[] }[] } | undefined} catalog
 * @returns {{ kind: 'table' | 'view' | 'column', schema?: string, table: string, column?: string } | null}
 */
function catalogObjectAt(sql, offset, catalog) {
  if (typeof sql !== 'string' || Buffer.byteLength(sql, 'utf8') > MAX_SQL_BYTES || !Number.isInteger(offset) || !catalog) return null;
  const tokens = scanSql(sql);
  if (!tokens) return null;
  const at = tokens.findIndex(token => named(token) && token.start <= offset && offset <= token.end);
  if (at < 0 || tokens[at].kind === 'word' && WORDS.has(upper(tokens[at]))) return null;
  const statement = { start: at, end: at };
  while (statement.start > 0 && !(tokens[statement.start - 1].kind === ';' && tokens[statement.start - 1].depth === 0)) statement.start--;
  while (statement.end < tokens.length - 1 && !(tokens[statement.end + 1].kind === ';' && tokens[statement.end + 1].depth === 0)) statement.end++;
  if (!['SELECT', 'WITH'].includes(upper(tokens[statement.start]))) return null;
  const objects = [...(catalog.tables ?? []).map(item => ({ kind: 'table', item })), ...(catalog.views ?? []).map(item => ({ kind: 'view', item }))];
  const inSchema = schema => schema === undefined || catalog.database === undefined || same(catalog.database, schema);
  const objectOf = (schema, name) => inSchema(schema) ? objects.find(({ item }) => same(item.name, name)) : undefined;
  const items = fromItems(tokens, statement);
  // The name of a table in a FROM, and not its schema.
  const placed = items.find(item => item.kind === 'table' && item.nameStart <= at && at <= item.nameEnd);
  if (placed) {
    if (at !== placed.nameEnd) return null;
    const schema = placed.nameEnd - placed.nameStart >= 2 ? tokens[placed.nameEnd - 2].value : undefined, found = objectOf(schema, tokens[at].value);
    return found ? { kind: found.kind, ...schema === undefined ? {} : { schema }, table: found.item.name } : null;
  }
  // Aliases, qualifiers and calls name no column.
  if (items.some(item => item.aliasIndex === at) || upper(tokens[at - 1]) === 'AS' || tokens[at + 1]?.kind === '.' || tokens[at + 1]?.kind === 'open') return null;
  const column = tokens[at].value;
  const columnOf = item => {
    if (item.kind !== 'table') return undefined;
    const schema = item.nameEnd - item.nameStart >= 2 ? tokens[item.nameEnd - 2].value : undefined, found = objectOf(schema, tokens[item.nameEnd].value);
    const known = found?.item.columns?.find(entry => same(entry.name, column));
    return known ? { kind: 'column', ...schema === undefined ? {} : { schema }, table: found.item.name, column: known.name } : undefined;
  };
  const around = items.filter(item => item.scope.start <= at && at <= item.scope.end).sort((a, b) => (a.scope.end - a.scope.start) - (b.scope.end - b.scope.start));
  if (tokens[at - 1]?.kind === '.') {
    // t.column or crate.column: the FROM item of that alias or table name, from the innermost query out.
    const qualifier = tokens[at - 2];
    if (!named(qualifier)) return null;
    // main.crate.id: a table that has no alias, in that schema.
    const schema = tokens[at - 3]?.kind === '.' ? tokens[at - 4] : undefined;
    if (tokens[at - 3]?.kind === '.' && (!named(schema) || tokens[at - 5]?.kind === '.')) return null;
    const inside = item => !schema || (item.nameEnd - item.nameStart >= 2 ? same(tokens[item.nameEnd - 2].value, schema.value) : inSchema(schema.value));
    const owner = around.find(item => item.aliasIndex >= 0 ? !schema && same(tokens[item.aliasIndex].value, qualifier.value) : item.kind === 'table' && same(tokens[item.nameEnd].value, qualifier.value) && inside(item));
    return owner ? columnOf(owner) ?? null : null;
  }
  // A bare column: the tables of the innermost query that has one with that column; two of them leave it unclear.
  for (const scope of [...new Set(around.map(item => item.scope))]) {
    const found = around.filter(item => item.scope === scope).map(columnOf).filter(Boolean);
    if (found.length) return found.length === 1 ? found[0] : null;
  }
  return null;
}

module.exports = { catalogObjectAt };
