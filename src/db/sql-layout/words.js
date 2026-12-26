'use strict';

const { walk } = require('../syntax');
const { Token } = require('../syntax/reader');
const { Leaf } = require('./engine');
const { quoteName } = require('../grid-statements');
const { hasFunction } = require('../../inspections/sql/names-functions');
const { FAMILIES } = require('../../inspections/sql/model/types');
const { namesIn } = require('./words-named');
const KNOWN = require('./words-known');

// The settings of the page Case: capitals and small letters of keywords, names, types and functions, and the quotes of names. This is the only place that changes more than white space.

/** The properties of nodes that hold names. Every other word is a keyword if it is one of the list, see `guessed`. */
const NAMES = new Set(['name', 'parts', 'alias', 'columns', 'columnNames', 'newColumns', 'newRow', 'label', 'endName', 'variable', 'current', 'sequence', 'made', 'own', 'to', 'constraint']);
/** The expressions that begin like a call of a function. */
const CALLS = new Set(['cast', 'system', 'exists']);
const OF_TYPES = new Set(['TABLE', 'ENUM', 'OF', 'RECORD', 'REF', 'CURSOR', 'RETURN', 'VARRAY', 'INDEX', 'BY']);
/** What stands like a function before a parenthesis and is a keyword. */
const GROUPS = new Set(['ROLLUP', 'CUBE', 'GROUPING']);
/** Names of types that the original does not count among those of the server, so they are written like names; in SQLite they stay as they are. */
const FOREIGN = Object.fromEntries(Object.entries({
  oracle: 'TEXT BOOLEAN BIGINT TINYINT NVARCHAR DATETIME JSON UUID PLS_INTEGER XMLTYPE FIXED MONEY', postgresql: 'BLOB CLOB NVARCHAR DATETIME JSON UUID BYTEA OID NAME MONEY INT4 TIMESTAMPTZ RECORD XML JSONB',
  sqlserver: 'BOOLEAN BLOB CLOB UUID XML ROWVERSION', h2: 'SERIAL'
}).map(([dialect, names]) => [dialect, new Set(names.split(' '))])), OF_SQLITE = new Set(['INT', 'INTEGER', 'TEXT', 'REAL', 'BLOB', 'ANY']);
/** The types of PostgreSQL that only routines have. */
const PSEUDO = new Set('RECORD TRIGGER EVENT_TRIGGER VOID REFCURSOR ANYELEMENT ANYARRAY ANYNONARRAY ANYENUM ANYRANGE INTERNAL CSTRING'.split(' '));
/** Types that Oracle has in its routines only. */
const OF_ROUTINES = new Set(['BOOLEAN', 'PLS_INTEGER']);
/** What stands like a name in a condition or behind WHEN, HANDLER FOR and %, and belongs to the language. */
const STATES = new Set('OTHERS FOUND NOTFOUND ISOPEN ROWCOUNT BULK_ROWCOUNT SQLEXCEPTION SQLWARNING INSERTING UPDATING DELETING'.split(' ')), OF_TRIGGERS = new Set(['INSERTING', 'UPDATING', 'DELETING']);
/** What RAISE of PostgreSQL has before its text and behind USING. */
const OF_RAISE = new Set('DEBUG LOG INFO NOTICE WARNING EXCEPTION MESSAGE DETAIL HINT ERRCODE COLUMN CONSTRAINT DATATYPE TABLE SCHEMA'.split(' '));
/** The words of a type that Oracle keeps rows in. */
const OF_ROWS = new Set(['TABLE', 'OF', 'VARRAY', 'VARYING', 'ARRAY']);
const MYSQL = new Set(['mysql', 'mariadb']), ROUTINES = new Set(['FUNCTION', 'PROCEDURE', 'ROUTINE', 'AGGREGATE']);
/** Statements of which the reader passes over the words. */
const PASSED = new Set(['other', 'unknown', 'set-option', 'explain']);
const KEYWORD = 'keyword', NAME = 'name', QUOTED = 'quoted', TYPE = 'type', CUSTOM = 'custom', FUNCTION = 'function', LEFT = 'left', GUESS = 'guess', PLAIN = 'plain';

