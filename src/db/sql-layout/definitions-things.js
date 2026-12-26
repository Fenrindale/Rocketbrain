'use strict';

const { GAPS } = require('./engine');

// What can be made, changed and dropped in each database. A statement about something else is not known there: its first words stand each on a line of its own, and the rest begins the next one.

const list = words => new Set(words.split(' '));
/** The words before the name of a thing. */
const ALL = 'TABLE VIEW INDEX TRIGGER USER ROLE SCHEMA FUNCTION PROCEDURE SEQUENCE TYPE CONSTRAINT UNIQUE';
const THINGS = {
  sqlite: list('TABLE VIEW INDEX TRIGGER VIRTUAL UNIQUE'),
  mysql: list(`TABLE VIEW INDEX TRIGGER USER ROLE SCHEMA FUNCTION PROCEDURE UNIQUE DATABASE EVENT SERVER TABLESPACE UNDO LOGFILE AGGREGATE RESOURCE SPATIAL FULLTEXT INSTANCE DEFINER ALGORITHM SQL IGNORE ONLINE OFFLINE PREPARE EXTERNAL JSON VECTOR LIBRARY`),
  postgresql: list(`${ALL} DATABASE EVENT SERVER TABLESPACE AGGREGATE COLLATION CONVERSION DOMAIN EXTENSION GROUP LANGUAGE TRUSTED PROCEDURAL OPERATOR POLICY PUBLICATION SUBSCRIPTION ROUTINE RULE STATISTICS TEXT TRANSFORM CAST ACCESS MATERIALIZED FOREIGN UNLOGGED DEFAULT LARGE OWNED SYSTEM RECURSIVE`),
  oracle: list(`${ALL} DATABASE TABLESPACE CLUSTER CONTEXT CONTROLFILE DIMENSION DIRECTORY DISKGROUP EDITION FLASHBACK INDEXTYPE JAVA LIBRARY LOCKDOWN MATERIALIZED OPERATOR OUTLINE PACKAGE PFILE SPFILE PLUGGABLE PROFILE RESTORE ROLLBACK SYNONYM PUBLIC PRIVATE SHARED BITMAP MULTIVALUE VECTOR SYSTEM SESSION RESOURCE UNDO BIGFILE SMALLFILE EDITIONABLE NONEDITIONABLE EDITIONING FORCE NO AND NOFORCE DUPLICATED SHARDED IMMUTABLE BLOCKCHAIN DOMAIN USECASE ANALYTIC ATTRIBUTE HIERARCHY AUDIT UNIFIED PROPERTY ASSERTION MLE VIEWS`),
  h2: list('TABLE VIEW INDEX TRIGGER USER ROLE SCHEMA SEQUENCE CONSTRAINT UNIQUE ALIAS AGGREGATE CONSTANT DOMAIN TYPE LINKED SYNONYM PRIMARY SPATIAL HASH MEMORY CACHED FORCE ALL NULLS MATERIALIZED LOCAL GLOBAL NOT'),
  hsqldb: list(`${ALL} AGGREGATE ALIAS CAST COLLATION CHARACTER DOMAIN SYNONYM TEXT CACHED MEMORY LOCAL GLOBAL ASSERTION TRANSLATION ROUTINE SPECIFIC CATALOG SESSION DECLARED PERIOD`),
  derby: list(`${ALL} SYNONYM DERBY`), generic: list(`${ALL} CAST COLLATION DOMAIN TRANSFORM LOCAL GLOBAL CHARACTER TRANSLATION ASSERTION ROUTINE SPECIFIC ORDERING USER`)
};
THINGS.mariadb = new Set([...THINGS.mysql, 'SEQUENCE', 'PACKAGE', 'HANDLER', 'VECTOR']);
/** Words between the verb and the thing, and the databases in which each of them has a line of its own in a statement that is not known. */
const BETWEEN = list('OR REPLACE ALTER TEMPORARY TEMP GLOBAL LOCAL IF NOT EXISTS'), ALONE = { OR: list('postgresql oracle h2 mysql mariadb'), REPLACE: list('postgresql oracle h2 sqlite'), TEMPORARY: list('oracle h2 mysql mariadb sqlite') };

/** Lays out CREATE foo a of a database that knows no foo. Gives false for a statement about something that there is, of which it takes nothing. */
function unknownThing(at, box) {
  const known = THINGS[at.dialect]; if (!known || !at.is('CREATE', 'ALTER', 'DROP')) return false; let index = 1; const wordAt = number => { const token = at.after(number)?.token; return token?.kind === 'word' ? token.upper : undefined; };
  while (BETWEEN.has(wordAt(index)) && !known.has(wordAt(index))) index++; const word = wordAt(index); if (word !== undefined ? known.has(word) : at.after(index)) return false; if (wordAt(1) === 'TEMPORARY' && (at.dialect === 'postgresql' || at.dialect === 'hsqldb')) return false;
  at.take(box); let isLine = true; while (at.leaf) { const upper = at.leaf.token.upper, isAlone = ALONE[upper]?.has(at.dialect); at.take(box, isLine ? { gap: GAPS.LINE, indent: 0 } : undefined); isLine = isAlone && index > 1; index--; } return true;
}

module.exports = { unknownThing };
