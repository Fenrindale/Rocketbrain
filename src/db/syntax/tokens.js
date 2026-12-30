'use strict';

// The words and signs of a SQL text for the reader of this folder. Quotes and comments follow the rules of the dialect (sql-lexis.js).

const { lexemeAt } = require('../sql-lexis');
const { createFinder } = require('../parameter-patterns');

/** What else than ?, :x and ${x} is a parameter in a dialect (the user parameters of the settings). Whoever knows the settings says it. */
let patternsOf;
const setUserPatterns = read => { patternsOf = read; };

// The names a dialect goes by in this program and in .idea/sqldialects.xml, and the one its grammar is read by. Every other one is read as generic SQL.
const DIALECTS = Object.freeze({
  mysql: 'mysql', mariadb: 'mariadb', sqlite: 'sqlite', postgresql: 'postgresql', postgres: 'postgresql', redshift: 'postgresql', greenplum: 'postgresql', cockroach: 'cockroach', cockroachdb: 'cockroach',
  duckdb: 'duckdb', sqlserver: 'sqlserver', mssql: 'sqlserver', tsql: 'sqlserver', azure: 'sqlserver', sybase: 'sqlserver', oracle: 'oracle', oraclesqlplus: 'oracle', netsuite: 'oracle',
  h2: 'h2', hsqldb: 'hsqldb', derby: 'derby', firebird: 'firebird', clickhouse: 'clickhouse'
});
const dialectOf = name => DIALECTS[String(name ?? '').toLowerCase()] ?? 'generic';

/**
 * kind: 'word' (upper: in capitals), 'name' (in quotes), 'string' (prefix: the letters right before it, quote: its sign), 'number', 'variable' (@x),
 * 'parameter' (?, :x, $1, ${x}, $(x) of sqlcmd), 'symbol', and 'end' for what ends a statement or a batch without being a part of it: the sign of DELIMITER, a
 * line with GO in SQL Server and one with a slash in Oracle; isData: the rows behind COPY … FROM STDIN; with the \. that ends them; command: the word of a line for the shell of SQLite, such as .read x.sql; isClient: a
 * command for psql, the client of MySQL or sqlcmd: \gset, \G, :r x.sql. value is a name without its quotes and a text without them. isInner: a semicolon
 * under another DELIMITER, which does not end the statement for the server.
 */
class Token {
  constructor(kind, start, end, value, upper) { this.kind = kind; this.start = start; this.end = end; this.value = value; this.upper = upper; }
}

