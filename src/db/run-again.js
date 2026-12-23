'use strict';

const { readsRows, words } = require('./sql-lexis');

// The pragmas of SQLite that only tell something, also with an argument.
const TOLD = new Set(['TABLE_INFO', 'TABLE_XINFO', 'TABLE_LIST', 'INDEX_LIST', 'INDEX_INFO', 'INDEX_XINFO', 'FOREIGN_KEY_LIST', 'FOREIGN_KEY_CHECK', 'DATABASE_LIST',
  'COLLATION_LIST', 'FUNCTION_LIST', 'MODULE_LIST', 'PRAGMA_LIST', 'COMPILE_OPTIONS', 'INTEGRITY_CHECK', 'QUICK_CHECK']);
const VERBS = new Set(['SELECT', 'WITH', 'TABLE', 'VALUES', 'FROM', 'INSERT', 'UPDATE', 'DELETE', 'REPLACE', 'MERGE', 'CREATE', 'EXECUTE', 'CALL', 'DECLARE', 'REFRESH']);
// A batch of SQL Server goes on after its first statement without a sign between the two. All of these are reserved there, so none is a column.
const BATCH = new Set(['EXEC', 'EXECUTE', 'CREATE', 'ALTER', 'DROP', 'TRUNCATE', 'INTO', 'BEGIN', 'SAVE', 'COMMIT', 'ROLLBACK', 'GRANT', 'REVOKE', 'DENY',
  'BACKUP', 'RESTORE', 'DBCC', 'KILL', 'RECONFIGURE', 'SHUTDOWN']);

/** The statement without the words that only look like a change: FOR NO KEY UPDATE locks rows, and MERGE JOIN is a way to join. */
function withoutLookalikes(sql, dialect) {
  // What stands in such a comment runs in MySQL and MariaDB.
  if (dialect === 'mysql' || dialect === 'mariadb') sql = sql.replace(/\/\*M?!\d*([\s\S]*?)\*\//gu, ' $1 ');
  const all = words(sql, dialect), before = (at, ...names) => names.every((name, back) => all[at - 1 - back]?.word === name);
  let out = '', from = 0;
  all.forEach(({ word, start, end }, at) => {
    if (!(word === 'UPDATE' && before(at, 'KEY', 'NO', 'FOR') || word === 'MERGE' && ['JOIN', 'UNION'].includes(all[at + 1]?.word))) return;
    out += sql.slice(from, start); from = end;
  });
  return out + sql.slice(from);
}

/**
 * Whether a statement that gave rows may be run once more for other rows of them: it reads and changes nothing. Asked of the whole
 * statement, before anything is cut from it. Unsure means no, as a second run cannot be taken back.
 */
function runsAgain(statement, dialect = 'mysql') {
  const sql = withoutLookalikes(statement, dialect), all = words(sql, dialect), [first, second] = all;
  if (dialect === 'sqlserver' && all.some(item => BATCH.has(item.word))) return false;
  if (readsRows(sql, dialect)) return true;
  switch (first?.word) {
    // A plan is only told, unless the statement is run for its measures.
    case 'EXPLAIN': case 'DESCRIBE': case 'DESC': {
      if (!all.some(item => ['ANALYZE', 'ANALYSE'].includes(item.word))) return true;
      const verb = all.find(item => VERBS.has(item.word));
      return Boolean(verb) && runsAgain(sql.slice(verb.start), dialect);
    }
    case 'PRAGMA': return dialect === 'sqlite' && TOLD.has((all[2] && /^\s*\.\s*$/u.test(sql.slice(second.end, all[2].start)) ? all[2] : second)?.word);
    case 'FROM': case 'PIVOT': case 'UNPIVOT': case 'SUMMARIZE': return dialect === 'duckdb' && readsRows(`SELECT ${sql}`, dialect);
    case 'SCRIPT': return dialect === 'h2' && !all.some(item => item.word === 'TO');
    default: return false;
  }
}

module.exports = { runsAgain };
