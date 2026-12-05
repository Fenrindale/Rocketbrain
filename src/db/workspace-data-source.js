'use strict';

// A bounded, session-local implementation of DataGrip's Workspace reference
// syntax. Remote statements run through saved MySQL/MariaDB profiles in forced
// read-only mode; only their bounded results enter the in-memory SQL engine.
const { sourceTokens } = require('./sql-analysis');
const { validateQuery } = require('./sql-policy');

const MAX_SQL_BYTES = 32 * 1024;
const MAX_REMOTE_ROWS = 500;
const MAX_RESULT_ROWS = 500;
const MAX_RESULT_BYTES = 4 * 1024 * 1024;
const MAX_REFERENCES = 2;
const identifier = /^[A-Za-z_][A-Za-z0-9_$]{0,63}$/;
const quoteMysql = value => '`' + value.replaceAll('`', '``') + '`';
const quoteMemory = value => '"' + value.replaceAll('"', '""') + '"';

function fail(message) {
  return Object.assign(new Error(message), { code: 'ROCKETBRAIN_WORKSPACE_DATA_SOURCE' });
}

function readName(sql, at) {
  const match = /^[A-Za-z_][A-Za-z0-9_$]{0,63}/.exec(sql.slice(at));
  if (!match) throw fail('Use a simple data source, database, schema or table name after #.');
  return { value: match[0], end: at + match[0].length };
}

function readArgument(sql, at, macro) {
  let i = at;
  while (/\s/.test(sql[i] || '') && i < sql.length) i++;
  let value = '';
  if (sql.startsWith('$$', i)) {
    const end = sql.indexOf('$$', i + 2);
    if (end < 0) throw fail('Close the ' + macro + ' dollar-quoted argument with $$.');
    value = sql.slice(i + 2, end);
    i = end + 2;
  } else if (sql[i] === "'") {
    i++;
    let closed = false;
    for (; i < sql.length;) {
      if (sql[i] === "'") {
        if (sql[i + 1] === "'") { value += "'"; i += 2; continue; }
        i++; closed = true; break;
      }
      value += sql[i++];
    }
    if (!closed) throw fail('Close the ' + macro + ' single-quoted argument.');
  } else throw fail('Use a single-quoted or $$-quoted ' + macro + ' argument.');
  while (/\s/.test(sql[i] || '') && i < sql.length) i++;
  if (sql[i] !== ')') throw fail('Close the ' + macro + ' argument with ).');
  if (!value.trim() || Buffer.byteLength(value) > 8192 || value.includes('\0')) {
    throw fail('Use a nonempty ' + macro + ' argument of at most 8 KiB.');
  }
  return { value, end: i + 1 };
}

function parseReference(sql, start) {
  let at = start + 1;
  const first = readName(sql, at);
  const source = first.value;
  at = first.end;
  const path = [];
  let filter;
  let query;
  while (sql[at] === '.') {
    at++;
    if (sql[at] === '#') {
      at++;
      const macro = readName(sql, at);
      at = macro.end;
      if (sql[at] !== '(') throw fail('Use #filter(...) or #query(...) after the data source path.');
      const argument = readArgument(sql, at + 1, macro.value);
      at = argument.end;
      if (macro.value === 'filter' && path.length >= 1) filter = argument.value;
      else if (macro.value === 'query' && path.length <= 2) query = argument.value;
      else throw fail('Place #filter after a table or #query after a data source or schema.');
      break;
    }
    const part = readName(sql, at);
    path.push(part.value);
    at = part.end;
    if (path.length > 3) throw fail('Use at most database.schema.table after the data source.');
  }
  if (!query && !path.length) throw fail('Add a table or #query(...) after the data source.');
  if (query && path.length > 2) throw fail('Place #query after a data source, database or schema.');
  if (sql[at] === '.' || sql[at] === '#') throw fail('The Workspace reference has an unsupported suffix.');
  return { source, path, filter, query, start, end: at };
}

function skipQuoted(sql, at, marker) {
  let i = at + 1;
  for (; i < sql.length; i++) {
    if (sql[i] === marker) {
      if (sql[i + 1] === marker) { i++; continue; }
      return i + 1;
    }
  }
  throw fail('Close the quoted SQL text before running the Workspace query.');
}