const SIGNS = ['->>', '#>>', '<=>', '||', '&&', ':=', '::', '->', '=>', '<=', '>=', '<>', '!=', '==', '<<', '>>', '!<', '!>', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '~=', '**', '..', '@>', '<@', '#>', '!~', '~*'];
const SIGNS_BY_FIRST = Map.groupBy(SIGNS, sign => sign[0]);
const OPERATOR = /[-~!@#%^&|`?+*/<>=]/u;
const PREFIXES = new Set(['N', 'E', 'X', 'B', 'Q', 'NQ', 'UX']);
const NUMBER = /0[xX][\da-fA-F_]+|0[bB][01_]+|(?:\d[\d_]*(?:\.(?!\.)\d*)?|\.\d+)(?:[eE][+-]?\d+)?/uy;
const PARAMETER = /\?\d*|[#$]\{[^}\n]*\}|\$\([\p{L}_][\p{L}\p{N}_-]*\)|:[\p{L}_][\p{L}\p{N}_$]*|:\d+|\$\d+/uy, PLACEHOLDER = /(?:[\p{L}\p{N}_]|\$(?!\{)|\$\{[^}\n]*\})+/uy, VARIABLE = /@@?[\p{L}_#$][\p{L}\p{N}_$#@]*(?:\.(?=[\p{L}_])[\p{L}\p{N}_$]+)*/uy, AT_WORD = /@@?[\p{L}_#$][\p{L}\p{N}_$#@]*/uy, VERSIONED = /\/\*M?!\d*/uy;

// 1: may begin a word, 2: goes on in one. Letters beyond ASCII are looked at one by one.
const LETTERS = new Uint8Array(128); for (let c = 0; c < 128; c++) { const sign = String.fromCharCode(c); LETTERS[c] = /[A-Za-z_]/u.test(sign) ? 3 : /[\d$]/u.test(sign) ? 2 : 0; }
const LETTER = /[\p{L}_]/u, PART = /[\p{L}\p{M}\p{N}]/u;

// In MySQL a name may begin with a digit: 2nd_name, but 1e5 is a number.
const DIGIT_NAME = /\d[\p{L}\p{N}\p{M}_$]*/uy;
// %%lockres%% and %%physloc%% of SQL Server. The signs $$ of a dialect that has no such texts, up to the same ones: what stands between them is a program for somebody else.
const OF_SERVER = /%%[\p{L}_]\w*%%/uy, DOLLARS = /(\$(?:[\p{L}_][\p{L}\p{N}_]*)?\$)[^]*?\1/uy, HASH_NAME = /##?[\p{L}_][\p{L}\p{N}_$#]*/uy;
/** Words behind which a value stands and no operator: there a ? of PostgreSQL is a parameter of a driver. */
const BEFORE_VALUE = new Set('SELECT DISTINCT ALL WHERE AND OR NOT ON HAVING WHEN THEN ELSE CASE IN LIKE ILIKE TO BETWEEN LIMIT OFFSET BY SET VALUES RETURN RETURNING USING FROM IS AS DEFAULT CALL ANY SOME ESCAPE INTO FETCH WITH'.split(' '));
// The lines of sqlcmd and of the client of MySQL. :r alone may be a parameter.
const OF_SQLCMD = /(?:!!|:(?:(?:r|setvar|connect|out|error|perftrace|xml|on[ \t]+error)[ \t]+\S|(?:reset|quit|exit|help|ed|list|listvar|serverlist)\b[ \t]*(?:\(|\r?$)))/imuy, OF_MYSQL = new Set(['SYSTEM', 'SOURCE', 'TEE', 'PAGER', 'PROMPT']);
/** Whether the last word is the AS of CREATE JAVA SOURCE NAMED a AS … */
function ofJava(tokens) { for (let at = tokens.length - 2; at > 1 && at > tokens.length - 12; at--) { const { kind, value, upper } = tokens[at]; if (kind === 'end' || value === ';' || value === '(') return false; if (upper === 'SOURCE' && tokens[at - 1].upper === 'JAVA') return true; } return false; }
/** Whether a command of sqlcmd may stand behind a token at the end of the line before. */
const mayFollow = last => !last || last.kind !== 'symbol' || last.value === ';' || last.value === ')';

/** Whether only blanks stand before a place in its line. */
function startsLine(text, at) { for (let i = at - 1; i >= 0; i--) { const c = text.charCodeAt(i); if (c === 10 || c === 13) return true; if (c !== 32 && c !== 9) return false; } return true; }

/** The commands of the shell of SQLite. */
const SHELL = new Set(('archive auth backup bail cd changes check clone connection databases dbconfig dbinfo dump echo eqp excel exit expert explain filectrl fullschema headers help import imposter indexes indices intck limit lint load log mode ' +
  'nonce nullvalue once open output parameter print progress prompt quit read recover restore save scanstats schema separator session sha3sum shell show stats system tables timeout timer trace unmodule version vfsinfo vfslist vfsname width').split(' '));

// What selects a part of a program of Oracle. Where it stands between statements it is passed over like a comment, so that as in the original all the parts are read; within one the statement is not understood.
const DIRECTIVE = /^\$(if|elsif|else|end|error)(?![\w$#])/iu, TO_THEN = /\$[^;]{0,2000}?\$then(?![\w$#])/iuy, TO_END = /\$error[^;]{0,2000}?\$end(?![\w$#])/iuy, BEFORE_STATEMENT = new Set(['BEGIN', 'IS', 'AS', 'THEN', 'ELSE', 'LOOP', 'DECLARE', 'EXCEPTION']);

/** Where the rows behind COPY t FROM STDIN; begin and end, which psql sends as they are: from the next line to one with \. alone, or else to the end. An empty line at once says that there are none, unless they have their end. */
function dataBehind(text, tokens, stdin, at, to) {
  let first = stdin; while (first > 0 && tokens[first - 1].kind !== 'end' && tokens[first - 1].value !== ';') first--; if (tokens[first].upper !== 'COPY') return undefined;
  const line = /[^\S\n]*(?:--[^\n]*)?(?:\n|$)/uy; line.lastIndex = at; const own = line.exec(text), from = own ? at + own[0].length : at + /^\s*/u.exec(text.slice(at, at + 1000))[0].length, last = /^\\\.[^\S\n]*$/gmu; last.lastIndex = from; const found = last.exec(text), end = found ? found.index + 2 : text.trimEnd().length;
  return from < end && end <= to && (found || !/^[^\S\n]*\n/u.test(text.slice(from, end))) ? { from, end, note: own ? text.indexOf('--', at) : -1 } : undefined;
}
/** U&"n\0061me" is the name "name". */
const unescaped = name => name.replaceAll(/\\(?:\\|\+(0[\da-f]{5}|10[\da-f]{4})|([\da-f]{4}))/giu, (all, long, short) => long || short ? String.fromCodePoint(Number.parseInt(long ?? short, 16)) : '\\');

/** { tokens, comments: [{ start, end, isDirective }], open }: open when a quoted text or a comment has no end. from and to: only a part of the text. ansiQuotes, plainBackslash: the modes ANSI_QUOTES and NO_BACKSLASH_ESCAPES of a server of MySQL. */
function tokenize(text, dialect, { from = 0, to = text.length, ansiQuotes = false, plainBackslash = false } = {}) {
  const tokens = [], comments = [], mysql = dialect === 'mysql' || dialect === 'mariadb', server = dialect === 'sqlserver', oracle = dialect === 'oracle', postgres = dialect === 'postgresql' || dialect === 'cockroach' || dialect === 'duckdb';
  // $IF … $THEN … $ELSE … $END of Oracle: for each that is open, whether its words are passed over.
  const branches = [], isAlone = () => { const last = tokens.at(-1); return !last || last.kind === 'end' || last.value === ';' || tokens.length === passed || last.kind === 'word' && BEFORE_STATEMENT.has(last.upper); }; let passed = -1;
  const wide = server || oracle, hash = mysql || dialect === 'clickhouse', whole = from === 0 && to === text.length, generic = dialect === 'generic', digits = mysql || generic;
  let open = false, delimiter = '', versioned = 0, stdin = -1;
  const add = (kind, start, end, value = text.slice(start, end), upper = '') => { const token = new Token(kind, start, end, value, upper); tokens.push(token); return token; };
  const sticky = (pattern, at) => { pattern.lastIndex = at; const found = pattern.exec(text); return found && found[0].length + at <= to ? found[0].length : 0; };
  const quoted = (start, at, prefix) => {
    const found = lexemeAt(text, at, dialect, plainBackslash), mark = text[at]; let { end } = found; if (!found.closed || end > to) { open = true; end = to; }
    const isName = mark === '`' || mark === '[' || mark === '"' && (!mysql || ansiQuotes), close = mark === '[' ? ']' : mark;
    if (isName) { const name = text.slice(at + 1, end - 1).replaceAll(close + close, close); add('name', start, end, prefix === 'U' ? unescaped(name) : name).quoted = true; return end; }
    const tag = mark === '$' ? text.indexOf('$', at + 1) - at + 1 : prefix.endsWith('Q') ? 2 : 1, token = add('string', start, end, text.slice(at + tag, Math.max(at + tag, end - tag)));
    if (mark === "'" && !prefix.endsWith('Q')) token.value = token.value.replaceAll("''", "'");
    token.quote = mark; token.prefix = prefix; token.inside = [at + tag, Math.max(at + tag, end - tag)]; return end;
  };
  /** The end of the line of a command, without the blanks there. */
  const lineEnd = at => { const line = text.indexOf('\n', at); let end = line < 0 || line > to ? to : line; while (end > at && /\s/u.test(text[end - 1])) end--; return end; };
  /** Whether no statement has begun yet. */
  const isClear = () => { const last = tokens.at(-1); return !last || last.kind === 'end' || last.kind === 'symbol' && last.value === ';'; };
  const isBehindName = at => { const last = tokens.at(-1); return last?.end === at && (last.kind === 'word' || last.kind === 'name'); };
  /** Whether a name goes on behind the point before this place: db.1t */
  const isPart = at => { const sign = tokens.at(-1), before = tokens.at(-2); return sign?.end === at && sign.value === '.' && sign.kind === 'symbol' && before?.end === sign.start && (before.kind === 'word' || before.kind === 'name'); };
  /** Whether a ? of PostgreSQL begins an operator: a ?| b, a ?- b, ?| b, but not in like ?||'%' and = ?-1. */
  const isOperator = at => {
    if (!/[-|&#]/u.test(text[at + 1] ?? '') || text.startsWith('?--', at) || text.startsWith('?#{', at)) return false; const last = tokens.at(-1);
    if (last && (last.kind === 'word' ? !BEFORE_VALUE.has(last.upper) : last.kind === 'symbol' ? last.value === ')' || last.value === ']' : last.kind !== 'end')) return true; return /^\?(?:\|(?!\|)|&)/u.test(text.slice(at, at + 3));
  };
  const patterns = patternsOf?.(dialect), find = patterns && createFinder(text, patterns);
  for (let at = from; at < to;) {
    const c = text.charCodeAt(at), start = at; let length = 0;
    if (c === 32 || c === 10 || c === 13 || c === 9) { at++; continue; }
    const own = find?.(at); if (own && own.end <= to) { at = own.end; const value = text.slice(start, at); add('parameter', start, at, value, value.toUpperCase()); continue; }
    if (delimiter && text.startsWith(delimiter, at)) { at += delimiter.length; add('end', start, at); continue; }
    const kind = c < 128 ? LETTERS[c] : LETTER.test(String.fromCodePoint(text.codePointAt(at))) ? 3 : 0;
    if (kind === 3 || c === 35 && server && text[at + 1] !== '{') {
      at++; if (c === 35 && text[at] === '#') at++;
      // The delimiter may be made of letters: end$$.
      for (; at < to; at++) { const next = text.charCodeAt(at); if (delimiter && next === delimiter.charCodeAt(0) && text.startsWith(delimiter, at)) break; if (next < 128 ? !LETTERS[next] && !(wide && (next === 35 || next === 64 && server)) : !PART.test(text[at]) && !/[\ud800-\udfff]/u.test(text[at])) break; }
      // t_${year}: the name of a table that a template puts together.
      if (text[at] === '{' && text[at - 1] === '$' && (length = sticky(PLACEHOLDER, start)) > at - start) { at = start + length; const value = text.slice(start, at); add('parameter', start, at, value, value.toUpperCase()); continue; }
      const value = text.slice(start, at), upper = value.toUpperCase(), next = text[at];
      if (next === "'" && (PREFIXES.has(upper) || mysql && value[0] === '_') || upper === 'U' && next === '&' && (text[at + 1] === "'" || text[at + 1] === '"')) { at = quoted(start, next === '&' ? at + 1 : at, upper); continue; }
      if (upper === 'DELIMITER' && mysql && whole && startsLine(text, start)) {
        const line = text.indexOf('\n', at), rest = text.slice(at, line < 0 ? to : line), sign = /^[ \t]+(\S+)/u.exec(rest)?.[1];
        if (sign) { delimiter = sign === ';' ? '' : sign; at += rest.length; add('end', start, at); continue; }
      }
      if (mysql && whole && OF_MYSQL.has(upper) && startsLine(text, start) && /[ \t]/u.test(next ?? '') && isClear()) { at = lineEnd(at); add('end', start, at).isClient = true; continue; }
      if (upper === 'GO' && server && startsLine(text, start) && /^[ \t]*(?:\d+[ \t]*)?;?[ \t]*(?:\r?\n|$|--)/u.test(text.slice(at, at + 40))) { at += /^[^\r\n-]*/u.exec(text.slice(at, at + 40))[0].length; add('end', start, at).batch = true; continue; }
      if (upper === 'STDIN' && postgres && whole && tokens.at(-1)?.upper === 'FROM') stdin = tokens.length;
      add('word', start, at, value, upper);
      // The source of a class of Java goes up to the line with a slash.
      if (upper === 'AS' && oracle && whole && ofJava(tokens)) { const body = /\S/gu; body.lastIndex = at; const first = body.exec(text)?.index, last = /^[ \t]*\/[ \t]*\r?$/gmu; last.lastIndex = first ?? to; if (first !== undefined && text[first] !== '/' || text[first + 1] === '/' || text[first + 1] === '*') { const end = first + text.slice(first, last.exec(text)?.index ?? to).trimEnd().length; Object.assign(add('string', first, at = end), { quote: '', prefix: '', inside: [first, end] }); } }
      continue;
    }
    // /*!50003 … */ is no comment for a server of this version or a newer one, so only its signs are passed over.
    if (versioned && c === 42 && text[at + 1] === '/') { versioned--; at += 2; comments.push({ start, end: at }); continue; }
    if (mysql && c === 47 && (length = sticky(VERSIONED, at)) && lexemeAt(text, at, dialect).closed) { versioned++; at += length; comments.push({ start, end: at }); continue; }
    // A quoted text, or a comment.
    if (c === 39 || c === 34 || c === 96 || c === 91 || c === 45 || c === 47 || c === 35 && hash || c === 36) {
      const found = lexemeAt(text, at, dialect, plainBackslash);
      if (found?.kind === 'comment') { at = Math.min(found.end, to); if (!found.closed) open = true; comments.push({ start, end: at }); continue; }
      if (found) { at = quoted(start, at, ''); continue; }
    }
    // A line for the shell of SQLite: .mode box. In a statement that has no semicolon yet it must be one that the shell knows, and nothing may stand before it, for .a may be a column of the t in the line above.
    if (c === 46 && dialect === 'sqlite' && whole && LETTERS[text.charCodeAt(at + 1)] === 3 && startsLine(text, at)) {
      const last = tokens.at(-1), command = /^\w+/u.exec(text.slice(at + 1, at + 40))[0].toLowerCase();
      if (!last || last.kind === 'end' || last.kind === 'symbol' && last.value === ';' || SHELL.has(command) && (at === 0 || /[\r\n]/u.test(text[at - 1]))) { const line = text.indexOf('\n', at); at = line < 0 ? to : line; add('end', start, at).command = command; continue; }
    }
    // A command of sqlcmd, which has a line of its own.
    if (server && whole && (c === 58 || c === 33) && startsLine(text, at) && (length = sticky(OF_SQLCMD, at)) && mayFollow(tokens.at(-1))) { at = lineEnd(at); add('end', start, at).isClient = true; continue; }
    // A command of psql goes up to the end of the line, wherever it begins. In MySQL \G ends a statement, and the others stand at the beginning of a line.
    if (c === 92 && whole && postgres) { at = lineEnd(at); add('end', start, at).isClient = true; continue; }
    if (c === 92 && whole && mysql) { if (/[Ggc]/u.test(text[at + 1] ?? '') && !/\w/u.test(text[at + 2] ?? '')) { add('end', start, at += 2); continue; } if (startsLine(text, at) && /[A-Za-z.!?#]/u.test(text[at + 1] ?? '')) { at = lineEnd(at); add('end', start, at).isClient = true; continue; } }
    if (c === 47 && oracle && startsLine(text, at) && /^\/[ \t]*(?:\r?\n|$)/u.test(text.slice(at, at + 20))) { add('end', start, ++at); continue; }
    if (digits && c >= 48 && c <= 57) { length = sticky(DIGIT_NAME, at); if (delimiter) { const own = text.slice(at, at + length).indexOf(delimiter); if (own > 0) length = own; } if (length > sticky(NUMBER, at) || isPart(at)) { at += length; const value = text.slice(start, at); add('word', start, at, value, value.toUpperCase()); continue; } }
    if (c >= 48 && c <= 57 || c === 46 && /\d/u.test(text[at + 1] ?? '') && text[at - 1] !== '.' && !(digits && isBehindName(at)) || c === 36 && server && /\d/u.test(text[at + 1] ?? '')) {
      length = c === 36 ? sticky(NUMBER, at + 1) + 1 : sticky(NUMBER, at); if (oracle && /[fFdD]/u.test(text[at + length] ?? '') && !LETTERS[text.charCodeAt(at + length + 1)]) length++;
      // 0x alone is a binary value of no bytes in SQL Server.
      if (server && length === 1 && c === 48 && /^x(?!\w)/iu.test(text.slice(at + 1, at + 3))) length++;
      at += length; add('number', start, at); continue;
    }
    if (c === 64 && !postgres && !oracle) {
      length = sticky(mysql ? VARIABLE : AT_WORD, at); if (!length && mysql && /["'`]/u.test(text[at + 1] ?? '')) { const found = lexemeAt(text, at + 1, dialect, plainBackslash); length = found.end - at; }
      if (length) { at += length; const value = text.slice(start, at); add('variable', start, at, value, value.toUpperCase()); continue; }
    }
    if (c === 36 && oracle && LETTERS[text.charCodeAt(at + 1)] === 3) {
      const word = DIRECTIVE.exec(text.slice(at, at + 8))?.[1].toUpperCase(); if (word === 'IF') branches.push(isAlone() && sticky(TO_THEN, at) > 0); const isPassed = word === 'ERROR' ? isAlone() : branches.at(-1); if (word === 'END') branches.pop();
      if (isPassed && (length = word === 'IF' || word === 'ELSIF' ? sticky(TO_THEN, at) : word === 'ERROR' ? sticky(TO_END, at) : word === 'ELSE' || word === 'END' ? word.length + 1 : 0)) { at += length; comments.push({ start, end: at, isDirective: true }); passed = tokens.length; continue; }
    }
    // $$PLSQL_UNIT and the other values of conditional compilation.
    if (c === 36 && oracle && text[at + 1] === '$' && LETTERS[text.charCodeAt(at + 2)] === 3) { at += 3; while (at < to && LETTERS[text.charCodeAt(at)]) at++; const value = text.slice(start, at); add('variable', start, at, value, value.toUpperCase()); continue; }
    // $action and $identity of SQL Server, $x of SQLite.
    if (c === 36 && (server || dialect === 'sqlite') && LETTERS[text.charCodeAt(at + 1)] === 3) { at += 2; while (at < to && LETTERS[text.charCodeAt(at)]) at++; const value = text.slice(start, at); add(server ? 'word' : 'parameter', start, at, value, value.toUpperCase()); continue; }
    if (c === 37 && server && (length = sticky(OF_SERVER, at))) { at += length; const value = text.slice(start, at); add('variable', start, at, value, value.toUpperCase()); continue; }
    if (c === 35 && generic && (length = sticky(HASH_NAME, at))) { at += length; const value = text.slice(start, at); add('word', start, at, value, value.toUpperCase()); continue; }
    if (c === 36 && !oracle && (length = sticky(DOLLARS, at))) { const size = text.indexOf('$', at + 1) + 1 - at; at += length; Object.assign(add('string', start, at, text.slice(start + size, at - size)), { quote: '$', prefix: '', inside: [start + size, at - size] }); continue; }
    if ((c === 63 || c === 58 || c === 35 || c === 36) && !(c === 63 && postgres && isOperator(at)) && (length = sticky(PARAMETER, at)) && !(c === 58 && text[at - 1] === ':')) {
      at += text.startsWith('${', at) ? sticky(PLACEHOLDER, at) : length; const value = text.slice(start, at); add('parameter', start, at, value, value.toUpperCase()); continue;
    }
    if (c === 0xfeff || c > 127 && /\s/u.test(text[at])) { at++; continue; }
    if (c === 12 || c === 11) { at++; continue; }
    if (postgres && OPERATOR.test(text[at])) {
      // Its operators are any row of these signs. A plus or minus at the end belongs to what follows, unless a rarer sign stands before it.
      let end = at + 1; while (end < to && OPERATOR.test(text[end]) && !text.startsWith('--', end) && !text.startsWith('/*', end) && !(text[end] === '?' && text[end - 1] !== '@') && !text.startsWith('#{', end)) end++;
      while (end > at + 1 && /[-+]/u.test(text[end - 1]) && !/[~!@#%^&|`?]/u.test(text.slice(at, end))) end--;
      at = end; add('symbol', start, at); continue;
    }
    const sign = SIGNS_BY_FIRST.get(text[at])?.find(item => text.startsWith(item, at)) ?? String.fromCodePoint(text.codePointAt(at));
    at += sign.length; const made = add('symbol', start, at, sign); if (delimiter && sign === ';') made.isInner = true;
    if (stdin >= 0 && sign === ';') { const data = dataBehind(text, tokens, stdin, at, to); stdin = -1; if (data) { if (data.note >= 0 && data.note < data.from) comments.push({ start: data.note, end: text.slice(data.note, data.from).trimEnd().length + data.note }); add('end', data.from, at = data.end).isData = true; } }
  }
  return { tokens, comments, open };
}

module.exports = { DIALECTS, Token, dialectOf, setUserPatterns, startsLine, tokenize };
