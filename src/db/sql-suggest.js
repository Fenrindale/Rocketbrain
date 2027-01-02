'use strict';

// What can stand at the caret of a SQL text, in the order of the completion popup of DataGrip 2026.3 (docs/desktop-04890-sql-completion.md):
// the columns of the tables that the statement names, tables, aliases, conditions of a join, functions, and only the keywords that can
// follow. `catalog` is what the data source holds: { database, tables: [{ name, columns: [{ name, type }] }], views }.

const { lexemeAt, TRAITS } = require('./sql-lexis');
const { statementsFrom, statementEndBefore } = require('./query-execution-settings');
const { mysqlLike } = require('./sql-tree');
const { identifierFold, sameName, writeName } = require('./sql-names');
const { quoteName } = require('./grid-statements');
const { functionsOf } = require('./sql-type-hint');
const sqlite = require('./sqlite-functions');

const words = text => text.split(', ');
/** The keywords of each place, first those that DataGrip has first. `sqlite` and `mysql` are what the others do not have. */
const PLACES = {
  statement: { all: words('SELECT, VALUES, UPDATE, CREATE, INSERT, INSERT INTO, ALTER TABLE, BEGIN, COMMIT, CREATE INDEX, CREATE TABLE, CREATE UNIQUE INDEX, CREATE VIEW, DELETE, DROP INDEX, DROP TABLE, DROP VIEW, ROLLBACK, WITH'),
    sqlite: words('ANALYZE, ATTACH, BACKUP, CREATE TRIGGER, CREATE VIRTUAL TABLE, DETACH, DROP TRIGGER, END, EXPLAIN, PRAGMA, REINDEX, RELEASE, REPLACE, RESTORE, SAVEPOINT, VACUUM'),
    mysql: words('ANALYZE TABLE, CALL, CREATE DATABASE, CREATE EVENT, CREATE FUNCTION, CREATE PROCEDURE, CREATE TRIGGER, CREATE USER, DESCRIBE, DROP DATABASE, DROP EVENT, DROP FUNCTION, DROP PROCEDURE, DROP TRIGGER, EXPLAIN, GRANT, KILL, LOAD DATA, LOCK TABLES, OPTIMIZE TABLE, REPLACE, REVOKE, SAVEPOINT, SET, SHOW, START TRANSACTION, TRUNCATE, UNLOCK TABLES, USE'),
    other: words('CALL, CREATE FUNCTION, CREATE PROCEDURE, CREATE SCHEMA, CREATE SEQUENCE, CREATE TRIGGER, DROP FUNCTION, DROP PROCEDURE, DROP SCHEMA, DROP SEQUENCE, DROP TRIGGER, EXPLAIN, GRANT, MERGE INTO, REVOKE, SAVEPOINT, SET, TRUNCATE TABLE') },
  value: { all: words('CASE, DEFAULT, FALSE, NOT, NULL, TRUE'), sqlite: words('BINARY, DATE, TIME, TIMESTAMP, UNKNOWN'), mysql: words('BINARY, DATE, INTERVAL, TIME, TIMESTAMP'), other: words('DATE, INTERVAL, TIME, TIMESTAMP') },
  choice: { all: words('ALL, DISTINCT') },
  afterTable: { all: words('WHERE, LEFT JOIN, AS, RIGHT JOIN, CROSS JOIN, EXCEPT, FULL JOIN, FULL OUTER JOIN, GROUP BY, INNER JOIN, INTERSECT, JOIN, LEFT OUTER JOIN, LIMIT, NATURAL, ORDER BY, RIGHT OUTER JOIN, UNION'), sqlite: words('INDEXED BY, NOT INDEXED, WINDOW'), mysql: words('FOR UPDATE, FORCE INDEX, IGNORE INDEX, PARTITION, STRAIGHT_JOIN, USE INDEX, WINDOW'), other: words('FETCH FIRST, FOR UPDATE, OFFSET, WINDOW') },
  afterValue: { all: words('IS, AND, IN, OR, NOT NULL, NOT, BETWEEN, COLLATE, EXCEPT, GROUP BY, INTERSECT, IS NOT NULL, IS NULL, LIKE, LIMIT, NOT BETWEEN, NOT IN, ORDER BY, UNION'), sqlite: words('->, ->>, GLOB, ISNULL, MATCH, NOTNULL, REGEXP, WINDOW'), mysql: words('->, ->>, DIV, MEMBER OF, MOD, REGEXP, RLIKE, SOUNDS LIKE, WINDOW, XOR'), other: words('FETCH FIRST, OFFSET, SIMILAR TO, WINDOW') },
  afterOrder: { all: words('ASC, DESC, IS, AND, NOT NULL, NOT, BETWEEN, COLLATE, IN, IS NOT NULL, IS NULL, LIKE, LIMIT, NOT BETWEEN, NOT IN, OR'), sqlite: words('->, ->>, GLOB, ISNULL, MATCH, NOTNULL, NULLS FIRST, NULLS LAST, REGEXP'), other: words('FETCH FIRST, NULLS FIRST, NULLS LAST, OFFSET') },
  afterGroup: { all: words('HAVING') }, updating: { all: words('OR') },
  column: { all: words('AS, FROM') }, set: { all: words('WHERE') }, limit: { all: words('OFFSET') }, join: { all: words('ON, USING') },
  create: { all: words('INDEX, TABLE, VIEW, TRIGGER, UNIQUE INDEX'), sqlite: words('TEMP, TEMPORARY, VIRTUAL TABLE'), mysql: words('DATABASE, EVENT, FULLTEXT INDEX, FUNCTION, OR REPLACE VIEW, PROCEDURE, SPATIAL INDEX, TEMPORARY TABLE, USER'), other: words('FUNCTION, OR REPLACE, PROCEDURE, SCHEMA, SEQUENCE, TEMPORARY TABLE') },
  drop: { all: words('INDEX, TABLE, VIEW, TRIGGER'), mysql: words('DATABASE, EVENT, FUNCTION, PROCEDURE, TEMPORARY TABLE, USER'), other: words('FUNCTION, PROCEDURE, SCHEMA, SEQUENCE') },
  alter: { all: words('TABLE'), mysql: words('DATABASE, EVENT, FUNCTION, PROCEDURE, USER, VIEW'), other: words('FUNCTION, INDEX, SCHEMA, SEQUENCE, VIEW') },
  alterTable: { all: words('DROP, ADD, RENAME, RENAME TO'), mysql: words('ALTER, CHANGE, COMMENT, CONVERT TO CHARACTER SET, ENGINE, MODIFY, ORDER BY'), other: words('ALTER') },
  insert: { all: words('INTO'), sqlite: words('OR'), mysql: words('IGNORE') }, inserted: { all: words('SELECT, VALUES, WITH, DEFAULT VALUES'), mysql: words('SET') }, query: { all: words('SELECT, VALUES, WITH') },
  type: { sqlite: words('ANY, BLOB, INT, INTEGER, REAL, TEXT'), mysql: words('BIGINT, BINARY, BIT, BLOB, BOOLEAN, CHAR, DATE, DATETIME, DECIMAL, DOUBLE, ENUM, FLOAT, INT, JSON, LONGBLOB, LONGTEXT, MEDIUMINT, MEDIUMTEXT, SET, SMALLINT, TEXT, TIME, TIMESTAMP, TINYINT, UNSIGNED, VARBINARY, VARCHAR, YEAR'), other: words('BIGINT, BOOLEAN, CHAR, DATE, DECIMAL, DOUBLE PRECISION, INTEGER, NUMERIC, REAL, SMALLINT, TEXT, TIME, TIMESTAMP, VARCHAR') },
  constraint: { all: words('NOT NULL, UNIQUE, COLLATE, DEFAULT, AS, CHECK, CONSTRAINT, FOREIGN KEY, GENERATED ALWAYS AS, NULL, PRIMARY KEY, REFERENCES'), mysql: words('AUTO_INCREMENT, COMMENT, INVISIBLE') },
  when: { all: words('WHEN') }, then: { all: words('THEN') }, else: { all: words('WHEN, ELSE, END') }, end: { all: words('END') }, by: { all: words('BY') }, from: { all: words('FROM') }, key: { all: words('KEY') }, joinWord: { all: words('JOIN, OUTER JOIN') }, updated: { all: words('SET') },
  is: { all: words('NOT, NULL, NOT NULL'), sqlite: words('DISTINCT FROM, NOT DISTINCT FROM'), other: words('DISTINCT FROM, FALSE, NOT DISTINCT FROM, TRUE') }, not: { all: words('BETWEEN, EXISTS, IN, LIKE, NULL'), sqlite: words('GLOB, MATCH, REGEXP'), mysql: words('REGEXP, RLIKE') }, union: { all: words('ALL, SELECT, VALUES') },
  pragma: { sqlite: words('analysis_limit, application_id, auto_vacuum, automatic_index, busy_timeout, cache_size, cache_spill, case_sensitive_like, cell_size_check, checkpoint_fullfsync, collation_list, compile_options, data_version, database_list, defer_foreign_keys, encoding, foreign_key_check, foreign_key_list, foreign_keys, freelist_count, fullfsync, function_list, hard_heap_limit, ignore_check_constraints, incremental_vacuum, index_info, index_list, index_xinfo, integrity_check, journal_mode, journal_size_limit, locking_mode, max_page_count, mmap_size, module_list, optimize, page_count, page_size, pragma_list, query_only, quick_check, read_uncommitted, recursive_triggers, reverse_unordered_selects, schema_version, secure_delete, shrink_memory, soft_heap_limit, stats, synchronous, table_info, table_list, table_xinfo, temp_store, threads, trusted_schema, user_version, wal_autocheckpoint, wal_checkpoint') }
};
/** Keywords that end a name: they are never the alias of a table. */
const ENDS = new Set('WHERE GROUP ORDER HAVING LIMIT OFFSET FETCH JOIN LEFT RIGHT INNER OUTER CROSS FULL NATURAL STRAIGHT_JOIN ON USING SET VALUES SELECT UNION INTERSECT EXCEPT MINUS FOR WINDOW RETURNING WHEN AND OR INDEXED NOT AS USE FORCE IGNORE PARTITION DEFAULT WITH'.split(' '));
const OPERATORS = new Set('AND OR NOT LIKE IN BETWEEN GLOB REGEXP RLIKE MATCH DIV MOD XOR SELECT DISTINCT ALL WHERE HAVING ON BY WHEN THEN ELSE CASE RETURNING ESCAPE INTERVAL'.split(' ')), CONSTANTS = new Set('NULL TRUE FALSE END CURRENT_DATE CURRENT_TIME CURRENT_TIMESTAMP DEFAULT UNKNOWN'.split(' '));
const NO_BLANK = new Set(['NULL', 'TRUE', 'FALSE', 'END', 'IS NULL', 'IS NOT NULL', 'NOT NULL', 'ISNULL', 'NOTNULL', 'DEFAULT', 'UNKNOWN', '*']);