/** The parameters behind the name of a routine of PostgreSQL that is only named: (a text, b int). */
function argumentsOf(leaves, at, set) {
  while (leaves[at]?.token?.kind === 'word' || leaves[at]?.token?.kind === 'name' || leaves[at]?.text === '.') at++; if (leaves[at]?.text !== '(') return;
  for (at++; at < leaves.length && leaves[at].text !== ')'; at++) { const { token } = leaves[at]; if (token?.kind !== 'word') continue; if (FAMILIES.has(token.upper) && !FOREIGN.postgresql.has(token.upper)) set(token, TYPE); else if (leaves[at + 1]?.token?.kind === 'word') set(token, LEFT); }
}
/** What the words of a statement are: a map from the places of the tokens. Of one that is not in it `guessed` says what it is. */
function kindsOf(tree, dialect, leaves) {
  const numbers = new Map(leaves.map((leaf, index) => [leaf.start, index])), kinds = new Map(), set = (token, kind) => { if (token instanceof Token && !kinds.has(token.start)) kinds.set(token.start, token.kind === 'name' ? QUOTED : kind); };
  const state = ({ parts = [] }) => { if (parts.length === 1 && parts[0].kind === 'word') set(parts[0], STATES.has(parts[0].upper) ? KEYWORD : dialect === 'postgresql' ? LEFT : NAME); }, before = place => leaves[numbers.get(place) - 1]?.token, isTrigger = dialect === 'oracle' && tree?.kind === 'create-trigger';
  if (dialect === 'postgresql') for (const [index, leaf] of leaves.entries()) {
    if (leaf.token?.upper === 'LANGUAGE' && leaves[index + 1]?.token?.kind === 'word') set(leaves[index + 1].token, NAME); if (leaf.token?.upper === 'SETOF') set(leaf.token, TYPE);
    if (leaf.token?.upper === 'SET' && tree?.kind === 'create-routine' && leaves[index + 1]?.token?.upper === 'SEARCH_PATH') set(leaves[index + 1].token, LEFT); if (ROUTINES.has(leaf.token?.upper) && tree?.kind !== 'create-routine') argumentsOf(leaves, index + 1, set);
  }
  if (MYSQL.has(dialect)) for (const [index, leaf] of leaves.entries()) if (leaf.token?.upper === 'ENGINE' && leaves[index + 1]?.text === '=') set(leaves[index + 2]?.token, LEFT);
  walk(tree, node => {
    if (node.kind === 'perform') set(node.token, KEYWORD);
    if (node.kind === 'raise' && dialect === 'postgresql') for (let index = numbers.get(node.start) + 1; index < leaves.length && leaves[index].start < node.end; index++) if (leaves[index].token?.kind === 'word' && (leaves[index - 1].start === node.start || /^:?=$/.test(leaves[index + 1]?.text))) set(leaves[index].token, OF_RAISE.has(leaves[index].token.upper) ? KEYWORD : LEFT);
    if (node.kind === 'create-type' || node.kind === 'type-definition') set(node.name instanceof Token ? node.name : (node.target ?? node.name)?.parts?.at(-1), CUSTOM);
    if (node.kind === 'create-type' && dialect === 'postgresql') { const index = numbers.get(node.target?.parts?.at(-1)?.start) + 2; if (leaves[index]?.token?.upper === 'ENUM') set(leaves[index].token, TYPE); }
    if (node.kind === 'handler') for (const condition of node.conditions ?? []) state(condition);
    if (node.kind === 'attribute' && STATES.has(node.name?.upper) || isTrigger && (node.kind === 'name' || node.kind === 'call') && node.parts?.length === 1 && OF_TRIGGERS.has(node.parts[0].upper) && node.parts[0].kind === 'word') set(node.parts?.[0] ?? node.name, KEYWORD);
    // The way of an index is a name to PostgreSQL.
    if (node.kind === 'create-index' && dialect === 'postgresql' && before(node.items?.[0]?.start - 1)?.kind === 'word' && leaves[numbers.get(node.items[0].start - 1) - 2]?.token?.upper === 'USING') set(before(node.items[0].start - 1), NAME);
    // TABLE of SQL Server and the words of the types of Oracle that hold rows are types themselves.
    if (dialect === 'sqlserver') { for (const table of [node.table, node.returnsTable]) if (table?.kind === 'table-definition' && before(table.start)?.upper === 'TABLE') set(before(table.start), TYPE); }
    if (dialect === 'oracle' && node.kind === 'create-type' && node.of) for (let index = numbers.get(node.target?.end) ?? numbers.get(node.target.start) + 1; index < leaves.length && leaves[index].start < node.of.start; index++) if (OF_ROWS.has(leaves[index].token?.upper)) set(leaves[index].token, TYPE);
    if (node.kind === 'create-routine' && MYSQL.has(dialect) && node.body) for (let index = 1; index < leaves.length && leaves[index].start < node.body.start; index++) { const { token } = leaves[index]; if (token?.kind === 'word' && leaves[index + 1]?.text !== '.' && leaves[index - 1].text !== '.' && token.start >= node.target?.end && (token.upper === 'CURRENT_TIMESTAMP' || leaves[index + 1]?.text === '(' && hasFunction(dialect, token)) && !node.parameters?.length) set(token, FUNCTION); }
    if (node.kind === 'type') {
      const { parts = [] } = node, last = parts.at(-1), isOwn = parts.length === 1 && last.kind === 'word' && (dialect === 'postgresql' && PSEUDO.has(last.upper) && node.parent?.kind !== 'column-definition' || (FAMILIES.has(last.upper) || last.upper === 'SYS_REFCURSOR' || dialect === 'oracle' && last.upper.endsWith('ROWID')) && (!FOREIGN[dialect]?.has(last.upper) || dialect === 'oracle' && OF_ROUTINES.has(last.upper) && node.parent?.kind !== 'cast' && node.parent?.kind !== 'column-definition'));
      for (const part of parts) set(part, !isOwn ? part !== last ? NAME : CUSTOM : dialect === 'sqlite' && !OF_SQLITE.has(last.upper) ? LEFT : TYPE);
      for (let index = numbers.get(node.start); index < leaves.length && leaves[index].start < node.end; index++) { const { token } = leaves[index]; if (token?.upper === 'CHARACTER' && leaves[index + 1]?.token?.upper === 'SET') break; set(token, leaves[index - 1]?.token?.kind === 'number' && token?.kind === 'word' ? LEFT : TYPE); } return;
    }
    // MATCH (a) AGAINST ('x' IN BOOLEAN MODE)
    if (node.against) { const first = numbers.get(node.against.start); set(leaves[first - 2].token, FUNCTION); for (let index = first; index < leaves.length && leaves[index].start < node.end; index++) if (leaves[index].start >= node.against.end) set(leaves[index].token, KEYWORD); }
    if (node.kind === 'call') { const { parts = [] } = node; if (parts.length === 1 && parts[0].kind === 'word' && hasFunction(dialect, parts[0])) { if (!GROUPS.has(parts[0].upper)) set(parts[0], FUNCTION); } else for (const part of parts) set(part, NAME); return; }
    if (node.kind === 'literal' && dialect === 'postgresql') for (let index = numbers.get(node.start); index < leaves.length && leaves[index].start < node.end; index++) set(leaves[index].token, TYPE);
    if (node.kind === 'type-definition') for (let index = numbers.get(node.name?.start ?? node.start) + 1; index < leaves.length && leaves[index].start < node.end; index++) if (OF_TYPES.has(leaves[index].token?.upper)) set(leaves[index].token, TYPE);
    if (dialect === 'oracle' && node.kind === 'name' && node.parts?.length === 1 && node.parts[0].kind === 'word' && node.parts[0].upper === 'ROWNUM') { set(node.parts[0], FUNCTION); return; }
    if (node.kind === 'default') set(leaves[numbers.get(node.start)]?.token, LEFT); if (CALLS.has(node.kind) && node.style !== '::') set(leaves[numbers.get(node.start)]?.token, FUNCTION);
    for (const key in node) if (NAMES.has(key)) for (const item of Array.isArray(node[key]) ? node[key] : [node[key]]) set(item, NAME);
    if (PASSED.has(node.kind) || node.kind === 'transaction' || node.kind === 'load-data') { const first = numbers.get(node.start), own = leaves.slice(first, numbers.get(node.end)).filter(leaf => leaf.start < node.end && !leaf.isComment), names = node.kind === 'unknown' || node.kind === 'explain' ? [] : namesIn(own); for (const { token } of own) if (names.size && names.has(token?.start)) set(token, GUESS); }
    if (PASSED.has(node.kind)) for (const token of [node.hidden ?? node.words ?? []].flat()) set(token, PLAIN);
  });
  return kinds;
}

