'use strict';

const { Token, startsLine } = require('./tokens');

// What all parts of the SQL reader share: the place in the tokens, the words that cannot be names, and the nodes of the tree.

const LIMITS = { depth: 90, chain: 2000 };
// What may be read more than once from the same place.
const PARTS = ['list', 'declaration', 'block', 'statement', 'subquery', 'derived', 'cast'];
const words = text => new Set(text.split(' '));

// The words that a line may begin a new statement with although no semicolon stands before it, and those after which they go on with the same one: AS SELECT, DO INSTEAD INSERT INTO. JOINS only ask for a query.
const LINE_STARTS = words('SELECT INSERT UPDATE DELETE CREATE ALTER DROP TRUNCATE MERGE GRANT REVOKE COMMIT ROLLBACK'), LEADS = words('AS FOR ON IS OR DO ALSO INSTEAD'), JOINS = words('UNION ALL DISTINCT EXCEPT INTERSECT MINUS');
// What stands behind the first word in the same line where it is certainly no name.
const OBJECTS = 'TABLE VIEW PROCEDURE PROC FUNCTION TRIGGER PACKAGE MATERIALIZED', SECOND = {
  CREATE: words(`${OBJECTS} OR UNIQUE INDEX TEMP TEMPORARY GLOBAL LOCAL UNLOGGED VIRTUAL PUBLIC EDITIONABLE FULLTEXT SPATIAL BITMAP DEFINER SEQUENCE SCHEMA DATABASE TYPE DOMAIN SYNONYM EXTENSION`), ALTER: words(`${OBJECTS} SESSION`), DROP: words(OBJECTS),
  TRUNCATE: words('TABLE'), INSERT: words('INTO IGNORE OVERWRITE'), MERGE: words('INTO')
};

