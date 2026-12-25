'use strict';

const { lexemeAt } = require('./sql-lexis');
const { catalogLookup } = require('./sql-usages');
const { Names } = require('./sql-intentions');
const { parseSql, walk } = require('./sql-tree');
const { sameName } = require('./sql-names');

// What is wrong with a statement of a console. Only what is certain is told: a mark on SQL that runs is worse than none on SQL that does not.
// SQLite answers for itself, since its library is part of the runtime. Of the other engines a few rules are known that all of them keep.

const words = text => new Set(text.split(' '));
const MOST = 256 * 1024;
const issue = (code, message, from, to = from, severity = 'error') => ({ code, message, start: from.start, end: to.end, severity });
const unexpected = token => issue('sql.syntax', `"${token.text.length > 40 ? token.text.slice(0, 40) + '...' : token.text}" is not expected here.`, token);
const incomplete = token => issue('sql.syntax', 'The statement is not complete.', token);

const SIGNS = ['->>', '->', '||', '<>', '<=', '>=', '==', '!=', '<<', '>>', '::'];
const WORD = /[\p{L}_][\p{L}\p{M}\p{N}_$]*/uy, NUMBER = /(?:\d|\.\d)[\w.]*/uy, PARAMETER = /\?\d*|[:@$][\p{L}_][\p{L}\p{N}_]*|[#$]\{[^}]*\}/uy;
/** What is said of a quoted text or a comment that is still open where the text ends: the mark goes to the end of its first line. */
function openIssue(text, start, kind) {
  const line = text.indexOf('\n', start), end = line < 0 ? text.length : text[line - 1] === '\r' ? line - 1 : line;
  return issue('sql.syntax', kind === 'quote' ? 'This quoted text is not closed.' : 'This comment is not closed.', { start }, { end });
}
/** The words, names, numbers, parameters and signs of a statement with their places. */
function tokensOf(source, dialect) {
  const found = [];
  for (let at = 0; at < source.length;) {
    const start = at, skip = lexemeAt(source, at, dialect);
    if (skip) {
      at = skip.end; if (!skip.closed) found.open = openIssue(source, start, skip.kind);
      if (skip.kind === 'comment') continue;
      const text = source.slice(start, at), mark = text[0], isName = mark === '"' || mark === '`' || mark === '[', close = mark === '[' ? ']' : mark;
      found.push({ kind: isName ? 'name' : 'text', text, value: isName ? text.slice(1, -1).replaceAll(close + close, close) : '', upper: '', start, end: at }); continue;
    }
    if (/\s|\uFEFF/u.test(source[at])) { at++; continue; }
    let kind = 'sign', text;
    for (const [name, pattern] of [['word', WORD], ['number', NUMBER], ['parameter', PARAMETER]]) { pattern.lastIndex = at; text = pattern.exec(source)?.[0]; if (text) { kind = name; break; } }
    text ??= SIGNS.find(sign => source.startsWith(sign, at)) ?? String.fromCodePoint(source.codePointAt(at));
    at += text.length;
    found.push({ kind, text, value: text, upper: kind === 'word' ? text.toUpperCase() : '', start, end: at });
  }
  return found;
}

// --- SQLite ---

const READS_NAMES = words('SELECT WITH VALUES INSERT REPLACE UPDATE DELETE EXPLAIN');
const SYNTAX = /^near "|^unrecognized token: /u, NO_TABLE = /^no such table: (.+)$/su, NO_FUNCTION = /^no such function: (.+)$/su;
const NO_COLUMN = [/^no such column: (.+)$/su, /^table .+ has no column named (.+)$/su, /^cannot join using column (.+) - column not present in both tables$/su], AMBIGUOUS = /^ambiguous column name: (.+)$/su;
const quoted = name => '"' + name.replaceAll('"', '""') + '"';
// SQLite takes only the letters a to z in either case.
const folded = name => name.replace(/[A-Z]/gu, letter => letter.toLowerCase());

/** An empty database in memory with the tables of a catalog, made when a statement asks for them. Statements are only prepared there, never run. */
function sqliteJudge(catalog) {
  const { DatabaseSync } = require('node:sqlite');
  // The same settings as the consoles have (live/sqlite-worker.js).
  const db = new DatabaseSync(':memory:', { enableDoubleQuotedStringLiterals: true, enableForeignKeyConstraints: false });
  const tables = new Map([...catalog?.tables ?? [], ...catalog?.views ?? []].map(table => [folded(table.name), table])), made = new Set();
  const wanted = message => {
    const table = tables.get(folded(NO_TABLE.exec(message)?.[1].replace(/^main\./iu, '') ?? '')), called = NO_FUNCTION.exec(message)?.[1];
    if (table?.columns?.length && !made.has(table)) { made.add(table); return `create table ${quoted(table.name)} (${table.columns.map(column => quoted(column.name)).join(', ')})`; }
    // Which functions there are is not judged here.
    if (called !== undefined && !made.has(called + '(')) { made.add(called + '('); return () => db.function(called, { varargs: true }, () => null); }
    return undefined;
  };
  return {
    /** What SQLite says of a text; nothing when it takes it. */
    ask(text) {
      for (;;) {
        let message;
        try { db.prepare(text); return undefined; } catch (error) { message = String(error.message); }
        const next = wanted(message); if (!next) return message;
        try { if (typeof next === 'string') db.exec(next); else next(); } catch { return message; }
      }
    },
    /** A table whose columns are not all known: a virtual one has hidden ones, and those of a view cannot be read when its table is gone. */
    isOpen: name => { const table = tables.get(folded(name)); return Boolean(table && (table.virtual || !table.columns?.length)); }
  };
}

function sqliteIssues(source, list, judge, checkNames) {
  const first = list[0].upper === 'EXPLAIN' ? list.slice(1).find(token => !['QUERY', 'PLAN'].includes(token.upper)) : list[0];
  // Some pragmas act as soon as they are prepared.
  if (first?.upper === 'PRAGMA') return [];
  const text = source.slice(0, list.at(-1).end), said = judge.ask(text);
  if (said === undefined) return [];
  const isParameter = at => list[at]?.kind === 'parameter';
  if (said === 'incomplete input') {
    if (isParameter(list.length - 1)) return [];
    const open = []; for (const token of list) if (token.text === '(') open.push(token); else if (token.text === ')') open.pop();
    return open.length ? [issue('sql.syntax', 'This parenthesis is not closed.', open.at(-1))] : [incomplete(list.at(-1))];
  }
  if (SYNTAX.test(said)) {
    // SQLite names the word but not its place. A text that ends before it has no such error, one that ends behind it has.
    let low = 0, high = list.length - 1;
    while (low < high) { const middle = low + high >> 1; if (SYNTAX.test(judge.ask(source.slice(0, list[middle].end)) ?? '')) high = middle; else low = middle + 1; }
    // The value of a parameter is put in as text, so it may be anything.
    return isParameter(low) || isParameter(low - 1) ? [] : [unexpected(list[low])];
  }
  return checkNames && READS_NAMES.has(list[0].upper) ? sqliteNames(text, list, judge, said) : [];
}

/** The names SQLite does not know. It tells one at a time, so each is tried alone, with another name in the place of the rest. */
function sqliteNames(text, list, judge, said) {
  const chains = [], found = [];
  for (let at = 0; at < list.length; at++) {
    const parts = [list[at]]; if (!['word', 'name'].includes(parts[0].kind) || list[at - 1]?.text === '.') continue;
    while (list[at + 1]?.text === '.' && ['word', 'name'].includes(list[at + 2]?.kind)) { parts.push(list[at + 2]); at += 2; }
    chains.push({ parts, name: parts.map(part => part.value).join('.').toLowerCase(), start: parts[0].start, end: parts.at(-1).end, isCalled: list[at + 1]?.text === '(' });
  }
  const put = (replaced, base = new Map()) => {
    let made = '', at = 0;
    for (const chain of chains) { const next = replaced.get(chain) ?? base.get(chain); if (next !== undefined) { made += text.slice(at, chain.start) + next; at = chain.end; } }
    return made + text.slice(at);
  };
  const done = new Map(), isOpen = chains.some(chain => chain.parts.some(part => judge.isOpen(part.value)));
  let areTables = false;
  for (let round = 0; said !== undefined && round < 20; round++) {
    const table = NO_TABLE.exec(said)?.[1], column = NO_COLUMN.map(pattern => pattern.exec(said)?.[1]).find(Boolean), ambiguous = AMBIGUOUS.exec(said)?.[1], name = (table ?? column ?? ambiguous)?.toLowerCase();
    // The columns of a table that is not known cannot be judged.
    if (name === undefined || table === undefined && (areTables || isOpen)) break;
    const own = chains.filter(chain => chain.name === name && !done.has(chain) && (table !== undefined || !chain.isCalled)); if (!own.length || own.length > 40) break;
    // Another schema may be one that this session attached; the tables of SQLite itself are there when it needs them.
    // A view has no row numbers, which the tables made here always have.
    if (ambiguous !== undefined && /^(?:rowid|oid|_rowid_)$/u.test(name)) break;
    if (table !== undefined && (/^(?!main\.)[^.]+\./u.test(name) || /^(?:main\.)?sqlite_/u.test(name) || judge.isOpen(table.replace(/^main\./iu, '')))) break;
    const others = new Map(own.map(chain => {
      if (table !== undefined) return [chain, 'sqlite_schema'];
      // Where a value may stand NULL is one; a list of columns takes only a name.
      return [chain, SYNTAX.test(judge.ask(put(new Map([[chain, 'null']]), done)) ?? '') ? 'rowid' : 'null'];
    }));
    const wrong = own.filter(chain => { const rest = new Map(others); rest.delete(chain); return judge.ask(put(rest, done)) === said; });
    if (!wrong.length) break;
    for (const chain of wrong) {
      done.set(chain, others.get(chain)); const at = chain.parts.at(-1), [qualifier] = chain.parts.slice(-2), written = chain.parts.map(part => part.value).join('.');
      if (table !== undefined) found.push({ ...issue('sql.name.table', `Table ${written} is not in the visible catalog.`, at, at, 'warning'), name: at.value });
      else if (ambiguous !== undefined) found.push({ ...issue('sql.name.ambiguous', `Column ${written} is ambiguous; qualify its relation.`, at), name: at.value });
      else if (chain.parts.length > 1 && !chains.some(other => other !== chain && other.parts.length === 1 && sameName(other.name, qualifier.value) || other.parts.length > 1 && sameName(other.parts.at(-1).value, qualifier.value)))
        found.push({ ...issue('sql.name.qualifier', `Unknown relation alias ${qualifier.value}.`, qualifier), name: qualifier.value });
      else found.push({ ...issue('sql.name.column', `Unknown column ${written}.`, at), name: at.value });
    }
    if (table !== undefined) areTables = true;
    said = judge.ask(put(done));
  }
  return found.sort((one, other) => one.start - other.start);
}

// --- The other engines ---

// What a statement begins with in at least one of them, or a part of a routine that was taken for one. SQL Server is left out, where the
// name of a procedure is a statement too.
const BEGINS = words('ABORT ADMINISTER ALTER ANALYZE ASSOCIATE ATTACH AUDIT BACKUP BEGIN BINLOG CACHE CALL CANCEL CASE CHANGE CHECK CHECKPOINT CHECKSUM CLEAR CLONE CLOSE CLUSTER COMMENT COMMIT CONNECT COPY CREATE DEALLOCATE ' +
  'DECLARE DEFINE DEFRAG DELETE DELIMITER DENY DESC DESCRIBE DETACH DISABLE DISASSOCIATE DISCARD DISCONNECT DO DROP ENABLE END EXCHANGE EXEC EXECUTE EXISTS EXIT EXPLAIN EXPORT FETCH FLASHBACK FLUSH FOR FORCE FREEZE FROM ' +
  'GET GRANT HANDLER HELP IF IMPORT INHERIT INPUT INSERT INSTALL KILL LISTEN LOAD LOCK LOOP MERGE MOVE NOAUDIT NOTIFY OPEN OPTIMIZE PARALLEL PASSWORD PAUSE PERFORM PIVOT PRAGMA PREPARE PURGE REASSIGN RECREATE REFRESH ' +
  'REINDEX RELEASE RENAME REPAIR REPEAT REPLACE RESET RESIGNAL RESTART RESTORE RESUME RETURN REVOKE ROLLBACK RUN RUNSCRIPT SAVEPOINT SCRIPT SCRUB SECURITY SELECT SET SHOW SHUTDOWN SIGNAL SOURCE SPLIT START STOP SUMMARIZE ' +
  'SYSTEM TABLE TRUNCATE UNDROP UNINSTALL UNLISTEN UNLOCK UNPIVOT UNSPLIT UPDATE UPSERT USE VACUUM VALUES WATCH WHENEVER WHILE WITH XA ' +
  'CONTINUE ELSE ELSEIF ELSIF EXCEPTION FUNCTION GOTO ITERATE LEAVE NULL PROCEDURE RAISE SUSPEND UNTIL WHEN');
const QUERIES = words('SELECT WITH VALUES INSERT REPLACE UPDATE DELETE MERGE');
// Behind these comes a table or a condition, and behind those the statement has gone on to another part.
const NEEDS = words('FROM WHERE HAVING JOIN INTO'), GOES_ON = words('FROM WHERE HAVING JOIN UNION INTERSECT');
const UNFINISHED = words('FROM WHERE HAVING JOIN INTO ON AND OR = < > <> <= >= != || ,'), TRAILING_COMMA = new Set(['duckdb', 'clickhouse']);
const NO_EMPTY_SELECT = new Set(['mysql', 'mariadb', 'oracle', 'derby', 'firebird', 'hsqldb']);
// Where a table or an expression may have one name behind it and then a known word. The other engines have more forms than are known here.
const ONE_ALIAS = new Set(['mysql', 'mariadb', 'postgresql', 'cockroach', 'h2', 'hsqldb', 'derby']);
const NO_VALUE = words('ALL DISTINCT DISTINCTROW TOP FIRST SKIP LIMIT CASE NOT EXISTS ARRAY ROW ROWS BINARY VARBINARY CAST INTERVAL DATE TIME TIMESTAMP TIMESTAMPTZ TIMETZ DATETIME DOUBLE FLOAT REAL DECIMAL NUMERIC INT INTEGER BIGINT SMALLINT ' +
  'SQL_SMALL_RESULT SQL_BIG_RESULT SQL_BUFFER_RESULT SQL_CACHE SQL_NO_CACHE SQL_CALC_FOUND_ROWS BIT BOOLEAN BOOL CHAR CHARACTER VARCHAR NATIONAL NCHAR TEXT UUID JSON JSONB BLOB CLOB X N B E U NEW NEXT PREVIOUS CURRENT VALUE UNIQUE FROM INTO WHERE HIGH_PRIORITY STRAIGHT_JOIN ONLY LATERAL TABLE UNNEST SELECT VALUES WITH');
const GOES_WITH = words('FROM WHERE GROUP HAVING ORDER LIMIT OFFSET FETCH UNION INTERSECT EXCEPT MINUS WINDOW QUALIFY INTO FOR LOCK ON USING SET VALUES RETURNING WITH WITHOUT AND OR XOR NOT AS JOIN INNER LEFT RIGHT FULL CROSS NATURAL ' +
  'STRAIGHT_JOIN OUTER BETWEEN LIKE ILIKE RLIKE REGEXP IN IS ISNULL NOTNULL THEN WHEN ELSE END ASC DESC DISTINCT ESCAPE COLLATE DIV MOD USE FORCE IGNORE PARTITION SEPARATOR NULLS AT OVER FILTER WITHIN BULK COLLECT MEMBER SOUNDS ' +
  'OVERLAPS SIMILAR SYMMETRIC OPERATOR MULTISET TABLESAMPLE REPEATABLE ORDINALITY PROCEDURE NOWAIT SKIP LOCKED WHENEVER SYSTEM_TIME VARYING PRECISION TO YEAR MONTH DAY HOUR MINUTE SECOND ANTI SEMI ASOF ANY ALL LATERAL MATCHED');

/** A word that cannot stand where it does, by rules that hold for every engine. */
function grammarIssues(list, dialect) {
  const open = [];
  for (const token of list) if (token.text === '(') open.push(token); else if (token.text === ')' && !open.pop()) return [unexpected(token)];
  const [first] = list, last = list.at(-1);
  if (dialect !== 'sqlserver' && dialect !== 'generic' && first.kind === 'word' && !BEGINS.has(first.upper) && ![':', '.'].includes(list[1]?.text) && list[1]?.kind !== 'parameter') return [unexpected(first)];
  if (open.length) return [issue('sql.syntax', 'This parenthesis is not closed.', open.at(-1))];
  if (dialect === 'generic' || !QUERIES.has(first.upper)) return [];
  const isWord = (at, set) => list[at]?.kind === 'word' && set.has(list[at].upper) && list[at - 1]?.text !== '.' && list[at + 1]?.text !== '.', isName = at => ['word', 'name'].includes(list[at]?.kind);
  for (let at = 0; at < list.length; at++) {
    const isGroup = isWord(at + 1, words('GROUP ORDER')) && list[at + 2]?.upper === 'BY';
    if (isWord(at, NEEDS) && list[at + 1] && (isWord(at + 1, GOES_ON) || isGroup || list[at + 1].text === ')')) return [unexpected(list[at + 1])];
    if (NO_EMPTY_SELECT.has(dialect) && isWord(at, words('SELECT')) && isWord(at + 1, words('FROM'))) return [unexpected(list[at + 1])];
    if (!ONE_ALIAS.has(dialect) || !isWord(at, words('SELECT FROM JOIN'))) continue;
    // SELECT name alias, FROM table alias: the word behind the alias has to go on with the statement. H2 has SELECT text FORMAT JSON.
    let to = at + 1; if (!isName(to) || list[to].kind === 'word' && (NO_VALUE.has(list[to].upper) || GOES_WITH.has(list[to].upper))) continue;
    while (list[to + 1]?.text === '.' && isName(to + 2)) to += 2;
    const alias = list[to + 1], after = list[to + 2];
    if (!isName(to + 1) || alias.kind === 'word' && (GOES_WITH.has(alias.upper) || alias.upper === 'BY' || alias.upper === 'FORMAT' && after?.upper === 'JSON')) continue;
    if (after && (isName(to + 2) || after.kind === 'number') && !(after.kind === 'word' && GOES_WITH.has(after.upper))) return [unexpected(after)];
  }
  return (UNFINISHED.has(last.kind === 'word' ? last.upper : last.kind === 'sign' ? last.text : '') || last.upper === 'BY' && ['GROUP', 'ORDER'].includes(list.at(-2)?.upper)) && !(last.text === ',' && TRAILING_COMMA.has(dialect)) && list.at(-2)?.text !== '.' && list.at(-2)?.upper !== 'USING' ? [incomplete(last)] : [];
}

// Engines whose tables are all in the catalog. Oracle and SQL Server have synonyms, which it doesn't hold.
const KNOWN_TABLES = new Set(['postgresql', 'cockroach', 'h2', 'hsqldb', 'derby', 'firebird', 'duckdb', 'clickhouse']);
// Engines that look in several schemas one after the other. Behind another one than public there is often public too, which was not read.
const HAS_PATH = new Set(['postgresql', 'cockroach']);
// Engines whose names stand for a column of a table or for one of the words below.
const KNOWN_COLUMNS = new Set(['postgresql', 'cockroach', 'h2', 'hsqldb', 'derby', 'firebird']);
// Names of the engine itself, and what may be a file or an object of another place.
const SYSTEM = /^(?:pg_|sqlite_|duckdb_|information_schema|crdb_|sys|rdb\$|mon\$|sec\$|dual$)|[$#@./\\*]/iu;
const NOT_COLUMNS = words('CTID XMIN XMAX CMIN CMAX OID TABLEOID ROWNUM ROWID _ROWID_ LEVEL CURRENT CURRENT_CATALOG CURRENT_CONNECTION CURRENT_DATE CURRENT_PATH CURRENT_ROLE CURRENT_SCHEMA CURRENT_TIME CURRENT_TIMESTAMP CURRENT_TRANSACTION ' +
  'CURRENT_USER LOCALTIME LOCALTIMESTAMP SESSION_USER SYSTEM_USER USER SYSDATE SYSTIME SYSTIMESTAMP TODAY NOW YESTERDAY TOMORROW TRUE FALSE NULL UNKNOWN DEFAULT VALUE ROW_COUNT SQLCODE SQLSTATE GDSCODE NEW OLD EXCLUDED INSERTING UPDATING DELETING');

/** The tables and columns that a statement names and the catalog does not have. Nothing is said of a statement that cannot be read whole. */
function nameIssues(source, dialect, catalog, lookup) {
  const { statements } = parseSql(source, { dialect }), tree = statements.length === 1 ? statements[0].tree : null, found = [];
  if (!tree || !['query', 'insert', 'update', 'delete'].includes(tree.kind)) return found;
  const names = new Names(parts => { const table = lookup(parts); return table?.columns.length ? table : undefined; });
  const aliases = new Set(); let areTables = true;
  const valueOf = part => part.value.toLowerCase();
  walk(tree, node => {
    if (node.alias) aliases.add(valueOf(node.alias)); for (const part of node.columns ?? []) if (part.value) aliases.add(valueOf(part));
    if (node.kind === 'cte') aliases.add(valueOf(node.name));
    if (node.kind !== 'table' || names.cte(node) || lookup(node.parts)) return;
    areTables = false;
    // Another schema than that of the catalog was not read.
    const at = node.parts.at(-1), schema = node.parts.length > 1 ? node.parts.at(-2).value : undefined;
    // FROM ONLY t: the word is no table. ARRAY JOIN takes columns.
    if (at.kind === 'word' && at.upper === 'ONLY' || dialect === 'clickhouse' && /\barray\s+join\b/iu.test(source)) return;
    if (node.parts.some(part => SYSTEM.test(part.value)) || node.parts.length > 2 || !sameName(schema ?? (HAS_PATH.has(dialect) ? 'public' : catalog.database ?? ''), catalog.database ?? '')) return;
    if (lookup.has(at.value)) return;
    found.push({ ...issue('sql.name.table', `Table ${node.parts.map(part => part.value).join('.')} is not in the visible catalog.`, at, at, 'warning'), name: at.value });
  });
  if (!areTables || !KNOWN_COLUMNS.has(dialect)) return found.filter(({ name }) => !aliases.has(name.toLowerCase()));
  walk(tree, node => {
    if (node.kind !== 'column') return;
    const at = node.parts.at(-1), name = valueOf(at), scopes = names.scopes(node), labels = scopes.flat().map(relation => relation.label?.toLowerCase());
    // x'41', N'text' and jsonb '{}' are one value each, and U&"name" is a name that is written in another way.
    if (!scopes.some(scope => scope.length) || NOT_COLUMNS.has(at.value.toUpperCase()) || SYSTEM.test(at.value) || /^(?:\s*'|&["'])/u.test(source.slice(at.end, at.end + 80))) return;
    // DATEADD(day, 1, x), TIMESTAMPDIFF(SQL_TSI_DAY, x, y): the first word is a unit. In GEN_ID(ids, 1) it is a generator, and in CONVERT(x, varchar) the second is a type.
    const call = node.parent?.kind === 'call' ? node.parent.parts.at(-1).value : '', place = call && node.parent.items?.indexOf(node);
    if (place === 0 && /^(?:date|time|gen_id$)/iu.test(call) || place === 1 && /^convert$/iu.test(call)) return;
    if (node.parts.length === 1) {
      // A name of the statement itself may stand there too: an alias, or a table for the whole of its row.
      if (aliases.has(name) || labels.includes(name) || names.owners(node)?.length !== 0) return;
      found.push({ ...issue('sql.name.column', `Unknown column ${at.value}.`, at), name: at.value }); return;
    }
    // people_ids.nextval: the next number of a sequence.
    if (node.parts.length !== 2 || NOT_COLUMNS.has(node.parts[0].value.toUpperCase()) || /^(?:next|curr)val$/u.test(name)) return;
    const [qualifier] = node.parts, own = names.qualifier(node), columns = own && names.columns(own);
    // What stands before the point may also be a column that holds more than one value.
    if (own ? columns && !columns.some(column => sameName(column, at.value)) : names.owners({ ...node, parts: [qualifier] })?.length === 0 && !aliases.has(valueOf(qualifier)))
      found.push(own ? { ...issue('sql.name.column', `Unknown column ${qualifier.value}.${at.value}.`, at), name: at.value } : { ...issue('sql.name.qualifier', `Unknown relation alias ${qualifier.value}.`, qualifier), name: qualifier.value });
  });
  return found;
}

// --- Both ---

// What gives or takes away names that later statements see.
const CHANGES = words('CREATE ALTER DROP RENAME RECREATE COMMENT DECLARE'), OTHER_NAMES = words('USE SET ATTACH DETACH IMPORT RUNSCRIPT CONNECT');

/** Checks the statements of consoles. What was made for a catalog is kept as long as the catalog is. */
function createDialectChecks() {
  const judges = new WeakMap(), lookups = new WeakMap(), none = {};
  let hasSqlite = true;
  const judgeOf = catalog => { let judge = judges.get(catalog ?? none); if (!judge) judges.set(catalog ?? none, judge = sqliteJudge(catalog)); return judge; };
  const lookupOf = catalog => { let lookup = lookups.get(catalog); if (!lookup) lookups.set(catalog, lookup = catalogLookup(catalog)); return lookup; };
  return {
    /**
     * Reads one statement. Answers { diagnostics, changes }: a diagnostic about a name has it as `name`, and `changes` tells that the
     * names of the catalog may be others because of this statement: 'some', those it writes itself, or 'all'.
     */
    read(source, dialect, catalog) {
      if (source.length > MOST) return { diagnostics: [] };
      const list = tokensOf(source, dialect); while (list.at(-1)?.text === ';') list.pop();
      if (!list.length) return { diagnostics: [] };
      const first = list[0].upper, changes = CHANGES.has(first) ? 'some' : OTHER_NAMES.has(first) ? 'all' : undefined;
      // Without the names of all tables one that is not in the catalog may still be there. A table whose columns were not read is not judged by them.
      const hasNames = catalog?.coverage?.tables === 'loaded' && catalog.coverage.columns === 'partial';
      const known = catalog && (hasNames || catalog.complete !== false) && catalog.coverage?.tables !== 'partial' ? catalog : undefined;
      if (dialect === 'sqlite' && hasSqlite) {
        try { return { diagnostics: sqliteIssues(source, list, judgeOf(known), Boolean(known)), changes }; }
        catch (error) { if (error?.code !== 'ERR_UNKNOWN_BUILTIN_MODULE' && error?.code !== 'MODULE_NOT_FOUND') throw error; hasSqlite = false; }
      }
      const diagnostics = grammarIssues(list, dialect);
      return { diagnostics: !diagnostics.length && known && KNOWN_TABLES.has(dialect) ? nameIssues(source, dialect, known, lookupOf(known)) : diagnostics, changes };
    },
    /** Only what no engine would take, for the consoles whose names are read by sql-analysis.js. */
    grammar(source, dialect) {
      if (source.length > MOST) return [];
      const list = tokensOf(source, dialect); if (list.open) return [list.open];
      while (list.at(-1)?.text === ';') list.pop();
      return list.length ? grammarIssues(list, dialect) : [];
    },
    /** A quoted text or a comment that is still open where the text ends. `from` is where the last statement before it ends. */
    openText(text, from, dialect) {
      for (let at = from; at < text.length; at++) {
        const skip = lexemeAt(text, at, dialect); if (!skip) continue;
        if (!skip.closed) return openIssue(text, at, skip.kind);
        at = skip.end - 1;
      }
      return undefined;
    }
  };
}

module.exports = { createDialectChecks };
