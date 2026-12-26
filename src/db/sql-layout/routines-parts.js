'use strict';

const { walk } = require('../syntax');
const { between } = require('./builder');
const { Align, Block, GAPS, Wrap, gap } = require('./engine');
const { inMode, newClauses } = require('./lists');
const { comments, isTail } = require('./routines-comments');
const { AS_WRITTEN, enclosed, hasClauses, inRow, isLongAsItIs, isOuter, isOver, isShort, linedMode } = require('./subqueries');

// What the routines of MySQL, MariaDB and SQL Server share: which statements take several lines, and statements one after the other.

const CHANGES = new Set(['query', 'insert', 'update', 'delete', 'merge']);
/** The width of a line. */
const MARGIN = 120;

/** A part of a statement that goes to the right by one step where it begins a line, and so does every word in it: READS SQL DATA, INTO a, b. */
const part = (at, into, props) => at.open(into, { indent: at.step, goesOn: true, ...props });
/** The words that begin a line of a statement which has several of them. */
const line = (at, into, props) => at.open(into, { gap: at.mode === 'glued' ? GAPS.SPACE : GAPS.LINE, ...props });
/** How a query or a change is laid out that is a statement of a routine. */
const modeIn = (at, node) => node.kind === 'merge' || at.breaksIn(node.start, node.end) || at.style.QUERY_IN_ONE_STRING === 1 || isSpread(at, node) ? 'lines' : isShort(at, node) ? 'glued' : isFull(at, node) ? 'lines' : 'chop';
/** A query in another statement that has no parentheses around it. isOuter: it has a line for each clause like a statement of its own. */
function queryIn(at, node, into, isOuter = false) { const { isApart } = at, mode = at.mode === 'glued' ? 'glued' : isOuter ? linedMode(at, node) : modeIn(at, node); at.isApart = false; inMode(at, mode, undefined, () => { at.clauses = newClauses(at); at.statement = node; at.node(node, into); }); at.isApart = isApart; }

