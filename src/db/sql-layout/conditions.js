'use strict';

const { Align, Block, Column, GAPS, gap } = require('./engine');
const { DENSE, choiceOf, clause, commaList, commaPlace, elements, inMode, isBelow, isHung, isUnfolded, lastNote, notes, inClause, wrapOf } = require('./lists');
const { chain, escaped, isBrief, isSpread, isValue, wrapBefore, wrapsOf } = require('./subqueries');
const { isOver } = require('./weight');

// GROUP BY and ORDER BY, and the conditions of a query.

/** Nothing or a blank, as it is written, but never a break. */
const FIRM = gap(0, 1, 0, false);
/** An element of a clause. An operation that does not fit behind the words of the clause goes to a line of its own below them. */
function element(at, node, into, props, indent = 0, column) {
  const box = into.add(new Block(props)); if (column && at.leaves[at.at]?.isLine) notes(at, box, column, box, true); const wrap = wrapBefore(at, node); return at.node(node, box, wrap && { wrap, indent });
}

function sorts(node, box, at) {
  // In a query that the settings allow on one line one without a break stays on its line where the elements belong on a new one.
  const isUnder = isBelow(at, 'ORDER_EL_LINE'), { QUERY_IN_ONE_STRING: choice } = at.style; if (at.mode !== 'glued' && at.style.ORDER_EL_WRAP !== 1 && (isUnder ? (choice === 2 ? at.isEnclosed : choice !== 1) && !at.breaksIn(node.start, node.end) && !isOver(at, node.start, node.end, 120) : isBrief(at, node.start, node.end) && !isSpread(at, node))) { inMode(at, 'glued', at.clauses, () => sorts(node, box, at)); return; }
  const isGrouping = GROUPED.has(at.dialect) ? isGroup : () => false, words = new Align(), own = clause(at, at.open(box, { align: words })), isSiblings = at.next(1, 'SIBLINGS'); if (isSiblings) at.take(own); (isSiblings ? at.until : at.words).call(at, own, node.items[0] ?? node.end, { indent: at.step }); if (!node.items.length) return;
  const isLed = at.leaf?.lines > 0, begin = new Align(), comma = commaPlace(at, choiceOf(at, 'ORDER_EL_COMMA'), node.commas), isSole = node.items.length < 2, isBroken = comma === 'end' && breaksBefore(at, own.kids[0].start, node.end), list = elements(at, own, isGrouping(node.items[0]) ? { gap: GAPS.CLOSE } : undefined, 'ORDER_EL_LINE'), column = new Align(), directions = at.style.ORDER_ALIGN_ASC_DESC ? new Column() : undefined, below = new Align(), first = wrapOf(at, 'needed'), others = wrapOf(at, 'chop'), wraps = wrapsOf(at, 'ORDER_EL_WRAP', own, node.items); let count = 0; wraps.wrap.isHeld = true;
  commaList(at, list, node.items, node.commas, { ...wraps, comma, owner: node, commaProps: comma === 'begin' && isGrouping(node.items[0]) ? { gap: GAPS.TIGHT, align: begin, shift: -2 } : undefined, align: column, ...inClause(at, comma, 'ORDER_EL_LINE'), each: (item, into, index) => { if (!isGrouping(item)) { element(at, item.expression ?? item, into, { isNear: comma === 'begin' ? isSole && at.style.QUERY_ALIGN_ELEMENTS : !index || into.align !== undefined }); return; } if (!index) into.align = begin; grouping(at, item.expression, index ? into.parent : into, { column, begin, indent: isLed || isBelow(at, 'ORDER_EL_LINE') ? 0 : at.step, isNext: index > 0, isBroken }); },
    // Where the commas begin the lines, the direction of one with several lines does so, too.
    tail: (item, into) => { if (at.is('ASC', 'DESC')) { const last = into.kids.at(-1), from = directions && last, isFront = comma === 'begin' && !isSole && !(at.style.SUBQUERY_CONTENT === 2 && item.expression?.kind === 'subquery' && !isValue(at, item.expression)); if (isFront) last.isPrior = true; at.take(count++ ? into : at.open(into, { gap: GAPS.CLOSE, wrap: first, align: words, shift: at.step, isBeyond: !isBelow(at, 'ORDER_EL_LINE') }), { ...(isFront ? { isAlone: true, prior: last } : undefined), align: isFront && !at.style.QUERY_ALIGN_ELEMENTS ? undefined : below, wrap: others, column: at.leaf.lines ? undefined : directions, from, indent: at.step, isFar: true }); } at.until(into, item.end, { indent: at.step }); } }); if (at.is('WITH')) { const last = clause(at, box); last.goesOn = true; at.rest(last); } at.rest(own);
}
/** Whether a line begins between two places with something else than a comma, or a parenthesis before one. */
function breaksBefore(at, from, to) {
  if (!at.breaksIn(from, to)) return false; for (let index = at.indexOf(from) + 1; index < at.leaves.length && at.leaves[index].start < to; index++) { const { lines, text } = at.leaves[index]; if (lines && text !== ',' && !(text === ')' && at.leaves[index + 1]?.text === ',')) return true; }
  return false;
}
/** ROLLUP (a, b), CUBE (a, b), GROUPING SETS ((a, b), a) of a GROUP BY. */
const GROUPED = new Set(['postgresql', 'oracle', 'sqlserver']), isGroup = item => item?.expression?.isGrouping || item?.expression?.kind === 'call' && GROUPINGS.has(item.expression.parts?.[0]?.value.toUpperCase()), GROUPINGS = new Set(['ROLLUP', 'CUBE']);
/** Its words and its parentheses stay where they are, one step to the right, and its commas hang before the column of the whole list. */
function grouping(at, node, box, { column, begin, indent, isNext, isBroken }) {
  const isUnder = isBelow(at, 'ORDER_EL_LINE'), choice = at.style.ORDER_EL_WRAP, isSplit = !isUnder && (choice === 1 || choice === 2 && at.breaksIn(node.start, node.end)), wrap = isSplit ? wrapOf(at, 'always', isNext) : undefined;
  const props = { indent }, { items } = node, isOracle = at.dialect === 'oracle', isFlat = isOracle && node.isGrouping; at.until(box, undefined, props, '('); at.take(box, props);
  items.forEach((item, index) => { if (index) at.until(box, item, { gap: GAPS.SHUT, align: isNext ? column : begin, shift: -2 }); const isTuple = item.kind === 'tuple' || isOracle && item.kind === 'paren', isEmpty = item.items?.length === 0, isFirst = !isNext && !index, own = at.node(item, box, { gap: index || isNext && isBroken && !(isOracle && isTuple) ? GAPS.CLOSE : isNext || isFlat ? GAPS.SHUT : FIRM, ...(isEmpty || isOracle && isTuple ? props : { align: column, wrap, indent: index ? indent : 0 }), ...(isUnder && !index ? { gap: GAPS.LINE } : undefined) });
    // Oracle: the elements of the sets behind the first one are no list for the original, which leaves a blank before them; the first one gives the column.
    if (!isOracle || !isTuple || isEmpty) return; const inner = own.kids.find(kid => !kid.isLeaf); if (isFirst) inner.align = column; else if (isBroken && inner) inner.gap = GAPS.CLOSE; }); at.until(box, node.end, props);
}

