'use strict';

const { words } = require('../sql-lexis');
const { runsAgain } = require('../run-again');

// Engines that refuse every write on a connection of which their driver says that it is read-only. The word of the others is not enough:
// that of PostgreSQL holds inside a transaction only, and H2, DuckDB and the network client of Derby do not keep it at all.
const HOLDS = new Set(['sqlite', 'hsqldb', 'derby', 'firebird']);
const holdsReadOnly = (dialect, state) => HOLDS.has(dialect) && state?.readOnly === true;

// Statements that set something of their session or end a transaction, and what may follow the word that begins one.
const SESSION = new Set(['SET', 'RESET', 'USE', 'COMMIT', 'END', 'ROLLBACK', 'ABORT', 'SAVEPOINT', 'RELEASE', 'DECLARE', 'FETCH', 'CLOSE', 'EXISTS']);
const TRANSACTION = new Set(['TRAN', 'TRANSACTION', 'WORK', 'ISOLATION', 'READ', 'NOT', 'DEFERRABLE']);
// H2 keeps its other settings in the database.
const H2_SETTINGS = new Set(['SCHEMA', 'SCHEMA_SEARCH_PATH', 'CATALOG', 'LOCK_TIMEOUT', 'QUERY_TIMEOUT', 'TIME', 'SESSION', 'AUTOCOMMIT']);
// SQL Server takes a second statement without a sign before it, so these count wherever they stand.
const CHANGES = new Set(['INSERT', 'UPDATE', 'DELETE', 'REPLACE', 'MERGE', 'INTO', 'CREATE', 'ALTER', 'DROP', 'TRUNCATE', 'EXEC', 'EXECUTE', 'CALL', 'GRANT', 'REVOKE', 'DENY',
  'BACKUP', 'RESTORE', 'DBCC', 'KILL', 'SHUTDOWN', 'PASSWORD', 'GLOBAL', 'PERSIST', 'PERSIST_ONLY']);

/**
 * Whether a statement may change the database. Unsure means yes: a procedure that is called, for example. What a function does that a
 * query names cannot be seen here.
 */
function mayWrite(sql, dialect) {
  const all = words(sql, dialect), next = all.find((item, at) => at > 0 && item.sign === ';');
  if (next) return mayWrite(sql.slice(0, next.start), dialect) || mayWrite(sql.slice(next.start), dialect);
  const [first, second] = all, has = word => all.some(item => item.word === word), changes = () => all.some(item => CHANGES.has(item.word));
  // SELECT … INTO makes a table, or a file. A plan alone makes nothing.
  if (runsAgain(sql, dialect)) return has('INTO') && (!['EXPLAIN', 'DESCRIBE', 'DESC'].includes(first.word) || has('ANALYZE') || has('ANALYSE'));
  if (first?.word === 'BEGIN' || first?.word === 'START') return !(second ? TRANSACTION.has(second.word) : first.word === 'BEGIN') || changes();
  if (first?.word === 'ALTER') return dialect !== 'oracle' || second?.word !== 'SESSION';
  if (first?.word === 'PRAGMA') return dialect !== 'duckdb';
  if (first?.word === 'SET' && dialect === 'h2' && second?.sign !== '@' && !H2_SETTINGS.has(second?.word)) return true;
  return !SESSION.has(first?.word) || changes();
}

module.exports = { holdsReadOnly, mayWrite };
