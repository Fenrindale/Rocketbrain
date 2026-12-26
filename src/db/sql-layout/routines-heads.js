'use strict';

const { plainly } = require('./builder');
const { Align, Column, GAPS, Wrap, gap } = require('./engine');
const { areShort, commaGaps, commaList, inMode, openingOf, parens, wrapBy } = require('./lists');
const { body, columnsOf } = require('./definitions');
const { isLong, labelled, statements } = require('./routines-blocks');
const { declarations, typed } = require('./routines-declarations');
const { loosely } = require('./routines-comments');
const { CHANGES, last, level, line, queryIn } = require('./routines-lines');

// CREATE PROCEDURE, FUNCTION, TRIGGER and TYPE up to their bodies.

/** The words that begin the options of a routine, which stand below its name. LANGUAGE has a line of its own among them. */
const OPTIONS = new Set(['LANGUAGE', 'DETERMINISTIC', 'COMMENT', 'NOT', 'NO', 'CONTAINS', 'READS', 'MODIFIES', 'IMMUTABLE', 'STABLE', 'VOLATILE', 'STRICT', 'SECURITY', 'COST', 'ROWS', 'PARALLEL', 'SET']);
const isOption = at => at.leaf?.token.kind === 'word' && OPTIONS.has(at.leaf.token.upper);
/** The statements that begin the body of a routine on a new line, but to the right of its name. */
const isInset = (at, node) => node.kind === 'set' || node.kind === 'set-option' || node.kind === 'return' && at.dialect !== 'postgresql' || node.kind === 'transaction';

const rules = {
  'create-routine'(node, box, at) {
    const { declared } = at; at.declared = undefined; routine(node, box, at); at.declared = declared;
  },
  'parameter-definition'(node, box, at) { if (node.type?.kind) { box.goesOn = true; at.until(box, node.type); typed(at, box, node.type, { ...(at.typesOf ? { column: at.typesOf, from: box } : undefined), indent: box.kids.length || at.typesOf ? at.step : 0 }); } plainly(node, box, at); },
  'create-trigger'(node, box, at) {
    box.goesOn = true; at.until(box, node.target); at.node(node.target, box, { indent: at.step }); const { body: inner, table } = node, end = inner?.start ?? node.end;
    const starts = () => at.is('BEFORE', 'AFTER', 'INSTEAD', 'ON', 'REFERENCING', 'WHEN', 'EXECUTE') || at.is('FOR') && at.next(1, 'EACH', 'INSERT', 'UPDATE', 'DELETE') || at.is('NOT') && at.next(1, 'FOR');
    while (at.leaf && !at.has(end)) {
      const own = table && starts() ? at.open(box, { gap: GAPS.LINE, indent: at.is('EXECUTE') ? 0 : at.step }) : box; at.take(own); while (at.leaf && !at.has(end) && !(table && starts() && at.leaves[at.at - 1].token?.upper !== 'NOT')) at.take(own, at.sign('(') && at.leaves[at.at - 1].token?.upper !== 'WHEN' ? { gap: GAPS.TIGHT } : undefined);
    }
    if (inner) routineBody(inner, box, at, { isBeside: true });
  },
  // A type without elements is a definition, see definitions-types.js.
  'create-type'(node, box, at) {
    const nodes = [...node.fields ?? [], ...node.members ?? []].sort((a, b) => a.start - b.start), columns = columnsOf(); box.goesOn = true; while (at.leaf && !at.sign('(')) at.take(box, at.is('AS', 'IS') ? { indent: 0 } : undefined);
    at.inTable = columns; body(at, box, nodes, (item, own) => { columns.line = own; at.node(item, own); }); at.inTable = undefined;
  }
};

/** A part of a statement that goes to the right by one step where it begins a line, and so does every word in it behind the first. */
const part = (at, into, props) => { const own = at.open(into, { indent: at.step, ...props }); own.goesOn = true; return own; };
/** The words before the name of what is created, and the name. */
function nameOf(node, box, at, props) { box.goesOn = true; while (at.leaf && at.leaf.start < node.target.start) at.take(box, box.kids.length ? props : undefined); at.node(node.target, box, { indent: at.step }); }
/** INSERT OR UPDATE OF a, b: the events of a trigger, up to the next part of its head. */
function eventsOf(at, own, isEnd) { while (at.leaf && !isEnd()) { if (at.is('OR') || at.sign(',')) { at.take(own); continue; } const event = part(at, own); at.take(event); while (at.leaf && !isEnd() && !at.is('OR')) at.take(event); } }
/**
 * The head of a trigger behind its name. words: the words that begin its parts, LINE where a part begins a line, CLOSE where it stays beside the others. A part goes to the right, and what stands in it once
 * more; EXECUTE and CALL do not.
 */
