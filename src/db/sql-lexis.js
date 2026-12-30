'use strict';

const { createFinder } = require('./parameter-patterns');

// What differs between the SQL dialects before any grammar: quotes, comments, and where a statement with a body ends.
// `events`: an event has a body. `declares`: a routine may have declarations with semicolons of their own before its BEGIN. `packages`:
// a package ends at an END that has no BEGIN. `ends`: the words that go with an END whose block has no BEGIN, where they are not END IF,
// END LOOP and the others of ENDS. `flow`: the body of a routine may be an IF or a loop without a BEGIN, and MariaDB runs such a body, or
// BEGIN NOT ATOMIC, by itself. Its consoles are read as those of MySQL, where the same text is only an error. `block`: EXECUTE BLOCK runs a
// body. `rules`: a rule may have several statements in parentheses. `slashes`: a comment may begin with two of them.
const TRAITS = Object.freeze({
  mysql: { backslash: true, backtick: true, hash: true, dashSpace: true, events: true, flow: true },
  mariadb: { backslash: true, backtick: true, hash: true, dashSpace: true, events: true, flow: true, packages: true },
  sqlite: { backtick: true, bracket: true },
  duckdb: { dollar: true, escapeString: true },
  postgresql: { dollar: true, escapeString: true, nestedComment: true, rules: true },
  cockroach: { dollar: true, escapeString: true, nestedComment: true },
  sqlserver: { bracket: true, nestedComment: true, batch: true, ends: ['CONVERSATION'] },
  oracle: { alternativeQuote: true, programs: true, slash: true, declares: true, packages: true },
  clickhouse: { backslash: true, backtick: true, hashSpace: true },
  h2: { dollar: true, backtick: true, nestedComment: true, slashes: true },
  hsqldb: {},
  derby: { nestedComment: true },
  firebird: { alternativeQuote: true, declares: true, block: true, ends: [] },
  generic: { backtick: true }
});
const traitsOf = dialect => TRAITS[dialect] ?? TRAITS.generic;
const wordPart = /[A-Za-z0-9_$]/u;
const CLOSERS = { '[': ']', '(': ')', '{': '}', '<': '>' };

/** The comment or quoted text that starts at `i`, as { kind, end, closed }, or undefined. `end` is the offset after it. isPlain: a backslash is a letter like the others (NO_BACKSLASH_ESCAPES of MySQL). */
function lexemeAt(text, i, dialect, isPlain = false) {
  const traits = traitsOf(dialect), c = text[i], next = text[i + 1];
  const until = (kind, mark, from) => { const at = text.indexOf(mark, from); return at < 0 ? { kind, end: text.length, closed: false } : { kind, end: at + mark.length, closed: true }; };
  const line = () => { const at = text.indexOf('\n', i); return { kind: 'comment', end: at < 0 ? text.length : at, closed: true }; };
  if (c === '-' && next === '-' && (!traits.dashSpace || /\s/u.test(text[i + 2] ?? ' '))) return line();
  if (c === '/' && next === '/' && traits.slashes) return line();
  if (c === '#' && (traits.hash || traits.hashSpace && /[\s!]/u.test(next ?? ' '))) return line();
  if (c === '/' && next === '*') {
    if (!traits.nestedComment) return until('comment', '*/', i + 2);
    let depth = 1;
    for (let at = i + 2; at < text.length; at++) {
      if (text[at] === '/' && text[at + 1] === '*') { depth++; at++; }
      else if (text[at] === '*' && text[at + 1] === '/') { at++; if (!--depth) return { kind: 'comment', end: at + 1, closed: true }; }
    }
    return { kind: 'comment', end: text.length, closed: false };
  }
  if (c === '$' && traits.dollar && !wordPart.test(text[i - 1] ?? '')) {
    const tag = /^\$(?:[A-Za-z_][A-Za-z0-9_]*)?\$/u.exec(text.slice(i, i + 66))?.[0];
    if (tag) return until('quote', tag, i + tag.length);
  }
  if (c === "'" && traits.alternativeQuote && /[qQ]/u.test(text[i - 1] ?? '') && (!wordPart.test(text[i - 2] ?? '') || /[nN]/u.test(text[i - 2]) && !wordPart.test(text[i - 3] ?? '')) && next && !/\s/u.test(next)) {
    return until('quote', (CLOSERS[next] ?? next) + "'", i + 2);
  }
  if (c === "'" || c === '"' || c === '`' && traits.backtick || c === '[' && traits.bracket) {
    const close = c === '[' ? ']' : c;
    const escaped = traits.backslash && !isPlain && c !== '`' || c === "'" && traits.escapeString && /[eE]/u.test(text[i - 1] ?? '') && !wordPart.test(text[i - 2] ?? '');
    for (let at = i + 1; at < text.length; at++) {
      if (escaped && text[at] === '\\') { at++; continue; }
      if (text[at] !== close) continue;
      if (text[at + 1] === close) { at++; continue; }
      return { kind: 'quote', end: at + 1, closed: true };
    }
    return { kind: 'quote', end: text.length, closed: false };
  }
  return undefined;
}

