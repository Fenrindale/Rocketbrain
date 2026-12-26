'use strict';

// Where the original puts a blank behind a comma of a definition. In all other places the comma stays as it is written.

const RIGHTS_END = ['ON', 'TO', 'FROM'];
/**
 * The statements with a blank behind each comma: true for all, a word for those behind it (the last one with '>' before it), 'in' for those in parentheses.
 */
const SPACED = {
  postgresql: { 'CREATE STATISTICS': true, 'ALTER AGGREGATE': true, 'ALTER SERVER': true, 'ALTER USER MAPPING': true, 'CREATE SUBSCRIPTION': 'WITH', 'ALTER SUBSCRIPTION': 'WITH', 'CREATE PUBLICATION': 'WITH' },
  mysql: { 'CREATE SERVER': true }, oracle: { 'CREATE MATERIALIZED VIEW': 'LOG' },
  sqlserver: {
    'CREATE DATABASE SCOPED': true, 'CREATE LOGIN': 'WINDOWS', 'CREATE CREDENTIAL': true, 'CREATE CERTIFICATE': true, 'CREATE COLUMN': true, 'CREATE APPLICATION': true, 'CREATE SPATIAL': true, 'CREATE FULLTEXT': true, 'CREATE ENDPOINT': true, 'CREATE EXTERNAL TABLE': true,
    'CREATE SECURITY': '>WITH', 'CREATE DATABASE': 'in', 'ALTER DATABASE': 'FILE'
  }
};
SPACED.mariadb = SPACED.mysql;
const PRIVILEGES = new Set(['CREATE', 'ALTER', 'DROP', 'SELECT', 'INSERT', 'UPDATE', 'DELETE', 'EXECUTE', 'UNLIMITED', 'ANALYZE', 'ADMINISTER', 'EXEMPT', 'LOCK', 'FLASHBACK', 'DEBUG', 'COMMENT', 'ALL', 'CONNECT', 'RESOURCE', 'DBA']), hasObject = at => at.leaves.slice(at.at, at.end).some(({ token }) => token?.upper === 'ON');
/** Behind these words of SQL Server an option has options of its own. */
const NESTED = new Set(['ON', 'WAIT_AT_LOW_PRIORITY']);

/** Whether a blank stands behind the comma before the next leaf. */
const isSpaced = ({ spaced, at }) => spaced !== undefined && (spaced.places ? spaced.places.has(at - 1) : at > spaced.from && at < spaced.to);
/** Between the rights that begin with this leaf a blank stands behind each comma. */
function rights(at, from) {
  if (at.dialect === 'derby') return; const { leaves } = at; let to = from; while (to < at.end && !RIGHTS_END.includes(leaves[to].token?.upper)) to++; if (hasObject(at)) { at.spaced = { from, to }; return; }
  // Without an object the words that the database does not know are names of roles: GRANT a,b TO c.
  const places = new Set(); for (let index = from; index < to; index++) if (leaves[index].text === ',' && PRIVILEGES.has(leaves[index + 1]?.token?.upper)) places.add(index); at.spaced = { places };
}
/** Words of Oracle with a list behind them that is no call. */
const LISTS = new Set(['THAN', 'VALUES', 'IN', 'INTO', 'AS', 'LOCATION', 'PARAMETERS', 'STORAGE', 'LOB', 'IS', 'KEY', 'UNIQUE', 'TEMPLATE', 'EXTERNAL']);
/** The commas in parentheses: all of them, or those of the options that an option has, in Oracle those of a call. */
function inner(at, isAll) {
  const places = new Set(), open = []; for (let index = at.at; index < at.end; index++) {
    const { text, token } = at.leaves[index]; if (token?.kind !== 'symbol') continue; const before = at.leaves[index - 1]?.token?.upper;
    if (text === '(') open.push(isAll && before !== 'PARTITIONS' || open.length > 0 && (at.dialect === 'oracle' ? before !== undefined && !LISTS.has(before) : NESTED.has(before))); else if (text === ')') open.pop(); else if (text === ',' && open.at(-1)) places.add(index);
  }
  return { places };
}
/** Finds the commas of a statement, whose first word comes next. */
function spaceOut(at) {
  const words = [0, 1, 2].map(index => at.leaves[at.at + index]?.token?.upper), rows = SPACED[at.dialect], given = rows?.[words.join(' ')] ?? rows?.[words.slice(0, 2).join(' ')], { leaves } = at; at.spaced = undefined;
  const find = (...names) => { for (let index = at.at; index < at.end; index++) if (names.includes(leaves[index].token?.upper)) return index; return undefined; };
  if (words[0] === 'ALTER' && words[1] === 'DEFAULT') { const from = find('GRANT', 'REVOKE'); if (from) rights(at, from); return; }
  if (given === true) at.spaced = { from: at.at, to: at.end }; else if (given === 'in') at.spaced = inner(at, true); else if (given?.[0] === '>') { let from = at.end - 1; while (from > at.at && leaves[from].token?.upper !== given.slice(1)) from--; at.spaced = { from, to: at.end }; }
  else if (given) { const from = find(given); if (from !== undefined) at.spaced = { from, to: at.end }; } else if (at.dialect === 'sqlserver' || at.dialect === 'oracle') at.spaced = inner(at, false);
}

module.exports = { inner, isSpaced, rights, spaceOut };