function triggerParts(at, box, node, end, words) {
  const { condition, table } = node, isStart = () => at.leaf?.token.kind === 'word' && Object.hasOwn(words, at.leaf.token.upper) && !(at.is('FOR') && at.leaves[at.at - 1]?.token?.upper === 'ENABLE'), isEnd = () => at.has(end) || isStart(); let hasTiming = false;
  while (at.leaf && !at.has(end)) {
    if (!hasTiming && at.is('BEFORE', 'AFTER', 'INSTEAD', 'FOR')) { const own = part(at, box, { gap: GAPS.LINE }), isInstead = at.is('INSTEAD'); at.take(own); if (isInstead) at.take(own); eventsOf(at, own, isEnd); hasTiming = true; continue; }
    if (!hasTiming || !isStart()) { at.take(box); continue; }
    const { upper } = at.leaf.token, own = part(at, box, { gap: GAPS[words[upper]], ...(upper === 'EXECUTE' || upper === 'CALL' ? { indent: 0 } : undefined) }); at.take(own);
    if (upper === 'ON' && table && at.leaf?.start === table.start) at.node(table, own, { indent: at.step });
    if (upper === 'REFERENCING') while (at.leaf && !isEnd()) { const item = part(at, own); at.take(item); while (at.leaf && !isEnd() && !at.is('NEW', 'OLD', 'PARENT') || at.leaves[at.at - 1]?.token?.upper === 'AS' && at.leaf) at.take(item); }
    if (upper === 'WHEN' && condition) {
      // The parentheses belong to the word: what goes to the right in them counts from its line.
      const inside = condition.kind === 'paren' ? condition.expression ?? condition.value : condition; at.until(own, inside); const { isApart } = at; at.isApart = true; at.node(inside, own, { gap: inside === condition ? undefined : GAPS.SHUT, indent: at.step }); at.isApart = isApart;
    }
    if (upper === 'NOT') at.take(own); while (at.leaf && !isEnd()) at.take(own);
  }
  if (node.call && at.leaf) { const last = box.kids.at(-1); at.node(node.call, last?.isLeaf ? box : last ?? box, { indent: at.step }); }
}
/** CREATE FUNCTION and PROCEDURE, also one in a package or a block. */
function routine(node, box, at) {
  box.goesOn = true; while (at.leaf && at.leaf.start < node.target.start) at.take(box); at.node(node.target, box, { indent: at.step }); parameters(node, box, at);
  const { body: inner } = node, returnsTable = [node.returnsTable].flat()[0]?.kind ? node.returnsTable : undefined, end = inner?.token?.inside ? inner.token.start : inner?.start ?? node.end; let own = box, isLanguage = false, isApart = false;
  if (returnsTable) {
    const columns = [returnsTable].flat(), [first] = columns, own = at.open(box, { gap: GAPS.LINE, indent: at.step }); while (at.leaf && !at.is('TABLE')) at.take(own); const table = at.open(own, { isAnchor: true }); at.take(table);
    if (first.kind === 'table-definition') at.node(first, table); else {
      const inTable = columnsOf(), before = at.inTable; at.inTable = inTable; body(at, table, columns, (item, into) => { inTable.line = into; at.node(item, into); }); at.inTable = before; isApart = true; if (at.is('AS')) at.take(line(at, box));
    }
  }
  if (node.returns?.kind && !at.has(node.returns.end)) { at.until(box, node.returns); at.node(node.returns, box, { indent: at.step }); }
  while (at.leaf && !at.has(end) && !(at.is('BEGIN') && at.next(1, 'ATOMIC'))) {
    if (isOption(at) && (own === box || isLanguage || at.is('LANGUAGE'))) { own = at.open(box, { gap: GAPS.LINE, indent: at.step }); isLanguage = at.is('LANGUAGE'); if (isLanguage) { at.take(own); at.take(own); continue; } }
    if (at.is('AS', 'IS')) { if (isApart) { at.take(line(at, box)); continue; } if (!isLanguage || at.leaf.lines) own = box; at.take(own, { indent: 0 }); } else if (at.leaf.token.kind === 'string' && at.leaves[at.at - 1].token?.upper === 'AS') at.take(box, { gap: GAPS.LINE, indent: 0 }); else at.take(own);
  }
  if (inner) routineBody(inner, box, at);
}
/** Whether more commas begin a line of the text than end one. One that has a line of its own doesn't count, and a comment behind one belongs to it. */
const hasLeadingCommas = (at, from, to) => {
  const { leaves } = at; let count = 0; for (let index = at.indexOf(from); index < at.end && leaves[index].start < to; index++) if (leaves[index].text === ',') { let next = index + 1; while (leaves[next]?.isComment && !leaves[next].lines) next++; count += Math.sign(leaves[index].lines) - Math.sign(leaves[next]?.lines ?? 0); } return count > 0;
};
/** The breaks between parameters stay also where those of the text do not. */
const AS_WRITTEN = gap(0, 1), KEPT = { CLOSE: { ...GAPS.CLOSE, isKept: true }, SHUT: { ...GAPS.SHUT, isKept: true } };
/** ( a int, b int ): the parameters of a routine. Breaks at the parentheses stay as they are written. Most of the settings ask for two parameters at least. */
function parameters(node, box, at) {
  const nodes = node.parameters ?? [], { style, typesOf, step } = at, { ROUTINE_ARG_CLOSING: closing, ROUTINE_ARG_COMMA: comma, ROUTINE_ARG_SPACE_WITHIN_PARENTHESES: isSpaced } = style, isList = nodes.length > 1, isBegun = !isList && nodes.length > 0 && comma > 0 && style.ROUTINE_ARG_CONTENT > 1, isWide = nodes.length > 0 && style.ROUTINE_ARG_CONTENT > 1 && (style.ROUTINE_ARG_OPENING > 2 || isList && style.ROUTINE_ARG_WRAP === 1 || !areShort(at, nodes)); at.typesOf = style.ROUTINE_ARG_ALIGN_TYPES ? new Column() : undefined;
  if (!at.sign('(')) { if (nodes.length) { at.until(box, nodes[0]); commaList(at, box, nodes, undefined, { wrap: wrapBy(at, 'ROUTINE_ARG_WRAP'), first: GAPS.ONE }); } at.typesOf = typesOf; return; }
  const { CLOSE, SHUT } = style.keepsBreaks ? GAPS : KEPT, own = openingOf(at, 'ROUTINE_ARG'), into = own ? at.open(box, { ...own, gap: GAPS.NEXT }) : box, { open, inner } = parens(at, 'ROUTINE_ARG', { isAlways: true, isBroken: isWide || nodes.length > 0 && (isList || isBegun) && (Boolean(own) || at.breaksIn(at.leaf.end, at.after(1) && (at.leaves[at.indexOf(nodes.at(-1).end)]?.start ?? nodes.at(-1).end))) }), content = isList || isBegun || isWide ? style.ROUTINE_ARG_CONTENT : 0, align = new Align({ isBase: true }), free = isSpaced ? CLOSE : SHUT;
  const isMoved = isList && hasLeadingCommas(at, at.leaf.end, nodes.at(-1).end), isLeading = isList && comma === 1 || comma === 0 && isMoved, isOneLine = closing < 2 && !(nodes.length && at.breaksIn(at.leaf.end, at.leaves[at.indexOf(nodes.at(-1).end)]?.end ?? nodes.at(-1).end)); if (isMoved && at.typesOf) at.typesOf = new Column({ isPlain: true }); at.take(into, own ? open : { ...style.ROUTINE_ARG_OPENING ? { gap: GAPS.NONE, indent: 0 } : { gap: AS_WRITTEN, indent: closing > 1 || nodes.length && at.breaksIn(at.leaf.end, nodes.at(-1).end) ? 0 : step }, ...open });
  if (nodes.length) {
    at.comments(into, { indent: step }, { gap: GAPS.CLOSE }); if (!isWide) inner.wrap = undefined;
    // The first element leaves room for the commas that begin the lines below it. Chop if long and To end take the breaks of the text away.
    const isChopped = style.ROUTINE_ARG_WRAP === 1 && comma === 0 || style.ROUTINE_ARG_WRAP === 2, isShort = isList && areShort(at, nodes), wrap = !isList || style.ROUTINE_ARG_WRAP > 1 && isShort && isOneLine ? undefined : wrapBy(at, 'ROUTINE_ARG_WRAP'), room = isLeading || isBegun && comma === 1 ? 2 : 0, place = isList ? 0 : style.ROUTINE_ARG_CONTENT, first = place === 1 ? isSpaced ? GAPS.ONE : GAPS.NONE : place && (closing > 1 || own) ? GAPS.LINE : free, { after } = commaGaps(at, 'CORTEGE'), before = style.CORTEGE_SPACE_BEFORE_COMMA;
    // Commas that would begin the lines but do not: the elements stand as if there were none.
    const isBeside = comma === 1 && !isList || isLeading && (style.ROUTINE_ARG_WRAP === 2 ? isShort : !isMoved && style.ROUTINE_ARG_WRAP !== 1); if (!isList && !isBegun && content > 2) Object.assign(inner, { align: undefined, shift: 0 }); if (isBeside && content === 4) Object.assign(inner, { align: undefined, shift: -room }); if (wrap) { if (isLeading) wrap.first = true; else wrap.isHeld = true; } const block = content ? at.open(into, { indent: step, ...inner, ...(content === 1 ? isMoved && comma !== 2 && style.ROUTINE_ARG_WRAP !== 2 || room && !(style.ROUTINE_ARG_WRAP > 1 ? isShort : !style.ROUTINE_ARG_WRAP) ? { gap: GAPS.ONE } : undefined : content === 2 ? undefined : { shift: inner.shift + room }) }) : into, tight = isChopped || comma === 2 && !isLeading ? before ? GAPS.ONE : GAPS.NONE : before ? CLOSE : SHUT;
    const commaProps = isLeading ? { gap: tight, wrap, ...(content === 2 ? { indent: -step } : content ? { align, shift: -2 } : { indent: 0, isFar: true }) } : { gap: tight, indent: content < 2 ? step : 0, isFar: true }, isFree = isLeading && comma === 0 && !content, next = isLeading && !isFree ? content === 2 && !isBeside ? gap(step - 1, step - 1, 0, false) : after === GAPS.SPACE ? GAPS.ONE : GAPS.NONE : after === GAPS.SPACE ? isChopped ? GAPS.ONE : CLOSE : isChopped ? GAPS.NONE : SHUT;
    commaList(at, block, nodes, undefined, { align: isFree ? null : align, isBase: (isList || comma === 2) && !isFree, commaProps, ...loosely(at, at.leaves[at.at - 1].text !== '(' || at.leaves[at.at].lines > 0, true), after: next, wrap: isLeading ? undefined : wrap, ...(content ? undefined : { first, props: { indent: step }, ...(isFree ? { each: (item, own) => { own.isCounted = item !== nodes[0]; at.node(item, own); } } : undefined) }) });
  }
  at.comments(into, { indent: step }, {}); at.until(into, undefined, undefined, ')'); at.take(into, closing > 1 ? { gap: GAPS.LINE, ...(closing === 4 || closing === 6 && (comma === 1 || isLeading) && style.ROUTINE_ARG_CONTENT === 1 ? { align: open.align } : closing === 6 && (isList ? !isLeading : comma === 2 && nodes.length) ? { align } : { indent: closing === 6 && own?.indent ? step : 0 }) } : { gap: closing ? isSpaced ? GAPS.ONE : GAPS.NONE : free, indent: 0 }); at.typesOf = typesOf;
}
/** The body of a routine, in PostgreSQL between $$ and $$. isBeside: on the line of the words before it. indent: of a block. */
function routineBody(node, box, at, { indent = 0, isBeside = false, isDo = false } = {}) {
  if (node.token?.inside) {
    const { ROUTINE_PG_L_QUOTE_WRAP_BEFORE: isBefore, ROUTINE_PG_L_QUOTE_WRAP_AFTER: isAfter, ROUTINE_PG_R_QUOTE_WRAP_BEFORE: isBehind } = at.style; let gap = isAfter ? GAPS.LINE : GAPS.SPACE; if (!isAfter && !at.leaves[at.at + 1]?.lines) indent = 0;
    at.take(box, { gap: isBefore || at.leaf?.token.kind !== 'quote' ? isDo ? GAPS.NEXT : GAPS.LINE : GAPS.SPACE, indent: 0 }); if (at.leaves[at.at - 1].token.kind !== 'quote') return;
    // #variable_conflict use_column and the other options of PL/pgSQL.
    while (at.sign('#')) { const own = at.open(box, { gap: GAPS.LINE, indent: isDo ? 0 : at.step }); own.goesOn = true; at.take(own); at.take(own, { gap: GAPS.ONE }); at.take(own); gap = GAPS.LINE; }
    // The comments before the block of a DO stand below $$, the block itself to the right of them.
    if (!node.isBare && at.leaves[at.at]?.isComment) { at.comments(box, isDo ? { indent: 0 } : undefined); if (!isDo) level(at); }
    if (node.isBare) bare(node, box, at, isBeside, gap); else {
      const isLabelled = at.leaf?.start < node.start, own = isLabelled ? at.open(box, { gap, indent }) : box; if (isLabelled) at.until(own, node.start, { gap: GAPS.NONE }); if (isLabelled && node.declareToken) labelled(at, undefined, node, own); else at.node(node, own, isLabelled ? { gap: GAPS.LINE } : { gap, indent });
    } while (at.leaf && at.leaf.token.kind !== 'quote') at.take(box); at.take(box, { gap: isBehind || at.leaves[at.at]?.isComment && at.leaf?.lines ? GAPS.LINE : at.leaves[at.at - 1].token?.kind === 'symbol' ? AS_WRITTEN : GAPS.SPACE, indent: 0 }); return;
  }
  // BEGIN ATOMIC of PostgreSQL.
  if (node.isBare && at.is('BEGIN') && at.next(1, 'ATOMIC')) { at.take(line(at, box)); const own = at.open(box, { gap: GAPS.LINE, indent: at.step }); at.take(own); const [first] = node.body, isBelow = first && (at.breaksIn(first.start, first.end) || isLong(at, first)); inMode(at, 'lines', undefined, () => statements(at, own, node.body, { first: isBelow ? GAPS.LINE : GAPS.SPACE, indent: 0, lead: 'beside', wrap: new Wrap('needed', { first: true }), isChopped: false })); last(at, box); return; }
  // The declarations of Oracle stand before BEGIN, and they alone go to the right.
  if (!node.isBare) {
    if (at.leaf?.start < node.start) { const own = line(at, box); at.take(own); at.until(own, node.start, { gap: GAPS.NONE }); } const isDeclared = !node.declareToken && node.declarations?.length;
    if (isDeclared) inMode(at, 'lines', undefined, () => declarations(at, box, node.declarations, { isRoutine: true }));
    at.node(node, box, { gap: GAPS.LINE }); return;
  }
  bare(node, box, at, isBeside);
}
/** A body without BEGIN: queries begin a line, the others stand behind the words before them or to their right. */
function bare(node, box, at, isBeside, start = GAPS.LINE) {
  let isFirst = true; inMode(at, 'lines', undefined, () => {
    for (const item of node.body) {
      const isChange = CHANGES.has(item.kind), isLine = isChange || item.kind === 'block' || item.kind === 'declare' || item.kind === 'return' && at.dialect === 'postgresql', gap = isBeside && isFirst && item.kind !== 'block' ? GAPS.SPACE : isLine || isFirst && isInset(at, item) ? isFirst ? start : GAPS.LINE : GAPS.SPACE, own = at.open(box, { gap, indent: isLine && !(isBeside && item.kind !== 'block') ? 0 : at.step }); isFirst = false;
      if (isChange) queryIn(at, item, own, true); else { const { isApart } = at; at.isApart = isApart || item.kind === 'return' && at.dialect === 'postgresql'; at.node(item, own); at.isApart = isApart; } if (at.sign(';')) at.take(own);
    }
  });
}

module.exports = { nameOf, parameters, part, routineBody, rules, triggerParts };
