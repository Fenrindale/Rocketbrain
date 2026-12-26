'use strict';

const { plainly } = require('./builder');
const { Align, GAPS, gap } = require('./engine');
const { inMode, newClauses } = require('./lists');
const { modeOf } = require('./queries');
const { isSpread, linedMode } = require('./subqueries');

// The lines of routines: the words that begin one, the comments between two statements, the semicolon behind one.

const CHANGES = new Set(['query', 'insert', 'update', 'delete', 'merge']);
/** The dialects whose blocks have a layout of their own. */
const PROCEDURAL = new Set(['postgresql', 'oracle']);
const SAME = gap(0, 1, 0, false), FREE = gap(0, 1);
/** In code as many blank lines stay as the setting says, and not up to two of them as elsewhere. */
function coded(at) { const { IMP_COMMON_KEEP_BLANK_LINES_IN_CODE: count } = at.style; if (count !== 2) for (let index = at.at; index < at.end; index++) at.leaves[index].maxLines = count; }

/** What follows does not go to the right behind a comment (see isLevel of a leaf). */
const level = at => { if (at.leaf) at.leaf.isLevel = true; };
/** The words that begin the next part of a statement of several lines. */
const line = (at, box, props) => level(at) ?? at.open(box, { gap: at.mode === 'glued' ? GAPS.SPACE : GAPS.LINE, ...props });
/** END, END IF, END LOOP l. The name behind it may begin a line, and so may IF. indent: of the name. */
const last = (at, box, props, indent = 0) => { if (!at.leaf) return; const own = line(at, box, props); at.take(own); if (at.is('LOOP', 'CASE', 'REPEAT', 'WHILE', 'FOR')) at.take(own, { gap: GAPS.ONE }); else if (at.is('IF')) at.take(own, { gap: GAPS.CLOSE, indent: at.step }); while (at.leaf) { if (!indent) level(at); at.take(own, { gap: GAPS.CLOSE, indent }); } };
/** The ; behind a statement: a blank before it stays, a break does not. isFree: that stays, too. */
const semicolon = (at, into, { isFree = false, ...props } = {}) => { if (!at.sign(';')) return; at.comments(into, { indent: 0, ...props, gap: undefined }, {}); level(at); const leaf = at.leaves[at.at++]; into.add(leaf, { gap: isFree ? FREE : leaf.lines ? GAPS.NONE : SAME, ...props }); };
/** A node whose parts belong to the block it stands in: they count their indents from that. */
function onto(at, node, into, rule = at.rules[node.kind]) { const { end } = at; at.end = at.indexOf(node.end); (rule ?? plainly)(node, into, at); at.rest(into); at.end = end; }
/** Whether the settings ask for a line break in an INSERT in any case: beside its parentheses, or between two columns or values. */
const isSplit = ({ style }, { kind, columns, rows = [] }) => kind === 'insert' && ((style.INSERT_OPENING > 2 || style.INSERT_CLOSING > 2) && Boolean(columns?.length || rows.length) || style.INSERT_EL_WRAP === 1 && (columns?.length > 1 || rows.some(row => row.items?.length > 1)));
/** How a statement in a block is laid out: with a line for each clause also where something in it has several lines by the settings. */
const modeIn = (at, node) => node.kind === 'merge' || isSplit(at, node) || isSpread(at, node.source ?? node.query ?? node) ? 'lines' : modeOf(at, node);
/** A query in another statement that has no parentheses around it. isOuter: it has a line for each clause like a statement of its own. */
const queryIn = (at, node, into, isOuter = false) => inMode(at, at.mode === 'glued' ? at.mayChop ? 'chop' : 'glued' : isOuter ? linedMode(at, node) : modeIn(at, node), undefined, () => { at.clauses = newClauses(at); at.node(node, into); });
/** A cursor with arguments in FOR … IN and OPEN. The arguments stand below its name in Oracle, else one step to the right of the line. In PostgreSQL a blank beside the parentheses stays. */
function cursor(at, box, items, end) {
  const isBelow = at.dialect === 'oracle', align = isBelow ? new Align() : undefined, paren = isBelow ? new Align() : undefined, indent = at.step, place = isBelow ? { align } : { indent }, inner = isBelow ? GAPS.TIGHT : gap(0, 1);
  at.take(box, isBelow ? { align, indent } : { indent }); at.until(box, items[0] ?? end, { indent }, '('); at.take(box, { gap: inner, align: paren, indent });
  items.forEach((item, index) => { at.until(box, item, { indent }); at.node(item, box, { ...place, gap: index ? undefined : inner }); }); at.until(box, end - 1, { indent }); if (at.leaf) at.take(box, { gap: inner, ...isBelow ? { align: paren } : place });
}
/** Whether several comments stand here and not on one line: these have a place among the statements. */
const areLines = at => { let { at: to } = at, isBroken = false; for (; to < at.end && at.leaves[to].isComment; to++) if (to > at.at && at.leaves[to].lines) isBroken = true; return isBroken; };
/** The comments between two statements and behind the last one. */
function between(at, box, prior, { indent, isFlat }) {
  const isBroken = at.mode !== 'glued' && areLines(at); if (isFlat || !isBroken) { at.comments(box, { indent }, isFlat ? undefined : {}); return false; } prior.isPrior = true; at.comments(box, { indent }, { gap: GAPS.LINE }); return true;
}
/**
 * The comments behind BEGIN, THEN or LOOP, and the gap of the statement behind them. beside (BEGIN): they stay there; below (LOOP, AS of a package): a single one begins a line, but several of them
 * belong to the words before; apart (BEGIN of a block with EXCEPTION): they begin a line. Everywhere else they stay beside the words in any case.
 */
function leading(at, box, lead, indent) {
  const from = at.at, own = at.leaves[from]; if (!(from < at.end && own.isComment)) return undefined; const isOne = from + 1 >= at.end || !at.leaves[from + 1].isComment;
  if (lead === 'apart') { at.comments(box, isOne ? { indent, gap: GAPS.LINE } : { indent }, { gap: GAPS.LINE }); own.isLoose = true; return GAPS.SPACE; } if (lead === 'beside' && !(isOne && own.isOpen)) { at.comments(box, { indent }); own.isLoose = true; } else if (lead && isOne) { at.comments(box, { indent, gap: GAPS.LINE }); own.isLoose = true; return GAPS.SPACE; } else { at.comments(box, { indent: at.step }, { gap: GAPS.CLOSE }); return undefined; }
  return at.leaves[at.at - 1].lines || !isOne && own.lines ? GAPS.SPACE : undefined;
}

module.exports = { CHANGES, PROCEDURAL, between, coded, cursor, last, leading, level, line, modeIn, onto, queryIn, semicolon };
