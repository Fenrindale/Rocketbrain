'use strict';

const { statementRanges, sourceLayout, LIMITS } = require('./sql-analysis');
const { insertTarget } = require('./sql-insert-target');
const { valueRows } = require('./sql-insert-inspections');

const MAX_STATEMENTS = 100;
const MAX_HINTS = 400;

const symbol = (token, value) => token?.kind === 'symbol' && token.value === value;
const word = (token, value) => token?.kind === 'word' && token.upper === value;

function splitValues(tokens, first, end) {
  const result = [];
  let start = first;
  for (let at = first; at < end; at++) {
    if (symbol(tokens[at], '(') && Number.isInteger(tokens[at].close) && tokens[at].close < end) {
      at = tokens[at].close;
    } else if (symbol(tokens[at], ',')) {
      result.push([start, at]);
      start = at + 1;
    }
  }
  result.push([start, end]);
  return result;
}

function insertValueColumnHints(text, catalog) {
  if (typeof text !== 'string' || Buffer.byteLength(text) > LIMITS.bytes ||
      !catalog || !['mysql', 'mariadb'].includes(catalog.dialect) ||
      catalog.scope !== 'database' || catalog.visibility !== 'current-account' ||
      catalog.semanticContextObserved !== true || !Array.isArray(catalog.sqlMode) ||
      typeof catalog.tableNameCaseSensitive !== 'boolean' ||
      catalog.coverage?.tables !== 'loaded' || catalog.coverage?.columns !== 'loaded') return [];
  const options = { dialect: catalog.dialect, database: catalog.database,
    sqlMode: catalog.sqlMode, tableNameCaseSensitive: catalog.tableNameCaseSensitive,
    catalogComplete: true };
  const split = statementRanges(text, options);
  if (split.unknown.length || split.statements.length > MAX_STATEMENTS) return [];
  const hints = [];
  for (const statement of split.statements) {
    const source = text.slice(statement.start, statement.end);
    let tokens;
    try { tokens = sourceLayout(source, options).tokens; }
    catch { continue; }
    if (!word(tokens[0], 'INSERT')) continue;
    const target = insertTarget(tokens, catalog, options);
    if (!target || !word(tokens[target.source], 'VALUES') || !target.columns.length ||
        !target.columns.every(column => typeof column.name === 'string' && column.name.length <= 64)) continue;
    let end = tokens.length;
    if (symbol(tokens[end - 1], ';')) end--;
    const rows = valueRows(tokens, target.source + 1, end, catalog.dialect === 'mariadb',
      (first, last) => splitValues(tokens, first, last));
    if (!rows?.length || rows.length > MAX_HINTS ||
        rows.some(row => row.values.length !== target.columns.length) ||
        rows.length * target.columns.length > MAX_HINTS - hints.length) continue;
    for (const row of rows) {
      row.values.forEach(([first], index) => hints.push({
        offset: statement.start + tokens[first].start, label: target.columns[index].name + ':'
      }));
    }
  }
  return hints;
}

module.exports = { insertValueColumnHints };
