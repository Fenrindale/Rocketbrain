'use strict';

// These labels and defaults were observed in DataGrip 2026.3 on Windows. The
// model deliberately separates what the settings dialog can display from what
// Rocketbrain can safely execute today.
const OPTIONS = Object.freeze({
  executeCaretInside: Object.freeze([
    'Ask what to execute', 'Smallest subquery or statement', 'Smallest statement',
    'Largest statement', 'Largest statement or batch', 'Whole script', 'Everything from caret'
  ]),
  executeCaretOutside: Object.freeze(['Nothing', 'Whole script', 'Everything below caret']),
  executeSelection: Object.freeze([
    'Exactly as a single statement', 'Exactly as separate statements', 'Smart expand to script'
  ]),
  splitGenericAnsi: Object.freeze([
    'Into valid ANSI SQL statements or by separator', 'Into ANSI SQL statements', 'By statement separator'
  ])
});
const DEFAULTS = Object.freeze({
  executeCaretInside: 'Ask what to execute',
  executeCaretOutside: 'Nothing',
  executeSelection: 'Exactly as separate statements',
  splitGenericAnsi: 'Into valid ANSI SQL statements or by separator',
  reviewParameters: true,
  showExecutionTime: true,
  warnUnsafeQueries: true
});
const SUPPORTED = Object.freeze({
  executeCaretInside: OPTIONS.executeCaretInside,
  executeCaretOutside: OPTIONS.executeCaretOutside,
  executeSelection: OPTIONS.executeSelection,
  splitGenericAnsi: OPTIONS.splitGenericAnsi
});
const BOOLEAN_KEYS = Object.freeze(['reviewParameters', 'showExecutionTime', 'warnUnsafeQueries']);
const { TRAITS, lexemeAt, createBody, batchEnd } = require('./sql-lexis');

// A dump of this length is still opened and run from an editor. What is longer is not a text that a console holds.
const MAX_SQL_LENGTH = 20 * 1024 * 1024;

function fail(message) {
  return Object.assign(new Error(message), { code: 'ROCKETBRAIN_QUERY_EXECUTION_SETTINGS' });
}

function validateSettings(input = DEFAULTS) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw fail('Query execution settings must be an object.');
  const settings = {};
  for (const [key, choices] of Object.entries(OPTIONS)) {
    const value = input[key] === undefined ? DEFAULTS[key] : input[key];
    if (!choices.includes(value)) throw fail(`Invalid ${key} query execution setting.`);
    settings[key] = value;
  }
  for (const key of BOOLEAN_KEYS) {
    const value = input[key] === undefined ? DEFAULTS[key] : input[key];
    if (typeof value !== 'boolean') throw fail(`Invalid ${key} query execution setting.`);
    settings[key] = value;
  }
  return settings;
}

/** Each of Execute, Execute (2) and Execute (3) has choices of its own; the rest of the page holds for all of them. */
const ENTRY_KEYS = Object.freeze({ executeCaretInside: 'caretInside', executeCaretOutside: 'caretOutside', executeSelection: 'selection' });
function readQueryExecutionSettings(get, entry = 1) {
  if (typeof get !== 'function') throw fail('A configuration reader is required.');
  if (![1, 2, 3].includes(entry)) throw fail('Unknown Execute action.');
  const values = {};
  for (const [key, fallback] of Object.entries(DEFAULTS)) values[key] = get(entry > 1 && Object.hasOwn(ENTRY_KEYS, key) ? `execute${entry}.${ENTRY_KEYS[key]}` : key, fallback);
  return validateSettings(values);
}

/** A box of Settings > Database > Query Execution as a run reads it: on, unless it was turned off. `get(key, fallback)` reads a setting. */
function executionSwitch(get, key) {
  if (!BOOLEAN_KEYS.includes(key)) throw fail('Unknown query execution switch.');
  return get(key, DEFAULTS[key]) !== false;
}
/** Among the values of a console: the statement that the values of its `?` were given for. The first `?` of another statement is another parameter. */
const POSITIONAL_SOURCE = Symbol('statement of the positional values');
/**
 * Whether the Parameters window opens before a run: always while their review is on, otherwise only for a parameter that has no value yet.
 * A name keeps its value in every statement of the console, a `?` in the statement it was given for (`row.statement`).
 */
