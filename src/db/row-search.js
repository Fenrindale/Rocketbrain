'use strict';

const { qualifiedSqlName } = require('./object-reference');

const limits = { tables: 50, columns: 240, matchesPerColumn: 10, matches: 150, term: 128, totalMs: 12000, queryMs: 2000 };
const searchableType = /^(?:char|varchar|tinytext|text|mediumtext|longtext|enum|set|json|tinyint|smallint|mediumint|int|integer|bigint|decimal|numeric|float|double|real|date|datetime|timestamp|time|year)(?:\b|\()/i;
const systemSchemas = new Set(['information_schema', 'performance_schema', 'mysql', 'sys']);
const resultColumns = ['Schema', 'Table or View', 'Column', 'Primary Key Preview', 'Matching Value'];

function validateTerm(value) {
  if (typeof value !== 'string' || !value.trim() || Array.from(value).length > limits.term || value.includes('\0')) {
    return `Enter between 1 and ${limits.term} characters of search text.`;
  }
}

function availableObjects(catalog) {
  if (!catalog || !catalog.database || systemSchemas.has(catalog.database.toLowerCase())) return [];
  const stale = new Set((catalog.refresh?.staleObjects || []).map(item => item.name));
  return [...catalog.tables, ...catalog.views].filter(table => !stale.has(table.name) &&
    ['table', 'view'].includes(table.kind) && table.columns.some(column => searchableType.test(column.type)));
}

function matchQuery(schema, table, column, keys, caseSensitive, limit) {
  const quote = (...names) => qualifiedSqlName('mysql', ...names);
  const value = `CAST(${quote(column.name)} AS CHAR CHARACTER SET utf8mb4)`;
  const needle = 'CAST(? AS CHAR CHARACTER SET utf8mb4)';
  const compare = expression => (caseSensitive ? expression : `LOWER(${expression})`) + ' COLLATE utf8mb4_bin';
  const locate = `LOCATE(${compare(needle)}, ${compare(value)})`;
  const projectedKeys = keys.map(key => `LEFT(CAST(${quote(key.name)} AS CHAR CHARACTER SET utf8mb4), 128)`);
  return `SELECT ${[`SUBSTRING(${value}, GREATEST(1, ${locate} - 80), 240)`, ...projectedKeys].join(', ')} ` +
    `FROM ${quote(schema, table.name)} WHERE ${locate} > 0` +
    (keys.length ? ` ORDER BY ${keys.map(key => quote(key.name)).join(', ')}` : '') + ` LIMIT ${limit}`;
}

async function searchDatabaseRows(query, catalog, { term, tables, caseSensitive = false }, assertCurrent) {
  const error = validateTerm(term);
  if (error) throw Error(error);
  if (typeof caseSensitive !== 'boolean') throw Error('Choose whether to match case.');
  const available = availableObjects(catalog);
  if (tables !== undefined && (!Array.isArray(tables) || !tables.length || tables.length > limits.tables ||
      new Set(tables).size !== tables.length || tables.some(name => !available.some(table => table.name === name)))) {
    throw Error('Choose searchable tables from the current database.');
  }
  const scope = tables ? available.filter(table => tables.includes(table.name)) : available;
  const started = performance.now();
  const coverage = { tables: scope.length, searchedColumns: 0, unavailable: 0,
    limited: scope.length > limits.tables, truncated: false, timedOut: false };
  const rows = [];
  loops: for (const table of scope.slice(0, limits.tables)) {
    const primary = table.columns.filter(column => column.primaryKey);
    const keys = primary.length > 8 || primary.some(column => !searchableType.test(column.type)) ? [] : primary;
    for (const column of table.columns.filter(column => searchableType.test(column.type))) {
      assertCurrent();
      if (rows.length >= limits.matches || coverage.searchedColumns + coverage.unavailable >= limits.columns) {
        coverage.limited = true;
        break loops;
      }
      const remaining = limits.totalMs - (performance.now() - started);
      if (remaining < 1) {
        coverage.timedOut = true;
        break loops;
      }
      const count = Math.min(limits.matches - rows.length, limits.matchesPerColumn);
      let result;
      try {
        result = await query(matchQuery(catalog.database, table, column, keys, caseSensitive, count + 1),
          [term, term], { maxRows: count + 1, timeoutMs: Math.min(limits.queryMs, Math.ceil(remaining)) });
      } catch (error) {
        assertCurrent();
        if (error?.code === 'ROCKETBRAIN_TIMEOUT' || error?.fatal) {
          coverage.timedOut = error.code === 'ROCKETBRAIN_TIMEOUT';
          coverage.unavailable++;
          break loops;
        }
        coverage.unavailable++;
        continue;
      }
      assertCurrent();
      coverage.searchedColumns++;
      coverage.truncated ||= result.truncated || result.rows.length > count;
      for (const [value, ...locator] of result.rows.slice(0, count)) {
        const keyPreview = keys.length ? JSON.stringify(Object.fromEntries(keys.map((key, index) => [key.name, locator[index]]))) : null;
        rows.push([catalog.database, table.name, column.name, keyPreview, value]);
      }
    }
  }
  return { columns: resultColumns, rows, rowCount: rows.length, truncated: coverage.truncated,
    warningCount: Number(coverage.limited) + Number(coverage.timedOut) + coverage.unavailable,
    durationMs: performance.now() - started, coverage };
}

module.exports = { limits, validateTerm, availableObjects, searchDatabaseRows };
