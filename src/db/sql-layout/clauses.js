'use strict';

const { plainly } = require('./builder');
const parts = require('./clause-parts');
const { body, isMySql } = require('./definitions-parts');
const { acted, condition, filtered, ruled } = require('./definitions-conditions');
const { rights, spaceOut } = require('./definitions-blanks');
const { unknownThing } = require('./definitions-things');
const { Align, GAPS, gap } = require('./engine');
const { AS_WRITTEN } = require('./queries');

// The statements that consist of clauses: with which words these begin in each dialect, and how what stands in them is laid out where that is not as usual.

const { CHANGED, SEQUENCE, clauses, elementsOf, gapOf, listOf, partOf, partsOf, table, wordsOf } = parts;
const CHANGE = 'RENAME OWNER ALTER ADD DROP SET RESET VALIDATE', NESTED = { in: table('', { CONSTRAINT: { in: table('-NOT', { CHECK: { setting: 'CONSTRAINT_WRAP_2' } }) }, CHECK: {}, '-NOT': {} }) };
/** ON of MySQL in DATABASE: DEFAULT CHARACTER SET is one head. */
const CHARACTERS = 'DEFAULT CHARACTER COLLATE ENCRYPTION DEFAULT_CHARACTER DEFAULT_CHARSET DEFAULT_COLLATE DEFAULT_ENCRYPTION -COMMENT -IF -UPGRADE';
/** What an element of a list says behind its name ends at the comma. */
const ofItem = { isShort: true }, apart = { list: 'parts' }, inside = { list: 'inside' };
/**
 * The clauses of the statements that the reader only passes over, by the verb and the kind of the thing that they are about, or only by the kind. What a dialect does in another way stands in a list of its own.
 */