function reviewsParameters(review, asked, known) {
  return review || !asked.every(row => known?.has(row.key) && (row.statement === undefined || known.get(POSITIONAL_SOURCE) === row.statement));
}

function supportedChoices(key) {
  if (!Object.hasOwn(OPTIONS, key)) throw fail('Unknown query execution choice.');
  return OPTIONS[key].map(label => ({ label, supported: SUPPORTED[key].includes(label) }));
}

function boundedText(text) {
  if (typeof text !== 'string' || text.length > MAX_SQL_LENGTH || text.includes('\0')) {
    throw fail('SQL must be text of at most 20 MB without NUL.');
  }
  return text;
}

/** All statements of a text, as the Statements popup and a selection need them. */
function splitVisibleStatements(text, options) {
  return [...eachStatement(boundedText(text), options)];
}

/** The statements of a text of any length, one after the other. */
function* eachStatement(text, options) { yield* scan(text, options); }

const WORD = /[A-Za-z0-9_$]+/y, STARTS = '-#/$\'"`[', PLAIN = { "'": /[^'\\]+/y, '"': /[^"\\]+/y, '`': /[^`]+/y };
/**
 * Reads the statements from `state.at` on, where a statement ended and `state.delimiter` was what ends one. After each statement
 * `state.delimiter` is what ended it, so that reading can go on behind it another time.
 */
function* scan(text, { dialect = 'mysql', noBackslashEscapes } = {}, state = { at: 0, delimiter: ';' }) {
  if (!Object.hasOwn(TRAITS, dialect)) throw fail('The SQL dialect is not supported by this execution scope.');
  // MySQL and MariaDB read their quotes by the server's SQL mode, below. The other dialects bring their own quotes, comments and bodies.
  const foreign = !['mysql', 'mariadb'].includes(dialect), body = createBody(dialect);
  // The mysql client's DELIMITER line: what ends a statement until the next one. The line itself is not sent.
  let delimiter = state.delimiter;
  const statements = [];
  let start = state.at, firstCode = -1, lastCode = -1, code = '', codeStart = -1, quote = '', quoteStart = -1;
  let lineComment = false, blockComment = false, depth = 0, nestedQuery = false;
  // Parentheses that hold a query: the caret is "inside a nested query" only between one of them and its closing parenthesis.
  let parens = [], nestedRanges = [];
  // Top-level UNION, INTERSECT and EXCEPT, and the ORDER BY or LIMIT that follows the last branch.
  let operators = [], tail = [];
  const finish = end => {
    if (firstCode >= 0) {
      statements.push({ start, end, firstCode, lastCode,
        sql: text.slice(start, end).trim(), nestedQuery, nestedRanges, operators, tail });
      state.delimiter = delimiter;
    }
    start = end; firstCode = lastCode = -1; code = ''; depth = 0; nestedQuery = false; parens = []; nestedRanges = [];
    operators = []; tail = [];
    body.reset();
  };
  const mark = (at, width = 1) => {
    if (firstCode < 0) firstCode = at;
    lastCode = at + width;
  };
  const word = () => {
    if (!code) return;
    if (depth > 0 && /^(?:SELECT|WITH)$/i.test(code)) {
      nestedQuery = true;
      if (parens.length) parens[parens.length - 1].query = true;
    }
    // UNION, INTERSECT and EXCEPT split a subquery into the branches DataGrip also offers.
    if (parens.length && /^(?:UNION|INTERSECT|EXCEPT)$/i.test(code)) {
      parens[parens.length - 1].operators.push({ start: codeStart, end: codeStart + code.length });
    }
    if (depth === 0 && /^(?:UNION|INTERSECT|EXCEPT)$/i.test(code)) { operators.push({ start: codeStart, end: codeStart + code.length }); tail = []; }
    if (depth === 0 && operators.length && /^(?:ORDER|LIMIT)$/i.test(code)) tail.push(codeStart);
    body.word(code, text, codeStart);
    code = '';
  };
  for (let i = start; i < text.length; i++) {
    if (statements.length) yield statements.shift();
    const c = text[i], next = text[i + 1];
    if (foreign) {
      const after = i === 0 || text.charCodeAt(i - 1) === 10 ? batchEnd(text, i, dialect) : 0;
      if (after) { word(); finish(i); start = after; i = after - 1; continue; }
      // Only these begin a quote or a comment in some dialect.
      const skip = STARTS.includes(c) ? lexemeAt(text, i, dialect) : undefined;
      if (skip) {
        word();
        if (!skip.closed) throw fail(skip.kind === 'quote' ? `The SQL quote at offset ${i} is not closed.` : 'The SQL block comment is not closed.');
        if (skip.kind === 'quote') { mark(i); mark(skip.end - 1); }
        i = skip.end - 1; continue;
      }
    }
    if (lineComment) { if (c === '\n' || c === '\r') lineComment = false; continue; }
    if (blockComment) {
      if (c === '*' && next === '/') { i++; if (blockComment === 'code') mark(i); blockComment = false; }
      continue;
    }
    if (quote) {
      // What lies between two signs of a quoted text is taken at once.
      const plain = PLAIN[quote];
      plain.lastIndex = i;
      if (plain.test(text)) { mark(i, plain.lastIndex - i); i = plain.lastIndex - 1; continue; }
      mark(i);
      if (c === '\\' && quote !== '`') {
        if (noBackslashEscapes === undefined) throw fail('Observe the server SQL mode before splitting quoted backslashes.');
        if (!noBackslashEscapes) { if (next === undefined) throw fail('The SQL quote is not closed.'); mark(++i); continue; }
      }
      if (c === quote) {
        if (next === quote) { mark(++i); continue; }
        quote = '';
      }
      continue;
    }
    if (!foreign) {
      if (!code && firstCode < 0 && (c === 'D' || c === 'd') && (start === 0 || delimiter !== ';' || /[\r\n][ \t]*$/u.test(text.slice(start, i)))) {
        const line = /^DELIMITER[ \t]+(\S+)[ \t]*(?=\r|\n|$)/iu.exec(text.slice(i, i + 200));
        if (line) { delimiter = line[1]; start = i + line[0].length; i = start - 1; continue; }
      }
      if (delimiter !== ';' && text.startsWith(delimiter, i)) { word(); finish(i); start = i + delimiter.length; i = start - 1; continue; }
    }
    // A word is taken whole, since nothing inside it begins a quote, a comment or a line of its own. Only a delimiter of the
    // mysql client can stand inside one ($$), so there the letters are read one by one.
    if (delimiter === ';') {
      WORD.lastIndex = i;
      if (WORD.test(text)) { code = text.slice(i, WORD.lastIndex); codeStart = i; mark(i, code.length); i = WORD.lastIndex - 1; continue; }
    } else if (/[A-Za-z0-9_$]/.test(c)) { if (!code) codeStart = i; code += c; mark(i); continue; }
    word();
    // The comments of the other dialects were taken above: there a # begins a name (#temp, serial#) or is an operator.
    if (!foreign && c === '-' && next === '-' && /\s/.test(text[i + 2] || ' ')) {
      lineComment = true; i++; continue;
    }
    if (!foreign && c === '#') { lineComment = true; continue; }
    if (!foreign && c === '/' && next === '*') {
      // MySQL and MariaDB run what stands in /*! … */ and /*M! … */; dumps keep their triggers in it.
      blockComment = /^M?!/u.test(text.slice(i + 2, i + 4)) ? 'code' : true;
      if (blockComment === 'code') mark(i);
      i++; continue;
    }
    if (!foreign && (c === "'" || c === '"' || c === '`')) { quote = c; quoteStart = i; mark(i); continue; }
    if (c === '(') { depth++; parens.push({ start: i, query: false, operators: [] }); body.sign(c); mark(i); continue; }
    if (c === ')') {
      const open = parens.pop();
      if (open?.query) nestedRanges.push({ start: open.start, end: i + 1, operators: open.operators });
      depth = Math.max(0, depth - 1); body.sign(c); mark(i); continue;
    }
    if (c === ';') { mark(i); body.sign(c); if (delimiter === ';' && !body.open()) finish(i + 1); continue; }
    if (c !== ' ' && c !== '\n' && c !== '\r' && c !== '\t' && !/\s|\uFEFF/.test(c)) { body.sign(c); mark(i); }
  }
  word();
  if (quote) throw fail(`The SQL quote at offset ${quoteStart} is not closed.`);
  if (blockComment) throw fail('The SQL block comment is not closed.');
  finish(text.length);
  yield* statements;
}