/** Statements that stand in another one. */
const innerOf = node => [node.body, node.otherwise, ...node.branches?.map(branch => branch.body) ?? []].flat().filter(item => item?.kind);
/** The kinds that have several lines in any case. */
const LONG = new Set(['block', 'try', 'create-trigger', 'alter-table']);
/** Whether the settings give it more than one line in any case: beside the parentheses of an INSERT, a query in parentheses below them, or a CASE. */
const isSplit = ({ dialect, style }, { kind, columns, rows, parent }) => kind === 'insert' ? (style.INSERT_OPENING > 2 || style.INSERT_CLOSING > 2) && Boolean(columns?.length || rows?.length) : kind === 'case' ? !style.EXPR_CASE_COLLAPSE : kind === 'query' && style.SUBQUERY_CONTENT > 1 && PARENS.has(parent?.kind) && !(dialect === 'h2' && parent.kind === 'subquery');
const PARENS = new Set(['cte', 'derived', 'exists', 'in', 'quantified', 'subquery']);
/** Whether there is a query with several tables in a statement: then it has a line for each clause. The tables of an UPDATE do not count, and outside of a block, or where no query shares a line, two clauses are enough. */
function isSpread(at, node) {
  let found = false; const { target } = node.kind === 'update' ? node : {}; walk(node, item => { if (isSplit(at, item) || item.kind === 'from' && item !== target && (item.commas?.length || item.items[0]?.kind === 'join') || (isOuter(at) || at.style.QUERY_IN_ONE_STRING === 1) && item.kind === 'query' && hasClauses(item)) found = true; return !found; }); return found;
}
/** What stays behind the THEN or the condition of a branch although it has several lines. */
const DEFINED = new Set(['alter-table', 'create-table', 'create-view']);
/** Whether nothing but white space and semicolons with a break stands between two statements. */
const isBrokenOff = (at, before, node) => /^[\s;]*\n[\s;]*$/u.test(at.text.slice(before.end, node.start));
/** Where the breaks of the text are not kept, a call stays behind the one statement before it, if both are short. */
const isCoupled = (at, first, last) => !at.style.keepsBreaks && (last.kind === 'call-statement' || last.kind === 'execute') && isShortText(at, first.start, last.end, 68.5);
/** Whether a branch of a condition has several lines. BEGIN TRANSACTION of SQL Server counts for one here. */
const isAnyLong = (at, nodes) => { const { isApart } = at; at.isApart = false; const found = !at.style.keepsBreaks && nodes.some((item, index) => index && isBrokenOff(at, nodes[index - 1], item) && !(isCoupled(at, nodes[index - 1], item) && !(index > 1 && isBrokenOff(at, nodes[index - 2], nodes[index - 1])) && !(nodes[index + 1] && isBrokenOff(at, item, nodes[index + 1])))) || nodes.some(item => !(at.dialect === 'sqlserver' && item.kind === 'transaction') && spans(at, item)); at.isApart = isApart; return found; };
/** Whether a comment in a statement ends a line, also where breaks are not kept. */
const isNoted = (at, node) => !at.style.keepsBreaks && (at.lineNotes ??= at.leaves.filter(leaf => leaf.isLine)).some(leaf => leaf.start >= node.start && leaf.start < node.end);
/** Whether the semicolon behind an IF of SQL Server begins a line: it belongs to the last statement in it, which has several lines then. */
const isSignBelow = (at, node) => at.dialect === 'sqlserver' && at.breaksIn(node.end, /^\s*;/u.exec(at.text.slice(node.end, node.end + 200))?.[0].length + node.end);
/** Whether something in a statement gives it more than one line, however short it is. */
function spans(at, node) {
  if (!node?.kind) return false; const known = (at.spans ??= new Map()).get(node); if (known !== undefined) return known; const found = (() => {
    if (LONG.has(node.kind) || at.breaksIn(node.start, node.end) || at.opens(node.start, node.end) || isNoted(at, node)) return true;
    if (node.kind === 'loop') return at.dialect === 'sqlserver' || !at.style.IMP_LOOP_COLLAPSE || isAnyLong(at, innerOf(node));
    if (node.kind === 'transaction') return node.word === (at.dialect === 'sqlserver' ? 'BEGIN' : 'START'); if (node.kind === 'create-routine') return Boolean(node.body);
    if (node.kind === 'create-table') return Boolean(node.query || node.columns?.length); if (node.kind === 'create-view') return true;
    if (node.kind === 'declare') return isSpread(at, node) || node.variables?.some(item => item.table || item.type?.fields?.length); if (node.kind === 'merge') return true;
    if (CHANGES.has(node.kind)) return at.style.QUERY_IN_ONE_STRING === 1 && (node.kind !== 'query' || hasClauses(node)) || isSpread(at, node); if (node.kind === 'if' || node.kind === 'case-statement' || node.kind === 'handler') {
      if (node.kind === 'if' && (isSignBelow(at, node) || !at.style.IMP_IF_THEN_COLLAPSE || at.style.IMP_COMMON_WRAP_EVERY_STATEMENT && [node.otherwise, ...node.branches.map(branch => branch.body)].some(list => list?.length > 1))) return true; const conditions = [node.subject, ...node.branches?.map(branch => branch.condition) ?? []]; return conditions.some(item => item?.kind && isSpread(at, item)) || isAnyLong(at, innerOf(node));
    }
    return isSpread(at, node);
  })(); at.spans.set(node, found); return found;
}
/** The letters of a part of the text on one line, or more than a line has. */
function widthOf(at, from, to) {
  let sum = 0; for (let index = at.indexOf(from), first = index; sum <= MARGIN && index < at.leaves.length && at.leaves[index].start < to; index++) {
    const leaf = at.leaves[index], before = at.leaves[index - 1]; sum += leaf.size; if (index === first) continue; const gap = between(before, leaf, at.leaves[index + 1], at.leaves[index - 2]);
    sum += leaf.text === '(' ? Math.min(1, leaf.blanks + leaf.lines) : gap.min;
  } return sum;
}
/** Whether something is too short to be broken, wherever the line ends: a = 1. */
const isShortText = (at, from, to, most) => { let sum = 0; for (let index = at.indexOf(from); sum <= most && index < at.leaves.length && at.leaves[index].start < to; index++) sum += at.leaves[index].size + 0.5; return sum <= most; };
/** Whether the statements of a transaction that begins with one of a list are so short that the line is not broken between them. */
function isShortWithin(at, nodes, index) { let last = index + 1; while (last < nodes.length && !isEnding(nodes[last])) last++; return last > index + 1 && isShortText(at, nodes[index + 1].start, nodes[last - 1].end, 68.5); }
/** Whether a statement does not fit on the line where it stands, with its semicolon. */
const isWide = (at, node) => widthOf(at, node.start, node.end) + (at.leaves[at.indexOf(node.end)]?.text === ';' ? 1 : 0) > MARGIN - (at.column ?? 0);
/** Whether a statement has so many letters that it is laid out in several lines, wherever it stands. */
const isFull = (at, node) => CHANGES.has(node.kind) && (node.kind !== 'query' && isOver(at, node.start, node.end, 120.5) || (node.kind === 'query' || !isOver(at, node.start, node.end, 120)) && isLongAsItIs(at, node));
/** Whether a statement has more than one line where it stands. */
const isLong = (at, node) => spans(at, node) || isWide(at, node) || isFull(at, node) || node.kind === 'if' && isWideWithNotes(at, node);
/** Whether several comments go to the statement behind them, and do not stand at the end of a branch. */
function areOfNext(at, index) { if (!at.leaves[index]?.isComment) return false; while (at.leaves[index]?.isComment) index++; const [word, next] = [at.leaves[index], at.leaves[index + 1]].map(leaf => leaf?.token?.upper); return !(word === 'ELSE' || word === 'ELSEIF' || word === 'WHEN' || word === 'END' && (next === 'IF' || next === 'CASE')); }
/** Whether an IF that is not short fits on its line, but not together with the comments behind it. */
function isWideWithNotes(at, node) { const from = at.indexOf(node.end) + (at.leaves[at.indexOf(node.end)]?.text === ';' ? 1 : 0); let to = from; while (at.leaves[to]?.isComment && !at.leaves[to].lines) to++; return to > from && !areOfNext(at, to) && widthOf(at, node.start, at.leaves[to - 1].end) > MARGIN - (at.column ?? 0) && isOver(at, node.start, node.end, 71.5); }

