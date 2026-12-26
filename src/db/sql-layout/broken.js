'use strict';

const { Token } = require('../syntax/tokens');
const { childrenOf, walk } = require('../syntax');
const { Routines } = require('../syntax/routines');
const { foreign } = require('./changes-parts');
const { GAPS } = require('./engine');

// A statement that the reader does not know: one that is still being typed, or one with a word of another dialect. It is read once more with a guess for what is missing: a name or a value, or the
// parenthesis at the end; or without the words that nothing can be made of. These stay where they are written. Nothing of a guess comes into the text: what is put in has no letters.

/** How many guesses a statement gets, and how many tokens all of a script may cost. */
const GUESSES = 16, COST = 400_000;
/** The words that begin a statement behind one that the dialect does not know: what stands before them stays as it is written. */
const STARTS = new Set('SELECT INSERT UPDATE DELETE CREATE ALTER'.split(' ')), STARTS_OF = Object.fromEntries(Object.entries({
  postgresql: 'WITH VALUES SET DROP COMMIT GRANT REVOKE TRUNCATE DECLARE EXPLAIN SHOW', h2: 'WITH VALUES SET MERGE DROP COMMIT GRANT REVOKE CALL TRUNCATE EXPLAIN SHOW', mysql: 'SET REPLACE DROP COMMIT GRANT REVOKE CALL TRUNCATE BEGIN USE EXPLAIN SHOW',
  sqlserver: 'MERGE DECLARE BEGIN', oracle: 'WITH SET MERGE DROP COMMIT GRANT REVOKE CALL TRUNCATE DECLARE BEGIN EXPLAIN', sqlite: 'VALUES REPLACE DROP COMMIT BEGIN EXPLAIN'
}).map(([dialect, words]) => [dialect, new Set(words.split(' '))])), STOPS = new Set('SELECT FROM WHERE GROUP HAVING ORDER ON SET VALUES INTO LIMIT OFFSET UNION INTERSECT EXCEPT INSERT UPDATE WITH JOIN LEFT RIGHT INNER CROSS FULL AND OR WHEN THEN ELSE END'.split(' '));
const JOINS = new Set(['UNION', 'INTERSECT', 'EXCEPT', 'MINUS', 'ALL', 'DISTINCT']), CONDITIONS = new Set(['WHERE', 'ON', 'HAVING']);
/** What a statement may still need at its end. _ stands for a name. */
const ENDS = ['_', '= _', '_ = _', 'SELECT _', 'VALUES ( _ )', 'SET _ = _', '( _ )', '_ END', 'THEN _ END', 'UPDATE SET _ = _', 'AS SELECT _', '_ _', '; END', 'END', '; END IF ; END', 'BEGIN NULL ; END', '; BEGIN NULL ; END'];
const isSign = (token, value) => token?.kind === 'symbol' && token.value === value;

const empty = (kind, place, value) => new Token(kind, place, place, value, value);
/** Reads tokens and remembers how far it came. */
class Attempt extends Routines {
  /** What another dialect allows is laid out like there: SELECT … UNION ( SELECT … ) in SQLite. */
  get isGuess() { return true; }
  steps = 0;
  get at() { return this.place; }
  set at(place) { this.place = place; this.steps++; if (!(place <= this.furthest)) this.furthest = place; }
  deeper(read) { let isIn = false; try { return super.deeper(() => { isIn = true; return read(); }); } finally { if (!isIn) this.isTooDeep = true; } }
}
/** { tree, end, furthest, isTooDeep }: the statement at the beginning of the tokens, the number of the first one behind it, and of the one where the reader stood last. */
function read(tokens, script) {
  for (const token of tokens) if (token.close) token.close = undefined; const reader = new Attempt(script.text, tokens, { dialect: script.dialect, comments: [] }); let tree; try { tree = reader.attempt(() => reader.statement()); } catch { /* The tokens end where the reader looks at the next one. */ } return { tree, end: reader.at, furthest: Math.min(tokens.length, reader.furthest), steps: reader.steps, isTooDeep: !tree && reader.isTooDeep === true };
}

/**
 * The parts of a statement without a tree: { parts: [{ tree, from, to }], odd }. from and to are places in the text, tree is missing where nothing is known. odd: the tokens that were left out. budget: { left } tokens that may still be
 * read. undefined where the statement is too long for them.
 */