/**
 * Where the statements of the texts asked about last end. A console is asked about at every key and every move of the caret, so
 * a text is read only once and only as far as the question goes: a text that begins like the one before keeps the statements
 * before the first difference, and what follows them is read when somebody asks for it.
 */
const KEPT_TEXTS = 4, memory = [];
/** How many letters two texts begin with alike. */
function sameStart(text, other) {
  let same = 0;
  const most = Math.min(text.length, other.length);
  // Whole blocks first: comparing letter by letter would itself take as long as reading a short text.
  while (same + 4096 <= most && text.startsWith(other.slice(same, same + 4096), same)) same += 4096;
  while (same < most && text.charCodeAt(same) === other.charCodeAt(same)) same++;
  return same;
}
function endsOf(text, options = {}) {
  const key = `${options.dialect ?? 'mysql'}|${options.noBackslashEscapes}`;
  let known = memory.find(item => item.key === key && item.text === text);
  if (!known) {
    // The same console is asked about in more than one form (with other line ends, for one): the form that begins like this
    // text is the one that goes on. A text that has little in common with any begins anew.
    let most = 0;
    for (const item of memory) {
      if (item.key !== key) continue;
      const same = sameStart(text, item.text);
      if (same >= most && same * 2 >= Math.min(text.length, item.text.length)) { most = same; known = item; }
    }
    known ??= { key, text: '', starts: [], ends: [], delimiters: [], state: undefined, pending: undefined, done: false, failure: undefined };
    let low = 0, high = known.ends.length;
    while (low < high) { const middle = low + high >> 1; if (known.ends[middle] <= most) low = middle + 1; else high = middle; }
    // What follows the last one may be what ended it (a delimiter, a line with GO), or it had no end yet: it is read again.
    known.starts.length = known.ends.length = known.delimiters.length = Math.max(0, low - 1);
    Object.assign(known, { text, pending: undefined, done: false, failure: undefined });
  }
  if (memory.includes(known)) memory.splice(memory.indexOf(known), 1);
  else if (memory.length >= KEPT_TEXTS) memory.shift();
  memory.push(known);
  return known;
}
/** Reads on until a statement ends at or behind `offset`. Answers its number, or -1 when the text has none there. */
function reach(known, offset, options) {
  const { starts, ends, delimiters } = known;
  while (!known.done && !(ends.at(-1) >= offset)) {
    if (!known.pending) {
      known.state = { at: ends.at(-1) ?? 0, delimiter: delimiters.at(-1) ?? ';' };
      known.pending = scan(known.text, options, known.state);
    }
    let next;
    try { next = known.pending.next(); } catch (error) { known.failure = error; known.done = true; break; }
    if (next.done) { known.done = true; break; }
    starts.push(next.value.start); ends.push(next.value.end); delimiters.push(known.state.delimiter);
  }
  if (!(ends.at(-1) >= offset)) return -1;
  let low = 0, high = ends.length - 1;
  while (low < high) { const middle = low + high >> 1; if (ends[middle] >= offset) high = middle; else low = middle + 1; }
  return low;
}
const from = (known, number, options) => scan(known.text, options, { at: known.ends[number - 1] ?? 0, delimiter: known.delimiters[number - 1] ?? ';' });
/**
 * The statements from the first one that ends at or behind `offset`, without reading the text before it again. An open quote or
 * comment before that statement is an error, as it is for the whole text.
 */