/** The kinds of which all lines are to the right of the word before them, when they are the first of several statements behind WHEN. Of the others only the parts of the statement itself are. */
const STANDING = new Set([...CHANGES, 'block', 'loop', 'case-statement', 'create-table', 'create-view', 'create-table-as']);
/** What shares its line with no statement behind it when a branch of an IF in MySQL begins with it. */
const isEdged = (at, { kind, word }) => at.dialect !== 'sqlserver' && (kind === 'call-statement' || kind === 'create-index' || word === 'PREPARE' || word === 'SAVEPOINT');
/** Whether a statement is one word: COMMIT, THROW. Such a one has a blank behind a semicolon that begins the line. */
const isOneWord = (at, node) => at.leaves[at.indexOf(node.start)]?.end === node.end;
/** The gap before a statement, with as many blank lines as the setting lets stay. blanks: where it may stay on the line of the one before it, how many of them there are. */
function linesOf(at, blanks) { const { IMP_COMMON_KEEP_BLANK_LINES_IN_CODE: count } = at.style; return blanks === undefined ? count === 2 ? GAPS.LINE : gap(0, 0, 1, true, count) : gap(blanks, blanks, 0, true, count); }
/** Whether a statement begins a transaction. */
const isBegun = ({ kind, word }) => kind === 'transaction' && (word === 'BEGIN' || word === 'START');
/** Whether a statement behind the first one is outside of a transaction that began in the same list. */
function isAnyBeside(nodes) { let isOpen = false; for (const node of nodes.slice(1)) if (isOpen) isOpen = !isEnding(node); else if (isBegun(node)) isOpen = true; else return true; return false; }
/** Whether a statement ends a transaction. The original takes ROLLBACK TO x for one, too. */
const isEnding = ({ kind, word }) => kind === 'transaction' && (word === 'COMMIT' || word === 'ROLLBACK');
/** The next word stands below the one that its block begins with, also where a comment before it has ended the line. */
const level = at => { if (at.leaf) at.leaf.isLevel = true; };
/** The last word of a block begins a line, also where a comment touches it. */
function closing(at, box, props) { if (at.leaf) at.leaf.isApart = true; return line(at, box, props); }
/** How far a value stands to the right of what it is assigned to: less behind a comment. */
const insetOfValue = at => at.leaves[at.at]?.isComment ? at.step : at.step * 2;
/** One blank, or the break of the text also where breaks are not kept. */
const KEPT = { ...GAPS.SPACE, isKept: true };
/** The semicolon behind a statement, and those that follow it on its line. isFree: a blank before it stays, which is so where all statements of a list share one line. */
function ending(at, into, isFree) {
  for (let isFirst = true; at.sign(';') && (isFirst || !at.leaf.lines); isFirst = false) { at.comments(into); level(at); const leaf = at.leaves[at.at++]; into.add(leaf, { gap: leaf.lines || isFirst && !isFree ? GAPS.NONE : GAPS.SAME }); }
}
/**
 * Statements one after the other with their semicolons. Those that share a line in the text share it here, too, as long as they fit, but one of several lines shares none. first: the gap before the first
 * of them; indent: of each; isLined: a comment before the first one begins a line; isBranch: of a condition, where a comment in the first column
 * stays there; isLevel: of IF in SQL Server, where CREATE and ALTER on a new line stand below it and not to the right; isEach: none shares a line. isPart: several comments behind the last statement belong to the whole of which this list is a part, if the first one is beside that statement. behind: how far to the right the others stand. under: see comments. notes: the place of these comments where it does not count from that word. isFlat: they stand at the place of their line also behind a comment. low: with align, the place of the line, where the statements of a transaction stand. BEGIN TRANSACTION without a semicolon moves the statements up to the next COMMIT or ROLLBACK to the right.
 */