const STATEMENTS = {
  usual: {
    SEQUENCE, SCHEMA: table('AUTHORIZATION RENAME OWNER DEFAULT CHARACTER COLLATE COMMENT -IF'), DATABASE: table('RENAME OWNER_TO -SET -IF'), 'ALTER DATABASE': table('RENAME OWNER', { SET: { rule: setting } }),
    USER: table('PASSWORD VALID CONNECTION_LIMIT IN_ROLE IN_GROUP ADMIN ROLE USER SYSID RENAME -IN -WITH -SET -RESET -LOGIN -NOLOGIN -SUPERUSER -NOSUPERUSER -CREATEDB -NOCREATEDB -CREATEROLE -NOCREATEROLE -INHERIT -NOINHERIT -REPLICATION -NOREPLICATION -BYPASSRLS -NOBYPASSRLS -ENCRYPTED -IF'),
    TABLESPACE: table('OWNER RENAME -LOCATION -WITH -SET -RESET'), EXTENSION: table('VERSION -WITH -SCHEMA -CASCADE -IF'), DOMAIN: table('COLLATE NOT DEFAULT -NULL -IF', { CONSTRAINT: { props: { isNest: true }, in: table('', { CHECK: { rule: condition } }) }, CHECK: { rule: condition } }), 'ALTER DOMAIN': table(CHANGE, { 'DROP+CONSTRAINT': { in: table('-IF+EXISTS') }, ADD: NESTED }),
    INDEX: table('RENAME ON -SET -RESET -ATTACH -REBUILD -REORGANIZE -DISABLE -ENABLE -UNUSABLE -COMPILE -PARALLEL -NOPARALLEL -MONITORING -NOMONITORING -COALESCE -VISIBLE -INVISIBLE', { WITH: apart }), VIEW: table('RENAME OWNER SET RESET -IF+EXISTS', { ALTER: { isLast: true } }), TYPE: table(CHANGE, { ADD_ATTRIBUTE: { rule: attribute }, ALTER_ATTRIBUTE: {}, DROP_ATTRIBUTE: { in: table('-IF+EXISTS') } }),
    TRIGGER: table('ON RENAME ENABLE DISABLE -IF'), EVENT: table('-ON -WHEN -FOR', { EXECUTE: { props: { gap: GAPS.LINE, indent: 0 } } }), POLICY: table('ON AS -FOR -TO -IF', { USING: { rule: ruled }, WITH: { rule: ruled } }), RULE: table('ON TO -AS', { WHERE: { rule: filtered }, DO: { rule: acted } }), SERVER: table('TYPE VERSION FOREIGN OPTIONS OWNER -IF'), MAPPING: table('SERVER OPTIONS -FOR -IF'), WRAPPER: table('OPTIONS -HANDLER -VALIDATOR'),
    PUBLICATION: table('FOR ADD SET DROP OWNER RENAME', { WITH: apart }), SUBSCRIPTION: table('CONNECTION PUBLICATION ADD SET DROP OWNER RENAME -ENABLE -DISABLE -REFRESH', { WITH: apart }), STATISTICS: table('-ON -FROM -IF'), METHOD: table('TYPE HANDLER'), CAST: table('WITH -WITHOUT -AS'), AGGREGATE: table(CHANGE, { '': apart }), OPERATOR: table('', { '': apart }), COLLATION: table(`${CHANGE} -IF`, { '': apart }), CONFIGURATION: table(CHANGE, { '': apart }),
    LINK: table('', { USING: { props: { gap: GAPS.LINE } }, CONNECT: { props: { gap: GAPS.LINE } } }), SYNONYM: table('-FOR'), PROCEDURE: table(`${CHANGE} COMPILE`), FUNCTION: table(`${CHANGE} COMPILE`), PACKAGE: table('COMPILE'), PROFILE: table('-LIMIT'), DIRECTORY: table('-AS'), LANGUAGE: table(''), CONVERSION: table('-FOR'), CONTEXT: table('-USING'), SYSTEM: table('-SET'), SESSION: table('-SET')
  },
  postgresql: { 'ALTER SEQUENCE': CHANGED, STATISTICS: table('-IF', { ON: { rule: counted } }) },
  oracle: { 'CREATE VIEW': table('ON -TABLESPACE -PCTFREE -LOGGING -NOLOGGING -PARALLEL -NOPARALLEL -CACHE -NOCACHE -WITH -FOR -PURGE'), USER: table('DEFAULT TEMPORARY LOCAL ACCOUNT QUOTA PASSWORD CONTAINER -IDENTIFIED -NOT', { PROFILE: { hasFirst: true } }), 'ALTER USER': table(''), ROLE: table(''), 'ALTER SEQUENCE': table(''), INDEX: table('RENAME'), SYSTEM: table('SCOPE SID', { '-SET': { rule: assigned } }), SESSION: table('', { '-SET': { rule: assigned } }), TABLESPACE: table(''), DATABASE: table('') },
  mysql: {
    USER: table('REQUIRE WITH COMMENT ATTRIBUTE DEFAULT_ROLE -PASSWORD -ACCOUNT -IF -FAILED~LOGIN~ATTEMPTS'), 'ALTER USER': table('REQUIRE WITH COMMENT ATTRIBUTE DEFAULT_ROLE -PASSWORD -ACCOUNT -IF -FAILED~LOGIN~ATTEMPTS', { IDENTIFIED: ofItem }), ROLE: table('-WITH -IF'), DATABASE: table(CHARACTERS), SCHEMA: table(CHARACTERS),
    SERVER: table('-IF'), TABLESPACE: table('ADD ENGINE')
  },
  sqlserver: {
    LOGIN: table('DEFAULT~DATABASE DEFAULT~LANGUAGE CHECK~POLICY CHECK~EXPIRATION SID -FROM', { '-WITH': { hasFirst: true } }), 'ALTER LOGIN': table('PASSWORD NAME DEFAULT~DATABASE DEFAULT~LANGUAGE CHECK~POLICY CHECK~EXPIRATION -WITH -DISABLE -ENABLE'), USER: table('-WITH -FOR -FROM -WITHOUT'), 'ALTER USER': table('-WITH', { NAME: ofItem, LOGIN: ofItem, PASSWORD: ofItem }), ROLE: table('AUTHORIZATION NAME -ADD -DROP -WITH'),
    SCHEMA: table('AUTHORIZATION -TRANSFER'), DATABASE: table('COLLATE -ON -LOG', { '': inside }), 'ALTER DATABASE': table('MODIFY RECOVERY COMPATIBILITY~LEVEL COLLATE -SET -WITH', { ADD: inside }), STATISTICS: table('-WITH', { ON: { list: 'under', isDeep: false } }), INDEX: table('-REBUILD -REORGANIZE -DISABLE', { ON: { list: 'under' }, WITH: apart }), KEY: table('WITH ENCRYPTION'), POLICY: table('ADD -WITH')
  }
};
/** CREATE LINKED TABLE l ('', 'jdbc:…') of H2: a line for each of its values. */
function linkedTable(at, node, box, { indent }) { while (at.leaf && !at.sign('(')) at.take(box, { indent }); const found = elementsOf(at), kids = partsOf(node); if (!found?.items.length) return undefined; body(at, box, found.items, (item, own) => wordsOf(at, kids, own, item.end)); at.rest(box, { indent }); return undefined; }
STATEMENTS.h2 = { 'CREATE LINKED': table('', { '-TABLE': { rule: linkedTable } }), ALIAS: table('', { '-AS': { rule(at, node, box) { at.take(box, { indent: 0 }); at.take(box, { gap: GAPS.LINE, indent: 0 }); } } }) }; const NOTHING = table(''); STATEMENTS.mariadb = STATEMENTS.mysql; for (const own of Object.values(STATEMENTS)) { own.ROLE ??= own.USER; own['ALTER ROLE'] ??= own['ALTER USER']; }
/** GRANT … ON … TO …: in MySQL the privileges are a clause, and ON belongs to it. */
const GRANT = { usual: table('-TO -FROM -WITH WITH_ADMIN WITH_INHERIT WITH_SET -CASCADE -RESTRICT -GRANTED -AS', { '-ON': { list: 'flat' } }), sqlserver: table('-ON -TO -FROM -WITH -CASCADE -AS'), mysql: table('TO GRANT_OPTION ADMIN_OPTION -FROM -WITH -AS -REQUIRE'), oracle: table('ON -WITH -CASCADE -FORCE -CONTAINER', { '-TO': { opens: true }, '-FROM': { opens: true } }), hsqldb: table('ON -TO -FROM -WITH -CASCADE -RESTRICT') };
GRANT.mariadb = GRANT.mysql;
/** Words that may stand between CREATE and the thing that is made. */
const BETWEEN = new Set(['FORCE', 'OR', 'REPLACE', 'ALTER', 'TEMPORARY', 'TEMP', 'GLOBAL', 'LOCAL', 'PUBLIC', 'PRIVATE', 'SHARED', 'MATERIALIZED', 'UNIQUE', 'BITMAP', 'FOREIGN', 'DATA', 'USER', 'EDITIONABLE', 'NONEDITIONABLE', 'IMMUTABLE', 'DATABASE', 'SERVER', 'SPATIAL', 'FULLTEXT', 'COLUMNSTORE', 'CLUSTERED', 'NONCLUSTERED', 'TEXT', 'SEARCH', 'ACCESS', 'SYMMETRIC', 'ASYMMETRIC', 'SECURITY']);
const COMMENT = table('IS -ON');