function* statementsFrom(text, offset, options) {
  const known = endsOf(text, options), number = reach(known, offset, options);
  if (number < 0) { if (known.failure) throw known.failure; return; }
  yield* from(known, number, options);
}
/** Where the last statement before `offset` ends, 0 when there is none: a text can be read from there without what stands before. */
function statementEndBefore(text, offset, options) {
  const known = endsOf(text, options), { ends } = known;
  reach(known, offset, options);
  let low = 0, high = ends.length;
  while (low < high) { const middle = low + high >> 1; if (ends[middle] <= offset) low = middle + 1; else high = middle; }
  return ends[low - 1] ?? 0;
}
/**
 * Where every statement of a text begins and ends: { starts, ends, failure }. `failure` is what kept the rest from being read (an
 * open quote), `delimiters` what ended statements behind each one (";" unless a DELIMITER line of the mysql client said otherwise).
 * The lists are the reader's own: they are for use before the next question, and not to be changed.
 */
function statementBounds(text, options) {
  const known = endsOf(text, options);
  reach(known, Infinity, options);
  return { starts: known.starts, ends: known.ends, delimiters: known.delimiters, failure: known.failure };
}
/** The last statement of a text, undefined when it has none. */
function lastStatement(text, options) {
  const known = endsOf(text, options);
  reach(known, Infinity, options);
  if (known.failure) throw known.failure;
  return known.ends.length ? from(known, known.ends.length - 1, options).next().value : undefined;
}