/** Statements whose names in parentheses are columns. */
const RIGHTS = new Set(['GRANT', 'REVOKE', 'DENY']);
/** Whether no server takes a word as a name without quotes. */
const isReserved = (word, dialect) => [word.toLowerCase(), word.toUpperCase()].every(text => quoteName(text, dialect) !== text);
/** What a word is that the reader has no name for: a keyword, or else a name, which is never put into quotes here. isLoose: it stands behind a fault, where only the words that cannot be names are keywords. */
function guessed(leaves, index, dialect, isLoose, isPlain) {
  const { token } = leaves[index]; if (token.kind === 'name') return QUOTED; const isPart = leaves[index - 1]?.text === '.' || leaves[index + 1]?.text === '.'; if (isLoose) return !isPart && isReserved(token.value, dialect) ? KEYWORD : LEFT;
  if (!isPart && KNOWN.has(token.upper)) return KEYWORD; if (isPlain) return LEFT; const { text } = leaves[index - 1] ?? {}; if (leaves[index + 1]?.text === '=') return LEFT; return !isPart && !RIGHTS.has(leaves[0].token?.upper) && (text === '(' || text === ',' || text?.toUpperCase() === 'AS' && leaves[1]?.token?.upper === 'SEQUENCE') && FAMILIES.has(token.upper) && !FOREIGN[dialect]?.has(token.upper) ? TYPE : GUESS;
}

