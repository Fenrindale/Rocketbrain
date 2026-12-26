'use strict';

const { walk } = require('../syntax');
const { Align, GAPS, Wrap, gap } = require('./engine');
const { inMode, isBeforeBreak, isBelow, newClauses, parens, wrapBy, wrapOf } = require('./lists');
const { isOver } = require('./weight');

// Queries as a part of something: how many lines they have, and the parentheses around them.

/** A blank before a parenthesis that stays or not, as it is written. */
const AS_WRITTEN = gap(0, 1);
/** The branches of a chain such as a UNION b UNION c, which the reader nests to the left: [left, { node, right }, …]. */
function chain(node, kind, goesOn = () => true) { const links = []; let now = node; while (now.kind === kind && (links.length === 0 || goesOn(now))) { links.push(now); now = now.left; } return { first: now, links: links.reverse() }; }

const isCondition = ({ kind, operator }) => kind === 'binary' && (operator === 'AND' || operator === 'OR');
/** What stands behind the character of an ESCAPE belongs to that in the original: a like 'b' escape 'c' and d is one part, whose rest has no line of its own. */
function escaped(node) {
  const links = []; let now = node; while (isCondition(now)) { links.push(now); now = now.left; }
  for (let index = links.length - 1; index >= 0; now = links[index--]) {
    const outer = []; let last = now; while (isCondition(last)) { outer.push(last); last = last.right; } if (last.kind !== 'like' || !last.escape) continue;
    let rest = last.escape; for (; index >= 0; index--) rest = { ...links[index], left: rest, start: last.escape.start }; let own = { ...last, escape: rest, end: node.end }; while (outer.length) own = { ...outer.pop(), right: own, end: node.end }; return own;
  } return node;
}