/** ALTER DATABASE d SET timezone TO 'UTC' */
function setting(at, node, box, { indent }) { const own = at.open(box, { indent }); own.goesOn = true; at.take(own); at.take(own); while (at.leaf) at.take(own, { indent: at.step * 2, gap: gapOf(at) }); return undefined; }
/** CREATE STATISTICS s ON a, b FROM t of PostgreSQL: the columns stand below each other, and FROM belongs to them. */
function counted(at, node, box, { indent, parts, end }) {
  const own = at.open(box, { indent }), align = new Align(); own.goesOn = true; at.take(own); let one;
  while (at.leaf && !at.has(end) && !at.is('FROM')) { if (at.sign(',')) { at.take(own, { gap: GAPS.NONE }); one = undefined; continue; } if (!one) { one = at.open(own, { indent: at.step, align, isAnchor: true }); one.goesOn = true; } const kid = parts.of(at, end); if (kid) partOf(at, kid, one); else if (at.sign('(')) listOf(at, parts, one); else at.take(one, { indent: at.step }); }
  at.rest(own, { indent: at.step }); return undefined;
}
/** ALTER SESSION SET a='x' of Oracle: the names that the original does not know keep the blanks around the sign. */
function assigned(at, node, box, { indent }) { while (at.leaf && !at.is('SCOPE', 'SID')) { const before = at.leaves[at.at - 1]; at.take(box, { indent, gap: at.sign('=') && before.token?.upper !== 'CURRENT_SCHEMA' || before.text === '=' || before.text === ',' ? AS_WRITTEN : undefined }); } return undefined; }
/** ALTER TYPE t ADD ATTRIBUTE a INT: the type stands one step further. */
function attribute(at, node, box, { indent }) { const own = at.open(box, { indent }); own.goesOn = true; at.take(own); at.take(own); if (at.sign('(')) return own; at.take(own); at.take(own, { indent: at.step * 2 }); return own; }

