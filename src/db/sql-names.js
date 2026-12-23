'use strict';

const { mysqlLike } = require('./sql-tree');

// Words that need quotes as a name in at least one of the supported databases.
const RESERVED = new Set(('ADD ALL ALTER ANALYZE AND ANY AS ASC BEFORE BETWEEN BIGINT BINARY BLOB BOTH BY CALL CASCADE CASE CHANGE CHAR CHARACTER CHECK COLLATE COLUMN CONDITION CONSTRAINT CONTINUE CONVERT CREATE CROSS CUBE ' +
  'CURRENT_DATE CURRENT_TIME CURRENT_TIMESTAMP CURRENT_USER CURSOR DATABASE DATABASES DECIMAL DECLARE DEFAULT DELAYED DELETE DESC DESCRIBE DISTINCT DISTINCTROW DIV DO DOUBLE DROP DUAL EACH ELSE ELSEIF END EXCEPT EXISTS EXIT EXPLAIN ' +
  'FALSE FETCH FLOAT FOR FORCE FOREIGN FROM FULL FULLTEXT FUNCTION GENERATED GRANT GROUP GROUPING GROUPS HAVING HIGH_PRIORITY IF IGNORE IN INDEX INNER INOUT INSERT INT INTEGER INTERSECT INTERVAL INTO IS ITERATE JOIN KEY KEYS KILL ' +
  'LATERAL LEADING LEAVE LEFT LIKE LIMIT LINES LOAD LOCK LONG LOOP MATCH MINUS MOD NATURAL NOT NULL NUMERIC OF OFFSET ON OPTIMIZE OPTION OR ORDER OUT OUTER OVER PARTITION PRECISION PRIMARY PROCEDURE RANGE RANK READ REAL RECURSIVE ' +
  'REFERENCES REGEXP RELEASE RENAME REPEAT REPLACE REQUIRE RESTRICT RETURN RETURNING REVOKE RIGHT RLIKE ROW ROWS SCHEMA SELECT SET SHOW SMALLINT SOME SQL STARTING STRAIGHT_JOIN TABLE TERMINATED THEN TO TRAILING TRIGGER TRUE ' +
  'UNDO UNION UNIQUE UNLOCK UNSIGNED UPDATE USAGE USE USER USING VALUES VARCHAR VARYING WHEN WHERE WHILE WINDOW WITH WRITE XOR ZEROFILL').split(' '));

function plainName(name, dialect) {
  if (!/^[\p{L}_][\p{L}\p{N}_$]*$/u.test(name) || RESERVED.has(name.toUpperCase())) return false;
  if (dialect === 'postgresql' || dialect === 'postgres' || dialect === 'redshift') return name === name.toLowerCase();
  if (dialect === 'oracle' || dialect === 'db2') return name === name.toUpperCase();
  return true;
}
function quoteName(name, dialect) {
  if (mysqlLike(dialect)) return '`' + name.replaceAll('`', '``') + '`';
  if (dialect === 'mssql' || dialect === 'sqlserver') return `[${name.replaceAll(']', ']]')}]`;
  return `"${name.replaceAll('"', '""')}"`;
}
const writeName = (name, dialect) => plainName(name, dialect) ? name : quoteName(name, dialect);
const sameName = (a, b) => String(a).toLowerCase() === String(b).toLowerCase();

module.exports = { plainName, quoteName, writeName, sameName };