/**
 * Whether the caret is on a statement: anywhere from its first code to its last, but not on the semicolon, on the blank
 * lines after it or on a comment before it. The original shows Execute to File only there (docs/desktop-04520-run-menu-by-sql-editor.md).
 */
function caretOnStatement(text, caret, { dialect = 'mysql' } = {}) {
  const options = { dialect: Object.hasOwn(TRAITS, dialect) ? dialect : 'mysql', noBackslashEscapes: false };
  try {
    for (const statement of statementsFrom(text, caret, options)) {
      if (statement.firstCode > caret) return false;
      if (caret <= codeEnd(text, statement)) return true;
    }
  } catch {
    // An open quote or comment: the caret is on the statement being written when there is code before it.
    return /\S/u.test(text.slice(endsOf(text, options).ends.at(-1) ?? 0, caret));
  }
  return false;
}

// The branch of a UNION, INTERSECT or EXCEPT that holds the caret; the ORDER BY or LIMIT after the last branch belongs to none.
function branchAt(text, operators, from, to, caret) {
  for (const operator of [...operators, { start: to, end: to }]) {
    if (caret >= from && caret <= operator.start) return { start: from, end: operator.start };
    from = operator.end;
    const rest = /^\s+(?:ALL|DISTINCT)\b/i.exec(text.slice(from, to));
    if (rest) from += rest[0].length;
  }
  return null;
}

// The queries of one statement that DataGrip's Statements popup lists: the branch and the subquery around the caret, from the innermost
// outwards, then the top-level branch, then the whole statement.
function statementCandidates(text, statement, caret, explained) {
  const candidates = [];
  const add = (from, to) => {
    while (from < to && /\s/.test(text[from])) from++;
    while (to > from && /\s/.test(text[to - 1])) to--;
    if (to > from && !candidates.some(item => item.start === from && item.end === to)) candidates.push({ sql: text.slice(from, to), start: from, end: to });
  };
  const ranges = statement.nestedRanges.filter(range => caret > range.start && caret < range.end)
    .sort((a, b) => (a.end - a.start) - (b.end - b.start));
  for (const range of ranges) {
    const inner = { start: range.start + 1, end: range.end - 1 };
    if (range.operators.length) {
      const branch = branchAt(text, range.operators, inner.start, inner.end, caret);
      if (branch) add(branch.start, branch.end);
    }
    add(inner.start, inner.end);
  }
  const branch = topBranch(text, statement, caret, explained);
  if (branch) add(branch.start, branch.end);
  if (explained !== undefined) add(explained, codeEnd(text, statement));
  candidates.push({ sql: statement.sql, start: statement.firstCode, end: statement.lastCode });
  return candidates;
}