const clausesOf = (dialect, verb, word) => { const own = STATEMENTS[dialect]; return own?.[`${verb} ${word}`] ?? own?.[word] ?? STATEMENTS.usual[`${verb} ${word}`] ?? STATEMENTS.usual[word]; };
/** What a statement is about: { given: its clauses, index: the number of the word that says it }: CREATE OR REPLACE SEQUENCE s. */
function thingOf(at) {
  const verb = at.leaf.token.upper; for (let index = 1; index < 6; index++) {
    const word = at.after(index)?.token, next = at.after(index + 1)?.token; if (word?.kind !== 'word') return undefined; const given = clausesOf(at.dialect, verb, word.upper); if (given && !(BETWEEN.has(word.upper) && next?.kind === 'word' && (clausesOf(at.dialect, verb, next.upper) || BETWEEN.has(next.upper)))) return { given, index }; if (!BETWEEN.has(word.upper)) return undefined;
  }
  return undefined;
}

/** The rule of the statements that the reader only passes over and that make, change or drop something. Gives false for every other one, of which it takes nothing. */
function definition(node, box, at) {
  if (at.dialect === 'sqlite' && !node.isLine && at.is('PRAGMA')) { pragma(box, at); return true; }
  if (node.isLine || !at.is('CREATE', 'ALTER', 'DROP', 'GRANT', 'REVOKE', 'DENY', 'COMMENT', 'RENAME')) return false; const word = at.leaf.token.upper; box.goesOn = true;
  if (word === 'CREATE' && at.dialect === 'oracle' && (at.next(2, 'LINK') || at.next(3, 'LINK'))) { linked(at, box); return true; }
  if (word === 'RENAME') { renamed(node, box, at); return true; } if (word === 'COMMENT') { at.take(box); clauses(at, node, box, COMMENT); return true; } if (word === 'GRANT' || word === 'REVOKE' || word === 'DENY') { granted(node, box, at); return true; }
  if (unknownThing(at, box)) return true; spaceOut(at); const thing = thingOf(at); at.take(box); if (thing) { for (let { index } = thing; index > 0; index--) at.take(box); if (word === 'CREATE' && isMySql(at) && at.leaves[at.at - 1].token.upper === 'USER') user(at, box); } clauses(at, node, box, thing?.given ?? NOTHING); return true;
}
/** PRAGMA user_version=5 of SQLite: the blanks around the sign stay as they are written, but a word behind it has one. */
function pragma(box, at) { box.goesOn = true; while (at.leaf) at.take(box, at.sign('=') || at.at && at.leaves[at.at - 1].text === '=' && at.leaf.token?.kind !== 'word' ? { gap: AS_WRITTEN, indent: at.step } : undefined); }
/** RENAME TABLE a TO b, c TO d: what follows a name stands one step to the right of it. */
function renamed(node, box, at) {
  box.goesOn = true; at.take(box); const isLed = at.is('TABLE', 'TABLES', 'USER', 'VIEW'); if (isLed) at.take(box); while (at.is('IF', 'EXISTS')) at.take(box, { gap: at.is('EXISTS') ? GAPS.ONE : undefined });
  while (at.leaf) { const own = at.open(box, { indent: at.step, gap: gapOf(at) }); own.goesOn = true; while (at.leaf && !at.sign(',')) at.take(own); if (at.leaf) at.take(own, { gap: gapOf(at) }); }
}
/** CREATE USER a IDENTIFIED BY 'x' of MySQL: how one signs in belongs to the name. */
function user(at, box) {
  while (at.is('IF', 'NOT', 'EXISTS')) at.take(box); const isHead = () => at.is('REQUIRE', 'WITH', 'COMMENT', 'ATTRIBUTE', 'DEFAULT', 'PASSWORD', 'ACCOUNT', 'FAILED_LOGIN_ATTEMPTS');
  while (at.leaf && !isHead()) { const own = at.open(box, { indent: at.step, gap: gapOf(at) }); own.goesOn = true; while (at.leaf && !at.sign(',') && !at.is('IDENTIFIED') && !isHead()) at.take(own); if (at.is('IDENTIFIED')) { const how = at.open(own, { indent: at.step }); how.goesOn = true; do at.take(how); while (at.leaf && !at.sign(',') && (!isHead() || at.is('WITH') && at.leaves[at.at - 1].token?.upper === 'IDENTIFIED')); } if (at.sign(',')) at.take(own); }
}
/** CREATE DATABASE LINK l CONNECT TO u IDENTIFIED BY x USING 'db': two lines below the first one, whatever breaks the text has. */
function linked(at, box) { at.take(box); while (at.leaf) { const isLine = at.is('CONNECT', 'USING') && !at.next(1, 'CURRENT_USER'); at.take(box, { gap: isLine ? GAPS.LINE : at.sign('.') || at.leaves[at.at - 1].text === '.' ? undefined : GAPS.ONE, indent: at.step }); } }
function granted(node, box, at) {
  // Between two rights there is always a blank, everywhere else the comma stays as it is written.
  rights(at, at.at);
  const { dialect } = at, given = GRANT[dialect] ?? GRANT.usual, isGrant = at.is('GRANT'), isSplit = dialect === 'mysql' || dialect === 'mariadb'; at.take(box); if (!isSplit || !node.hasObject && !hasWord(at, 'ON')) { clauses(at, node, box, isSplit && !isGrant ? GRANT.usual : given, { list: 'under' }); return; }
  const what = at.open(box, { indent: at.step }); what.goesOn = true; what.isNest = true; clauses(at, node, what, table('ON'), { outer: [given], list: 'under' }); clauses(at, node, box, isGrant ? given : GRANT.usual);
}
function hasWord(at, word) { for (let index = at.at; index < at.end; index++) if (at.leaves[index].token?.upper === word) return true; return false; }

