'use strict';

const { mysqlLike } = require('./sql-tree');

// Words that need quotes as a name in at least one of the supported databases.
const RESERVED = new Set(('ADD ALL ALTER ANALYZE AND ANY AS ASC BEFORE BETWEEN BIGINT BINARY BLOB BOTH BY CALL CASCADE CASE CHANGE CHAR CHARACTER CHECK COLLATE COLUMN CONDITION CONSTRAINT CONTINUE CONVERT CREATE CROSS CUBE ' +
  'CURRENT_DATE CURRENT_TIME CURRENT_TIMESTAMP CURRENT_USER CURSOR DATABASE DATABASES DECIMAL DECLARE DEFAULT DELAYED DELETE DESC DESCRIBE DISTINCT DISTINCTROW DIV DO DOUBLE DROP DUAL EACH ELSE ELSEIF END EXCEPT EXISTS EXIT EXPLAIN ' +
  'FALSE FETCH FLOAT FOR FORCE FOREIGN FROM FULL FULLTEXT FUNCTION GENERATED GRANT GROUP GROUPING GROUPS HAVING HIGH_PRIORITY IF IGNORE IN INDEX INNER INOUT INSERT INT INTEGER INTERSECT INTERVAL INTO IS ITERATE JOIN KEY KEYS KILL ' +
  'LATERAL LEADING LEAVE LEFT LIKE LIMIT LINES LOAD LOCK LONG LOOP MATCH MINUS MOD NATURAL NOT NULL NUMERIC OF OFFSET ON OPTIMIZE OPTION OR ORDER OUT OUTER OVER PARTITION PRECISION PRIMARY PROCEDURE RANGE RANK READ REAL RECURSIVE ' +
  'REFERENCES REGEXP RELEASE RENAME REPEAT REPLACE REQUIRE RESTRICT RETURN RETURNING REVOKE RIGHT RLIKE ROW ROWS SCHEMA SELECT SET SHOW SMALLINT SOME SQL STARTING STRAIGHT_JOIN TABLE TERMINATED THEN TO TRAILING TRIGGER TRUE ' +
  'UNDO UNION UNIQUE UNLOCK UNSIGNED UPDATE USAGE USE USER USING VALUES VARCHAR VARYING WHEN WHERE WHILE WINDOW WITH WRITE XOR ZEROFILL').split(' '));
// SQLite has few words of its own: those it refuses as a name or reads as something else, and those of its joins and clauses that would
// make a statement hard to read.
const OF_SQLITE = new Set(('ADD ALL ALTER ANALYZE AND AS ASC AUTOINCREMENT BEFORE BETWEEN BY CASCADE CASE CAST CHECK COLLATE COLUMN COMMIT CONSTRAINT CREATE CROSS CURRENT_DATE CURRENT_TIME CURRENT_TIMESTAMP ' +
  'DATABASE DEFAULT DEFERRABLE DELETE DESC DISTINCT DO DROP EACH ELSE END ESCAPE EXCEPT EXISTS EXPLAIN FOR FOREIGN FROM FULL GENERATED GROUP GROUPS HAVING IF IGNORE IN INDEX INNER INSERT INTERSECT INTO IS ISNULL ' +
  'JOIN KEY LEFT LIKE LIMIT MATCH NATURAL NOT NOTHING NOTNULL NULL OF OFFSET ON OR ORDER OUTER OVER PARTITION PRIMARY RAISE RANGE RECURSIVE REFERENCES REGEXP RELEASE RENAME REPLACE RESTRICT RETURNING RIGHT ROW ROWS ' +
  'SELECT SET TABLE THEN TO TRANSACTION TRIGGER UNION UNIQUE UPDATE USING VALUES WHEN WHERE WINDOW WITH').split(' '));

// These make capital letters of a name without quotes.
const CAPITALS = new Set(['oracle', 'db2', 'h2', 'hsqldb', 'derby', 'firebird']);

/** How to match an unquoted reference against a stored identifier. Undefined means case insensitive. */
function identifierFold(dialect, naming) {
  if (dialect === 'h2' && naming?.fold) return naming.fold === 'any' ? undefined : naming.fold;
  if (CAPITALS.has(dialect)) return 'upper';
  if (['postgresql', 'cockroach'].includes(dialect)) return 'lower';
}

function plainName(name, dialect) {
  if (!/^[\p{L}_][\p{L}\p{N}_$]*$/u.test(name) || (dialect === 'sqlite' ? OF_SQLITE : RESERVED).has(name.toUpperCase())) return false;
  if (['postgresql', 'postgres', 'redshift', 'cockroach'].includes(dialect)) return name === name.toLowerCase();
  return !CAPITALS.has(dialect) || name === name.toUpperCase();
}
function quoteName(name, dialect) {
  if (mysqlLike(dialect)) return '`' + name.replaceAll('`', '``') + '`';
  if (dialect === 'mssql' || dialect === 'sqlserver') return `[${name.replaceAll(']', ']]')}]`;
  return `"${name.replaceAll('"', '""')}"`;
}
const writeName = (name, dialect) => plainName(name, dialect) ? name : quoteName(name, dialect);
const sameName = (a, b) => String(a).toLowerCase() === String(b).toLowerCase();

module.exports = { CAPITALS, identifierFold, plainName, quoteName, writeName, sameName };