function repaired(script, statement, budget = { left: COST }) {
  let tokens = script.tokens.slice(statement.from, statement.to); const parts = [], odd = new Set(), { end } = tokens.at(-1);
  // A line for the program that sends the script: :setvar a b, .mode box.
  if (/[:.\\]/u.test(script.text[statement.start])) { const line = script.text.indexOf('\n', statement.start), next = line < 0 ? -1 : tokens.findIndex(token => token.start > line), own = next < 0 ? tokens : tokens.slice(0, next); for (const token of own) odd.add(token); parts.push({ from: statement.start, to: own.at(-1).end, isClient: true }); if (next < 0) return { parts, odd }; tokens = tokens.slice(next); }
  const own = STARTS_OF[script.dialect === 'mariadb' ? 'mysql' : script.dialect], known = isKnown(tokens) ? 0 : startOf(tokens, own);
  if (known) parts.push({ from: tokens[0].start, to: known < 0 ? end : tokens[known - 1].end }); if (known < 0) return { parts, odd }; tokens = tokens.slice(known);
  // A routine of a package whose head could not be read.
  if (script.dialect === 'oracle' && (tokens[0].upper === 'FUNCTION' || tokens[0].upper === 'PROCEDURE')) tokens = [empty('word', tokens[0].start, 'CREATE'), ...tokens];
  tokens = joined(script.dialect === 'oracle' ? substituted(tokens) : tokens); const found = guess(tokens, script, budget); if (!found) return undefined; const { tree, left, rest } = found; for (const token of left) odd.add(token); walk(tree, node => { for (const child of childrenOf(node)) child.parent = node; });
  parts.push({ tree, from: tokens[0].start, to: rest.length ? rest[0].start : end }); if (rest.length) parts.push({ from: rest[0].start, to: end, isTail: true, depth: depthAt(tokens, tokens.indexOf(rest[0])) }); return { parts, odd };
}
/** The tokens with one name for each &name and &&name of SQL*Plus, also with digits behind its point: &year.01. */
function substituted(tokens) {
  const own = []; for (let at = 0; at < tokens.length; at++) { const sign = tokens[at], next = tokens[at + 1]; if ((isSign(sign, '&') || isSign(sign, '&&')) && next?.start === sign.end && (next.kind === 'word' || next.kind === 'number')) { const last = tokens[at + 2], isMore = last?.start === next.end && last.kind === 'number'; own.push(new Token('name', sign.start, isMore ? last.end : next.end, next.value, next.upper)); at += isMore ? 2 : 1; } else own.push(sign); }
  return own;
}
/** Where a value may begin: behind these words and behind a sign. */
const BEFORE_VALUE = new Set('IN LIKE ILIKE LIMIT OFFSET VALUES SELECT AND OR NOT WHERE HAVING BETWEEN WHEN THEN ELSE BY ON RETURNING FROM INTO UPDATE TABLE'.split(' '));
/** The tokens with one for each %s and %(name)s, which the drivers of Python replace. */
function joined(tokens) {
  if (!tokens.some(token => isSign(token, '%'))) return tokens; const own = [];
  for (let at = 0; at < tokens.length; at++) {
    const before = tokens[at - 1], next = tokens[at + 1], last = isSign(next, '(') ? at + 4 : at + 1; let isOne = isSign(tokens[at], '%') && tokens[last]?.kind === 'word' && /^[sdfi]$/u.test(tokens[last].value) && (last === at + 1 || isSign(tokens[at + 3], ')')) && (before?.kind === 'symbol' ? before.value !== ')' && before.value !== ']' : BEFORE_VALUE.has(before?.upper));
    for (let place = at; isOne && place < last; place++) isOne = tokens[place].end === tokens[place + 1].start; if (!isOne) { own.push(tokens[at]); continue; } own.push(new Token('parameter', tokens[at].start, tokens[last].end, '%s', '')); at = last;
  }
  return own;
}
/** The number of the first token that begins a statement, outside of parentheses. */
function startOf(tokens, own) { let depth = 0; for (const [index, token] of tokens.entries()) if (isSign(token, '(')) depth++; else if (isSign(token, ')')) depth--; else if (index && !depth && token.kind === 'word' && (STARTS.has(token.upper) || own?.has(token.upper)) && !isSign(tokens[index - 1], '.')) return index; return -1; }
function depthAt(tokens, index) { let depth = 0; for (let at = 0; at < index; at++) if (isSign(tokens[at], '(')) depth++; else if (isSign(tokens[at], ')') && depth) depth--; return depth; }
function isClosed(tokens, at, depth = 0) { for (; at < tokens.length; at++) if (isSign(tokens[at], '(')) depth++; else if (isSign(tokens[at], ')') && !--depth) return true; return false; }
/** Whether the reader knows the first word of a statement. */
const FIRST = new Set('SELECT INSERT UPDATE DELETE MERGE REPLACE WITH VALUES CREATE ALTER DROP TRUNCATE SET CALL COPY EXPLAIN DECLARE EXEC EXECUTE BEGIN GRANT REVOKE FUNCTION PROCEDURE'.split(' '));
const isKnown = tokens => FIRST.has(tokens[0].upper);