// The end of a statement's code without its semicolon.
function codeEnd(text, statement) {
  let end = statement.lastCode;
  if (text[end - 1] === ';') end--;
  while (end > statement.firstCode && /\s/.test(text[end - 1])) end--;
  return end;
}
function topBranch(text, statement, caret, start = statement.firstCode) {
  if (!statement.operators?.length) return null;
  const end = statement.tail?.length ? statement.tail[0] : codeEnd(text, statement);
  return branchAt(text, statement.operators, start, end, caret);
}

// In an H2 console Execute on the SELECT offers it before the complete
// EXPLAIN [ANALYZE] statement. A caret in the prefix runs the complete plan.
function h2ExplainedSelect(text, statement) {
  let at = statement.firstCode;
  const next = () => {
    while (at < statement.lastCode) {
      if (/\s/u.test(text[at])) { at++; continue; }
      const part = lexemeAt(text, at, 'h2');
      if (part?.kind !== 'comment') break;
      at = part.end;
    }
    WORD.lastIndex = at;
    return WORD.exec(text)?.[0].toUpperCase();
  };
  if (next() !== 'EXPLAIN') return;
  at = WORD.lastIndex;
  let word = next();
  if (word === 'ANALYZE') { at = WORD.lastIndex; word = next(); }
  if (word === 'SELECT') return at;
}

/** A semicolon with nothing before it is read as a statement of its own, which runs nothing. */
const isEmptyStatement = (text, statement) => text[statement.firstCode] === ';';
/** Whether another statement stands before or behind `statement`; `rest` reads on behind it. An open quote there is the beginning of one. */
function isOneOfSeveral(text, statement, rest, options) {
  if (isEmptyStatement(text, statement)) return false;
  for (const item of statementsFrom(text, 0, options)) { if (item.end >= statement.end) break; if (!isEmptyStatement(text, item)) return true; }
  try { for (const item of rest) if (!isEmptyStatement(text, item)) return true; return false; } catch { return true; }
}

/** Statements that run one after the other, each with a result and a mark of its own. */
function runOf(text, statements, scope) {
  const wanted = statements.filter(item => !isEmptyStatement(text, item));
  if (!wanted.length) return { kind: 'none', reason: 'no-statement' };
  return { kind: 'execute', scope, statements: wanted.map(item => item.sql), marks: wanted.map(item => ({ start: item.firstCode, end: codeEnd(text, item) })), ranges: wanted.map(item => ({ start: item.start, end: item.end })) };
}
/** The batch around the statement: in SQL Server all from one GO to the next as one text. Other dialects have none. */
function batchAt(text, statement, dialect) {
  if (!TRAITS[dialect].batch) return undefined;
  let from = 0;
  for (let i = 0; i < text.length; i++) {
    const after = i === 0 || text[i - 1] === '\n' ? batchEnd(text, i, dialect) : 0;
    if (after && i >= statement.lastCode) return trimmed(text, from, i);
    if (after) { from = after; i = after - 1; continue; }
    // A line of that kind in a text or a comment ends nothing.
    const skip = STARTS.includes(text[i]) ? lexemeAt(text, i, dialect) : undefined;
    if (skip) i = skip.end - 1;
  }
  return trimmed(text, from, text.length);
}
function trimmed(text, start, end) {
  while (start < end && /\s/u.test(text[start])) start++;
  while (end > start && /\s/u.test(text[end - 1])) end--;
  return { start, end };
}
const oneRun = (text, { start, end }, scope) => ({ kind: 'execute', scope, statements: [text.slice(start, end)], marks: [{ start, end }], ranges: [{ start, end }] });