/** How a query that is a part of something is laid out: on one line if it is on one in the text and not too long. open: only its parentheses have a break beside them; then every clause has a line, and its parts stay on it. */
function modeOf(at, node, from = node.start, to = node.end) { const { QUERY_IN_ONE_STRING: choice } = at.style, isOpen = node === at.unfolded || at.breaksIn(from, to) || isNoted(at, from, node.start) || isNoted(at, node.end, to); return choice === 1 || at.isMerging || node === at.spread || node === at.unfolded && isSpread(at, node) || at.breaksIn(node.start, node.end) || isOuter(at) || hasTables(node, false, at.style) || isLongAsItIs(at, node) ? 'lines' : !isShort(at, node, isOpen ? BRIEF : undefined) ? 'chop' : isOpen ? 'open' : 'glued'; }
/** The next leaf in a direction that is no comment. */
const beside = (at, index, step) => { while (at.leaves[index]?.isComment) index += step; return at.leaves[index]; };
/** Whether a comment between two places goes up to the end of its line. */
function isNoted(at, from, to) { for (let index = at.indexOf(from); index < at.leaves.length && at.leaves[index].start < to; index++) if (at.leaves[index].isLine) return true; return false; }
/** A query that is laid out as if it had line breaks: a very long one, and one with a long list of many columns. */
const isLongAsItIs = (at, node) => isOver(at, node.start, node.end, 120) || walkSelects(node, item => item.items.length > at.style.SELECT_KEEP_N_ITEMS_IN_LINE && isOver(at, item.start, item.items.at(-1).end, 71));
function walkSelects(node, is) { let found = false; walk(node, item => { if (item.kind === 'select' && item.items?.length && is(item)) found = true; return !found; }); return found; }
/** In H2 the parentheses of a query are those of any value, but not behind EXISTS and ANY. */
const isValue = (at, { kind, parent }) => at.dialect === 'h2' && kind === 'subquery' && parent?.kind !== 'exists' && parent?.kind !== 'quantified';
/** How a query is laid out that has a line for each clause because of its place, not because it is long. */
const linedMode = (at, node) => mayShare(at) ? outerMode(at, node) : 'lines';
/** Whether a query in a part has several lines whatever its length. */
function isSpread(at, node) { let found = false; walk(node, item => { if (item.kind === 'case' && !at.style.EXPR_CASE_COLLAPSE || item.kind === 'query' && item !== node && (at.isMerging || at.style.QUERY_IN_ONE_STRING === 1 || at.style.SUBQUERY_CONTENT > 1 && !isValue(at, item.parent) && item.parent.kind !== 'array' && item.parent.kind !== 'insert' || hasTables(item, isOuter(at), at.style) || isLongAsItIs(at, item))) found = true; return !found; }); return found; }
const isLines = mode => mode === 'lines' || mode === 'open';
/** Whether the settings let every statement stand on one line, and not only the queries in one: Collapse short statement: Do not change, Always. */
const mayShare = at => at.style.QUERY_IN_ONE_STRING % 3 === 0;
/** Whether a query with a table has a line for each clause, because it stands outside of a block. */
const isOuter = at => at.isApart && !mayShare(at);
/** Whether a query that begins a line goes one step further to the right: a short one that stays on that line. */
const isInset = (at, node, from, to) => at.style.SUBQUERY_CONTENT < 2 && modeOf(at, node, from, to) === 'glued';
/** The same for a statement and for the query of a view: these have a line for every clause, unless the setting asks for something else. In a block of PostgreSQL the query of a view or of a new table is a part like others. */
const outerMode = (at, node) => at.isInBlock && at.dialect === 'postgresql' ? modeOf(at, node) : mayShare(at) && node.kind !== 'merge' && !(node.with?.items?.length > 1) && !at.breaksIn(node.start, node.end) && !hasTables(node, false, at.style) && !isLongAsItIs(at, node) && !isSpread(at, node) ? 'chop' : 'lines';
/** A query with the parentheses around it, which stand where the settings say. isFar: what is not aligned with something counts from the line and not from the element of the clause. */
function enclosed(node, into, at, isFar = false, shared) {
  const { mode: outer, style } = at, isBelow = style.SUBQUERY_CONTENT > 1 && outer !== 'glued'; if (isBelow) at.unfolded = node; const to = beside(at, at.indexOf(node.end), 1)?.end, isLong = isBelow || outer !== 'glued' && (at.breaksIn(at.leaf.start, to) || isOver(at, at.leaf.start, to, 120) || isLines(modeOf(at, node, at.leaf.start, to)));
  const { open, inner, close } = parens(at, 'SUBQUERY', { isBroken: isLong, isPlaced: true }), under = new Align(), oneLine = style.SUBQUERY_PAR_SPACE_INSIDE ? GAPS.ONE : GAPS.NONE; at.take(into, open); const isNoted = at.leaves[at.at]?.isLine || at.leaves[at.at]?.isComment && at.leaves[at.at].lines > 0 || isBeforeBreak(at); if (isNoted) at.comments(into, { indent: at.step });
  const own = at.open(into, isBelow ? { ...inner, wrap: undefined, isFar } : isNoted ? { indent: at.step, isFar } : { gap: oneLine, align: under }), first = isBelow ? at.open(own, { align: under }) : own; subquery(node, isBelow && shared ? at.open(first, { align: shared.content }) : first, at);
  // Of a query that needs no lines of its own the closing one begins a line only where it does not fit.
  const { SUBQUERY_CLOSING: closing } = style, last = closing < 2 || outer === 'glued' ? { gap: oneLine, indent: 0, isFar } : { ...(closing === 3 ? { align: open.align } : closing === 6 && shared?.hasMore && style.SUBQUERY_CONTENT < 3 && (style.QUERY_ALIGN_ELEMENTS || style.SUBQUERY_CONTENT === 2) ? { indent: at.step, isFar } : { ...close(under), isFar }), ...(isLong ? { gap: GAPS.LINE } : { gap: oneLine, wrap: wrapOf(at, 'needed', true) }) };
  // Those of a WITH stand below the first of them, wherever that is.
  if (closing > 1 && shared) at.take(at.open(into, last), { gap: last.gap, align: shared.closing }); else { at.comments(into, { indent: at.step }); at.take(into, last); }
}
/** A query in the parentheses that stand around it. isValue: a break beside these does not count. */
function subquery(node, into, at, isValue = false) {
  const before = beside(at, at.indexOf(node.start) - 1, -1), after = beside(at, at.indexOf(node.end), 1), isIn = !isValue && before?.text === '(' && after?.text === ')', mode = modeOf(at, node, isIn ? before.start : undefined, isIn ? after.end : undefined), { isInline, isApart, isMerging, isEnclosed } = at; at.isInline = at.isMerging = false; at.isEnclosed = true; if (isApart && node.body?.kind !== 'group') at.isApart = false; try { return inMode(at, at.mode === 'glued' || mode === 'open' ? 'glued' : mode, undefined, () => { const isOpen = mode === 'open' && !at.isTight; at.clauses = isOpen ? { ...newClauses(at), wrap: new Wrap('always') } : newClauses(at); return at.node(node, into, { gap: GAPS.NONE }); }); } finally { at.isInline = isInline; at.isApart = isApart; at.isMerging = isMerging; at.isEnclosed = isEnclosed; }
}
/** Whether a query or one in it has several tables, or a CASE that the settings never put on one line. Then it is never on one line itself. */
function hasTables(node, isAny = false, style = undefined) { let found = false; walk(node, item => { if (style && !style.EXPR_CASE_COLLAPSE && item.kind === 'case' || item.kind === 'from' && !isOfChange(item) && (isAny || item.commas?.length && (!style || style.FROM_EL_WRAP === 1) || item.items.some(part => part.kind === 'join' && isWrapped(part, style)))) found = true; return !found; }); return found; }
/** The tables that an UPDATE changes and those behind USING of a DELETE do not count. */
const isOfChange = ({ parent, start }) => parent?.kind === 'update' && parent.target?.start === start || parent?.kind === 'delete' && parent.using?.start === start;
/** Whether one of the joins begins a line by the settings. */
const isWrapped = (join, style) => !style || style.FROM_WRAP_JOIN_1 || style.FROM_WRAP_JOIN_2 && chain(join, 'join').links.length > 1;
/** Whether a query has more than one clause: then it has several lines where nothing holds it on one. */
function hasClauses({ body, with: first, order, limits }) { return Boolean(first || order || limits?.length || body && (body.kind === 'group' ? hasClauses(body.query) : body.kind !== 'select' ? body.kind === 'union' : body.from || body.where || body.group || body.having)); }
/** Whether a query is so short that it never gets a line break. With its parentheses it may weigh as much as any part, and alone where there is a break beside them. */
const isShort = (at, node, most = 69) => !isOver(at, node.start, node.end, most);