/**
 * One statement with guesses: { tree, left: the tokens that were left out, rest: those behind it }. What stands between the names of a SELECT or in parentheses can be left out, and what follows it is as it
 * would be without that. Anywhere else nothing is known behind the first wrong word.
 */
function guess(tokens, script, budget) {
  const left = []; let own = tokens, now = attempt(own, script, budget);
  for (let count = 0; count < GUESSES && budget.left > 0; count++) {
    if (now.tree && now.end >= own.length) return { tree: now.tree, left, rest: [] }; const { furthest } = now;
    // Deeper than the reader goes nothing can be found out.
    if (now.isTooDeep) return undefined;
    // The guess that needs the fewest words left out and brings the reader the furthest. What is put in must help at once.
    let best; for (const [made, gone] of choices(own, furthest)) {
      const result = attempt(made, script, budget), isDone = result.tree !== undefined && result.end >= made.length, missing = (isDone ? 0 : made.length - result.furthest) + gone.length; if (!isDone && !gone.length && missing >= own.length - furthest) continue;
      if (!best || missing < best.missing) best = { made, gone, result, missing }; if (!missing) break;
    }
    if (!best) return cut(own, now, left, script, budget); own = best.made; left.push(...best.gone); now = best.result;
  }
  return now.tree && now.end >= own.length ? { tree: now.tree, left, rest: [] } : cut(own, now, left, script, budget);
}
/** The statement up to the first word that nothing can be made of. */
function cut(tokens, { tree, end, furthest }, left, script, budget) {
  const known = tree && end > 0 && end < tokens.length ? { tree, left, rest: tokens.slice(end) } : undefined; if (known && !depthAt(tokens, furthest)) return known;
  for (let at = furthest; at > Math.max(0, furthest - 4); at--) {
    const own = tokens.slice(0, at), tries = [own, ...[...endings(own)].map(([made]) => made)]; for (const made of tries) { if (budget.left < 0) return undefined; const found = attempt(made, script, budget); if (found.tree && found.end >= made.length) return { tree: found.tree, left, rest: tokens.slice(at) }; }
  }
  return known;
}
/** A long routine is read many times over in one attempt, so its steps count, too. */
function attempt(tokens, script, budget) { const result = read(tokens, script); budget.left -= Math.max(tokens.length, result.steps / 4); return result; }
/** Whether a CASE before a place has no END. */
function openCases(tokens, at) { let open = 0; for (let index = 0; index < at; index++) if (tokens[index].kind === 'word') { const { upper } = tokens[index]; if (upper === 'CASE') open++; else if (upper === 'END' && open) open--; } return open > 0; }
/** Whether the name of a table or of a column to be changed must stand here: then any word is one. */
function isNamed(tokens, at) { const { upper: first } = tokens[0], before = tokens[at - 1]; return first === 'DELETE' && before?.upper === 'FROM' && at < 3 || first === 'UPDATE' && (before?.upper === 'SET' || isSign(before, ',') && depthAt(tokens, at) === 0 && tokens.slice(0, at).some(token => token.upper === 'SET')); }
const insert = (tokens, at, items) => [[...tokens.slice(0, at), ...items, ...tokens.slice(at)], []];
/** What may help where the reader came no further: [tokens, those that are left out]. Often it is the word before that place which is wrong. */
function* choices(tokens, at) {
  const before = tokens[at - 1], next = tokens[at]; if (next?.kind === 'word' && (isSign(before, '.') || isNamed(tokens, at))) { yield [[...tokens.slice(0, at), new Token('name', next.start, next.end, next.value, next.upper), ...tokens.slice(at + 1)], []]; return; }
  yield* missing(tokens, at); if (at > 1) yield* missing(tokens, at - 1); if (!next) { yield* endings(tokens); if (at > 1) yield* odd(tokens, at - 1); return; } yield* odd(tokens, at); if (at > 1) yield* odd(tokens, at - 1);
}
/** What may be missing before a token. */
function* missing(tokens, at) {
  const before = tokens[at - 1], next = tokens[at], place = before?.end ?? next?.start ?? 0, name = empty('name', place, ''), put = (...items) => insert(tokens, at, items); if (!next && depthAt(tokens, at) > 0) yield put(empty('symbol', place, ')'));
  if (next?.kind === 'word' && next.upper === 'END' && tokens.some(({ upper }) => upper === 'BEGIN')) yield put(empty('symbol', place, ';'));
  if (before?.kind === 'word') { if (before.upper === 'GROUP' || before.upper === 'ORDER') yield put(empty('word', place, 'BY')); if (JOINS.has(before.upper)) yield put(empty('word', place, 'SELECT'), name); } if (openCases(tokens, at)) yield put(empty('word', place, 'END'));
  if (!(before?.kind === 'word' && CONDITIONS.has(before.upper) && next?.kind === 'word' && (next.upper === 'AND' || next.upper === 'OR'))) yield put(name);
}
/** What may be missing at the end. */
function* endings(tokens) {
  const place = tokens.at(-1)?.end ?? 0, name = empty('name', place, ''), close = depthAt(tokens, tokens.length) ? Array.from({ length: depthAt(tokens, tokens.length) }, () => empty('symbol', place, ')')) : []; if (close.length) yield insert(tokens, tokens.length, close);
  for (const words of ENDS) yield insert(tokens, tokens.length, [...words.split(' ').map(word => word === '_' ? name : empty(/^\w/u.test(word) ? 'word' : 'symbol', place, word)), ...close]);
}
/** Words that may be left out: one of them, or all up to the next part. Neither is a parenthesis without its end, nor a word in one. */
function* odd(tokens, at) {
  if (isSign(tokens[at], '(') ? !isClosed(tokens, at) : depthAt(tokens, at) && !isClosed(tokens, at, 1)) return;
  const depth = depthAt(tokens, at), next = tokens[at]; if (!depth && next.kind === 'word' && next.upper === 'VALUES' || depth && isSign(next, ')') || !depth && !(tokens[0].upper === 'SELECT' && !tokens.slice(0, at).some((token, index) => token.upper === 'FROM' && token.kind === 'word' && depthAt(tokens, index) === 0))) return; yield [[...tokens.slice(0, at), ...tokens.slice(at + 1)], [next]];
  let to = at + 1, open = isSign(next, '(') ? 1 : 0; for (; to < tokens.length; to++) { const token = tokens[to]; if (isSign(token, '(')) open++; else if (isSign(token, ')')) { if (!open) break; open--; } else if (!open && (isSign(token, ',') || !depth && token.kind === 'word' && STOPS.has(token.upper))) break; } if (to > at + 1) yield [[...tokens.slice(0, at), ...tokens.slice(to)], tokens.slice(at, to)];
}