function workspaceStatementAt(text, offset) {
  if (typeof text !== 'string' || !Number.isInteger(offset) || offset < 0 || offset > text.length) {
    throw fail('Choose a current Workspace SQL statement.');
  }
  const ranges = [];
  let start = 0;
  for (let i = 0; i < text.length;) {
    if (text.startsWith('--', i) && /\s|$/.test(text[i + 2] || '')) {
      const end = text.indexOf('\n', i + 2);
      i = end < 0 ? text.length : end + 1; continue;
    }
    if (text.startsWith('/*', i)) {
      const end = text.indexOf('*/', i + 2);
      if (end < 0) throw fail('Close the SQL block comment.');
      i = end + 2; continue;
    }
    if (text.startsWith('$$', i)) {
      const end = text.indexOf('$$', i + 2);
      if (end < 0) throw fail('Close the dollar-quoted Workspace argument.');
      i = end + 2; continue;
    }
    if (["'", '"', '`'].includes(text[i])) { i = skipQuoted(text, i, text[i]); continue; }
    if (text[i] === ';') { ranges.push({ start, end: i + 1 }); start = ++i; continue; }
    i++;
  }
  ranges.push({ start, end: text.length });
  const selected = ranges.find(range => offset >= range.start && offset < range.end) || ranges.at(-1);
  const candidate = text.slice(selected.start, selected.end);
  if (candidate.trim()) return candidate;
  const previous = ranges.slice(0, ranges.indexOf(selected)).reverse().find(range => text.slice(range.start, range.end).trim());
  return previous ? text.slice(previous.start, previous.end) : candidate;
}

function parseWorkspaceSelect(sql) {
  if (typeof sql !== 'string' || !sql.trim() || sql.includes('\0') || Buffer.byteLength(sql) > MAX_SQL_BYTES) {
    throw fail('Enter one Workspace SELECT of at most 32 KiB.');
  }
  const references = [];
  let rewritten = '', last = 0;
  for (let i = 0; i < sql.length;) {
    if (sql.startsWith('--', i) && /\s|$/.test(sql[i + 2] || '')) {
      const end = sql.indexOf('\n', i + 2);
      i = end < 0 ? sql.length : end + 1; continue;
    }
    if (sql.startsWith('/*', i)) {
      const end = sql.indexOf('*/', i + 2);
      if (end < 0) throw fail('Close the SQL block comment.');
      i = end + 2; continue;
    }
    if (["'", '"', '`'].includes(sql[i])) { i = skipQuoted(sql, i, sql[i]); continue; }
    if (sql[i] !== '#') { i++; continue; }
    if (references.length >= MAX_REFERENCES) throw fail('Use at most two Workspace references in one query.');
    const reference = parseReference(sql, i);
    reference.memoryTable = '__rb_workspace_' + references.length;
    rewritten += sql.slice(last, i) + quoteMemory(reference.memoryTable);
    references.push(reference);
    i = last = reference.end;
  }
  rewritten += sql.slice(last);
  if (!references.length) throw fail('Reference at least one saved data source with #data_source.table.');
  const tokens = sourceTokens(rewritten, { sqlMode: ['NO_BACKSLASH_ESCAPES', 'ANSI_QUOTES'] });
  if (tokens[0]?.upper !== 'SELECT') throw fail('Workspace query execution currently supports SELECT only.');
  const terminator = tokens.findIndex(token => token.value === ';');
  if (terminator >= 0 && terminator !== tokens.length - 1) throw fail('Run one Workspace SELECT at a time.');
  if (tokens.some(token => token.kind === 'word' && ['INTO', 'OUTFILE', 'DUMPFILE', 'RECURSIVE'].includes(token.upper))) {
    throw fail('Workspace SELECT does not support output files or recursive queries.');
  }
  return { sql: rewritten.replace(/;\s*$/, ''), references };
}

function namespaceOf(reference, catalog) {
  const path = reference.query ? reference.path : reference.path.slice(0, -1);
  const database = catalog?.database;
  if (typeof database !== 'string' || !database || !identifier.test(database)) {
    throw fail('The selected MySQL/MariaDB profile has no usable database.');
  }
  if (path.length === 1 && path[0].toLowerCase() !== database.toLowerCase() ||
      path.length === 2 && (path[0].toLowerCase() !== database.toLowerCase() || path[1].toLowerCase() !== database.toLowerCase())) {
    throw fail('This MySQL/MariaDB Workspace source currently reads its configured database only.');
  }
  return database;
}