/** TRUNCATE a, b: the blanks beside the commas stay as they are written. */
function asWritten(node, box, at) { box.goesOn = true; const kids = partsOf(node); at.take(box); wordsOf(at, kids, box, node.end, { indent: at.step }); }

const rules = {
  rename: renamed,
  other(node, box, at) { if (!definition(node, box, at)) plainly(node, box, at); },
  truncate: asWritten,
  drop(node, box, at) {
    if (unknownThing(at, box)) return; const isRoutine = at.dialect === 'postgresql' && at.next(1, 'FUNCTION', 'PROCEDURE', 'ROUTINE'), { targets } = node;
    box.goesOn = true; at.take(box); while (at.leaf && !at.is('IF') && at.leaf.start < node.targets[0].start) at.take(box);
    if (at.is('IF')) { at.take(box); at.word(box, 'EXISTS', { gap: GAPS.ONE }); at.until(box, node.targets[0]); }
    if (at.dialect === 'sqlserver' && node.on) { dropped(at, node, box); return; }
    // Behind the first routine of several everything stands where the statement does.
    if (isRoutine && targets[1]) { const kids = partsOf(node); const { start } = at.leaves[at.indexOf(targets[1].start) - 1]; at.spaced = { from: at.at, to: at.indexOf(start) }; wordsOf(at, kids, box, start, { indent: at.step }); wordsOf(at, kids, box, node.end, { indent: 0 }); return; }
    clauses(at, node, box, DROPPED[at.dialect] ?? DROPPED.usual);
  },
  /** What is made in a schema stands below it, with blank lines around it; a right that is granted only where something is made before it. */
  'create-schema'(node, box, at) {
    const { style } = at, apart = gap(0, 0, style.CREATE_SCHEMA_BLANK_LINES_MIN + 1, true, Math.max(style.CREATE_SCHEMA_BLANK_LINES_MIN, style.CREATE_SCHEMA_BLANK_LINES_MAX) + 1), indent = style.CREATE_SCHEMA_CONTENT_INDENT ? at.step : 0; let isMade = false; box.goesOn = true;
    for (const element of node.elements) { const isNew = element.kind !== 'other' || element.word === 'CREATE'; at.until(box, element); at.comments(box, { indent }); const { isComment, isLine } = at.leaves[at.at - 1]; at.node(element, box, { indent, gap: isLine ? GAPS.LINE : (isNew || isMade) && !isLine && !(isComment && element !== node.elements[0]) ? apart : undefined }); isMade = isNew; }
  }
};
/** DROP INDEX a ON t WITH (…), b ON u: the table stands one step to the right of the index, and what follows WITH below it. */
function dropped(at, node, box) {
  while (at.leaf) { const own = at.open(box, { indent: at.step, isNest: true, gap: gapOf(at) }); own.goesOn = true; while (at.leaf && !at.sign(',')) { if (at.sign('(')) { listOf(at, partsOf(node), own, 'parts'); continue; } const into = at.is('ON') ? at.open(own, { indent: at.step }) : own; into.goesOn = true; at.take(into); if (into !== own) while (at.leaf && !at.is('WITH') && !at.sign(',')) at.take(into); } if (at.leaf) at.take(own); }
}
const DROPPED = { usual: table('ON -CASCADE -RESTRICT -WITH ALGORITHM LOCK', { '': { list: 'under' } }), sqlserver: table('', { ON: { isDeep: true, isShort: true, list: 'parts' }, WITH: { isDeep: true, isFlat: true, list: 'flat' } }) };

module.exports = { ...parts, definition, rules };