/** :new.id and :old.id in a trigger. Another word behind a colon is a value that the program gives, and it may know it by its letters. */
const isRow = (leaves, index) => /^:(?:new|old)$/i.test(leaves[index].text) && leaves[index + 1]?.text === '.';
/** Where the capitals of a name in quotes count, they stay. */
const FOLDED = new Set(['postgresql', 'oracle', 'h2', 'hsqldb', 'derby']);
const title = text => text.toLowerCase().replace(/(?<![\p{L}\p{N}])\p{L}/gu, letter => letter.toUpperCase());
/** ß would become SS, which is another name. */
const inKind = (text, turn) => { const all = turn(text); return all.length === text.length ? all : [...text].map(letter => turn(letter).length === letter.length ? turn(letter) : letter).join(''); };
const CASES = { 1: text => inKind(text, now => now.toLowerCase()), 2: text => inKind(text, now => now.toUpperCase()), 5: text => inKind(text, title) };

/** Whether these settings ask for other words at all. */
const changesWords = style => Boolean(style.SELECT_USE_AS_WORD || style.KEYWORD_CASE || style.IDENTIFIER_CASE || style.TYPE_CASE || style.QUOTED_IDENTIFIER_CASE || style.QUOTE_IDENTIFIER || style.CUSTOM_TYPE_CASE !== 4 || style.BUILT_IN_CASE !== 3);

/** What a server reads as a part of the expression before it, PostgreSQL some more: there the word AS has to stay. */
const NEEDS_AS = new Set(['OVER', 'FILTER', 'WITHIN']), AFTER_AS = new Set('ARRAY CHAR CHARACTER DAY FILTER HOUR ISNULL MINUTE MONTH NOTNULL OVER OVERLAPS PRECISION SECOND VARYING WITHIN WITHOUT YEAR'.split(' '));
/** Adds the word AS before the names of the columns of a query, or takes it away. A new one stands where the name begins. The names behind RETURNING, OUTPUT and within PIVOT stay. */
function changeAs(tree, leaves, dialect, choice) {
  const numberOf = place => { let low = 0, high = leaves.length; while (low < high) { const middle = low + high >> 1; if (leaves[middle].start < place) low = middle + 1; else high = middle; } return low; };
  const isUpper = new Map(), found = []; walk(tree, node => { if (node.kind === 'select') { const { text = '' } = leaves[numberOf(node.token.start)] ?? {}; isUpper.set(node, text === text.toUpperCase()); } else if (node.kind === 'item' && node.parent.kind === 'select' && node.alias && node.expression && node.expression.end <= node.alias.start) found.push(node); });
  for (const item of found) {
    const { alias, as } = item, at = numberOf(alias.start), leaf = leaves[at]; if (Boolean(as) === (choice === 1) || at < 2 || leaf?.token !== alias || leaf.isFixed || leaves[at - 1].isComment || as && (leaves[at - 1].start !== as.start || leaves[at - 1].isFixed || leaves[at - 2].isComment || alias.kind === 'word' && (NEEDS_AS.has(alias.upper) || dialect === 'postgresql' && AFTER_AS.has(alias.upper)))) continue;
    if (as) { const [{ lines, blanks }] = leaves.splice(at - 1, 1); Object.assign(leaf, { lines: lines || leaf.lines, blanks }); item.as = undefined; continue; }
    const text = isUpper.get(item.parent) ? 'AS' : 'as', { lines, blanks, start } = leaf; item.as = new Token('word', start, start, text, 'AS'); leaves.splice(at, 0, new Leaf({ start, end: start, text, size: 2, lines, blanks, token: item.as, isChanged: true })); Object.assign(leaf, { lines: 0, blanks: 1, isApart: true });
  }
}