// END IF closes an IF, which is not counted when it opens inside a BEGIN.
const ENDS = ['IF', 'LOOP', 'WHILE', 'REPEAT', 'FOR'];
// What MariaDB runs without a routine around it, and what a label may stand before.
const ALONE = new Set([...ENDS, 'CASE']), LABELLED = new Set(['BEGIN', 'LOOP', 'WHILE', 'REPEAT', 'FOR']);
// What may stand between CREATE or ALTER and the kind of the object. The user after DEFINER is passed over by itself.
const BEFORE_KIND = new Set(['OR', 'REPLACE', 'ALTER', 'TEMP', 'TEMPORARY', 'EDITIONABLE', 'NONEDITIONABLE', 'AGGREGATE', 'CONSTRAINT']);
const PROGRAMS = new Set(['PROCEDURE', 'PROC', 'FUNCTION', 'TRIGGER', 'PACKAGE']);

/** Follows the words and signs of one statement and tells whether a semicolon ends it. */
function createBody(dialect) {
  const traits = traitsOf(dialect), ends = traits.ends ?? ENDS, isProgram = word => PROGRAMS.has(word) || word === 'EVENT' && Boolean(traits.events);
  // `place` is what is read of the head: 'kind' until the kind of the object is known, 'user' behind DEFINER, 'type' behind TYPE, 'second'
  // until the second word of a statement that creates nothing. `last` and `earlier` are the two words before.
  // `blocks` holds what waits for its END, `closed` what the last END closed. What stands before a BEGIN waits as DECLARED, and the
  // BEGIN takes its place. The functions of a query wait as WITH until the query follows them: `ended` is on behind a semicolon.
  // `heading` is on between the word PROCEDURE or FUNCTION and the IS or AS of that routine. `waiting` holds the depths at which a WHEN
  // or ELSEIF waits for its THEN. `label` is on inside the << >> before an Oracle block.
  let first, place, last, earlier, blocks, closed, heading, parentheses, program, pack, waiting, ended, label, rule;
  const reset = () => { first = place = last = earlier = ''; blocks = []; waiting = []; closed = undefined; parentheses = 0; heading = program = pack = ended = label = rule = false; };
  reset();
  /** Only the kind of the object makes a program. A column, an index or a trigger that is switched off has such a word further on. */
  function head(word) {
    if (place === 'user' ? !isProgram(word) && word !== 'VIEW' : BEFORE_KIND.has(word)) return;
    if (place === 'kind' && (word === 'DEFINER' || word === 'TYPE' && traits.programs)) { place = word === 'TYPE' ? 'type' : 'user'; return; }
    pack = place === 'type' ? word === 'BODY' : word === 'PACKAGE' && Boolean(traits.packages);
    rule = word === 'RULE' && Boolean(traits.rules);
    program = pack || place !== 'type' && isProgram(word);
    place = '';
    if (pack) blocks.push('PACKAGE');
    if (word === 'TRIGGER' && traits.programs) blocks.push('DECLARED');
  }
  // The readers take words of the letters a to z. Beside another letter such a word is only a part of a name.
  const letter = c => c > '\x7f' && /\p{L}/u.test(c);
  /** Whether the word is a name for certain: @end, #end, t.end, and :end where it is no block behind its label. */
  const named = (text, at, end) => { const sign = text[at - 1]; return letter(sign) || letter(text[end]) || sign === '@' || sign === '#' || sign === '.' || sign === ':' && !traits.events && !/[\w$"\]]/u.test(text[at - 2] ?? ''); };
  const labelled = (text, at) => /[\w$`]:\s*$/u.test(text.slice(Math.max(0, at - 80), at));
  /** The second word of a statement that creates nothing. BEGIN alone is a transaction. */
  function second(word, text, at) {
    place = '';
    if (first === 'BEGIN' && word === 'NOT') { program = true; blocks.push('BEGIN'); }
    else if (LABELLED.has(word) && labelled(text, at)) program = true;
  }
  /** Follows the IF and the loops of a body that has no BEGIN around them. An IF is known by its THEN: a function and IF EXISTS have none. */
  function flow(word, before, older, text, at) {
    if (word === 'WHEN' || word === 'ELSEIF') waiting.push(blocks.length);
    else if (word === 'THEN') { if (waiting.at(-1) === blocks.length) waiting.pop(); else blocks.push('IF'); }
    else if (word === 'WHILE' || word === 'LOOP' || word === 'REPEAT' && !/^\s*\(/u.test(text.slice(at + 6, at + 86))) blocks.push(word);
    else if (word === 'IN' && (before === 'FOR' || older === 'FOR')) blocks.push('FOR');
  }
  return {
    /** A word of `text` that begins at `at`. */
    word(value, text, at) {
      if (label) return;
      if (named(text, at, at + value.length)) { last = earlier = ''; return; }
      const word = value.toUpperCase(), before = last, older = earlier, begins = ended;
      last = word; earlier = before; ended = false;
      if (!first) {
        first = word;
        // ALTER only compiles a program in Oracle, or switches it on and off.
        if (word === 'CREATE' || word === 'RECREATE' || word === 'ALTER' && !traits.programs) place = 'kind';
        else if (traits.programs && (word === 'DECLARE' || word === 'BEGIN')) program = true;
        else if (traits.flow) { if (ALONE.has(word) || word === 'BEGIN' && labelled(text, at)) program = true; else place = 'second'; }
      } else if (place === 'second') second(word, text, at);
      else if (place) head(word);
      if (!program && traits.block && before === 'EXECUTE' && word === 'BLOCK') program = heading = true;
      // A function behind WITH has a name of its own. Without one it is itself the name of a query: WITH function AS (…).
      if (!program && traits.programs && before === 'WITH' && (word === 'FUNCTION' || word === 'PROCEDURE') && /^\s+(?!as\b)["\p{L}]/iu.test(text.slice(at + value.length, at + value.length + 80))) { program = true; blocks.push('WITH'); }
      if (!program && !traits.batch) return;
      // END IF and its like close what was never counted. The END of a CASE in an expression is its own: … END FOR UPDATE.
      if (before === 'END' && closed !== 'CASE' && ends.includes(word)) { if (closed && closed !== word) blocks.push(closed); return; }
      if (before === 'END' && word === 'CASE') return;
      if (traits.batch && before === 'BEGIN' && ['TRAN', 'TRANSACTION', 'DISTRIBUTED', 'DIALOG', 'CONVERSATION'].includes(word)) { blocks.pop(); return; }
      const top = blocks.at(-1);
      // The query itself is no program: its driver gets no semicolon.
      if (top === 'WITH' && begins && word !== 'FUNCTION' && word !== 'PROCEDURE') { blocks.pop(); program = false; return; }
      if (traits.flow && !blocks.includes('BEGIN')) flow(word, before, older, text, at);
      if (word === 'CASE') blocks.push(word);
      else if (word === 'END') closed = blocks.pop();
      else if (word === 'BEGIN') {
        // What a package does when it is first used stands behind its routines, and ends with the package.
        if (top === 'DECLARED' || top === 'PACKAGE' && !heading) blocks.pop();
        blocks.push(word); heading = false;
      } else if (traits.declares || pack) {
        // The statements of an Oracle block declare nothing, so there these words are names.
        if (word === 'PROCEDURE' || word === 'FUNCTION' || word === 'TRIGGER' && !traits.programs) heading = !traits.programs || top !== 'BEGIN';
        else if (heading && !parentheses && (word === 'IS' || word === 'AS')) { heading = false; blocks.push('DECLARED'); }
        else if (word === 'DECLARE' && traits.programs && top !== 'DECLARED') blocks.push('DECLARED');
        // A routine that is written elsewhere has no BEGIN.
        else if (heading && word === 'EXTERNAL') heading = false;
        else if (top === 'DECLARED' && (before === 'IS' || before === 'AS') && ['LANGUAGE', 'EXTERNAL', 'MLE'].includes(word)) blocks.pop();
        else if (word === 'TRIGGER' && before === 'COMPOUND') { if (top === 'DECLARED') blocks.pop(); blocks.push(word); }
      }
    },
    /** A sign outside quotes and comments. What stands behind it does not go on from the word before it. */
    sign(value) {
      last = earlier = '';
      if (value === '(') parentheses++; else if (value === ')') parentheses--;
      else if (value === '<' || value === '>') label = value === '<' && !first && Boolean(traits.programs);
      else if (value === ';') {
        heading = false; ended = true; waiting = [];
        if (!rule) parentheses = 0;
        if (blocks.at(-1) === 'CASE') blocks[blocks.length - 1] = 'CASE STATEMENT';
      }
    },
    /** A program is open until every routine declared in it, and its own statements, had their BEGIN and END, and a rule until its parentheses are closed. */
    open() { return blocks.length > 0 || program && Boolean(traits.batch) || rule && parentheses > 0; },
    isProgram: () => program,
    reset
  };
}

/** A line of its own that ends a batch: GO in SQL Server, / in Oracle. Returns the offset after it, or 0. */
function batchEnd(text, i, dialect) {
  const traits = traitsOf(dialect);
  if (!traits.batch && !traits.slash || i > 0 && text[i - 1] !== '\n') return 0;
  const found = (traits.batch ? /^[ \t]*GO(?:[ \t]+\d+)?[ \t]*(?:\r?\n|$)/iu : /^[ \t]*\/[ \t]*(?:\r?\n|$)/u).exec(text.slice(i, i + 200));
  return found ? i + found[0].length : 0;
}

/** The text a driver takes: no closing semicolon, but for a program, whose own END needs it. */
function driverText(sql, dialect) {
  const body = createBody(dialect);
  let end = 0, word = '', from = 0;
  const close = () => { if (word) { body.word(word, sql, from); word = ''; } };
  for (let i = 0; i < sql.length; i++) {
    const skip = lexemeAt(sql, i, dialect);
    if (skip) { close(); if (skip.kind === 'quote') end = skip.end; i = skip.end - 1; continue; }
    if (wordPart.test(sql[i])) { if (!word) from = i; word += sql[i]; end = i + 1; continue; }
    close();
    if (/\s|\uFEFF/u.test(sql[i])) continue;
    body.sign(sql[i]); end = i + 1;
  }
  close();
  const code = sql.slice(0, end);
  return body.isProgram() && traitsOf(dialect).programs ? code : code.replace(/(?:\s*;)+$/u, '');
}

/** The words outside quotes and comments, for checks that need no grammar. `sign` is what stands right before a word: a sign, 'value' for a number or a quoted text, or nothing behind another word. */
function words(sql, dialect) {
  const found = [];
  let depth = 0, sign = '';
  for (let i = 0; i < sql.length; i++) {
    const skip = lexemeAt(sql, i, dialect);
    if (skip) { if (skip.kind === 'quote') sign = 'value'; i = skip.end - 1; continue; }
    const c = sql[i];
    if (/[A-Za-z_]/u.test(c)) { let end = i + 1; while (end < sql.length && wordPart.test(sql[end])) end++; found.push({ word: sql.slice(i, end).toUpperCase(), depth, start: i, end, sign }); sign = ''; i = end - 1; continue; }
    if (/\d/u.test(c)) { while (i + 1 < sql.length && wordPart.test(sql[i + 1])) i++; sign = 'value'; continue; }
    if (c === '(') depth++; else if (c === ')') depth--;
    if (!/\s/u.test(c)) sign = c;
  }
  return found;
}

// SQL Server takes statements without a semicolon between them. DELETE and UPDATE are reserved there, so behind no other word than these do
// they stand for something else: a part of MERGE, a cursor, a right, a name of a column.
const NO_CHANGE_AFTER = new Set(['THEN', 'FOR', 'OF', 'AFTER', 'BEFORE', 'GRANT', 'DENY', 'REVOKE', 'AS', 'SELECT', 'DISTINCT', 'FROM', 'WHERE', 'AND', 'OR', 'NOT', 'BY']);
// ON DELETE CASCADE, NO ACTION or SET NULL, a right ON a table.
const NO_TARGET = new Set(['ON', 'CASCADE', 'NO', 'SET', 'AS']);
// What has a WHERE of its own.
const STATEMENTS = new Set(['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'MERGE', 'CREATE']);
/** Every UPDATE and DELETE of a batch, each with the words up to the next statement. What a routine or a trigger does is not done yet. */
function changesOf(sql, dialect) {
  const all = words(sql, dialect), body = createBody(dialect);
  for (const { word, start } of all.slice(0, 6)) body.word(word, sql, start);
  if (body.isProgram()) return [];
  // A name, or a parameter such as :delete, has its sign right before it. Behind a label, or a name in letters other than a to z, a statement may begin.
  const begins = ({ sign, start }) => ['', 'value', ';', ')'].includes(sign) || /[:\p{L}\p{M}]/u.test(sign) && (sql[start - 1] !== sign || sign === ':' && /[\w$\p{L}]/u.test(sql[start - 2] ?? ''));
  const top = all.filter(item => item.depth === 0), changes = [];
  for (const [at, item] of top.entries()) {
    if (!['UPDATE', 'DELETE'].includes(item.word) || !begins(item) || !item.sign && NO_CHANGE_AFTER.has(top[at - 1]?.word)) continue;
    let from = item.end;
    for (let skip; from < sql.length; from = skip?.end ?? from + 1) { skip = lexemeAt(sql, from, dialect); if (skip ? skip.kind === 'quote' : !/\s/u.test(sql[from])) break; }
    const next = top[at + 1];
    if (!(from > item.end ? /[\p{L}_[\]"@#]/u : /[["]/u).test(sql[from] ?? '') || next?.start === from && (NO_TARGET.has(next.word) || next.word === 'STATISTICS' && top[at + 2]?.word !== 'SET')) continue;
    let end = at + 1;
    while (end < top.length && !(STATEMENTS.has(top[end].word) && begins(top[end]))) end++;
    changes.push({ command: item, after: top.slice(at + 1, end).filter(begins) });
  }
  return changes;
}

/** UPDATE and DELETE outside parentheses, and whether a WHERE follows: what Unsafe query warns about. Of several in a batch the first without one. */
function unfilteredChange(sql, dialect) {
  if (traitsOf(dialect).batch) {
    const changes = changesOf(sql, dialect).map(({ command, after }) => ({ command: command.word, start: command.start, end: command.end, hasWhere: after.some(item => item.word === 'WHERE'), hasLimit: false }));
    return changes.find(item => !item.hasWhere) ?? changes[0];
  }
  const top = words(sql, dialect).filter(item => item.depth === 0);
  const command = top[0]?.word === 'WITH' ? top.slice(1).find(item => ['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'MERGE'].includes(item.word)) : top[0];
  if (!command || !['UPDATE', 'DELETE'].includes(command.word)) return undefined;
  const after = top.filter(item => item.start > command.start);
  return { command: command.word, start: command.start, end: command.end, hasWhere: after.some(item => item.word === 'WHERE'), hasLimit: after.some(item => item.word === 'LIMIT') };
}

/** The placeholders of a statement: `?`, `:name`, and what the user parameters of the settings are (`patterns`, db/parameter-patterns.js). */
function parameters(sql, dialect, patterns) {
  const found = [], find = patterns && createFinder(sql, patterns);
  let positional = 0;
  const take = ({ start, end, name }, within) => { found.push({ kind: name ? 'named' : 'positional', key: name ?? String(++positional), start, end, ...(within && { within }) }); return end - 1; };
  for (let i = 0; i < sql.length; i++) {
    const own = find?.(i);
    if (own) { i = take(own); continue; }
    const skip = lexemeAt(sql, i, dialect);
    if (skip) {
      // Substitute inside SQL strings: the texts in single quotes. ? and :name are no parameters there.
      if (patterns?.inStrings && skip.kind === 'quote' && sql[i] === "'") for (let at = i + 1; at < skip.end; at++) {
        const inside = find(at); if (inside && inside.end < skip.end + (skip.closed ? 0 : 1)) at = take(inside, { start: i, end: skip.end });
      }
      i = skip.end - 1; continue;
    }
    const c = sql[i], next = sql[i + 1] ?? '';
    if (c === ':' && next === ':') { i++; continue; }
    if (c === ':' && /[A-Za-z_]/u.test(next) && !wordPart.test(sql[i - 1] ?? '')) {
      let end = i + 2; while (end < sql.length && /[A-Za-z0-9_]/u.test(sql[end])) end++;
      found.push({ kind: 'named', key: sql.slice(i + 1, end), start: i, end }); i = end - 1;
    } else if (c === '?' && !/[?|&]/u.test(next) && sql[i - 1] !== '?') found.push({ kind: 'positional', key: String(++positional), start: i, end: i + 1 });
  }
  return found;
}

const EDGES = new Set(['SELECT', 'DISTINCT', 'FROM', 'WHERE', 'AND', 'OR', 'ON', 'USING', 'HAVING', 'BY', 'ORDER', 'GROUP', 'LIMIT', 'OFFSET', 'FETCH', 'SET', 'VALUES', 'WHEN', 'THEN', 'ELSE', 'END',
  'JOIN', 'INNER', 'LEFT', 'RIGHT', 'FULL', 'CROSS', 'UNION', 'INTERSECT', 'EXCEPT', 'RETURNING', 'INTO', 'CALL', 'WITH', 'AS']);
/** The expression a placeholder stands in, with _ in its place, as in `label = _`. Empty where it stands alone. For one inside a text, that text. */
function parameterContext(sql, at, dialect) {
  if (at.within) return (sql.slice(at.within.start, at.start) + '_' + sql.slice(at.end, at.within.end)).replace(/\s+/gu, ' ').slice(0, 80);
  let from = 0, to = sql.length;
  // The parentheses right around it, and whether a comma stands in them: one of several values is shown among the others.
  const open = []; let around;
  for (let i = 0; i < sql.length; i++) {
    const skip = lexemeAt(sql, i, dialect);
    if (skip) { if (skip.kind === 'comment') { if (skip.end <= at.start) from = skip.end; else if (i >= at.end) to = Math.min(to, i); } i = skip.end - 1; continue; }
    if (!'(),;'.includes(sql[i])) continue;
    if (sql[i] === '(') open.push({ start: i, isList: false }); else if (sql[i] === ',') { if (open.length) open.at(-1).isList = true; }
    else if (sql[i] === ')') { const last = open.pop(); if (last && !around && last.start < at.start && i >= at.end) around = { ...last, end: i + 1 }; }
    if (i < at.start) from = i + 1; else if (i >= at.end) to = Math.min(to, i);
  }
  for (const item of words(sql, dialect)) if (EDGES.has(item.word) && !(item.word === 'AS' && item.start >= at.end && !sql.slice(at.end, item.start).trim())) {
    if (item.end <= at.start) from = Math.max(from, item.end); else if (item.start >= at.end) to = Math.min(to, item.start);
  }
  const shown = (start, end) => (sql.slice(start, at.start) + '_' + sql.slice(at.end, end)).replace(/\s+/gu, ' ').trim().slice(0, 80), context = shown(from, to);
  return context !== '_' ? context : around?.isList ? shown(around.start, around.end) : '';
}

/** What a console has to know of a statement that it sends as its user wrote it. Its server alone judges it. */
function describeStatement(sql, dialect) {
  const all = words(sql, dialect), first = all[0]?.word ?? '', scope = unfilteredChange(sql, dialect);
  const reads = ['SELECT', 'WITH', 'TABLE', 'VALUES', 'SHOW', 'DESCRIBE', 'DESC', 'EXPLAIN'].includes(first) &&
    !all.some(item => ['INSERT', 'UPDATE', 'DELETE', 'REPLACE', 'OUTFILE', 'DUMPFILE'].includes(item.word));
  return { sql, first, mayWrite: !reads, ...(scope && !scope.hasWhere && { unboundedDml: scope }) };
}

/** Whether a statement gives rows and changes nothing, so that it can be run once more. REPLACE(…) and INSERT(…) are functions there. */
function readsRows(sql, dialect) {
  const all = words(sql, dialect), writes = ({ word, end }, at) => ['OUTFILE', 'DUMPFILE'].includes(word) ||
    ['INSERT', 'UPDATE', 'DELETE', 'REPLACE', 'MERGE'].includes(word) && all[at - 1]?.word !== 'FOR' && !/^\s*\(/u.test(sql.slice(end));
  return ['SELECT', 'WITH', 'TABLE', 'VALUES', 'SHOW', 'DESCRIBE', 'DESC'].includes(all[0]?.word) && !all.some(writes);
}

/** Puts the text given for each placeholder in its place as it is; one without a text becomes NULL. */
function withParameters(sql, dialect, value, patterns) {
  let out = '', from = 0;
  for (const item of parameters(sql, dialect, patterns)) {
    out += sql.slice(from, item.start) + (value(item) ?? 'NULL'); from = item.end;
  }
  return out + sql.slice(from);
}

/** The statement that Count Rows runs, or null where the statement is not a query. */
function countRows(sql, dialect) {
  const text = driverText(sql, dialect), top = words(text, dialect).filter(item => item.depth === 0);
  if (!['SELECT', 'WITH'].includes(top[0]?.word) || dialect === 'sqlserver' && top[0].word === 'WITH' || top.some(item => item.word === 'INTO')) return null;
  // An inner query may not be ordered everywhere, and the order does not change the count.
  const order = top.findLastIndex((item, at) => item.word === 'ORDER' && top[at + 1]?.word === 'BY');
  const limited = order >= 0 && top.slice(order).some(item => ['LIMIT', 'OFFSET', 'FETCH', 'FOR'].includes(item.word));
  return `SELECT COUNT(*) FROM (${(order >= 0 && !limited ? text.slice(0, top[order].start) : text).trim()}) t`;
}

module.exports = { TRAITS, countRows, lexemeAt, createBody, batchEnd, driverText, words, unfilteredChange, describeStatement, readsRows, parameters, parameterContext, withParameters };