/** A part of a statement: kind, start, end, parent, and what the reader of its kind put in it (nodes, tokens and lists of both). */
class Node {
  #parent;
  constructor(kind, start, end, props) { this.kind = kind; this.start = start; this.end = end; for (const key in props) if (props[key] !== undefined) this[key] = props[key]; }
  get parent() { return this.#parent; }
  set parent(node) { this.#parent = node; }
}
/** The nodes directly under a node, in the order of the text. */
function childrenOf(node) {
  const found = []; let last = -1, isSorted = true;
  const add = item => { if (item.start < last) isSorted = false; last = item.start; found.push(item); };
  for (const key in node) { const value = node[key]; if (value instanceof Node) add(value); else if (Array.isArray(value)) for (const item of value) if (item instanceof Node) add(item); }
  return isSorted ? found : found.sort((a, b) => a.start - b.start);
}
/** Visits a node and all below it, each before its own parts and in the order of the text. false: not below this one. */
function walk(node, visit) {
  const left = [node];
  while (left.length) { const now = left.pop(); if (visit(now) === false) continue; const below = childrenOf(now); for (let at = below.length - 1; at >= 0; at--) left.push(below[at]); }
}

// Words that begin or join the parts of a statement. No dialect here takes one of them, without quotes, for the name of a column or a table.
const NEVER = words('SELECT FROM WHERE GROUP HAVING ORDER UNION INTERSECT ON USING AND OR NOT AS JOIN CASE WHEN THEN ELSE END IS IN LIKE BETWEEN INTO DISTINCT BY');
// Words that may be a name, but not one that stands without AS behind a table or an expression.
const NO_ALIAS = words('SELECT FROM WHERE GROUP HAVING ORDER UNION INTERSECT EXCEPT MINUS ON USING AND OR XOR NOT AS JOIN CASE WHEN THEN ELSE END IS IN LIKE BETWEEN INTO DISTINCT BY LIMIT OFFSET FETCH FOR WINDOW QUALIFY CROSS FULL ' +
  'LEFT RIGHT INNER NATURAL OUTER STRAIGHT_JOIN WITH SET VALUES RETURNING LOOP DO COLLATE ILIKE RLIKE REGEXP GLOB SIMILAR ESCAPE DIV MOD ISNULL NOTNULL TABLESAMPLE LATERAL WITHIN FILTER OVER ASC DESC NULLS UNTIL');
const NO_ALIAS_OF = {
  mysql: words('USE FORCE IGNORE LOCK PARTITION PROCEDURE'), sqlserver: words('OPTION PIVOT UNPIVOT OUTPUT INSERT UPDATE DELETE MERGE DECLARE IF WHILE BEGIN RETURN EXEC EXECUTE PRINT CREATE ALTER DROP TRUNCATE GOTO BREAK CONTINUE OPEN CLOSE DEALLOCATE ' +
    'COMMIT ROLLBACK SAVE RAISERROR WAITFOR USE GRANT REVOKE DENY GO THROW KILL DBCC BACKUP RESTORE PERCENT TRY_CONVERT APPLY HASH'),
  oracle: words('CONNECT START MODEL PIVOT UNPIVOT SAMPLE PARTITION SUBPARTITION BULK LOG VERSIONS KEEP MATCH_RECOGNIZE'), postgresql: words('OVERLAPS'), sqlite: words('INDEXED MATCH GLOB'), h2: words('USE QUALIFY')
};
NO_ALIAS_OF.mariadb = NO_ALIAS_OF.mysql; NO_ALIAS_OF.cockroach = NO_ALIAS_OF.postgresql; NO_ALIAS_OF.duckdb = words('PIVOT UNPIVOT ASOF POSITIONAL SAMPLE SEMI ANTI'); NO_ALIAS_OF.clickhouse = words('PREWHERE ARRAY GLOBAL ANY ASOF SAMPLE SETTINGS FORMAT FINAL SEMI ANTI');

/** Thrown where the text goes on with something the reader does not know. */
class Unknown extends Error {}
const unknown = new Unknown('This SQL is not known.');

class Reader {
  /** comments: those the whole text has, for what is read out of quotes. options: { dialect, comments, plpgsql } */
  constructor(text, tokens, options) {
    const { dialect } = options; this.isLenient = false; this.failed = new Set(); this.text = text; this.tokens = tokens; this.options = options; this.dialect = dialect; this.at = 0; this.depth = 0;
    this.mysql = dialect === 'mysql' || dialect === 'mariadb'; this.server = dialect === 'sqlserver'; this.oracle = dialect === 'oracle'; this.sqlite = dialect === 'sqlite';
    this.postgres = dialect === 'postgresql' || dialect === 'cockroach' || dialect === 'duckdb'; this.noAlias = NO_ALIAS_OF[dialect] ?? new Set();
    // Where each parenthesis closes. One that stays open ends with its statement.
    let open = [];
    for (const token of tokens) {
      if (token.kind === 'end' || token.kind === 'symbol' && token.value === ';') { if (open.length) open = []; continue; }
      if (token.kind !== 'symbol') continue;
      if (token.value === '(') open.push(token); else if (token.value === ')') { const other = open.pop(); if (other) other.close = token; }
    }
  }
  get token() { return this.tokens[this.at]; }
  /** Where the next token starts. A text that ends there is not understood. */
  get startHere() { const { token } = this; return token === undefined ? this.fail() : token.start; }
  get last() { return this.tokens[this.at - 1]; }
  fail() { throw unknown; }
  is(...names) { const token = this.tokens[this.at]; return token !== undefined && token.kind === 'word' && names.includes(token.upper); }
  next(offset, ...names) { const token = this.tokens[this.at + offset]; return token !== undefined && token.kind === 'word' && names.includes(token.upper); }
  symbol(value, offset = 0) { const token = this.tokens[this.at + offset]; return token !== undefined && token.kind === 'symbol' && token.value === value; }
  kindAt(offset = 0) { return this.tokens[this.at + offset]?.kind; }
  take() { const token = this.tokens[this.at]; if (token === undefined || token.kind === 'end') throw unknown; this.at++; return token; }
  /** Takes a token that nobody looks at, or a whole parenthesis, but never the end of the statement. */
  pass() { if (this.isOver) this.fail(); if (this.symbol('(')) this.skipParens(); else this.take(); }
  accept(...names) { return this.is(...names) ? this.take() : undefined; }
  acceptSymbol(value) { return this.symbol(value) ? this.take() : undefined; }
  expect(...names) { return this.is(...names) ? this.take() : this.fail(); }
  expectSymbol(value) { return this.symbol(value) ? this.take() : this.fail(); }
  /** Takes words that follow one another, all or none. */
  acceptAll(...names) { for (let offset = 0; offset < names.length; offset++) if (!this.next(offset, names[offset])) return undefined; const first = this.token; this.at += names.length; return first; }
  /** Whether nothing of the statement is left. */
  get isOver() { const token = this.tokens[this.at]; return token === undefined || token.kind === 'end' || token.kind === 'symbol' && token.value === ';'; }

  isName(offset = 0) { const token = this.tokens[this.at + offset]; return token !== undefined && (token.kind === 'name' || token.kind === 'word' && !NEVER.has(token.upper) && !this.startsNext(offset)); }
  name() { return this.isName() || this.isEndName() ? this.take() : this.fail(); }
  /** Where a name or a value must stand, END is one in these dialects: tables with the columns start and end are not rare. */
  isEndName() { return this.is('END') && (this.mysql || this.sqlite || this.oracle); }
  /** A name where nothing else can stand. isLenient: the statement could not be read before, so a reserved word is one, too, that only lacks its quotes. */
  ownName() { return this.isLenient && this.kindAt() === 'word' && !this.startsNext() && !(this.is('SELECT') && this.startsLine()) ? this.take() : this.name(); }
  /** A name behind AS or a point: there any word is one. */
  anyName() { const token = this.take(); return token.kind === 'word' || token.kind === 'name' ? token : this.fail(); }
  /** The name behind a point. In t. FROM u it is still to be typed: a word of a query that stands apart from the point is none, nor is the next statement. */
  partName() { return this.kindAt() === 'word' && this.token.start > this.last.end && (NO_ALIAS.has(this.token.upper) || this.startsNext()) ? this.fail() : this.anyName(); }
  /** a, a.b, a.b.c: the tokens of the names. SQL Server lets the middle one out: a..c. isOwn: nothing else can stand here. */
  path(isOwn = false) {
    const parts = [this.kindAt() === 'parameter' || this.kindAt() === 'variable' ? this.take() : isOwn ? this.ownName() : this.name()];
    while (this.symbol('.') && !this.symbol('*', 1) || this.server && this.symbol('..')) { this.take(); parts.push(this.kindAt() === 'parameter' ? this.take() : this.partName()); }
    return parts;
  }
  node(kind, start, props) { return new Node(kind, start, Math.max(start, this.tokens[this.at - 1]?.end ?? start), props); }
  deeper(read) { if (++this.depth > LIMITS.depth) { this.depth--; throw unknown; } try { return read(); } finally { this.depth--; } }
  /** Items with commas between them. */
  list(read) { const items = [read()], commas = []; while (this.symbol(',')) { commas.push(this.take()); items.push(read()); } return { items, commas }; }
  names() { this.expectSymbol('('); const { items } = this.list(() => this.ownName()); this.expectSymbol(')'); return items; }
  /** Passes a parenthesis over with all that is in it. */
  skipParens() { const open = this.expectSymbol('('); if (!open.close) throw unknown; this.at = this.indexOf(open.close) + 1; return open; }
  /** The number of a token that stands here or further on, or behind `low`. */
  indexOf(token, low = this.at) { let high = this.tokens.length - 1; while (low < high) { const middle = low + high >> 1; if (this.tokens[middle].start < token.start) low = middle + 1; else high = middle; } return low; }
  /** Reads something, or goes back to where it was when that does not succeed. */
  attempt(read) { const { at, depth } = this; try { return read(); } catch (error) { if (error !== unknown) throw error; this.at = at; this.depth = depth; return undefined; } }
  /**
   * Reads something, but fails at once where the same could not be read from here before. A block without its END is read again without its BEGIN, and so is each block in it; ((SELECT may be a query in two
   * parentheses or a value that begins with one. Without this the time would double with every step of such a nest.
   */
  once(what, read) {
    const { token, failed } = this; if (token === undefined || token.kind === 'end') return read();
    const key = token.start * 128 + PARTS.indexOf(what) * 16 + (this.isLoose ? 8 : 0) + (this.isAhead ? 4 : 0) + (this.options.isRoutine && !this.server ? 2 : 0) + (this.isLenient ? 1 : 0);
    if (failed.has(key)) this.fail(); try { return read(); } catch (error) { if (error === unknown) failed.add(key); throw error; }
  }
  /** What is not read any further: { from, to } are the numbers of its tokens. The names in it may stand for anything. */
  unknownNode(from) { const start = this.tokens[from]?.start ?? this.last?.end ?? 0; return this.node('unknown', start, { hidden: this.tokens.slice(from, this.at) }); }
  startsLine(token = this.token) { return startsLine(this.text, token.start); }
  /**
   * Whether a new statement certainly begins here, at the start of a line: INSERT INTO, CREATE TABLE, UPDATE t SET. While somebody types, the statement before it often lacks its end and its
   * semicolon, and such words are no name in it. In a routine only a semicolon ends a statement, but not in SQL Server.
   */
  startsNext(offset = 0) {
    const at = this.at + offset, token = this.tokens[at]; if (token?.kind !== 'word' || !LINE_STARTS.has(token.upper) && token.upper !== 'WITH' || token.upper === 'SELECT' || this.options.isRoutine && !this.server || !this.startsLine(token) || this.isLed(at) && !this.isLost(at)) return false;
    const next = this.tokens[at + 1], isWord = next?.kind === 'word' && !this.text.slice(token.end, next.start).includes('\n');
    const isPlain = place => { const found = this.tokens[place]; return found !== undefined && (found.kind === 'name' || found.kind === 'word' && !NEVER.has(found.upper)); };
    switch (token.upper) {
      case 'COMMIT': case 'ROLLBACK': return next === undefined || next.kind === 'end' || next.value === ';' || isWord && ['WORK', 'TRANSACTION', 'TRAN', 'TO'].includes(next.upper); case 'GRANT': case 'REVOKE': { const third = this.tokens[at + 2]; return isWord && (third?.value === ',' || third?.kind === 'word' && ['ON', 'TO', 'FROM'].includes(third.upper)); }
      // UPDATE t SET, UPDATE ONLY app.t AS a SET
      case 'UPDATE': { if (!isPlain(at + 1) || this.next(offset + 1, 'SET')) return false; for (let step = 2; step < 8; step++) { if (this.next(offset + step, 'SET')) return true; if (!this.symbol('.', offset + step) && !isPlain(at + step) && !this.next(offset + step, 'AS')) return false; } return false; }
      // WITH q AS (, WITH RECURSIVE q (a) AS (
      case 'WITH': { let step = this.next(offset + 1, 'RECURSIVE') ? 2 : 1; if (!isPlain(at + step)) return false; step++; if (this.symbol('(', offset + step)) { const { close } = this.tokens[at + step]; if (!close) return false; step = this.indexOf(close, at + step) - at + 1; } return this.next(offset + step, 'AS') && this.symbol('(', offset + step + 1); }
      // Reformat Code writes DELETE on a line of its own.
      case 'DELETE': return next?.upper === 'FROM' && next.kind === 'word' && (isWord || this.startsLine(next) && (this.dialect !== 'postgresql' || this.tokens[at - 1]?.value !== ','));
      default: return isWord && SECOND[token.upper].has(next.upper);
    }
  }
  /** Whether the word before a token asks for something else than the statement that begins there: ON and IS want no CREATE TABLE. What goes on is CREATE OR ALTER VIEW and CURSOR c IS WITH q AS. */
  isLost(at) { const before = this.tokens[at - 1].upper, { upper } = this.tokens[at]; return before === 'ON' || before === 'IS' && upper !== 'WITH' || before === 'OR' && upper !== 'ALTER'; }
  /** Whether the word before a token asks for what stands there. */
  isLed(at) { const before = this.tokens[at - 1]; return before?.kind === 'word' && (LEADS.has(before.upper) || JOINS.has(before.upper) && ['SELECT', 'WITH'].includes(this.tokens[at].upper)); }
}

module.exports = { LIMITS, LINE_STARTS, NEVER, NO_ALIAS, Node, Reader, Token, Unknown, childrenOf, unknown, walk, words };