// A statement of Generic SQL may end without a semicolon, where the next one begins. Only these words begin one on a line of its own.
const NEXT_BEGINS = /\n[ \t]*(?:select|insert|update|delete|merge|with|values|create|alter|drop|truncate|call|grant|revoke|commit|rollback|set|explain)\b/iu, MOST_CUT = 1024 * 1024;
/**
 * The statements of Generic SQL as "Split a script for execution in Generic and ANSI SQL dialects" cuts them: what stands between two semicolons is read, and cut where
 * a further statement begins. With the first choice only where all of it is known SQL, with the second one always, with the third one never.
 */
function* genericStatements(text, statements, options, choice) {
  const [whenValid, , never] = OPTIONS.splitGenericAnsi;
  for (const item of statements) {
    const code = text.slice(item.firstCode, item.lastCode); if (choice === never || code.length > MOST_CUT || !NEXT_BEGINS.test(code)) { yield item; continue; }
    const found = require('./syntax').parseScript(code, { dialect: options.dialect }).statements;
    if (found.length < 2 || choice === whenValid && !found.every(({ tree }) => tree && tree.kind !== 'other')) { yield item; continue; }
    for (const [at, { start }] of found.entries()) {
      const from = at ? item.firstCode + start : item.start, [part] = scan(text.slice(from, at + 1 < found.length ? item.firstCode + found[at + 1].start : item.end), options); if (part) yield movedBy(part, from);
    }
  }
}
function movedBy(statement, by) {
  const move = ({ start, end, ...rest }) => ({ ...rest, start: start + by, end: end + by });
  return { ...move(statement), firstCode: statement.firstCode + by, lastCode: statement.lastCode + by, operators: statement.operators.map(move), tail: statement.tail.map(at => at + by), nestedRanges: statement.nestedRanges.map(range => ({ ...move(range), operators: range.operators.map(move) })) };
}

