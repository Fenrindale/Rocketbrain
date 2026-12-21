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
  executeCaretInside: Object.freeze(['Ask what to execute', 'Smallest statement']),
  executeCaretOutside: Object.freeze(['Nothing']),
  executeSelection: Object.freeze(['Exactly as a single statement', 'Exactly as separate statements']),
  splitGenericAnsi: Object.freeze([])
});
const BOOLEAN_KEYS = Object.freeze(['reviewParameters', 'showExecutionTime', 'warnUnsafeQueries']);
const { TRAITS, lexemeAt, createBody, batchEnd } = require('./sql-lexis');

const MAX_SQL_BYTES = 128 * 1024;
const MAX_STATEMENTS = 100;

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

function readQueryExecutionSettings(get) {
  if (typeof get !== 'function') throw fail('A configuration reader is required.');
  const values = {};
  for (const [key, fallback] of Object.entries(DEFAULTS)) values[key] = get(key, fallback);
  return validateSettings(values);
}

function supportedChoices(key) {
  if (!Object.hasOwn(OPTIONS, key)) throw fail('Unknown query execution choice.');
  return OPTIONS[key].map(label => ({ label, supported: SUPPORTED[key].includes(label) }));
}

function boundedText(text) {
  if (typeof text !== 'string' || text.includes('\0') || Buffer.byteLength(text, 'utf8') > MAX_SQL_BYTES) {
    throw fail('SQL must be text of at most 128 KiB without NUL.');
  }
  return text;
}

/** The statements the Statements popup and a console work with. */
function splitVisibleStatements(text, options) {
  boundedText(text);
  const list = [];
  for (const statement of eachStatement(text, options)) {
    if (list.length >= MAX_STATEMENTS) throw fail('Select at most 100 SQL statements.');
    list.push(statement);
  }
  return list;
}