/** The words before a routine in the body of a type. */
const OF_TYPE = new Set(['MEMBER', 'STATIC', 'CONSTRUCTOR', 'MAP', 'ORDER', 'FINAL', 'OVERRIDING']);
/** Whether a token begins a routine: how many tokens stand before FUNCTION or PROCEDURE. */
function beforeRoutine(tokens, at) { let count = 0; while (count < 3 && OF_TYPE.has(tokens[at + count]?.upper)) count++; const { upper } = tokens[at + count] ?? {}; return upper === 'FUNCTION' || upper === 'PROCEDURE' ? count : undefined; }
/**
 * The statements of a script, in which a routine that was taken out of a package of Oracle is one statement: PROCEDURE p IS BEGIN … END; without CREATE. The reader cuts it at its first semicolon. As in the original it must begin its line.
 */
function statementsOf(script, budget) {
  const { statements, tokens } = script; if (script.dialect !== 'oracle') return statements; const found = []; let until = 0;
  for (const statement of statements) {
    if (statement.from < until) continue; const { from, start } = statement, before = tokens[from - 1], isFirst = !before || script.text.slice(before.end, start).includes('\n'), count = statement.tree || !isFirst ? undefined : beforeRoutine(tokens, from); if (count === undefined || budget.left < 0) { found.push(statement); continue; }
    let limit = from; while (limit < tokens.length && tokens[limit].kind !== 'end') limit++; const own = [empty('word', tokens[from + count].start, 'CREATE'), ...tokens.slice(from + count, limit)], { tree, end } = attempt(own, script, budget), to = from + count + end - 1;
    if (!tree || to <= statement.to) { found.push(statement); continue; } walk(tree, node => { for (const child of childrenOf(node)) child.parent = node; }); found.push({ from, to, start, end: tokens[to - 1].end, tree }); until = to;
  }
  return found;
}

/** Whether nothing begins a line behind a statement of this kind. */
const isEnd = (dialect, kind) => kind === 'set' || kind === 'set-option' || kind === 'call-statement' || dialect === 'sqlserver' && !['query', 'select', 'insert', 'update', 'delete', 'merge', 'alter-table', 'grant'].includes(kind);
/** Makes the blocks of such a statement: each of its parts begins a line. */
function broken(at, box, parts) {
  for (const [index, { tree, to, isTail, depth }] of parts.entries()) { const own = at.open(box, index && !isTail ? { gap: GAPS.LINE } : undefined); const { end } = at; at.end = at.indexOf(to); if (tree) { at.node(tree, own); at.rest(own); } else if (isTail && !isEnd(at.dialect, parts[index - 1].tree?.kind)) foreign(at, own, own, Infinity, true, depth); else for (; at.at < at.end; at.at++) own.add(at.leaves[at.at], { isPinned: true, isInset: !isTail, gap: GAPS.ASIS }); at.end = end; }
}

module.exports = { COST, broken, repaired, statementsOf };
