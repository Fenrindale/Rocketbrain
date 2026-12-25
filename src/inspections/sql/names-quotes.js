'use strict';

const { replace } = require('./report');

// Names that are words of the language. The reader takes them for names only where a statement cannot be read otherwise and nothing but a name can stand: create table order (id int).

const words = text => new Set(text.split(' '));
const SHARED = 'ALL AND AS BETWEEN CHECK COLUMN CREATE DEFAULT DISTINCT ELSE FROM GROUP HAVING IN INTERSECT INTO NOT NULL ON OR ORDER SELECT TABLE THEN TO UNION UNIQUE WHERE';
const OF_MYSQL = 'ACCESSIBLE ADD ALTER ANALYZE ASC ASENSITIVE BEFORE BIGINT BINARY BLOB BOTH BY CALL CASCADE CASE CHANGE CHAR CHARACTER COLLATE CONDITION CONSTRAINT CONTINUE CONVERT ' +
  'CROSS CURRENT_DATE CURRENT_TIME CURRENT_TIMESTAMP CURRENT_USER CURSOR DATABASE DATABASES DAY_HOUR DAY_MICROSECOND DAY_MINUTE DAY_SECOND DEC DECIMAL DECLARE DELAYED ' +
  'DELETE DESC DESCRIBE DETERMINISTIC DISTINCTROW DIV DOUBLE DROP DUAL EACH ELSEIF ENCLOSED ESCAPED EXCEPT EXISTS EXIT EXPLAIN FALSE FETCH FLOAT FLOAT4 FLOAT8 FOR FORCE ' +
  'FOREIGN FULLTEXT GRANT HIGH_PRIORITY HOUR_MICROSECOND HOUR_MINUTE HOUR_SECOND IF IGNORE INDEX INFILE INNER INOUT INSENSITIVE INSERT INT INT1 INT2 INT3 INT4 INT8 INTEGER ' +
  'INTERVAL IS ITERATE JOIN KEY KEYS KILL LEADING LEAVE LEFT LIKE LIMIT LINEAR LINES LOAD LOCALTIME LOCALTIMESTAMP LOCK LONG LONGBLOB LONGTEXT LOOP LOW_PRIORITY ' +
  'MASTER_SSL_VERIFY_SERVER_CERT MATCH MAXVALUE MEDIUMBLOB MEDIUMINT MEDIUMTEXT MIDDLEINT MINUTE_MICROSECOND MINUTE_SECOND MOD MODIFIES NATURAL NO_WRITE_TO_BINLOG NUMERIC ' +
  'OPTIMIZE OPTION OPTIONALLY OUT OUTER OUTFILE OVER PARTITION PRECISION PRIMARY PROCEDURE PURGE RANGE READ READS READ_WRITE REAL RECURSIVE REFERENCES REGEXP RELEASE ' +
  'RENAME REPEAT REPLACE REQUIRE RESIGNAL RESTRICT RETURN REVOKE RIGHT RLIKE ROWS ROW_NUMBER SCHEMA SCHEMAS SECOND_MICROSECOND SENSITIVE SEPARATOR SET SHOW SIGNAL SMALLINT ' +
  'SPATIAL SPECIFIC SQL SQLEXCEPTION SQLSTATE SQLWARNING SQL_BIG_RESULT SQL_CALC_FOUND_ROWS SQL_SMALL_RESULT SSL STARTING STRAIGHT_JOIN TERMINATED TINYBLOB TINYINT ' +
  'TINYTEXT TRAILING TRIGGER TRUE UNDO UNLOCK UNSIGNED UPDATE USAGE USE USING UTC_DATE UTC_TIME UTC_TIMESTAMP VALUES VARBINARY VARCHAR VARCHARACTER VARYING WHEN WHILE ' +
  'WINDOW WITH WRITE XOR YEAR_MONTH ZEROFILL';