/** `input.wholeScript`: where the text has more than one statement, all of it is offered behind the one at the caret. */
function resolveQueryExecution(input, settingsInput = DEFAULTS) {
  const settings = validateSettings(settingsInput);
  if (!input || typeof input !== 'object') throw fail('An SQL editor snapshot is required.');
  const { text, dialect = 'mysql', noBackslashEscapes } = input;
  boundedText(text);
  const caret = input.caretOffset;
  const start = input.selectionStart ?? caret, end = input.selectionEnd ?? caret;
  if (![caret, start, end].every(value => Number.isInteger(value) && value >= 0 && value <= text.length) || start > end) {
    throw fail('The editor selection changed. Choose the SQL again.');
  }
  const selection = start < end, isGeneric = dialect === 'generic';
  const cut = (own, statements, options) => isGeneric ? genericStatements(own, statements, options, settings.splitGenericAnsi) : statements;
  if (selection && settings.executeSelection === 'Smart expand to script') {
    // With the end of a statement in it, every statement that it touches runs as a whole; otherwise only what is selected runs.
    const { start: from, end: to } = trimmed(text, start, end); if (from === to) return { kind: 'none', reason: 'empty-selection' };
    const touched = []; for (const item of cut(text, statementsFrom(text, from, { dialect, noBackslashEscapes }), { dialect, noBackslashEscapes })) { if (item.end < from) continue; if (item.firstCode >= to) break; if (item.lastCode > from) touched.push(item); }
    if (touched.some(item => item.end <= to && item.end > from) || touched.length > 1) return runOf(text, touched, 'selection');
    if (!touched.length) return { kind: 'none', reason: 'empty-selection' };
    return oneRun(text, { start: from, end: to }, 'selection');
  }
  if (selection) {
    const inside = text.slice(start, end), statements = [...cut(inside, splitVisibleStatements(inside, { dialect, noBackslashEscapes }), { dialect, noBackslashEscapes })].filter(item => !isEmptyStatement(inside, item));
    if (!statements.length) return { kind: 'none', reason: 'empty-selection' };
    if (settings.executeSelection === 'Exactly as a single statement') {
      if (statements.length !== 1) throw fail('The selection contains multiple SQL statements. Choose separate statements or select one.');
    }
    return { kind: 'execute', scope: 'selection', statements: statements.map(item => item.sql),
      marks: statements.map(item => ({ start: start + item.firstCode, end: start + codeEnd(inside, item) })),
      ranges: statements.map(item => ({ start: start + item.start, end: start + item.end })) };
  }
  // Only the statement around the caret is looked for: the first one that ends at or behind it.
  const options = { dialect, noBackslashEscapes }, all = () => [...cut(text, splitVisibleStatements(text, options), options)], reader = cut(text, statementsFrom(text, caret, options), options);
  let near = reader.next().value, isAfterOther = false; while (near && isGeneric && near.end < caret) { isAfterOther ||= !isEmptyStatement(text, near); near = reader.next().value; }
  const current = near && !isEmptyStatement(text, near) && caret >= near.firstCode && caret <= near.lastCode ? near : undefined;
  if (!current) {
    if (settings.executeCaretOutside === 'Nothing') return { kind: 'none', reason: 'caret-outside-statement' };
    return runOf(text, all().filter(item => settings.executeCaretOutside === 'Whole script' || item.firstCode >= caret), 'script');
  }
  if (settings.executeCaretInside === 'Whole script' || settings.executeCaretInside === 'Everything from caret') {
    // From the caret on means from the statement that holds it.
    return runOf(text, all().filter(item => settings.executeCaretInside === 'Whole script' || item.lastCode >= caret), 'script');
  }
  if (settings.executeCaretInside === 'Largest statement or batch') { const batch = batchAt(text, current, dialect); if (batch) return oneRun(text, batch, 'batch'); }
  // Like DataGrip, ask when the caret is inside a subquery or a UNION, INTERSECT or EXCEPT branch, and when the text has more than one
  // statement; else the whole statement runs. A caret at the end of the statement counts from its start, so a UNION offers its first branch.
  const at = caret >= codeEnd(text, current) ? current.firstCode : caret;
  const insideSubquery = current.nestedRanges.some(range => at > range.start && at < range.end);
  const h2Query = dialect === 'h2' && settings.executeCaretInside === 'Ask what to execute' ? h2ExplainedSelect(text, current) : undefined;
  const explained = h2Query !== undefined && at >= h2Query ? h2Query : undefined;
  const insideBranch = Boolean(topBranch(text, current, at, h2Query));
  if (settings.executeCaretInside === 'Smallest subquery or statement') {
    const [smallest] = statementCandidates(text, current, at); if (smallest.start !== current.firstCode || smallest.end !== current.lastCode) return oneRun(text, smallest, 'subquery');
  }
  if (settings.executeCaretInside === 'Ask what to execute') {
    const isSeveral = input.wholeScript === true && (isAfterOther || isOneOfSeveral(text, current, reader, options));
    if (insideSubquery || insideBranch || isSeveral || explained !== undefined) {
      const candidates = statementCandidates(text, current, at, explained);
      const selected = candidates.length - (explained !== undefined ? 2 : 1);
      if (isSeveral) { const from = text.search(/\S/u), to = text.trimEnd().length; candidates.push({ sql: text.slice(from, to), start: from, end: to, isScript: true }); }
      return { kind: 'reviewRequired', reason: insideSubquery || explained !== undefined ? 'nested-query-scope' : insideBranch ? 'set-operation-branch' : 'several-statements',
        statement: current.sql, range: { start: current.start, end: current.end }, candidates, selected };
    }
  }
  return { kind: 'execute', scope: 'statement', statements: [current.sql],
    marks: [{ start: current.firstCode, end: codeEnd(text, current) }],
    ranges: [{ start: current.start, end: current.end }] };
}

module.exports = { OPTIONS, DEFAULTS, MAX_SQL_LENGTH, supportedChoices, validateSettings, readQueryExecutionSettings, executionSwitch, reviewsParameters, POSITIONAL_SOURCE,
  eachStatement, splitVisibleStatements, statementsFrom, statementEndBefore, statementBounds, lastStatement, caretOnStatement, resolveQueryExecution };