function filterSql(condition, columns) {
  const tokens = sourceTokens(condition, { sqlMode: ['NO_BACKSLASH_ESCAPES', 'ANSI_QUOTES'] });
  let i = 0;
  const parts = [], values = [];
  const consume = value => {
    if (tokens[i]?.upper === value || tokens[i]?.value === value) { i++; return true; }
    return false;
  };
  do {
    const column = tokens[i++];
    if (!column || !['word', 'identifier'].includes(column.kind) || !identifier.test(column.value)) {
      throw fail('#filter supports simple column predicates joined with AND.');
    }
    const observed = columns.filter(item => item.name.toLowerCase() === column.value.toLowerCase());
    if (observed.length !== 1 || !identifier.test(observed[0].name)) throw fail('#filter column is missing or ambiguous.');
    const name = quoteMysql(observed[0].name);
    if (consume('IS')) {
      const not = consume('NOT') ? ' NOT' : '';
      if (!consume('NULL')) throw fail('#filter supports IS [NOT] NULL.');
      parts.push(name + ' IS' + not + ' NULL');
    } else {
      const operator = tokens[i++]?.value;
      if (!['=', '<>', '!=', '<', '<=', '>', '>='].includes(operator)) throw fail('#filter supports a comparison operator.');
      const minus = consume('-');
      const value = tokens[i++];
      if (value?.kind === 'number' && /^\d{1,20}(?:\.\d{1,12})?$/.test(value.value)) {
        values.push((minus ? '-' : '') + value.value);
        parts.push(name + ' ' + operator + ' CAST(? AS DECIMAL(65,12))');
      } else if (!minus && value?.kind === 'string' && value.value.length <= 1024 && !/[\x00-\x1f]/.test(value.value)) {
        values.push(value.value);
        parts.push(name + ' ' + operator + ' ?');
      } else throw fail('#filter uses a bounded number or single-quoted text value.');
    }
    if (parts.length > 8) throw fail('#filter supports up to eight predicates.');
  } while (consume('AND'));
  if (i !== tokens.length) throw fail('#filter supports simple predicates joined with AND.');
  return { sql: parts.join(' AND '), values };
}

function selectProfile(reference, profiles) {
  const matching = profiles.filter(row => row.profile?.name.toLowerCase() === reference.source.toLowerCase());
  if (matching.length !== 1) throw fail('Workspace data source ' + reference.source + ' is missing or ambiguous.');
  return { id: matching[0].id, revision: matching[0].revision, label: matching[0].profile.name };
}

async function readSourceReference(reference, db, guard) {
  const catalog = await db.metadata();
  guard();
  const database = namespaceOf(reference, catalog);
  let sql, values = [];
  if (reference.query) {
    const inner = reference.query.trim().replace(/;\s*$/, '');
    validateQuery(inner, { readOnly: true });
    if (!/^SELECT\b/i.test(inner)) throw fail('#query currently supports a read-only SELECT.');
    sql = 'SELECT * FROM (' + inner + ') AS ' + quoteMysql('__rb_workspace_query') + ' LIMIT ' + (MAX_REMOTE_ROWS + 1);
  } else {
    const tableName = reference.path.at(-1);
    const matches = [...(catalog.tables || []), ...(catalog.views || [])].filter(item =>
      catalog.tableNameCaseSensitive === false ? item.name.toLowerCase() === tableName.toLowerCase() : item.name === tableName);
    if (matches.length !== 1 || !['table', 'view'].includes(matches[0].kind) || !identifier.test(matches[0].name)) {
      throw fail('Choose a visible table or view in ' + database + '.');
    }
    const filter = reference.filter ? filterSql(reference.filter, matches[0].columns || []) : null;
    if (filter) values = filter.values;
    sql = 'SELECT * FROM ' + quoteMysql(database) + '.' + quoteMysql(matches[0].name) +
      (filter ? ' WHERE ' + filter.sql : '') + ' LIMIT ' + (MAX_REMOTE_ROWS + 1);
  }
  const result = await db.query(sql, { values, maxRows: MAX_REMOTE_ROWS + 1, timeoutMs: 10000 });
  guard();
  if (result.truncated || result.rows?.length > MAX_REMOTE_ROWS) {
    throw fail('The source exceeds 500 rows. Add #filter or a bounded #query.');
  }
  if (!Array.isArray(result.columns) || result.columns.length < 1 || result.columns.length > 64 ||
      result.columns.some(name => typeof name !== 'string' || !name || name.length > 128) ||
      new Set(result.columns.map(name => name.toLowerCase())).size !== result.columns.length) {
    throw fail('The source result needs 1–64 distinct, named columns.');
  }
  if (Buffer.byteLength(JSON.stringify(result.rows)) > MAX_RESULT_BYTES) throw fail('The source result exceeds 4 MiB.');
  return result;
}