const RESERVED = {
  sqlite: words(SHARED + ' ' + 'ADD ALTER AUTOINCREMENT BY CASE COLLATE COMMIT CONSTRAINT CROSS DEFERRABLE DELETE DROP ESCAPE EXCEPT EXISTS FOREIGN FULL INDEX INNER INSERT IS ISNULL JOIN LEFT LIMIT ' +
    'NATURAL NOTNULL OUTER PRIMARY REFERENCES REGEXP RELEASE RIGHT ROLLBACK SAVEPOINT SET TRANSACTION UPDATE USING VALUES WHEN'),
  mysql: words(SHARED + ' ' + OF_MYSQL + ' ' + 'CUBE CUME_DIST DENSE_RANK EMPTY FIRST_VALUE FUNCTION GENERATED GET GROUPING GROUPS IO_AFTER_GTIDS IO_BEFORE_GTIDS JSON_TABLE LAG LAST_VALUE LATERAL LEAD MANUAL ' +
    'MASTER_BIND NTH_VALUE NTILE OF OPTIMIZER_COSTS PARALLEL PERCENT_RANK QUALIFY RANK ROW STORED SYSTEM TABLESAMPLE VIRTUAL'),
  mariadb: words(SHARED + ' ' + OF_MYSQL + ' ' + 'CURRENT_ROLE GENERAL OFFSET RETURNING'),
  postgresql: words(SHARED + ' ' + 'ANALYSE ANALYZE ANY ARRAY ASC ASYMMETRIC AUTHORIZATION BINARY BOTH CASE CAST COLLATE CONSTRAINT CROSS CURRENT_CATALOG CURRENT_DATE CURRENT_ROLE CURRENT_SCHEMA ' +
    'CURRENT_TIME CURRENT_TIMESTAMP CURRENT_USER DEFERRABLE DESC DO END EXCEPT FALSE FETCH FOR FOREIGN FREEZE FULL GRANT ILIKE INITIALLY INNER ISNULL JOIN LEADING LEFT ' +
    'LIKE LIMIT LOCALTIME LOCALTIMESTAMP NATURAL NOTNULL OFF OFFSET ONLY OUTER OVERLAPS PRIMARY REFERENCES RETURNING RIGHT SESSION_USER SIMILAR SOME SYMMETRIC TRAILING ' +
    'TRUE USER USING VARIADIC VERBOSE WHEN WITH'),
  oracle: words(SHARED + ' ' + 'ACCESS ADD ALTER ANY ASC AUDIT BY CHAR CLUSTER COMMENT COMPRESS CONNECT CURRENT DATE DECIMAL DELETE DESC DROP EXCLUSIVE EXISTS FILE FLOAT FOR GRANT IDENTIFIED ' +
    'IMMEDIATE INCREMENT INDEX INITIAL INSERT INTEGER IS LEVEL LIKE LOCK LONG MAXEXTENTS MINUS MLSLABEL MODE MODIFY NOAUDIT NOCOMPRESS NOWAIT NUMBER OF OFFLINE ONLINE ' +
    'OPTION PCTFREE PRIOR PRIVILEGES PUBLIC RAW RENAME RESOURCE REVOKE ROW ROWID ROWNUM ROWS SESSION SET SHARE SIZE SMALLINT START SUCCESSFUL SYNONYM SYSDATE TRIGGER UID ' +
    'UPDATE USER VALIDATE VALUES VARCHAR VARCHAR2 VIEW WHENEVER WITH'),
  sqlserver: words(SHARED + ' ' + 'ADD ALTER ANY ASC AUTHORIZATION BACKUP BEGIN BREAK BROWSE BULK BY CASCADE CASE CHECKPOINT CLOSE CLUSTERED COALESCE COLLATE COMMIT COMPUTE CONSTRAINT CONTAINS ' +
    'CONTAINSTABLE CONTINUE CONVERT CROSS CURRENT CURRENT_DATE CURRENT_TIME CURRENT_TIMESTAMP CURRENT_USER CURSOR DATABASE DBCC DEALLOCATE DECLARE DELETE DENY DESC DISK ' +
    'DISTRIBUTED DOUBLE DROP DUMP END ERRLVL ESCAPE EXCEPT EXEC EXECUTE EXISTS EXIT EXTERNAL FETCH FILE FILLFACTOR FOR FOREIGN FREETEXT FREETEXTTABLE FULL FUNCTION GOTO ' +
    'GRANT HOLDLOCK IDENTITY IDENTITYCOL IDENTITY_INSERT IF INDEX INNER INSERT IS JOIN KEY KILL LEFT LIKE LINENO MERGE NATIONAL NOCHECK NONCLUSTERED NULLIF OF OFF OFFSETS ' +
    'OPEN OPENDATASOURCE OPENQUERY OPENROWSET OPENXML OPTION OUTER OVER PERCENT PIVOT PLAN PRIMARY PRINT PROC PROCEDURE PUBLIC RAISERROR READ READTEXT RECONFIGURE ' +
    'REFERENCES REPLICATION RESTORE RESTRICT RETURN REVERT REVOKE RIGHT ROLLBACK ROWCOUNT ROWGUIDCOL RULE SAVE SCHEMA SECURITYAUDIT SESSION_USER SET SETUSER SHUTDOWN SOME ' +
    'STATISTICS SYSTEM_USER TABLESAMPLE TEXTSIZE TOP TRAN TRANSACTION TRIGGER TRUNCATE TSEQUAL UNPIVOT UPDATE UPDATETEXT USE USER VALUES VARYING VIEW WAITFOR WHEN WHILE ' +
    'WITH WRITETEXT'),
  h2: words('CROSS CURRENT_DATE CURRENT_TIME CURRENT_TIMESTAMP DISTINCT EXCEPT EXISTS FALSE FOR FROM FULL GROUP HAVING INNER INTERSECT IS JOIN LIKE LIMIT MINUS NATURAL NOT NULL ON ' +
    'ORDER PRIMARY ROWNUM SELECT SYSDATE SYSTIME SYSTIMESTAMP TODAY TRUE UNION UNIQUE WHERE')
};
RESERVED.cockroach = RESERVED.postgresql;
/** The names of parameters and variables of Oracle belong to PL/SQL, which has a list of its own. */
const OF_ROUTINES = words(SHARED + ' ' + 'ALTER ANY ASC AT BEGIN BY CASE CLUSTER COLUMNS COMPRESS CONNECT CURSOR DECLARE DESC DROP END EXCEPTION EXCLUSIVE FETCH FOR FUNCTION GOTO GRANT IDENTIFIED IF INDEX ' +
  'INDEXES INSERT IS LIKE LOCK MINUS MODE NOCOMPRESS NOWAIT OF OPTION OVERLAPS PROCEDURE PUBLIC RESOURCE REVOKE SHARE SIZE SQL START SUBTYPE TYPE UPDATE VALUES VIEW WHEN ' +
  'WITH');