/** Whether a part that has no line break in the text is so short that it gets none of ours, wherever it stands. */
const BRIEF = 72, isBrief = (at, from, to, most = BRIEF) => !at.breaksIn(from, to) && !isOver(at, from, to, most);
/** The rules for the kinds of expressions that stay on their line when they are short. whole: the rule without that. */
function briefly(rules, kinds) {
  for (const kind of kinds) { const rule = rules[kind], isWhole = OPERATIONS.has(kind); rules[kind] = (node, box, at) => at.mode === 'glued' || !isBrief(at, node.start, node.end) || isSpread(at, node) ? rule(node, box, at) : inMode(at, 'glued', at.clauses, () => rule(node, box, at)); if (isWhole) rules[kind].whole = rule; } return rules;
}

/** A part of an operation or an argument. An operation there belongs to the same row of parts, so its own length says nothing. */
const inRow = (at, node, into, props) => at.node(node, into, props, at.rules[node.kind]?.whole);

/** An operation that does not fit behind a word or a parenthesis begins a line below it, unless a call with OVER stands in front. */
const OPERATIONS = new Set(['binary', 'in', 'like']);
function wrapBefore(at, node) { if (at.mode === 'glued' || !OPERATIONS.has(node.kind) || isBrief(at, node.start, node.end)) return undefined; let first = node; while (OPERATIONS.has(first.kind)) first = first.left; return first.over ? undefined : wrapOf(at, 'needed', true); }

/** Whether a clause has several lines of itself: by a break of the text, a join, a query with lines in it, or more than 120 letters. start: where its first word begins, from: where its elements may begin. */
const isDivided = (at, start, from, nodes) => at.breaksIn(from, nodes.at(-1).end) || nodes.some(node => node.kind === 'join' || isSpread(at, node)) || isOver(at, start, nodes.at(-1).end, 120);
/** The settings while a SELECT or a FROM is laid out: below its word the elements stand, unless each of them has a line anyhow, only if the clause has several lines. */
const styleOf = (at, name, start, from, nodes) => nodes.length && at.style[`${name}_EL_WRAP`] !== 1 && isBelow(at, `${name}_EL_LINE`) && !isDivided(at, start, from, nodes) ? { ...at.style, [`${name}_EL_LINE`]: 1 } : at.style;

/**
 * What one of the settings "Wrap elements" gives commaList. Unless each element has a line of its own, one with several lines begins one; where the elements have a line each as soon as they do not fit on
 * one, a break of the text or a clause of more than 120 letters is enough for that, too. own: the block of the clause. isDense: no blank line stays between them.
 */
function wrapsOf(at, field, own, nodes, first) {
  const choice = at.style[field], isChop = choice === 2, from = at.leaves[at.at - 1]?.end ?? nodes[0].start; if (choice === 1 || at.mode === 'glued') return { wrap: wrapBy(at, field, first) };
  return { wrap: wrapOf(at, !isChop ? 'needed' : isBelow(at, field.replace('WRAP', 'LINE')) || isDivided(at, (own.kids[0] ?? own.parent.kids[0]).start, from, nodes) ? 'always' : 'chop', first), isAlone: true, isDense: !isChop };
}

module.exports = { AS_WRITTEN, briefly, chain, enclosed, escaped, hasClauses, hasTables, inRow, isBrief, isInset, isLines, isLongAsItIs, isOuter, isOver, isShort, isSpread, isValue, linedMode, mayShare, modeOf, outerMode, styleOf, subquery, wrapBefore, wrapsOf };
