'use strict';

const { AS_WRITTEN } = require('./queries');

// The blanks around = in the options of PostgreSQL, and in virtual tables of SQLite. The original has a blank before the sign behind the words that it knows for a statement, and leaves the others as they are written; behind
// the sign it depends on the word and on the value.

/** The kinds of values that have a blank before them: n a name, d a number, s a text, t true, false, on and off, o none. */
const kindOf = ({ token, text }) => token?.kind === 'number' ? 'd' : token?.kind === 'string' ? 's' : /^(?:true|false|on|off)$/iu.test(text) ? 't' : /^none$/iu.test(text) ? 'o' : 'n';
/** 'nt: SFUNC MSFUNC': the words with a blank before a name and before true. '*': the words that the original does not know. */
const known = (...rows) => { const found = new Map(); for (const row of rows) { const [kinds, words] = row.split(':'); for (const word of words.trim().split(' ')) found.set(word, kinds); } return found; };

const ofTable = (...rows) => Object.assign(known(...rows), { isTable: true });

const STORAGE = 'FILLFACTOR USER_CATALOG_TABLE AUTOVACUUM_ENABLED AUTOVACUUM_VACUUM_THRESHOLD AUTOVACUUM_VACUUM_SCALE_FACTOR AUTOVACUUM_ANALYZE_THRESHOLD AUTOVACUUM_ANALYZE_SCALE_FACTOR AUTOVACUUM_VACUUM_COST_DELAY AUTOVACUUM_VACUUM_COST_LIMIT AUTOVACUUM_FREEZE_MIN_AGE AUTOVACUUM_FREEZE_MAX_AGE AUTOVACUUM_FREEZE_TABLE_AGE';
const OF_INDEX = known(':FILLFACTOR FASTUPDATE BUFFERING GIN_PENDING_LIST_LIMIT PAGES_PER_RANGE N_DISTINCT N_DISTINCT_INHERITED');
const COSTS = 'RANDOM_PAGE_COST SEQ_PAGE_COST EFFECTIVE_IO_CONCURRENCY';
const NONE = known();
const STATEMENTS = [
  [/^CREATE AGGREGATE/u, known('nto:SFUNC COMBINEFUNC SERIALFUNC DESERIALFUNC MSFUNC MINVFUNC MFINALFUNC', 't:STYPE', 'd:SSPACE MSSPACE', ':FINALFUNC FINALFUNC_MODIFY SORTOP PARALLEL', 'ds:INITCOND MINITCOND', 'no:MSTYPE')],
  [/^CREATE OPERATOR/u, known('ndsto:LEFTARG RIGHTARG PROCEDURE FUNCTION COMMUTATOR NEGATOR RESTRICT JOIN', 't:HASHES MERGES *')],
  [/^ALTER OPERATOR/u, known('ndsto:RESTRICT JOIN', 't:COMMUTATOR *')],
  [/^CREATE TYPE/u, known('ndsto:INPUT OUTPUT RECEIVE SEND TYPMOD_IN TYPMOD_OUT ANALYZE SUBSCRIPT INTERNALLENGTH ALIGNMENT STORAGE LIKE CATEGORY PREFERRED DEFAULT ELEMENT DELIMITER COLLATABLE', 't:PASSEDBYVALUE', ':SUBTYPE SUBTYPE_OPCLASS COLLATION CANONICAL SUBTYPE_DIFF MULTIRANGE_TYPE_NAME')],
  [/^ALTER TYPE/u, NONE],
  [/^CREATE COLLATION/u, known('ndsto:LOCALE LC_COLLATE LC_CTYPE PROVIDER DETERMINISTIC VERSION RULES', 't:*')],
  [/^(?:CREATE|ALTER) SUBSCRIPTION/u, known('to:ENABLED CREATE_SLOT COPY_DATA CONNECT BINARY', 'o:SLOT_NAME', ':SYNCHRONOUS_COMMIT STREAMING', 't:*')],
  [/^(?:CREATE|ALTER) PUBLICATION/u, known(':PUBLISH', 't:PUBLISH_VIA_PARTITION_ROOT *')],
  [/^CREATE TEXT SEARCH/u, known(':TEMPLATE PARSER COPY START INIT LEXIZE')],
  [/^CREATE TABLESPACE/u, NONE], [/^ALTER TABLESPACE/u, known(`t:${COSTS} *`)],
  [/^CREATE DATABASE/u, known(':OWNER TEMPLATE ENCODING TABLESPACE CONNECTION LIMIT', 't:LOCALE LC_COLLATE LC_CTYPE ALLOW_CONNECTIONS IS_TEMPLATE')],
  [/^(?:CREATE|ALTER) (?:OR REPLACE )?(?:LOCAL |GLOBAL )?(?:TEMP |TEMPORARY )?(?:RECURSIVE |MATERIALIZED )?VIEW/u, NONE],
  [/^(?:CREATE|ALTER) (?:UNIQUE )?INDEX/u, OF_INDEX], [/^ALTER TABLE/u, ofTable(`t:${STORAGE} *`)], [/^CREATE (?:\w+ ){0,2}TABLE/u, ofTable(':FILLFACTOR')]
];
const heads = new WeakMap();
/** What the original knows for the statement that these leaves belong to, if it is one with options. */
function wordsOfStatement(leaves) {
  if (!heads.has(leaves)) { const words = []; for (const { token, isComment } of leaves) { if (isComment) continue; if (token?.kind !== 'word' || words.length > 6) break; words.push(token.upper); } const text = words.join(' '); heads.set(leaves, STATEMENTS.find(([head]) => head.test(text))?.[1]); }
  return heads.get(leaves);
}
/** The words that SQLite knows. In what is given to the module of a virtual table a blank stands between one of these and the sign, and everything else stays as it is written. */
const OF_SQLITE = new Set(('ABORT ADD AFTER ALL ALTER ALWAYS ANALYZE AND ANY AS ASC ASCII ATTACH AUTOINCREMENT BACKUP BEFORE BEGIN BETWEEN BINARY BLOB BOOLEAN BY CASCADE CASE CHARACTER CHECK CLONE COLLATE COLUMN COMMIT CONFLICT CONSTRAINT CREATE CROSS CSV CURRENT DATABASE DATABASES DATE DATETIME DEFAULT DEFERRABLE ' +
  'DEFERRED DELETE DESC DETACH DISTINCT DO DROP DUMP EACH ELSE END ESCAPE EXCEPT EXCLUSIVE EXISTS EXIT EXPLAIN FAIL FALSE FAST FILE FILTER FIRST FOLLOWING FOR FOREIGN FROM FULL GENERATED GLOB GROUP HAVING HEADER IF IGNORE IMMEDIATE IMPORT IN INDEX INDEXED INDICES INITIALLY INNER INSERT INSTEAD INT INTEGER ' +
  'INTERSECT INTO IS ISNULL JOIN KEY LAST LEFT LIKE LIMIT LIST LOAD LOG MATCH MEMORY MODE NATURAL NO NONE NORMAL NOT NOTHING NOTNULL NULL NULLS NUMERIC OF OFF OFFSET ON OPEN OR ORDER OUTER OUTPUT OVER PARTIAL PARTITION PERSIST PLAN PRAGMA PRECEDING PRIMARY PRINT QUERY QUOTE RAISE RANGE READ REAL RECURSIVE ' +
  'REFERENCES REGEXP REINDEX RELEASE RENAME REPLACE RESTART RESTORE RESTRICT RETURNING RIGHT ROLLBACK ROW ROWID ROWS SAVE SAVEPOINT SCHEMA SELECT SEPARATOR SESSION SET SHOW SIMPLE STATS STORED STRICT SYSTEM TABLE TABLES TEMP TEMPORARY TEXT THEN TIME TIMEOUT TIMER TIMESTAMP TO TRACE TRANSACTION TRIGGER TRUE ' +
  'TRUNCATE UNBOUNDED UNION UNIQUE UNKNOWN UPDATE USING VACUUM VALUES VARCHAR VARYING VIEW VIRTUAL WHEN WHERE WINDOW WITH WITHOUT YES').split(' '));