OF_ROUTINES.delete('COLUMN');
// Functions without parentheses: where a value may stand the original does not take them for names.
const VALUE = /^(?:CURRENT_\w+|LOCALTIME(?:STAMP)?|UTC_\w+|SESSION_USER|SYSTEM_USER|USER|ROWNUM|SYSDATE|TODAY)$/u;

// Behind the name of a table these begin a rule, so the original does not take them for the name of a column.
const RULE = /^(?:CHECK|CONSTRAINT|FOREIGN|PRIMARY|UNIQUE)$/u, RULE_OF_SERVERS = /^(?:FULLTEXT|INDEX|KEY|SPATIAL)$/u;

/** A reserved word that is used as a name without quotes. The fix quotes it as the dialect does. */
const SqlIdentifierInspection = {
  dialects: Object.keys(RESERVED),
  check({ model, dialect, report }) {
    const isMs = dialect === 'sqlserver', isUpper = dialect === 'oracle' || dialect === 'h2', quoted = name => model.isMysql ? `\`${name}\`` : isMs ? `[${name}]` : `"${name}"`;
    const look = (token, list = RESERVED[dialect]) => {
      if (token?.kind !== 'word' || !list.has(token.upper)) return; const name = model.textOf(token);
      report(token, `${name} is a word of the language: as a name it needs quotes.`, { fixes: [{ name: 'Quote identifier', edits: [replace(token, quoted(isUpper ? token.upper : model.isPostgres ? name.toLowerCase() : name))] }] });
    };
    // Oracle has no AS before the alias of a table, so there the word may as well go on with the statement.
    const isOfOracle = node => dialect === 'oracle' && model.ancestor(node, 'from')?.parent?.kind === 'select';
    const hasList = !(dialect === 'sqlite' || dialect === 'oracle'), known = node => model.resolve(node).is === 'column';
    for (const node of model.all('table', 'column', 'column-definition', 'field-definition', 'parameter-definition', 'variable-definition', 'cursor-definition', 'condition-definition', 'exception-definition', 'type-definition', 'loop', 'constraint', 'alter-action', 'cte', 'create-view', 'item', 'derived', 'table-function', 'nested')) {
      const { parent } = node;
      switch (node.kind) {
        case 'table':
          // FROM DUAL of MySQL is no table of anybody.
          if (node.parts.length === 1 && parent?.kind !== 'execute' && !(node.parts[0].upper === 'USER' && parent?.kind === 'drop' && /^(?:FUNCTION|PROCEDURE)$/u.test(parent.what)) && !(model.isMysql && parent?.kind === 'from' && node.parts[0].upper === 'DUAL') && !(parent?.kind === 'alter-table' && parent.actions[0]?.word === 'OTHER')) look(node.parts[0]);
          if (isOfOracle(node)) look(node.alias); if (hasList) node.columns?.forEach(token => look(token)); break;
        case 'column': {
          if (node.parts.length > 1 || !RESERVED[dialect].has(node.parts[0].upper)) break; const isValue = VALUE.test(node.parts[0].upper), isIndex = parent.kind === 'create-index';
          if (isIndex && (!hasList || model.isPostgres && isValue) || parent.kind === 'set-column' && isValue && (model.isMysql || isMs || dialect === 'h2')) break; if (known(node)) look(node.parts[0]); break;
        }
        // H2 is not that strict in CREATE TABLE. ADD NOT NULL has no name yet: only SQLite and Oracle, which need no type, take the word for one.
        case 'column-definition': if (dialect !== 'h2' && !(hasList && !node.type && /^(?:NOT|NULL)$/u.test(node.name.upper)) && parent.kind !== 'table-function' && !RULE.test(node.name.upper) && !((model.isMysql || isMs) && RULE_OF_SERVERS.test(node.name.upper))) look(node.name); break;
        case 'constraint': look(node.name); break;
        case 'parameter-definition': look(node.name, dialect === 'oracle' ? OF_ROUTINES : undefined); break;
        // PL/SQL takes many of the words of SQL for names. The original tells of them behind DECLARE only.
        case 'variable-definition': if (dialect !== 'oracle' || parent.declareToken && !OF_ROUTINES.has(node.name.upper)) look(node.name); break;
        case 'field-definition': if (dialect !== 'oracle' || parent.kind !== 'create-type') look(node.name); break; case 'cursor-definition': case 'condition-definition': case 'exception-definition': case 'type-definition': look(node.name); break; case 'loop': look(node.variable); break;
        case 'alter-action': if (node.word === 'RENAME' && (isMs || dialect === 'h2')) break; if (node.what === 'COLUMN' ? node.name?.kind === 'word' && RESERVED[dialect].has(node.name.upper) && known(node) : true) look(node.name); if (node.to?.kind === 'word') look(node.to); break;
        case 'cte': look(node.name); node.columns?.forEach(token => look(token)); break; case 'create-view': node.columns?.forEach(token => look(token)); break;
        // The others take any word behind AS.
        case 'item': if (model.isPostgres && node.as) look(node.alias); break;
        default: if (isOfOracle(node)) look(node.alias); else if (hasList && node.columns?.[0]?.kind !== 'column') node.columns?.forEach(token => look(token));
      }
    }
  }
};

module.exports = { SqlIdentifierInspection };