/** The statements of a text of any length, one after the other. */
function* eachStatement(text, { dialect = 'mysql', noBackslashEscapes } = {}) {
  if (!Object.hasOwn(TRAITS, dialect)) throw fail('The SQL dialect is not supported by this execution scope.');
  // MySQL and MariaDB read their quotes by the server's SQL mode, below. The other dialects bring their own quotes, comments and bodies.
  const foreign = !['mysql', 'mariadb'].includes(dialect), body = createBody(dialect);
  // The mysql client's DELIMITER line: what ends a statement until the next one. The line itself is not sent.
  let delimiter = ';';
  const statements = [];
  let start = 0, firstCode = -1, lastCode = -1, code = '', codeStart = -1, quote = '', quoteStart = -1;
  let lineComment = false, blockComment = false, depth = 0, nestedQuery = false;
  // Parentheses that hold a query: the caret is "inside a nested query" only between one of them and its closing parenthesis.
  let parens = [], nestedRanges = [];
  // Top-level UNION, INTERSECT and EXCEPT, and the ORDER BY or LIMIT that follows the last branch.
  let operators = [], tail = [];
  const finish = end => {
    if (firstCode >= 0) {
      statements.push({ start, end, firstCode, lastCode,
        sql: text.slice(start, end).trim(), nestedQuery, nestedRanges, operators, tail });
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
    if (code) body.word(code);
    code = '';
  };
  for (let i = 0; i < text.length; i++) {
    if (statements.length) yield statements.shift();
    const c = text[i], next = text[i + 1];
    if (foreign) {
      const after = batchEnd(text, i, dialect);
      if (after) { word(); finish(i); start = after; i = after - 1; continue; }
      const skip = lexemeAt(text, i, dialect);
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
    if (/[A-Za-z0-9_$]/.test(c)) { if (!code) codeStart = i; code += c; mark(i); continue; }
    word();
    if (c === '-' && next === '-' && /\s/.test(text[i + 2] || ' ')) {
      lineComment = true; i++; continue;
    }
    if (c === '#') { lineComment = true; continue; }
    if (c === '/' && next === '*') {
      // MySQL and MariaDB run what stands in /*! … */ and /*M! … */; dumps keep their triggers in it.
      blockComment = !foreign && /^M?!/u.test(text.slice(i + 2, i + 4)) ? 'code' : true;
      if (blockComment === 'code') mark(i);
      i++; continue;
    }
    if (!foreign && (c === "'" || c === '"' || c === '`')) { quote = c; quoteStart = i; mark(i); continue; }
    if (c === '(') { depth++; parens.push({ start: i, query: false, operators: [] }); mark(i); continue; }
    if (c === ')') {
      const open = parens.pop();
      if (open?.query) nestedRanges.push({ start: open.start, end: i + 1, operators: open.operators });
      depth = Math.max(0, depth - 1); mark(i); continue;
    }
    if (c === ';') { mark(i); if (delimiter === ';' && !body.open()) finish(i + 1); continue; }
    if (!/\s|\uFEFF/.test(c)) mark(i);
  }
  word();
  if (quote) throw fail(`The SQL quote at offset ${quoteStart} is not closed.`);
  if (blockComment) throw fail('The SQL block comment is not closed.');
  finish(text.length);
  yield* statements;
}

/**
 * Whether the caret is on a statement: anywhere from its first code to its last, but not on the semicolon, on the blank
 * lines after it or on a comment before it. The original shows Execute to File only there (docs/desktop-04520-run-menu-by-sql-editor.md).
 */
function caretOnStatement(text, caret, { dialect = 'mysql' } = {}) {
  let last = 0;
  try {
    for (const statement of eachStatement(text, { dialect: Object.hasOwn(TRAITS, dialect) ? dialect : 'mysql', noBackslashEscapes: false })) {
      if (statement.firstCode > caret) return false;
      if (caret <= codeEnd(text, statement)) return true;
      last = statement.end;
    }
  } catch {
    // An open quote or comment: the caret is on the statement being written when there is code before it.
    return /\S/u.test(text.slice(last, caret));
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

// The queries DataGrip's Statements popup lists: the branch and the subquery around the caret, from the innermost
// outwards, then the top-level branch, then the whole statement.
function statementCandidates(text, statement, caret) {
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
  const branch = topBranch(text, statement, caret);
  if (branch) add(branch.start, branch.end);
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
function topBranch(text, statement, caret) {
  if (!statement.operators?.length) return null;
  const end = statement.tail?.length ? statement.tail[0] : codeEnd(text, statement);
  return branchAt(text, statement.operators, statement.firstCode, end, caret);
}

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
  const selection = start < end;
  if (selection) {
    const statements = splitVisibleStatements(text.slice(start, end), { dialect, noBackslashEscapes });
    if (!statements.length) return { kind: 'none', reason: 'empty-selection' };
    if (settings.executeSelection === 'Exactly as a single statement') {
      if (statements.length !== 1) throw fail('The selection contains multiple SQL statements. Choose separate statements or select one.');
    } else if (settings.executeSelection !== 'Exactly as separate statements') {
      throw fail('This selection execution policy is not implemented yet. Choose an enabled policy.');
    }
    const inside = text.slice(start, end);
    return { kind: 'execute', scope: 'selection', statements: statements.map(item => item.sql),
      marks: statements.map(item => ({ start: start + item.firstCode, end: start + codeEnd(inside, item) })),
      ranges: statements.map(item => ({ start: start + item.start, end: start + item.end })) };
  }
  const statements = splitVisibleStatements(text, { dialect, noBackslashEscapes });
  const current = statements.find(item => caret >= item.firstCode && caret <= item.lastCode);
  if (!current) {
    if (settings.executeCaretOutside === 'Nothing') return { kind: 'none', reason: 'caret-outside-statement' };
    throw fail('This outside-statement execution policy is not implemented yet. Choose Nothing.');
  }
  if (!SUPPORTED.executeCaretInside.includes(settings.executeCaretInside)) {
    throw fail('This inside-statement execution policy is not implemented yet. Choose an enabled policy.');
  }
  // Like DataGrip, ask when the caret is inside a subquery or a UNION, INTERSECT or EXCEPT branch; elsewhere the whole
  // statement runs. A caret at the end of the statement counts from its start, so a UNION offers its first branch.
  const at = caret >= codeEnd(text, current) ? current.firstCode : caret;
  const insideSubquery = current.nestedRanges.some(range => at > range.start && at < range.end);
  const insideBranch = Boolean(topBranch(text, current, at));
  if ((insideSubquery || insideBranch) && settings.executeCaretInside === 'Ask what to execute') {
    return { kind: 'reviewRequired', reason: insideSubquery ? 'nested-query-scope' : 'set-operation-branch',
      statement: current.sql, range: { start: current.start, end: current.end }, candidates: statementCandidates(text, current, at) };
  }
  return { kind: 'execute', scope: 'statement', statements: [current.sql],
    marks: [{ start: current.firstCode, end: codeEnd(text, current) }],
    ranges: [{ start: current.start, end: current.end }] };
}

module.exports = { OPTIONS, DEFAULTS, supportedChoices, validateSettings, readQueryExecutionSettings,
  eachStatement, splitVisibleStatements, caretOnStatement, resolveQueryExecution };