/** The gap before = and before the value behind it: undefined where one blank stands. */
function signOf(at) {
  if (at.dialect === 'sqlite') return [at.leaf, at.leaves[at.at - 1]].some(({ token }) => token?.kind === 'word' && OF_SQLITE.has(token.upper)) ? undefined : AS_WRITTEN;
  const { leaf, leaves } = at, isSign = leaf.text === '=', word = leaves[at.at - (isSign ? 1 : 2)], isPart = leaves[at.at - (isSign ? 2 : 3)]?.text === '.'; let given = wordsOfStatement(leaves); if (!given) return undefined;
  if (given.isTable) given = ofPart(at, given);
  const upper = word?.token?.upper, kinds = isPart ? undefined : given.get(upper); return (isSign ? kinds !== undefined && upper !== '*' : (kinds ?? given.get('*') ?? '').includes(kindOf(leaf))) ? undefined : AS_WRITTEN;
}
/** The place of the parenthesis around the next word. */
function openOf(at) { let depth = 0; for (let index = at.at - 1; index > 0; index--) { const { text, token } = at.leaves[index]; if (token?.kind !== 'symbol') continue; if (text === ')') depth++; else if (text === '(' && depth-- === 0) return index; } return 0; }
/** What is known inside a table: WITH (…) of a constraint, of a column's own key, and ALTER COLUMN … SET (…). */
function ofPart(at, given) {
  const { leaves } = at, open = openOf(at), before = leaves[open - 1]?.token?.upper; if (leaves[0].token?.upper === 'CREATE') return before === 'WITH' && leaves[open - 2]?.text !== ')' ? NONE : given;
  return before === 'WITH' || leaves.slice(Math.max(1, open - 5), open).some(({ token }) => token?.upper === 'ALTER') ? OF_INDEX : given;
}

module.exports = { STORAGE: new Set(STORAGE.split(' ')), signOf };