function memoryValue(value, type) {
  if (value === null) return null;
  if ([1, 2, 3, 8, 9].includes(type)) {
    if (!/^-?\d+$/.test(String(value)) || !Number.isSafeInteger(Number(value))) {
      throw fail('The in-memory Workspace engine cannot safely represent an out-of-range integer.');
    }
    return Number(value);
  }
  if (type === 246) {
    if (!/^-?\d+$/.test(String(value)) || !Number.isSafeInteger(Number(value))) {
      throw fail('The in-memory Workspace engine cannot safely represent this DECIMAL value.');
    }
    return Number(value);
  }
  if ([4, 5].includes(type)) {
    if (!Number.isFinite(Number(value))) throw fail('The in-memory Workspace engine cannot safely represent this numeric value.');
    return Number(value);
  }
  return typeof value === 'string' ? value : String(value);
}

function evaluateInMemory(SQL, parsed, data) {
  const db = new SQL.Database();
  try {
    for (let index = 0; index < data.length; index++) {
      const reference = parsed.references[index], result = data[index];
      db.run('CREATE TABLE ' + quoteMemory(reference.memoryTable) + ' (' +
        result.columns.map(name => quoteMemory(name)).join(', ') + ')');
      const statement = db.prepare('INSERT INTO ' + quoteMemory(reference.memoryTable) + ' VALUES (' +
        result.columns.map(() => '?').join(', ') + ')');
      try {
        for (const row of result.rows) statement.run(row.map((value, column) => memoryValue(value, result.fields?.[column]?.type)));
      } finally { statement.free(); }
    }
    db.run('PRAGMA query_only = ON');
    const statement = db.prepare(parsed.sql);
    try {
      const columns = statement.getColumnNames();
      if (!columns.length || columns.length > 64) throw fail('Workspace SELECT needs 1–64 result columns.');
      const rows = [];
      let bytes = 0;
      while (statement.step()) {
        if (rows.length >= MAX_RESULT_ROWS) throw fail('The Workspace result exceeds 500 rows. Add LIMIT or a source filter.');
        const row = statement.get();
        bytes += Buffer.byteLength(JSON.stringify(row));
        if (bytes > MAX_RESULT_BYTES) throw fail('The Workspace result exceeds 4 MiB.');
        rows.push(row);
      }
      return { columns: columns.map(name => ({ name, type: 'Workspace value' })), rows,
        rowCount: rows.length, truncated: false, durationMs: 0, crossServerSnapshot: false };
    } finally { statement.free(); }
  } finally { db.close(); }
}

async function executeWorkspaceSelect(sql, { profiles, withProfile, loadSql = () => require('sql.js')() }, guard = () => {}) {
  const parsed = parseWorkspaceSelect(sql);
  const selected = parsed.references.map(reference => selectProfile(reference, profiles));
  const data = [];
  for (let i = 0; i < parsed.references.length; i++) {
    guard();
    data.push(await withProfile(selected[i], async ({ db, guard: sourceGuard }) =>
      readSourceReference(parsed.references[i], db, () => { sourceGuard(); guard(); })));
  }
  guard();
  const SQL = await loadSql();
  guard();
  return evaluateInMemory(SQL, parsed, data);
}

module.exports = { parseWorkspaceSelect, workspaceStatementAt, executeWorkspaceSelect, filterSql, evaluateInMemory, MAX_REMOTE_ROWS };