/** Gives the leaves of a statement, or of a part of it, the words that the settings ask for. tree: missing where nothing is known of them. */
function changeWords(tree, leaves, dialect, style, from = 0, to = Infinity) {
  const kinds = tree ? kindsOf(tree, dialect, leaves) : new Map(), choice = value => value === 3 ? style.KEYWORD_CASE : value === 4 ? style.IDENTIFIER_CASE : value;
  const cases = { [KEYWORD]: style.KEYWORD_CASE, [NAME]: style.IDENTIFIER_CASE, [GUESS]: style.IDENTIFIER_CASE, [QUOTED]: style.QUOTED_IDENTIFIER_CASE, [TYPE]: choice(style.TYPE_CASE), [CUSTOM]: choice(style.CUSTOM_TYPE_CASE), [FUNCTION]: choice(style.BUILT_IN_CASE) };
  for (const [index, leaf] of leaves.entries()) {
    const { token } = leaf; if (leaf.start < from || leaf.start >= to || leaf.isOutside || !token || token.kind !== 'word' && token.kind !== 'name' && token.kind !== 'variable' && !(token.kind === 'parameter' && isRow(leaves, index)) || dialect === 'sqlserver' && token.value[0] === '$') continue;
    if (token.kind === 'variable' || token.kind === 'parameter') { const turn = CASES[cases[dialect === 'sqlserver' && leaf.text.startsWith('@@') ? FUNCTION : NAME]]; if (turn && /^(?:@@?|:)[\p{L}\p{N}_$.#@]+$/u.test(leaf.text)) { leaf.text = turn(leaf.text); leaf.isChanged = true; } continue; } const found = kinds.get(token.start), kind = found && found !== PLAIN ? found : guessed(leaves, index, dialect, !tree, found === PLAIN); if (kind === LEFT) continue; let { text } = leaf;
    // A name that gets quotes keeps its letters, since from then on they count, and one that loses them is a name like the others.
    if (kind === NAME && style.QUOTE_IDENTIFIER === 2) text = quoted(text, dialect, style); else if (kind === QUOTED && style.QUOTE_IDENTIFIER === 1) text = unquoted(text, token, dialect); const isBare = text !== leaf.text, turn = isBare && kind === NAME ? undefined : CASES[isBare ? cases[NAME] : kind === QUOTED && FOLDED.has(dialect) ? 0 : cases[kind]]; if (turn) text = turn(text);
    if (text !== leaf.text) { leaf.text = text; leaf.size = text.length; leaf.isChanged = true; }
  }
  if (style.SELECT_USE_AS_WORD && tree) changeAs(tree, leaves, dialect, style.SELECT_USE_AS_WORD);
}
/** SQL Server and MySQL also take the double quotes, if one of the settings asks for them. DUAL is no table of MySQL: in quotes it would be looked for. */
function quoted(text, dialect, { QUOTE_TYPE: type }) {
  const isServer = dialect === 'sqlserver', isMysql = dialect === 'mysql' || dialect === 'mariadb', isDouble = type === 11 || isServer && type === 30 || isMysql && type === 20; if (!/^[\p{L}_#]/u.test(text) || isMysql && text.toUpperCase() === 'DUAL') return text;
  return isServer && !isDouble ? `[${text}]` : isMysql && !isDouble ? `\`${text}\`` : `"${text}"`;
}
function unquoted(text, { value }, dialect) { const plain = text.slice(1, -1); return plain.toLowerCase() === value.toLowerCase() && quoteName(plain, dialect) === plain ? plain : text; }

module.exports = { changeWords, changesWords, kindsOf };