/** WHERE, HAVING, START WITH, CONNECT BY: the parts of the outermost AND or OR, each on a line of its own. */
function condition(at, box, written) {
  const node = escaped(written);
  if (at.mode === 'chop' && isBrief(at, at.leaf.start, node.end) && !isSpread(at, node)) { inMode(at, 'glued', at.clauses, () => condition(at, box, node)); return; }
  // NOCYCLE is no part of the words that the operators stand below.
  const own = clause(at, box, { isAnchor: true }); at.words(own, node); let width = 1; for (const leaf of own.kids) width += leaf.isComment || leaf.token.upper === 'NOCYCLE' ? 0 : leaf.size + 1; width--;
  const operator = node.kind === 'binary' && (node.operator === 'AND' || node.operator === 'OR') ? node.operator : undefined;
  // Behind a comment in the line of WHERE the condition stands where it would without the comment.
  const note = at.leaves[at.at], isNoted = Boolean(note?.isComment);
  if (!operator) { const beside = isNoted && at.style.QUERY_ALIGN_ELEMENTS ? new Align() : undefined; if (isNoted) at.comments(own, { indent: at.step, align: beside }); element(at, node, elements(at, own, { isNear: at.style.QUERY_ALIGN_ELEMENTS, align: beside }, 'WHERE_EL_LINE')); return; }
  const { first, links } = chain(node, 'binary', item => item.operator === operator), { wrap, isAlone, isDense } = wrapsOf(at, 'WHERE_EL_WRAP', own, [first, ...links.map(link => link.right)], true), align = new Align(), list = own;
  // On a line of its own the first one stands in the column behind the operators.
  const isUnder = isBelow(at, 'WHERE_EL_LINE'), isFlat = isUnder && !at.style.QUERY_ALIGN_ELEMENTS;
  if (isAtEnd(at, links)) {
    const place = at.style.QUERY_ALIGN_ELEMENTS ? { align } : { indent: at.step }; if (isNoted) at.comments(own, { indent: at.step }); element(at, first, elements(at, own, isNoted ? { gap: GAPS.SPACE } : undefined, 'WHERE_EL_LINE'), { align, isNear: true });
    for (const link of links) { at.comments(list, { indent: at.step }); at.take(list, { gap: GAPS.ONE, indent: at.step * 2 }); notes(at, list); at.comments(list, place); element(at, link.right, list, { wrap, ...place, gap: GAPS.SPACE, isAlone }); }
    return;
  }
  // Where the lines are filled up, the operators stand below the first one of them if this one has no line of its own.
  const operators = isUnder && !isFlat && at.style.WHERE_EL_WRAP % 3 === 0 && !at.breaksIn(first.start, links[0].token.start) && !isOver(at, first.start, links[0].right.end, 116) ? new Align() : undefined;
  if (isUnder) width = operator.length + 3; if (isNoted) at.comments(own, { indent: note.isLine ? Math.max(0, width - operator.length - 1) : at.step }); let prior = element(at, first, elements(at, own, isUnder ? { indent: isFlat || operators ? at.step : width } : undefined, 'WHERE_EL_LINE'), { align });
  const column = at.style.QUERY_ALIGN_LINE_COMMENTS && !isUnder ? new Column({ isTable: true, isPlain: true }) : undefined;
  for (const [index, link] of links.entries()) {
    const isBroad = isUnfolded(at, index ? links[index - 1].right : first, wrap); if (at.leaves[at.at]?.isComment && !at.leaves[at.at].lines) notes(at, list, column, prior, true); const word = link.token, hang = isFlat || isHung(at, 'WHERE_EL_LINE') ? at.step : width - word.value.length - 1; at.comments(list, at.leaves[at.at]?.isLine ? isUnder && !isFlat ? { align } : { indent: hang } : { indent: at.step }); if (isAlone && prior) prior.isPrior = true; at.take(list, { wrap: isBroad ? undefined : wrap, ...(operators ? { align: operators } : { indent: hang }), gap: isDense ? DENSE.SPACE : GAPS.SPACE, isAlone: isAlone && !isBroad, prior }); const remark = at.leaves[at.at], isNext = at.leaf?.start === link.right.start && !remark.isComment; if (remark?.isComment && (remark.lines || isUnder)) { at.comments(list, { indent: remark.isLine ? hang : at.step }); prior = element(at, link.right, list, isUnder && !isFlat && !remark.lines ? { gap: GAPS.SPACE, align } : { gap: GAPS.SPACE, indent: at.step }); continue; } prior = element(at, link.right, list, { ...(isNext ? { gap: GAPS.ONE } : { align, gap: GAPS.SPACE }), isNear: isUnder && !isFlat, ...(isFlat ? { indent: at.step, isCounted: true } : undefined) }, at.step, column);
  }
  lastNote(at, list, column, prior, written);
}

/** Whether the words between the parts of a condition stand at the end of a line, by the setting or, where it leaves that to the text, unless more of them begin a line there than end one. */
function isAtEnd(at, links) {
  const choice = at.style.WHERE_EL_BOUND; if (choice) return choice === 2; let more = 0;
  for (const { token, right } of links) { const isFirst = at.leaves[at.indexOf(token.start)].lines > 0, isLast = at.leaves[at.indexOf(right.start)].lines > 0; if (isFirst !== isLast) more += isFirst ? 1 : -1; } return more <= 0;
}

module.exports = { FIRM, condition, element, sorts };