/** The names, words, numbers, texts and signs of a statement; a quoted name without its quotes. */
function sqlWords(sql, dialect) {
  const found = [];
  for (let at = 0; at < sql.length;) {
    const skip = lexemeAt(sql, at, dialect), sign = sql[at];
    if (skip) {
      if (skip.kind === 'quote' && '"`['.includes(sign)) { const close = sign === '[' ? ']' : sign; found.push({ name: sql.slice(at + 1, skip.closed === false ? skip.end : skip.end - 1).replaceAll(close + close, close), isQuoted: true, start: at, end: skip.end }); }
      else if (skip.kind === 'quote') found.push({ isValue: true, start: at, end: skip.end });
      at = skip.end; continue;
    }
    const word = /^[\p{L}_][\p{L}\p{N}_$]*/u.exec(sql.slice(at, at + 200))?.[0], number = word ? undefined : /^(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?/iu.exec(sql.slice(at, at + 60))?.[0];
    if (word) { found.push({ name: word, word: word.toUpperCase(), start: at, end: at + word.length }); at += word.length; } else if (number) { found.push({ isValue: true, start: at, end: at + number.length }); at += number.length; } else { if (/\S/u.test(sign)) found.push({ sign, start: at, end: at + 1 }); at++; }
  }
  return found;
}

function statementAround(text, offset, dialect) {
  // Only as much of a long console is read as lies before the statement at the caret. MySQL reads a backslash in a text as the
  // rough reading below does.
  const options = { dialect, noBackslashEscapes: false };
  try { const near = statementsFrom(text, offset, options).next().value; return near && offset >= near.start ? near : { start: offset, end: offset, from: statementEndBefore(text, offset, options) }; }
  catch {
    let start = Object.hasOwn(TRAITS, dialect) ? statementEndBefore(text, offset, options) : 0; for (let at = start; at < text.length;) { const skip = lexemeAt(text, at, dialect); if (!skip && text[at] === ';') { if (at >= offset) return { start, end: at }; start = at + 1; } at = skip ? skip.end : at + 1; }
    return { start, end: text.length };
  }
}

/** The queries of a statement as ranges of its words: each bracket that holds a SELECT, and the statement itself, the inmost first. */
function levelsAt(list, caret) {
  const open = [], found = []; for (let at = 0; at < list.length; at++) { if (list[at].sign === '(') open.push(at); else if (list[at].sign === ')') { const from = open.pop(); if (from !== undefined && list[from].end <= caret && caret <= list[at].start) found.push([from + 1, at]); } }
  for (const from of open.reverse()) if (list[from].end <= caret) found.push([from + 1, list.length]); found.push([0, list.length]);
  return found.sort((a, b) => a[1] - a[0] - b[1] + b[0]);
}

/** The columns a query gives, by their names: [{ name, type }]. */
function givenColumns(list, from, to, known) {
  const select = list.findIndex((item, at) => at >= from && at < to && item.word === 'SELECT'); if (select < 0) return []; const found = []; let start = select + 1, depth = 0; if (['DISTINCT', 'ALL'].includes(list[start]?.word)) start++; const used = tablesOf(list, from, to, known);
  const take = end => { const part = list.slice(start, end), last = part.at(-1); if (!last) return; if (last.sign === '*') { const owner = part.at(-3)?.name; found.push(...used.filter(item => !owner || sameName(item.alias, owner)).flatMap(item => item.columns)); } else if (last.name !== undefined && !CONSTANTS.has(last.word)) found.push({ name: last.name, type: part.length === 1 || part.at(-2)?.sign === '.' ? used.flatMap(item => item.columns).find(column => sameName(column.name, last.name))?.type ?? '' : '' }); start = end + 1; };
  for (let at = start; at <= to; at++) { const item = list[at]; if (at === to || !depth && ['FROM', 'WHERE', 'UNION', 'LIMIT', 'ORDER', 'GROUP'].includes(item?.word)) { take(at); break; } if (item.sign === '(') depth++; else if (item.sign === ')') depth--; else if (item.sign === ',' && !depth) take(at); }
  return found;
}

/** The tables between two words of a statement, with their aliases and columns, without those of queries inside. */
function tablesOf(list, from, to, known, isMysql = false) {
  const found = [], name = at => at < to && list[at]?.name !== undefined && (list[at].isQuoted || !ENDS.has(list[at].word)) ? list[at].name : undefined; let depth = 0;
  for (let at = from; at < to; at++) {
    const { sign, word } = list[at]; if (sign === '(') depth++; else if (sign === ')') depth--;
    if (depth || !['FROM', 'JOIN', 'INTO', 'UPDATE', 'STRAIGHT_JOIN'].includes(word)) continue;
    let next = at + 1;
    if (word === 'UPDATE') {
      if (list[at - 1]?.word === 'FOR' || list[at - 1]?.word === 'KEY' && list[at - 2]?.word === 'DUPLICATE') continue;
      if (list[next]?.word === 'OR') next += 2;
      if (isMysql && list[next]?.word === 'LOW_PRIORITY') next++;
      if (isMysql && list[next]?.word === 'IGNORE') next++;
    }
    const multiple = word === 'FROM' || isMysql && word === 'UPDATE';
    while (next < to) {
      let table, schema, columns, tableToken, schemaToken, start = list[next]?.start;
      if (list[next]?.sign === '(') { let inner = next, open = 0; for (; inner < to; inner++) { if (list[inner].sign === '(') open++; else if (list[inner].sign === ')' && !--open) break; } columns = givenColumns(list, next + 1, inner, known); next = inner + 1; }
      else {
        table = name(next); if (table === undefined) break; next++;
        while (list[next]?.sign === '.' && list[next + 1]?.name !== undefined && next + 1 < to) {
          schemaToken = list[next - 1]; schema = table; table = list[next + 1].name; next += 2;
        }
        tableToken = list[next - 1];
        columns = known(tableToken, schemaToken);
      }
      const end = list[next - 1]?.end; if (list[next]?.word === 'AS' && name(next + 1) !== undefined) next++; const alias = name(next); if (alias !== undefined) next++;
      if (table !== undefined || alias !== undefined) found.push({ table, schema, tableToken, schemaToken, alias: alias ?? table, reference: list[next - 1], hasAlias: alias !== undefined, columns: columns ?? [], start, end });
      if (!multiple || list[next]?.sign !== ',') break; next++;
    }
  }
  return found;
}

/** The kind of place between the words before the caret: what can be written there. `before` are those of the same bracket. */
function placeAfter(before, outer, isSqlite, isMysql = false) {
  const last = before.at(-1), word = last?.isQuoted ? undefined : last?.word, prev = before.at(-2), at = name => before.findLastIndex(item => item.word === name && !item.isQuoted), first = before[0]?.word;
  const isDone = last && (last.isValue || last.sign === ')' || last.isQuoted || last.word && !ENDS.has(last.word) && !OPERATORS.has(last.word) && !['FROM', 'INTO', 'UPDATE', 'IS', 'BY', 'TABLE', 'AS', 'CREATE', 'DROP', 'ALTER', 'INSERT', 'DELETE', 'PRAGMA', 'VIEW', 'INDEX', 'TRIGGER'].includes(last.word) || CONSTANTS.has(last.word) || last.sign === '*' && (prev?.word === 'SELECT' || prev?.sign === '.' || prev?.sign === ','));
  if (!last) {
    const opener = outer.at(-1), named = outer.at(-2); if (!opener) return 'statement'; if (named?.word === 'VALUES' || outer.some(item => item.word === 'VALUES')) return 'values';
    const into = outer.findLastIndex(item => item.word === 'INTO'); if (into >= 0 && !outer.slice(into + 1, -1).some(item => ['VALUES', 'SELECT', 'SET', '('].includes(item.word ?? item.sign))) return 'columns'; if (outer[0]?.word === 'CREATE' && outer.some(item => item.word === 'TABLE')) return 'names'; if (outer.some(item => item.word === 'USING') && named?.word === 'USING') return 'columns';
    return ['IN', 'EXISTS', 'AS', 'FROM', 'JOIN', 'ALL', 'ANY', 'UNION'].includes(named?.word) || !named ? 'valueOrQuery' : 'value';
  }
  if (last.sign === '.') return 'member'; if (first === 'PRAGMA') return before.length === 1 ? 'pragma' : 'nothing';
  if (first === 'CREATE' && !before.some(item => item.word === 'SELECT')) { if (word === 'CREATE' || ['TEMP', 'TEMPORARY'].includes(word)) return 'create'; if (word === 'ON') return 'table'; if (word === 'AS') return 'query'; return word === 'USING' && before[1]?.word === 'VIRTUAL' ? 'module' : 'nothing'; }
  if (first === 'DROP') return word === 'DROP' ? 'drop' : ['TABLE', 'VIEW', 'INDEX', 'TRIGGER', 'EXISTS'].includes(word) ? 'table' : 'nothing'; if (first === 'ALTER') return word === 'ALTER' ? 'alter' : word === 'TABLE' ? 'table' : before.length === 3 || before.length === 5 && before[3]?.sign === '.' ? 'alterTable' : ['COLUMN', 'DROP', 'RENAME', 'MODIFY', 'CHANGE', 'ALTER'].includes(word) ? 'columns' : before.at(-3)?.word === 'ADD' || before.at(-3)?.word === 'COLUMN' ? 'type' : 'nothing';
  if (first === 'CALL') return word === 'CALL' && before.length === 1 ? 'call' : 'nothing';
  if (first === 'TRUNCATE' || first === 'DESCRIBE' || first === 'LOCK') return ['TABLE', 'TRUNCATE', 'DESCRIBE', 'TABLES'].includes(word) ? 'table' : 'nothing';
  if (['FROM', 'JOIN', 'INTO', 'UPDATE', 'STRAIGHT_JOIN'].includes(word)) return word === 'JOIN' || word === 'STRAIGHT_JOIN' ? 'joined' : word === 'UPDATE' && isSqlite ? 'updating' : 'table';
  if (word === 'DELETE') return 'from'; if (word === 'INSERT' || word === 'REPLACE' && before.length === 1) return 'insert'; if (['GROUP', 'ORDER', 'PARTITION', 'INDEXED'].includes(word)) return 'by'; if (word === 'PRIMARY' || word === 'FOREIGN') return 'key'; if (word === 'IS') return 'is'; if (word === 'NOT') return prev && (prev.name && !prev.word || prev.isQuoted || prev.word && !ENDS.has(prev.word) && !OPERATORS.has(prev.word)) ? 'not' : 'value'; if (word === 'UNION' || word === 'INTERSECT' || word === 'EXCEPT') return 'union'; if (['LEFT', 'RIGHT', 'FULL', 'INNER', 'CROSS', 'NATURAL', 'OUTER'].includes(word)) return 'joinWord';
  if (word === 'SET') return 'setting'; if (word === 'SELECT') return 'select'; if (word === 'LIMIT' || word === 'OFFSET') return 'nothing'; if (word === 'VALUES') return 'nothing'; if (word === 'AS') return outer.at(-2)?.word === 'CAST' ? 'cast' : 'nothing'; if (word === 'CASE') return 'case';
  // The clause that the place belongs to.
  const clauses = ['SELECT', 'FROM', 'JOIN', 'ON', 'USING', 'WHERE', 'GROUP', 'HAVING', 'ORDER', 'LIMIT', 'SET', 'VALUES', 'INTO', 'UPDATE', 'STRAIGHT_JOIN', 'RETURNING'], clause = before.findLast(item => clauses.includes(item.word))?.word, from = Math.max(at(clause), 0), depth = before.slice(from).reduce((sum, item) => sum + (item.word === 'CASE' ? 1 : item.word === 'END' ? -1 : 0), 0);
  if (depth > 0 && isDone) { const part = before.findLast(item => ['CASE', 'WHEN', 'THEN', 'ELSE'].includes(item.word))?.word; return part === 'WHEN' ? 'then' : part === 'THEN' ? 'else' : part === 'ELSE' ? 'end' : 'when'; }
  if (isMysql && clause === 'UPDATE' && before[from - 1]?.word !== 'KEY' && (last.sign === ',' || word === 'LOW_PRIORITY' || word === 'IGNORE')) return 'table';
  if (last.sign === ',') return clause === 'FROM' ? 'table' : clause === 'SET' ? 'setting' : clause === 'ORDER' || clause === 'GROUP' ? 'ordering' : outer.length && outer[0]?.word === 'CREATE' ? 'names' : clause === 'SELECT' ? 'select' : clause === undefined && outer.some(item => item.word === 'INTO') && !outer.some(item => item.word === 'VALUES') ? 'columns' : 'value';
  if (!isDone) return clause === 'SELECT' && ['DISTINCT', 'ALL'].includes(word) ? 'value' : clause === 'ORDER' || clause === 'GROUP' ? 'ordering' : 'value';
  if (outer[0]?.word === 'CREATE' && clause === undefined) { const comma = before.findLastIndex(item => item.sign === ','); return before.length - comma === 2 ? 'type' : 'constraint'; }
  if (clause === undefined && outer.at(-2)?.word === 'CAST') return 'nothing';
  if (clause === 'FROM' || clause === 'JOIN' || clause === 'STRAIGHT_JOIN') { const isAlias = prev && (prev.word === 'AS' || prev.sign === ')' || prev.isQuoted || prev.word && !ENDS.has(prev.word) && !['FROM', 'JOIN', 'STRAIGHT_JOIN'].includes(prev.word)); return clause === 'FROM' ? isAlias || last.sign === ')' ? 'afterAlias' : 'afterTable' : isAlias ? 'joinAlias' : 'joinTable'; }
  if (clause === 'INTO') return 'inserted'; if (clause === 'UPDATE') return 'updated'; if (clause === 'LIMIT') return 'limit'; if (clause === 'SET') return before.at(-2)?.sign === '=' || before.slice(from).some(item => item.sign === '=') ? 'set' : 'nothing'; if (clause === 'SELECT') return 'column'; if (clause === 'ORDER') return 'afterOrder'; if (clause === 'GROUP') return 'afterGroup';
  return 'afterValue';
}

/** The first letters of the words of a table: rb of rel_box. */
const initials = table => (table.match(/(?:^|_)([\p{L}])|[\p{Ll}\p{N}](\p{Lu})/gu) ?? ['t']).map(part => [...part].at(-1).toLowerCase()).join('') || 't';
/** The alias somebody has set for a table, whichever way the two are written. One that would have to stand in quotes is none. */
const ownAlias = (table, own) => Object.entries(own ?? {}).find(([name, alias]) => sameName(name, table) && typeof alias === 'string' && /^[\p{L}_][\p{L}\p{N}_$]*$/u.test(alias))?.[1];
/** An alias for a table that none of the others has: the one that is set (`own`, by the names of the tables) or the first letters, with a number where it is taken. */
function freeAlias(table, taken, own) { const set = ownAlias(table, own), base = set ?? initials(table); if (!taken.has(base.toLowerCase()) && (set !== undefined || !ENDS.has(base.toUpperCase()) && !OPERATORS.has(base.toUpperCase()))) return base; for (let number = 2; ; number++) if (!taken.has(`${base}${number}`.toLowerCase())) return `${base}${number}`; }

// The settings of Editor > General > Code Completion as DataGrip has them at first. The names say what is set before a name (alias, table, schema) and
// where (basic, join): always, never, or on collisions, when another thing has the same name.
const STYLE = { objectsFrom: 'scope', alias: 'always', table: 'always', schema: 'always', basic: 'collisions', join: 'always', joinAliases: true, invertJoin: false, looseKeys: true, addAliases: false, suggestAliases: true, customAliases: {}, parentheses: true };
/** The weaker of what is set for the name and for the place. */
const levelOf = (style, name, place) => ['never', 'collisions', 'always'].find(level => style[name] === level || style[place] === level) ?? 'always';

/**
 * The suggestions at an offset: { start, end, isWhole, items }. An item is { label, tail, type, kind, insert, filter? }; `insert` holds
 * the caret at $0 where it is not at the end, `swallow` how much of what follows goes with it. isWhole is false where the next letter
 * brings other suggestions. `lately` has the names in lower case that were chosen lately. `schemas` are the names of the other schemas of the
 * data source, and `others` the catalogs of those that were read: whoever writes the name of one gets what it holds. isWide: their tables are
 * offered without it as well, as after the second Ctrl+Space. `style` is what the settings page says (STYLE).
 */
function suggestSql(text, offset, { dialect = 'sqlite', catalog, source = '', lately, schemas = [], others = [], isWide = false, style: given } = {}) {
  const style = { ...STYLE, ...given };
  const none = { start: offset, end: offset, isWhole: true, items: [] }; if (typeof text !== 'string') return none;
  const family = mysqlLike(dialect) ? 'mysql' : dialect === 'sqlite' ? 'sqlite' : 'other', statement = statementAround(text, offset, dialect), sql = text.slice(statement.start, statement.end), caret = offset - statement.start;
  // Nothing is offered inside a text or a comment.
  for (let at = statement.from ?? statement.start; at < offset;) { const skip = lexemeAt(text, at, dialect), isOpen = skip && (skip.closed === false || skip.kind === 'comment' && text[at + 1] !== '*'); if (skip && (skip.end > offset || isOpen && skip.end === offset)) return none; at = skip ? skip.end : at + 1; }
  const typed = /[\p{L}\p{N}_$]*$/u.exec(sql.slice(0, caret))[0]; if (/^\d/u.test(typed)) return none; const start = caret - typed.length, tail = /^[\p{L}\p{N}_$]*/u.exec(sql.slice(caret))[0], end = caret + tail.length, next = text.slice(statement.start + end), list = sqlWords(sql, dialect);
  const objects = [...catalog?.tables ?? [], ...family === 'sqlite' && catalog && !catalog.tables?.some(item => sameName(item.name, sqlite.MASTER.name)) ? [sqlite.MASTER] : [], ...catalog?.views ?? []], schema = catalog?.database ?? (family === 'sqlite' ? 'main' : ''), shownSchema = schema ? ` (${schema})` : '', commons = [];
  // Database names are stored as the driver saw them. A reference already in the statement has its own spelling:
  // in H2 the unquoted alias b means B, whereas "b" means b.
  const fold = identifierFold(dialect, catalog?.naming);
  const asStored = token => fold && (token.isQuoted || fold === 'none') ? token.name : fold === 'upper' ? token.name.toUpperCase() : token.name.toLowerCase();
  const sameStored = fold ? (a, b) => a === b : sameName;
  const write = name => fold || dialect === 'duckdb' || dialect === 'h2' ? quoteName(name, dialect, catalog?.naming) : writeName(name, dialect);
  // Asked for every column of every table where the statement names none, so the names are put in order once.
  const named = namesOf(catalog, objects, Boolean(fold)); let isCut = false;
  const shown = (list, nameOf = item => item.name) => { if (list.length <= MOST) return list; isCut = true; return closest(list, nameOf, typed.toLowerCase(), lately); };
  const foreign = others.filter(item => isName(item?.database) && !sameStored(item.database, schema)), objectsIn = item => [...item.tables ?? [], ...item.views ?? []];
  const schemaOf = owner => !owner || sameStored(asStored(owner), schema) ? catalog : foreign.find(item => sameStored(item.database, asStored(owner)));
  const objectOf = (token, owner) => {
    if (!token) return undefined;
    const own = schemaOf(owner), name = asStored(token);
    if (own === catalog) return named.get(name);
    return own && objectsIn(own).find(item => sameStored(item.name, name));
  };
  const known = (token, owner) => (!owner ? commons.find(item => sameName(item.name, token.name)) : undefined)?.columns ?? objectOf(token, owner)?.columns ?? [];
  const ownerOf = item => item.schema !== undefined ? schemaOf(item.schemaToken)?.database ?? item.schema : !item.tableToken || objectOf(item.tableToken) ? schema : '';
  const placed = item => { const owner = ownerOf(item); return owner ? `${owner}.${item.table}` : item.table; };
  // The queries of WITH, which stand for tables.
  if (list[0]?.word === 'WITH') for (let at = list[1]?.word === 'RECURSIVE' ? 2 : 1; at < list.length;) {
    const name = list[at]?.name; if (name === undefined) break; let columns; at++; const closing = from => { let open = 0; for (let to = from; to < list.length; to++) { if (list[to].sign === '(') open++; else if (list[to].sign === ')' && !--open) return to; } return list.length; };
    if (list[at]?.sign === '(') { const to = closing(at); columns = list.slice(at + 1, to).filter(item => item.name !== undefined).map(item => ({ name: item.name, type: '' })); at = to + 1; } if (list[at]?.word !== 'AS') break; at++; while (['NOT', 'MATERIALIZED'].includes(list[at]?.word)) at++; if (list[at]?.sign !== '(') break;
    const to = closing(at); commons.push({ name, columns: columns ?? givenColumns(list, at + 1, to, known) }); at = to + 1; if (list[at]?.sign !== ',') break; at++;
  }
  const levels = levelsAt(list, start), inner = levels[0], before = list.slice(inner[0], inner[1]).filter(item => item.end <= start), outer = inner[0] ? list.slice(0, inner[0]) : [];
  // Brackets that hold no query are part of the one around them.
  const parts = flat(before), isMysql = family === 'mysql';
  // NEXT VALUE FOR has a sequence name in place of an expression, also after a schema qualifier.
  const qualifier = parts.at(-1)?.sign === '.' && parts.at(-2)?.name !== undefined;
  const last = parts.length - (qualifier ? 3 : 1);
  const sequence = ['h2', 'hsqldb', 'derby', 'firebird'].includes(dialect) && parts[last]?.word === 'FOR' && parts[last - 1]?.word === 'VALUE' && parts[last - 2]?.word === 'NEXT';
  const cast = ['postgresql', 'duckdb', 'h2'].includes(dialect) && parts[last]?.sign === ':' && parts[last - 1]?.sign === ':' && parts[last - 1].end === parts[last].start;
  const place = sequence ? 'sequence' : cast ? 'cast' : placeAfter(parts, outer, family === 'sqlite', isMysql);
  const queries = levels.filter(([from]) => from === 0 || ['SELECT', 'WITH', 'VALUES'].includes(list[from]?.word));
  const scopes = queries.map(([from, to]) => tablesOf(list, from, to, known, isMysql));
  if (fold || dialect === 'h2' || dialect === 'duckdb') for (const scope of scopes) for (const item of scope) item.spelling = sql.slice(item.reference.start, item.reference.end);
  const outside = item => item.end === undefined || item.end < start || item.start > start;
  const near = scopes[0].filter(outside), used = scopes.flat().filter(item => place === 'member' || outside(item));
  const isUpper = !typed || typed !== typed.toLowerCase(), found = [], seen = new Set();
  const add = item => { const key = `${item.kind}#${item.label}#${item.tail ?? ''}`; if (!seen.has(key)) { seen.add(key); found.push(item); } };
  const keywords = (...names) => { for (const name of names) for (const word of [...PLACES[name]?.all ?? [], ...PLACES[name]?.[family] ?? []]) { const shown = name === 'pragma' ? word : isUpper ? word : word.toLowerCase(), isPlain = NO_BLANK.has(word) || name === 'type' || name === 'pragma'; add({ label: shown, kind: 'keyword', insert: word === 'CHECK' ? `${shown} ($0)` : word === 'EXISTS' ? `${shown}($0)` : isPlain ? shown : `${shown} `, swallow: !isPlain && word !== 'CHECK' && word !== 'EXISTS' && next[0] === ' ' ? 1 : 0 }); } };
  // What stands before a name: nothing, or what tells it from the others of its name. `rivals` are the tables beside that of a column.
  const held = new Map(), holds = (item, name) => { if (!held.has(item)) held.set(item, new Set(item.columns.map(column => column.name.toLowerCase()))); return held.get(item).has(name.toLowerCase()); };
  const qualified = (item, column, rivals) => { const level = rivals && item.alias ? levelOf(style, item.hasAlias || !item.table ? 'alias' : 'table', 'basic') : 'never'; return `${level === 'always' || level === 'collisions' && rivals.some(other => other !== item && holds(other, column.name)) ? `${item.spelling ?? write(item.alias)}.` : ''}${write(column.name)}`; };
  const isFrom = item => ['FROM', 'JOIN', 'STRAIGHT_JOIN'].includes(item?.word), after = /^\s*(?:([\p{L}_][\p{L}\p{N}_$]*)|(\S))?/u.exec(next), isLast = after[1] === undefined ? [undefined, ';', ')', ','].includes(after[2]) : after[1].toUpperCase() !== 'AS' && ENDS.has(after[1].toUpperCase());
  /** The name of a table as it is written into the statement, with an alias where the settings want one and none is there. */
  const addAlias = style.addAliases && isLast && parts.some(item => item.word === 'SELECT');
  const entered = (object, text, isListed) => addAlias && isListed ? `${text} ${freeAlias(object.name, taken(), style.customAliases)}` : text;
  const columnsOf = (item, rivals) => { const tail = ` (${item.hasAlias || !item.table ? item.alias : placed(item)})`; for (const column of item.columns) add({ label: column.name, tail, type: String(column.type ?? '').toLowerCase(), kind: 'column', insert: qualified(item, column, rivals) }); };
  const every = (item, rivals) => { if (item.columns.length > 1) add({ label: item.columns.map(column => column.name).join(', '), tail: item.table ? ` (${placed(item)})` : '', kind: 'columns', insert: item.columns.map(column => qualified(item, column, rivals)).join(', ') }); };
  const rowOf = (object, own) => ({ label: object.name, tail: own ? ` (${own})` : '', type: source, kind: object.kind === 'view' ? 'view' : 'table' });
  const schemaRows = () => { for (const name of new Set([...schema ? [schema] : [], ...[...schemas, ...foreign.map(item => item.database)].filter(name => !sameStored(name, schema))])) add({ label: name, type: source, kind: 'schema', insert: `${write(name)}.` }); };
  const isListed = place === 'joined' || isFrom(parts.findLast(item => isFrom(item) || ['INTO', 'UPDATE', 'TABLE'].includes(item.word))), isPlaced = levelOf(style, 'schema', 'basic') === 'always' && schema;
  const tables = (list = objects) => { for (const item of commons) add({ label: item.name, kind: 'table', insert: write(item.name) }); for (const item of shown(list)) add({ label: item.name, tail: shownSchema, type: source, kind: item.kind === 'view' ? 'view' : 'table', within: schema, insert: entered(item, `${isPlaced ? `${write(schema)}.` : ''}${write(item.name)}`, isListed) }); schemaRows(); if (isWide) for (const item of foreign) for (const object of shown(objectsIn(item))) add({ ...rowOf(object, item.database), insert: entered(object, `${write(item.database)}.${write(object.name)}`, isListed) }); };
  /** The functions or the procedures that the user made. */
  const ownRoutines = (kind, own = catalog, table = false, prefix = '') => {
    const routines = own?.routines?.filter(item => item.type === kind && (item.table === true) === table) ?? [];
    for (const item of shown(routines)) {
      const name = prefix + write(item.name);
      add({ label: item.name, tail: prefix ? `(…) (${own.database})` : '(…)', type: table ? 'table' : kind === 'FUNCTION' ? String(item.returnType ?? '').toLowerCase() : source,
        kind: 'function', insert: next[0] === '(' || !style.parentheses ? name : `${name}($0)`, filter: item.name });
    }
  };
  const routines = (kind, table = false) => {
    ownRoutines(kind, catalog, table);
    if (isWide) for (const other of foreign) ownRoutines(kind, other, table, `${write(other.database)}.`);
  };
  const functions = () => {
    if (family === 'sqlite') { for (const [name, tail] of sqlite.signatures()) add({ label: name, tail, type: 'any', kind: 'function', insert: next[0] === '(' || !style.parentheses ? name : tail === '()' ? `${name}()` : `${name}($0)`, filter: name }); return; }
    for (const [name, type] of functionsOf(dialect)) add({ label: name, tail: NO_ARGUMENTS.has(name) ? '()' : '(…)', type: typeof type === 'string' ? type : '', kind: 'function', insert: next[0] === '(' || !style.parentheses ? name : NO_ARGUMENTS.has(name) ? `${name}()` : `${name}($0)`, filter: name });
  };
  // A module of virtual tables is a table by itself as well, as dbstat, or is what USING of such a table names.
  const modules = isMaking => { if (family === 'sqlite' && (isMaking || catalog && (!['CREATE', 'DROP', 'ALTER'].includes(parts[0]?.word) || before.some(item => item.word === 'SELECT')))) for (const name of sqlite.MODULES) add({ label: name, type: source, kind: 'module', insert: isMaking && next[0] !== '(' ? `${name}($0)` : name }); };
  const values = () => {
    for (const item of near) if (item.hasAlias) add({ label: item.alias, type: item.table ?? '', kind: 'alias', insert: item.spelling ?? write(item.alias) });
    for (const item of near) columnsOf(item, near);
    for (const item of used) columnsOf(item, used);
    for (const item of near) if (!item.hasAlias && item.table) {
      const owner = ownerOf(item);
      add({ label: item.table, ...(owner && { tail: ` (${owner})`, type: source }), kind: 'table', insert: item.spelling ?? write(item.table) });
    }
    if (!used.length) for (const { item, column } of shown(objects.flatMap(object => (object.columns ?? []).map(own => ({ item: object, column: own }))), own => own.column.name)) columnsOf({ table: item.name, alias: item.name, columns: [column] }, []);
  };
  const taken = () => new Set(used.map(item => String(item.alias).toLowerCase()));

  const schemaItems = kind => {
    const list = qualifier ? schemaOf(parts.at(-2)) : catalog;
    const offer = (own, prefix) => {
      for (const item of shown(own?.[`${kind}s`] ?? [])) add({ label: item.name, kind, tail: own.database ? ` (${own.database})` : '', type: source, insert: prefix + write(item.name) });
    };
    offer(list, !qualifier && isPlaced && dialect !== 'firebird' ? `${write(schema)}.` : '');
    if (!qualifier && dialect !== 'firebird') {
      if (kind === 'sequence' || catalog?.types || foreign.some(item => item.types)) schemaRows();
      if (isWide) for (const other of foreign) offer(other, `${write(other.database)}.`);
    }
  };
  if (place === 'sequence') schemaItems('sequence');
  else if (place === 'type' || place === 'cast') {
    schemaItems('type');
    if (!qualifier) { keywords('type'); if (place === 'type') keywords('constraint'); }
  } else if (place === 'member') {
    const token = parts.at(-2), owner = token?.name; if (owner === undefined) return none;
    const item = used.find(other => asStored(other.reference) === asStored(token)) ?? used.find(other => other.tableToken && asStored(other.tableToken) === asStored(token));
    const own = schemaOf(token), context = placeAfter(parts.slice(0, -2), outer, family === 'sqlite', isMysql);
    const tableSource = context === 'joined' || context === 'table' && isListed;
    if (context === 'type' || context === 'cast') schemaItems('type');
    else if (item && (item.columns.length || !own) && !tableSource && context !== 'call') {
      columnsOf(item); every(item);
      if (family === 'sqlite' && item.table) for (const name of ['_ROWID_', 'OID', 'ROWID']) add({ label: name, type: 'integer', kind: 'column', insert: name });
    } else if (own && context === 'call') ownRoutines('PROCEDURE', own);
    else if (own) {
      for (const object of shown(own === catalog ? objects : objectsIn(own))) add({ ...rowOf(object, own === catalog ? schema : own.database), insert: entered(object, write(object.name), tableSource) });
      if (tableSource) ownRoutines('FUNCTION', own, true);
      else if (!['table', 'updating'].includes(context)) ownRoutines('FUNCTION', own);
    }
  } else if (place === 'call') { routines('PROCEDURE'); schemaRows(); } else if (place === 'table' || place === 'updating') { tables(); modules(); if (isListed) routines('FUNCTION', true); if (place === 'updating') keywords('updating'); } else if (place === 'module') modules(true);
  else if (place === 'joined') {
    const loose = [], names = taken(), isWhole = levelOf(style, 'schema', 'join') === 'always' && schema; for (const object of shown(objects)) { const alias = style.joinAliases ? freeAlias(object.name, names, style.customAliases) : undefined; for (const item of near) { const there = objectOf(item.tableToken, item.schemaToken), keyed = joinConditions(item, object, alias, write, there, { ...style, looseKeys: false }); for (const condition of keyed.length ? keyed : joinConditions(item, object, alias, write, there, style)) { const rest = `${alias ? ` ${alias}` : ''} on ${condition}`, row = { label: `${schema ? `${schema}.` : ''}${object.name}${rest}`, kind: 'join', insert: `${isWhole ? `${write(schema)}.` : ''}${write(object.name)}${rest}` }; if (keyed.length) add(row); else loose.push(row); } } }
    tables(); routines('FUNCTION', true); for (const row of loose) add(row); modules();
  } else if (place === 'columns') { const target = used[0] ?? near[0]; if (target) { if (target.columns.length > 1) add({ label: target.columns.map(column => column.name).join(', '), tail: ` (${placed(target)})`, kind: 'columns', insert: `${target.columns.map(column => write(column.name)).join(', ')}${next[0] === ')' ? ') ' : ''}`, swallow: next[0] === ')' ? next[1] === ' ' ? 2 : 1 : 0 }); columnsOf(target); } keywords('query'); }
  else if (place === 'setting') { for (const item of near) columnsOf(item, near.length > 1 ? near : undefined); }
  else if (['select', 'value', 'values', 'ordering', 'valueOrQuery', 'case'].includes(place)) {
    // Behind ON the condition of a foreign key stands first.
    const joined = place === 'value' && before.at(-1)?.word === 'ON' ? near.findLast(other => other.end !== undefined && other.end <= start) : undefined, object = joined?.tableToken && objectOf(joined.tableToken, joined.schemaToken);
    if (object) for (const item of near.slice(0, near.indexOf(joined))) for (const condition of joinConditions(item, object, joined.hasAlias ? joined.spelling ?? write(joined.alias) : undefined, write, objectOf(item.tableToken, item.schemaToken), style)) add({ label: condition, kind: 'join', insert: condition });
    values(); if (place === 'select' && near.length === 1) every(near[0], near); if (place === 'case') keywords('when'); if (place === 'valueOrQuery') keywords('query'); schemaRows(); if (place === 'select') keywords('choice'); keywords('value'); routines('FUNCTION'); functions(); if (place !== 'ordering') add({ label: isUpper ? 'EXISTS' : 'exists', kind: 'keyword', insert: `${isUpper ? 'EXISTS' : 'exists'}($0)` }); }
  else if (place === 'afterTable' || place === 'joinTable') { const item = near.findLast(other => other.end !== undefined && other.end <= start); if (item?.table && style.suggestAliases) add({ label: freeAlias(item.table, taken(), style.customAliases), kind: 'alias', insert: `${freeAlias(item.table, taken(), style.customAliases)} `, swallow: next[0] === ' ' ? 1 : 0 }); if (place === 'joinTable') keywords('join'); keywords('afterTable'); }
  else if (place === 'afterAlias' || place === 'joinAlias') { if (place === 'joinAlias') keywords('join'); keywords('afterTable'); for (let at = found.length - 1; at >= 0; at--) if (/^as$/iu.test(found[at].label)) found.splice(at, 1); }
  else if (place === 'column') { keywords('column', 'afterValue'); } else if (place === 'afterGroup') { keywords('afterGroup', 'afterValue'); } else if (place === 'set') { keywords('set', 'afterValue'); } else if (place !== 'nothing' && place !== 'names') keywords(place);
  return { start: statement.start + start, end: statement.start + end, isWhole: Boolean(typed) && !isCut, place, items: typed ? meant(found, typed.toLowerCase(), place) : found };
}

/**
 * The same with the names of several data sources: `known` holds { catalog, source } of each. What only a data source can tell stands first, in the
 * order of `known`, and the words of SQL once behind it.
 */
function suggestFrom(known, text, offset, options = {}) {
  const lists = (known.length ? known : [{}]).map(item => suggestSql(text, offset, { ...options, ...item })); if (lists.length === 1) return lists[0];
  const seen = new Set(), names = [], words = [];
  for (const item of lists.flatMap(({ items }) => items)) {
    const key = JSON.stringify([item.kind, item.label, item.tail, item.type]); if (seen.has(key)) continue; seen.add(key);
    (NAMES.has(item.kind) || item.kind === 'columns' ? names : words).push(item);
  }
  // A table of one name in several schemas is written with its schema.
  const schemas = new Map(); for (const { label, within } of names) if (within) schemas.set(label.toLowerCase(), (schemas.get(label.toLowerCase()) ?? new Set()).add(within.toLowerCase()));
  if (levelOf({ ...STYLE, ...options.style }, 'schema', 'basic') === 'collisions') for (const [at, item] of names.entries()) if (item.within && schemas.get(item.label.toLowerCase()).size > 1) names[at] = { ...item, insert: `${writeName(item.within, options.dialect)}.${item.insert}` };
  return { ...lists[0], isWhole: lists.every(({ isWhole }) => isWhole), items: [...names, ...words] };
}

/** Where an alias can stand without AS. */
const NAMED = new Set(['column', 'afterTable', 'joinTable', 'afterAlias', 'updated']);
/** What a data source calls its own. The other rows are words of SQL. */
const isName = value => typeof value === 'string' && value !== '', NAMES = new Set(['table', 'view', 'column', 'alias', 'schema', 'join', 'sequence', 'type']), ROW_IDS = new Set(['_ROWID_', 'OID', 'ROWID']);
/**
 * The suggestions for typed letters. DataGrip has a word also for a letter in its middle, behind those that begin with it. But Enter takes
 * the first row, and it must not write over a name that nobody knows here: neither INTERSECT over the alias in `from crate t` nor DAYNAME over
 * the column in `select name` of a table that was not read. So the middle of a word of SQL counts for one letter alone, that of a name of the
 * data source for more of them as well; neither counts where an alias can stand, nor for a letter that nothing begins with.
 */
function meant(found, typed, place) {
  // A name can begin with a sign as well, as _id and _ROWID_ do. Then it is no sign between two words.
  const letter = typed[0], between = /[\p{L}\p{N}]/u.test(letter) ? /[^\p{L}\p{N}]+/u : /[^\p{L}\p{N}_$]+/u, begins = ({ label }) => label.toLowerCase().split(between).some(word => word.startsWith(letter));
  if (NAMED.has(place) || typed.length === 1 && !found.some(({ label }) => label.toLowerCase().startsWith(letter))) return found.filter(begins);
  return found.flatMap(item => {
    const at = item.label.toLowerCase().indexOf(letter); if (at < 0 || begins(item) || NAMES.has(item.kind) && !ROW_IDS.has(item.label)) return [item];
    // The filter of such a word ends with the letter, so that the next one takes it from the list.
    return typed.length === 1 ? [{ ...item, filter: item.label.slice(0, at + 1) }] : [];
  });
}

// A data source can have more tables than anybody reads through, and giving them all to the editor at each key would hold up the typing. Of
// more than so many names only those that are closest to what is typed are given.
const MOST = 2000, namesIn = new WeakMap();
/** Large catalogs keep an index by stored name, respecting the connection's casing rules. */
function namesOf(catalog, objects, exact) {
  const kept = objects.length > MOST ? namesIn.get(catalog) : undefined; if (kept?.exact === exact) return kept.named;
  const named = new Map();
  for (const object of objects) {
    const key = exact ? object.name : String(object.name).toLowerCase();
    if (!named.has(key)) named.set(key, object);
  }
  if (objects.length > MOST) namesIn.set(catalog, { exact, named });
  return named;
}
/** Those whose names have the typed letters in their order: first what was chosen lately, then what begins with them, then what has them together. */
function closest(list, nameOf, typed, lately) {
  const ranks = [[], [], [], []], isScattered = name => { let from = 0; for (const letter of typed) { from = name.indexOf(letter, from) + 1; if (!from) return false; } return true; };
  for (const item of list) {
    const name = String(nameOf(item)).toLowerCase(), at = name.indexOf(typed), rank = at < 0 ? isScattered(name) ? 3 : undefined : lately?.has(name) ? 0 : at ? 2 : 1;
    if (rank !== undefined && ranks[rank].length < MOST) ranks[rank].push(item);
  }
  return ranks.flat().slice(0, MOST);
}

/** The words of a bracket without those of the brackets in it; of these the closing sign stays. */
function flat(before) { const kept = []; let depth = 0; for (let at = before.length - 1; at >= 0; at--) { const { sign } = before[at]; if (sign === ')') { if (!depth) kept.push(before[at]); depth++; } else if (sign === '(' && depth) depth--; else if (!depth) kept.push(before[at]); } return kept.reverse(); }
const NO_ARGUMENTS = new Set(['changes', 'last_insert_rowid', 'random', 'total_changes', 'sqlite_version', 'row_number', 'rank', 'dense_rank', 'cume_dist', 'percent_rank', 'now', 'uuid', 'connection_id', 'found_rows', 'database', 'user', 'version', 'curdate', 'curtime', 'pi', 'rand', 'last_insert_id', 'row_count', 'current_user', 'session_user', 'system_user', 'utc_date', 'utc_time', 'utc_timestamp', 'sysdate', 'schema']);

/** The columns of a foreign key and those they stand for. The engines write them as names, or as { name, referencedColumn }. */
const keyColumns = ({ columns = [], referencedColumns = [] }) => columns.map((column, at) => typeof column === 'string' ? [column, referencedColumns[at] ?? column] : [column.name, column.referencedColumn ?? referencedColumns[at] ?? column.name]);
/** What joins a table to one that is there already: a foreign key from either side, or columns of the same name that are no key. */
function joinConditions(item, object, alias, write, there, style = STYLE) {
  const has = (columns, name) => columns?.some(column => sameName(column.name, name)), side = (owner, name, kind, others) => { const level = levelOf(style, kind, 'join'); return level === 'always' || level === 'collisions' && has(others, name) ? `${owner}.${write(name)}` : write(name); };
  const pairs = [], part = (mine, theirs) => { const sides = [side(item.spelling ?? write(item.alias), mine, item.hasAlias ? 'alias' : 'table', object.columns), side(alias ?? write(object.name), theirs, alias ? 'alias' : 'table', item.columns)]; return (style.invertJoin ? sides.reverse() : sides).join(' = '); }, add = list => { if (list.length) pairs.push(list.join(' and ')); };
  for (const key of object.foreignKeys ?? []) if (sameName(key.referencedTable ?? '', item.table ?? '')) add(keyColumns(key).map(([from, to]) => part(to, from))); for (const key of there?.foreignKeys ?? []) if (sameName(key.referencedTable ?? '', object.name)) add(keyColumns(key).map(([from, to]) => part(from, to)));
  if (pairs.length || !style.looseKeys || sameName(object.name, item.table ?? '')) return pairs;
  return item.columns.filter(column => !column.primaryKey && !/^id$/iu.test(column.name) && object.columns?.some(other => sameName(other.name, column.name) && !other.primaryKey)).map(column => part(column.name, object.columns.find(other => sameName(other.name, column.name)).name));
}

module.exports = { PLACES, STYLE, initials, freeAlias, joinConditions, levelOf, placeAfter, sqlWords, statementAround, suggestFrom, suggestSql };
