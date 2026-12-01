'use strict';

const { qualifiedSqlName } = require('./object-reference');

const limits = { tables: 50, columns: 240, matchesPerColumn: 10, matches: 150, term: 128, totalMs: 12000, queryMs: 2000 };
const searchableType = /^(?:char|varchar|tinytext|text|mediumtext|longtext|enum|set|json|tinyint|smallint|mediumint|int|integer|bigint|decimal|numeric|float|double|real|date|datetime|timestamp|time|year)(?:\b|\()/i;
const textType = /^(?:char|varchar|tinytext|text|mediumtext|longtext|enum|set)(?:\b|\()/i;
const numericType = /^(?:tinyint|smallint|mediumint|int|integer|bigint|decimal|numeric|float|double|real)(?:\b|\()/i;
const matchModes = new Set(['contains', 'startsWith', 'endsWith', 'matches', 'likePattern']);
const columnScopes = new Set(['supported', 'text', 'numeric', 'all', 'fullTextIndex']);
const systemSchemas = new Set(['information_schema', 'performance_schema', 'mysql', 'sys']);
const resultColumns = ['Schema', 'Table or View', 'Column', 'Primary Key Preview', 'Matching Value'];

function validateTerm(value) {
  if (typeof value !== 'string' || !value.trim() || Array.from(value).length > limits.term || value.includes('\0')) {
    return `Enter between 1 and ${limits.term} characters of search text.`;
  }
}

function indexedColumns(table) {
  const indexes = (table.indexes || []).filter(index => String(index.type).toUpperCase() === 'FULLTEXT');
  const supported = new Set(), unsupported = [];
  for (const index of indexes) {
    const [entry] = index.columns || [];
    const column = table.columns.find(item => item.name === entry?.name);
    if (index.columns?.length === 1 && entry?.prefixLength == null && column && textType.test(column.type)) {
      supported.add(column.name);
    } else unsupported.push(index.name);
  }
  return { columns: table.columns.filter(column => supported.has(column.name)), unsupported };
}

function searchableColumns(table, scope) {
  if (scope === 'fullTextIndex') return indexedColumns(table).columns;
  const match = scope === 'text' ? textType : scope === 'numeric' ? numericType : searchableType;
  return table.columns.filter(column => scope === 'all' ? typeof column.name === 'string' &&
    typeof column.type === 'string' : match.test(column.type));
}

function availableObjects(catalog, columnScope = 'supported') {
  if (!catalog || !catalog.database || systemSchemas.has(catalog.database.toLowerCase())) return [];
  if (!columnScopes.has(columnScope)) throw Error('Choose a supported column search scope.');
  const stale = new Set((catalog.refresh?.staleObjects || []).map(item => item.name));
  return [...catalog.tables, ...catalog.views].filter(table => !stale.has(table.name) &&
    ['table', 'view'].includes(table.kind) && searchableColumns(table, columnScope).length);
}

function matchQuery(schema, table, column, keys, { caseSensitive, matchMode, columnScope }, limit) {
  const quote = (...names) => qualifiedSqlName('mysql', ...names);
  const value = `CAST(${quote(column.name)} AS CHAR CHARACTER SET utf8mb4)`;
  const needle = 'CAST(? AS CHAR CHARACTER SET utf8mb4)';
  const compare = expression => (caseSensitive ? expression : `LOWER(${expression})`) + ' COLLATE utf8mb4_bin';
  const locate = `LOCATE(${compare(needle)}, ${compare(value)})`;
  let preview, predicate, values;
  if (columnScope === 'fullTextIndex') {
    preview = `LEFT(${value}, 240)`;
    predicate = `MATCH(${quote(column.name)}) AGAINST (? IN NATURAL LANGUAGE MODE)`;
    values = 1;
  } else if (matchMode === 'contains') {
    preview = `SUBSTRING(${value}, GREATEST(1, ${locate} - 80), 240)`;
    predicate = `${locate} > 0`;
    values = 2;
  } else {
    preview = `${matchMode === 'endsWith' ? 'RIGHT' : 'LEFT'}(${value}, 240)`;
    const subject = compare(value), pattern = compare(needle);
    if (matchMode === 'startsWith') predicate = `LEFT(${subject}, CHAR_LENGTH(${pattern})) = ${pattern}`;
    else if (matchMode === 'endsWith') predicate = `RIGHT(${subject}, CHAR_LENGTH(${pattern})) = ${pattern}`;
    else if (matchMode === 'matches') predicate = `${subject} = ${pattern}`;
    else predicate = `${subject} LIKE ${pattern}`;
    values = matchMode === 'startsWith' || matchMode === 'endsWith' ? 2 : 1;
  }
  const projectedKeys = keys.map(key => `LEFT(CAST(${quote(key.name)} AS CHAR CHARACTER SET utf8mb4), 128)`);
  return { sql: `SELECT ${[preview, ...projectedKeys].join(', ')} ` +
    `FROM ${quote(schema, table.name)} WHERE ${predicate}` +
    (keys.length ? ` ORDER BY ${keys.map(key => quote(key.name)).join(', ')}` : '') + ` LIMIT ${limit}`,
  values };
}

async function searchDatabaseRows(query, catalog, { term, tables, caseSensitive = false,
  matchMode = 'contains', columnScope = 'supported', maxMatchesPerTable }, assertCurrent) {
  const error = validateTerm(term);
  if (error) throw Error(error);
  if (typeof caseSensitive !== 'boolean') throw Error('Choose whether to match case.');
  if (!matchModes.has(matchMode)) throw Error('Choose a supported text matching mode.');
  if (!columnScopes.has(columnScope)) throw Error('Choose a supported column search scope.');
  if (maxMatchesPerTable !== undefined && (!Number.isSafeInteger(maxMatchesPerTable) ||
      maxMatchesPerTable < 1 || maxMatchesPerTable > limits.matches)) {
    throw Error(`Choose between 1 and ${limits.matches} matches per table or view.`);
  }
  if (columnScope === 'fullTextIndex') {
    if (catalog?.coverage?.indexes !== 'loaded') throw Error('Full-text index metadata is unavailable. Refresh the catalog before searching indexed columns.');
    if (caseSensitive || matchMode !== 'contains') {
      throw Error('Indexed full-text search uses server natural-language matching; case and text matching modes are unavailable.');
    }
  }
  const available = availableObjects(catalog, columnScope);
  if (tables !== undefined && (!Array.isArray(tables) || !tables.length || tables.length > limits.tables ||
      new Set(tables).size !== tables.length || tables.some(name => !available.some(table => table.name === name)))) {
    throw Error(columnScope === 'fullTextIndex' ? 'Choose tables with a supported single-column FULLTEXT index in the current database.' :
      'Choose searchable tables from the current database.');
  }
  const scope = tables ? available.filter(table => tables.includes(table.name)) : available;
  const started = performance.now();
  const fullTextCandidates = columnScope === 'fullTextIndex' ? availableObjects(catalog, 'text').filter(table =>
    tables === undefined || tables.includes(table.name)) : [];
  const coverage = { tables: scope.length, searchedColumns: 0, unavailable: 0,
    limited: scope.length > limits.tables, truncated: false, timedOut: false, tableCapsReached: 0,
    unsupportedFullTextIndexes: fullTextCandidates.reduce((sum, table) => sum + indexedColumns(table).unsupported.length, 0) };
  const rows = [];
  loops: for (const table of scope.slice(0, limits.tables)) {
    let tableMatches = 0;
    const primary = table.columns.filter(column => column.primaryKey);
    const keys = primary.length > 8 || primary.some(column => !searchableType.test(column.type)) ? [] : primary;
    for (const column of searchableColumns(table, columnScope)) {
      assertCurrent();
      if (maxMatchesPerTable !== undefined && tableMatches >= maxMatchesPerTable) {
        break;
      }
      if (rows.length >= limits.matches || coverage.searchedColumns + coverage.unavailable >= limits.columns) {
        coverage.limited = true;
        break loops;
      }
      const remaining = limits.totalMs - (performance.now() - started);
      if (remaining < 1) {
        coverage.timedOut = true;
        break loops;
      }
      const count = Math.min(limits.matches - rows.length, limits.matchesPerColumn,
        maxMatchesPerTable === undefined ? limits.matches : maxMatchesPerTable - tableMatches);
      let result;
      try {
        const matched = matchQuery(catalog.database, table, column, keys, { caseSensitive, matchMode, columnScope }, count + 1);
        result = await query(matched.sql, Array(matched.values).fill(term),
          { maxRows: count + 1, timeoutMs: Math.min(limits.queryMs, Math.ceil(remaining)) });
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
        tableMatches++;
      }
    }
    if (maxMatchesPerTable !== undefined && tableMatches >= maxMatchesPerTable) coverage.tableCapsReached++;
  }
  return { columns: resultColumns, rows, rowCount: rows.length, truncated: coverage.truncated,
    warningCount: Number(coverage.limited) + Number(coverage.timedOut) + coverage.unavailable + coverage.unsupportedFullTextIndexes,
    durationMs: performance.now() - started, coverage,
    options: { caseSensitive, matchMode, columnScope, maxMatchesPerTable: maxMatchesPerTable ?? null } };
}

module.exports = { limits, validateTerm, availableObjects, searchDatabaseRows };