function statements(at, box, nodes, { first = GAPS.LINE, indent = at.step, align, isLined = false, isBranch = false, isLevel = false, isEach = false, isPart = isBranch, under = isBranch ? 0 : indent, notes, behind = indent, isFlat = false, low } = {}) {
  const isLevelled = isFlat || Boolean(align);
  const isGlued = at.mode === 'glued', next = new Wrap(isGlued ? 'none' : 'needed', { first: true }), { column = 0, isApart: isOuter } = at; at.column = column + indent; at.isApart = false; let before, nested = 0, isEdge = false, isOpen = false, wasOpen = false, isTight = false, isAfter = false, outer = false; const LINE = linesOf(at), from = at.at; if (!isGlued && !isBranch && at.leaves[at.at]?.lines) at.leaves[at.at].isFirst = false;
  // Nothing goes to a new line for a transaction that begins at the end of a block, unless a semicolon ends it.
  const isLoose = (node, index) => index === nodes.length - 1 && node.kind === 'transaction' && at.leaves[at.indexOf(node.end)]?.text !== ';', longs = nodes.map((node, index) => !isGlued && !isLoose(node, index) && isLong(at, node)), isFree = !nodes.some((node, index) => longs[index] || index && at.breaksIn(nodes[index - 1].end, node.start));
  const isPair = nodes.length === 2 && isCoupled(at, ...nodes) && !longs.includes(true);
  for (const [index, node] of nodes.entries()) {
    if (at.leaf && at.leaf.start >= node.end) continue; const long = longs[index]; if (at.sign(';') && !at.has(node.start)) { const isOfIf = before && at.dialect === 'sqlserver' && nodes[index - 1]?.kind === 'if', sign = at.open(box, { gap: before === undefined ? first : GAPS.CLOSE, indent: indent + nested + (isOfIf ? at.step : 0) }); at.take(sign); if (!before && !long) { before = false; const own = at.open(sign, { gap: isFree && isOneWord(at, node) ? GAPS.SPACE : AS_WRITTEN }); if (CHANGES.has(node.kind)) queryIn(at, node, own); else at.node(node, own); ending(at, sign, isFree); continue; } before = true; }
    // What ends a transaction, and what stands behind a comment, stays on the line of a long statement.
    const isLast = isOpen && isEnding(node), isApart = before !== undefined && !isGlued && ((before || long) && !isLast && !(at.leaves[at.at].isComment && !at.leaves[at.indexOf(node.start) - 1].isLine) || !at.style.keepsBreaks && at.leaf?.lines > 0 && !isPair && (isOpen ? !isLast && at.leaves[at.at - 1].text === ';' && !(isTight && !wasOpen && nodes[index + 1] && isEnding(nodes[index + 1])) : node.kind !== 'transaction' || at.leaf.lines > 1) || (isEach || at.style.IMP_COMMON_WRAP_EVERY_STATEMENT && !isLoose(node, index)) && !isOpen);
    // No blank line stays before what ends the transaction that a statement of the same block has begun.
    if (isLast && node.end === at.leaves[at.at].end) isEdge = true;
    if (nested && node.kind === 'transaction' && node.word !== 'BEGIN' && node.word !== 'SAVE') { nested = 0; isEdge = true; } const inset = indent + nested; at.column = column + inset; if (nested && isEdge && at.leaves[at.at]?.lines) at.leaves[at.at].isFirst = false;
    if (isBranch && index === 1 && isEdged(at, nodes[0])) at.comments(box, { indent: inset }); else comments(at, box, { indent: inset }, before === undefined && isLined, before === undefined ? under : undefined, longs[index - 1], notes); const isNoted = before === undefined && (isLined || at.leaves[from]?.lines > 0) && at.at > from && !at.leaves[at.at - 1].isLine && !at.leaves[at.at]?.lines, isBeside = isBranch && before === undefined && (isLevel ? at.is('CREATE', 'ALTER') : DEFINED.has(node.kind)), isStart = isBegun(node); if (before === undefined && isStart) align = low; const own = box.add(new Block({ isListed: true, gap: isBeside || isNoted ? isLevel && !isNoted ? GAPS.CLOSE : GAPS.SPACE : before === undefined ? first : isApart ? isEdge ? GAPS.NEXT : LINE : isEdge ? GAPS.CLOSE : linesOf(at, isFree || at.leaves[at.at].blanks || at.leaves[at.at - 1].text !== ';' ? 1 : 0), indent: isBeside && isLevel && at.leaf.lines ? inset - at.step : inset, align: isOpen || isStart ? low : align, isCounted: !isBeside && at.at > 0 && at.leaves[at.at - 1].isComment, isAnchor: Boolean(align) && align !== low && isAnyBeside(nodes) || isBeside && node.kind === 'create-table', wrap: before === undefined || isLast || isOpen && isTight || nodes[index - 1]?.kind === 'transaction' && (isOpen || wasOpen) ? undefined : next })); wasOpen = isOpen;
    // START TRANSACTION and BEGIN TRANSACTION begin a line and do not end one. For what stands behind a transaction the statement before it counts, too.
    if (isStart && !isOpen) outer = isAfter; isAfter = long && node.kind !== 'transaction' || isOpen && isEnding(node) && outer; before = isAfter || isBranch && index === 0 && isEdged(at, node); if (isLevelled) level(at); at.until(own, node.start); if (CHANGES.has(node.kind)) queryIn(at, node, own); else { if (own.isAnchor && index === 0) { if (node.kind === 'if' || node.kind === 'loop' && node.condition && node.type !== 'REPEAT' && (at.style.IMP_LOOP_LOOP_WRAP || spans(at, node.condition))) { own.isAnchor = false; at.joint = new Align(); } else if (!STANDING.has(node.kind)) { own.isAnchor = false; own.isNear = true; } } at.node(node, own); } isEdge = node.kind === 'transaction' && node.word === 'BEGIN' && !at.sign(';'); if (isEdge) nested += at.step; if (node.kind === 'transaction') isOpen = isOpen ? !isEnding(node) : node.word === 'BEGIN' || node.word === 'START'; if (isOpen && !wasOpen) isTight = isShortWithin(at, nodes, index); ending(at, own, isFree);
  }
  if (!(isPart && nodes.length && isTail(at))) comments(at, box, { indent: behind }, isLined && !nodes.length && !at.leaves[at.at]?.lines, undefined, longs.at(-1)); while (at.sign(';')) at.take(at.open(box, { indent })); at.column = column; at.isApart = isOuter;
}


/** A value behind its sign. The parenthesis of a query stands where any other value does. An operation is no longer kept on one line where the whole assignment is not. */
function valueOf(at, into, node, props) {
  if (node.kind === 'subquery') { enclosed(node.query, at.open(into, { indent: at.step, ...props }), at, true); return; }
  const own = { indent: at.step, goesOn: node.kind === 'binary' || undefined, ...props }; if (own.wrap) inRow(at, node, into, own); else at.node(node, into, own);
}
/** Outside of a block a query in a statement has a line for each clause as soon as it has a table. */
const outermost = at => { if (at.isInBlock === undefined) at.isApart ??= true; };

module.exports = { CHANGES, KEPT, closing, ending, insetOfValue, isAnyBeside, isLong, isOneWord, isOver, level, line, outermost, part, queryIn, spans, statements, valueOf, widthOf };
