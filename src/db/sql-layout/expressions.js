'use strict';

const { plainly } = require('./builder');
const { Align, Block, Column, GAPS, gap } = require('./engine');
const { inBraces, wordy } = require('./calls');
const { cortege, inMode, listGaps, openingOf, wrapOf } = require('./lists');
const { AS_WRITTEN, briefly, chain, enclosed, escaped, inRow, isBrief, isInset, isValue, isLines, isSpread, modeOf, subquery } = require('./subqueries');

// Expressions: operations, CASE, casts, queries as values. calls.js has the calls.

/** Around an operator where the setting does not ask for blanks. */
const WITHOUT_BLANKS = gap(0, 0, 0, true, 0), BLANKS_AS_WRITTEN = gap(0, 1, 0, true, 0), ALL_AS_WRITTEN = gap(0, 1);
/** Between a word such as IN and a parenthesis: then the blank stays as it is written, too. */
const besideWord = (at, usual) => at.style.EXPR_SPACE_AROUND_OPERATOR !== 1 && (at.sign('(') || at.leaves[at.at - 1]?.text === ')') ? BLANKS_AS_WRITTEN : usual;

/**
 * The parts of an operation, which stand below each other where they do not fit: a + b + c. Its signs go one step to the right, and so does what stands in a part behind one that began a line. The first part is the column for what
 * stands directly in it.
 */
function operands(at, box, isNested = false) {
  // Unless a setting aligns the parts, a sign that begins a line stands two steps to the right of the line before, and a part one step.
  const isAligned = at.style.EXPR_BINARY_OP_ALIGN, align = isAligned ? new Align({ isBase: true }) : undefined, before = wrapOf(at, 'needed'), wrap = isAligned ? before : undefined, { step } = at, signs = isAligned ? { indent: step } : { indent: step * 2, wrap: before }, quantified = value => value.kind === 'subquery' || value.kind === 'paren' ? at.node(value, box, { align, wrap, gap: besideWord(at, GAPS.CLOSE), indent: step }) : enclosedValue(at, at.open(box, { align, wrap, gap: besideWord(at, GAPS.CLOSE), indent: step }), value), { EXPR_SPACE_AROUND_OPERATOR: choice } = at.style; box.isNest = true;
  // Where each two parts are an operation of their own, the last part of all shares its wrap with the first one, and those between them have one further inside. The signs between them count from the first part, the last sign from the line.
  const outer = isNested && wrap ? wrapOf(at, 'needed') : undefined; if (outer) wrap.parent = outer;
  const next = (node, isLast = false) => {
    const gap = choice === 1 || node.kind === 'quantified' || at.leaf?.token.kind !== 'symbol' ? besideWord(at, GAPS.CLOSE) : choice ? WITHOUT_BLANKS : ALL_AS_WRITTEN, isWord = at.leaf?.token.kind === 'word';
    // ANY and ALL belong to the operator, and the parenthesis behind them is the second part.
    const right = node.kind === 'quantified' && node.value ? node.value : node, sign = isWord && at.after() !== undefined && !at.is('AT') || right !== node ? at.open(box, { gap, ...signs }) : box; if (sign !== box) sign.goesOn = true;
    if (sign === box) at.until(box, right, { ...signs, ...(outer && !isLast ? { align, shift: step, indent: 0 } : undefined), gap }); else { at.take(sign, { gap }); while (at.leaf && !at.has(right.start) && !(right !== node && at.sign('('))) at.take(sign, sign.kids.at(-1).text === '(' || at.sign('.') || at.sign(')') ? { gap: GAPS.SHUT } : undefined); }
    if (right === node) inRow(at, right, box, { align, wrap: isLast && outer ? outer : wrap, gap: isWord ? besideWord(at, GAPS.CLOSE) : gap !== GAPS.CLOSE && isJoined(at) ? GAPS.CLOSE : gap, indent: step, within: wrap ? undefined : before }); else quantified(right);
  };
  return { first: node => inRow(at, node, box, { align, wrap: outer ?? wrap, isNear: isAligned }), next };
}

/** Whether an operator and the sign behind it would become another word without a blank: a - -b, and in PostgreSQL a || -b. */
function isJoined(at) {
  const sign = at.leaves[at.at], before = at.leaves[at.at - 1]; if (sign?.token?.kind !== 'symbol' || before?.token?.kind !== 'symbol' || !/^[-+~!@#%^&|`?*/<>=]/u.test(sign.text)) return false;
  return before.text.endsWith('-') && sign.text.startsWith('-') || at.dialect === 'postgresql' && (/[~!@#%^&|`?]/u.test(before.text) || !/^[-+]/u.test(sign.text));
}

/** ANY (…): a parenthesis that the reader does not give as one. */
function enclosedValue(at, box, value) { const gap = at.style.EXPR_SPACE_WITHIN_PARENTHESES ? GAPS.CLOSE : GAPS.SHUT; at.until(box, value, box.kids.length ? { indent: at.step } : undefined); at.node(value, box, { gap, indent: at.step }); at.take(box, { gap, indent: at.step }); }

/** What holds several values in parentheses. A query among them counts from its place there. */
const IN_LIST = new Set(['call', 'row', 'tuple', 'in']);
/** Whether a query is what an element of SELECT or ORDER BY begins with. */
function isLeading({ start, parent }) { let above = parent; while (above?.start === start && !LISTED.has(above.kind)) above = above.parent; return above?.start === start; }
const LISTED = new Set(['item', 'sort']);

/** EXISTS and its query. The parenthesis begins a line two steps to the right. */
function exists(node, box, at, whole = node) {
  at.take(box, box.kids.length ? { gap: GAPS.ONE } : undefined); const { SUBQUERY_PAR_SPACE_BEFORE: choice, SUBQUERY_CONTENT: content } = at.style, isLong = at.mode !== 'glued' && (content > 1 || isLines(modeOf(at, node.query, node.start, node.end)) || !isBrief(at, whole.start, whole.end));
  if (node.query.kind === 'subquery') at.node(node.query, box, { gap: choice ? choice === 1 ? GAPS.ONE : GAPS.NONE : AS_WRITTEN, indent: at.step, ...(isLong ? openingOf(at, 'SUBQUERY') : undefined) });
}

/** The type in a cast stays on its line. */
function typeOf(at, box, type, gap) { const { CORTEGE_SPACE_BEFORE_COMMA: isApart, CORTEGE_SPACE_AFTER_COMMA: isSpaced } = at.style; box.isNest = true; const own = at.open(box, { gap, indent: at.step }), props = { indent: at.step, isFar: true }; at.take(own); while (!at.has(type.end)) at.take(own, at.sign('(') || at.sign('[') || at.sign(']') || own.kids.at(-1).text === '[' ? { gap: GAPS.NONE } : at.sign(',') ? { ...props, gap: isApart ? GAPS.CLOSE : undefined } : own.kids.at(-1).text === ',' ? { ...props, gap: isSpaced ? undefined : GAPS.SHUT } : { isGlued: true }); }

/** The operators of PostgreSQL whose chain is one operation: a + b + c, but not a || b || c. */
const FLAT = new Set(['+', '-', '*', '/', '%', 'AND', 'OR']);

const rules = {
  name(node, box, at) { at.take(box); at.rest(box, { indent: at.step }); },
  binary(node, box, at) { const own = escaped(node); if (own.kind !== 'binary') { at.node(own, box, undefined, rules.like); return; } const { first, links } = chain(own, 'binary', item => item.operator === own.operator), { first: begin, next } = operands(at, box, at.dialect === 'postgresql' && links.length > 1 && !FLAT.has(own.operator)); begin(first); links.forEach((link, index) => next(link.right, index === links.length - 1)); },
  like(node, box, at) { const { first, next } = operands(at, box); first(node.left); next(node.right); if (node.escape) next(node.escape); },
  in(node, box, at) {
    const isAligned = at.style.EXPR_BINARY_OP_ALIGN, align = isAligned ? new Align({ isBase: true }) : undefined, wrap = wrapOf(at, 'needed'), props = { align, wrap, indent: at.step }; box.isNest = true; inRow(at, node.left, box, { align, isNear: true }); if (node.not) { const own = at.open(box, { indent: at.step }); own.goesOn = true; at.take(own, { gap: besideWord(at) }); at.take(own); } else at.take(box, { indent: isAligned ? at.step : at.step * 2, gap: besideWord(at) }); props.gap = besideWord(at, GAPS.CLOSE);
    if (node.query) at.node(node.query, box, props); else if (node.items) cortege(at, at.open(box, props), node.items, node.commas, node.items.length === 1 ? { isSpaced: at.style.EXPR_SPACE_WITHIN_PARENTHESES } : undefined); else if (node.right) at.node(node.right, box, props);
  },
  between(node, box, at) {
    const props = { indent: at.step }; box.isNest = true; at.node(node.left, box, { isNear: true }); const words = at.open(box, props); words.goesOn = true; at.until(words, node.low);
    at.node(node.low, box, props); if (!node.high) return; at.until(box, node.high, props); at.node(node.high, box, props);
  },
  // IS NULL and what stands before it share a line, whatever the text does.
  is(node, box, at) { at.node(node.left, box); at.until(box, node.right, node.short ? { indent: at.step } : { gap: GAPS.ONE }); if (node.right) at.node(node.right, box, { gap: GAPS.ONE }); },
  not(node, box, at) { at.take(box); if (node.value.kind === 'exists') exists(node.value, box, at, node); else at.node(node.value, box, { indent: at.step }); },
  unary(node, box, at) { at.take(box); at.node(node.value, box, { indent: at.step, gap: AS_WRITTEN }); },
  paren(node, box, at) { const gap = at.style.EXPR_SPACE_WITHIN_PARENTHESES ? GAPS.CLOSE : GAPS.SHUT; at.take(box); at.node(node.value, box, { gap, indent: at.step }); at.rest(box, { gap, indent: at.step }); },
  tuple(node, box, at) {
    if (at.sign('(')) { cortege(at, box, node.items, node.commas); return; }
    // ROW (…) is no list in parentheses for the original: the blanks behind its commas stay as they are, and in H2 it is a call.
    const isCall = at.dialect === 'h2', inner = at.style.EXPR_SPACE_WITHIN_PARENTHESES && !isCall ? GAPS.CLOSE : GAPS.SHUT; box.goesOn = true; at.take(box); if (at.sign('(')) at.take(box, isCall ? { gap: GAPS.SHUT } : undefined); node.items.forEach((item, index) => { at.until(box, item); at.node(item, box, { indent: at.step, gap: !index ? inner : isCall ? undefined : AS_WRITTEN }); }); at.until(box, node.end - 1); at.take(box, { gap: inner });
  },

  // One on a line of its own goes one step more to the right as long as it is short.
  subquery(node, box, at) {
    // the(select a from t): the parentheses belong to the call.
    if (node.query.start === node.start) { subquery(node.query, box, at); return; }
    const { body } = node.query; if (body?.kind === 'group' && body.start === node.query.start && body.end === node.query.end) {
      at.take(box); at.node({ kind: 'subquery', query: body.query, start: body.start, end: body.end, parent: node }, box, { gap: GAPS.SHUT, indent: at.step }); at.rest(box, { gap: GAPS.NONE }); return;
    }
    if (isValue(at, node)) { const gap = at.style.EXPR_SPACE_WITHIN_PARENTHESES ? GAPS.CLOSE : GAPS.SHUT; at.take(box); subquery(node.query, at.open(box, { gap, indent: at.step }), at, true); at.take(box, { gap, indent: at.step }); return; }
    const isCursor = node.word === 'CURSOR', { parent } = node, isListed = parent?.items?.length > 1 && IN_LIST.has(parent.kind); if (isCursor) at.take(box);
    enclosed(node.query, isCursor || !(parent?.kind === 'exists' && at.style.SUBQUERY_OPENING > 1) && !(isListed && parent.kind === 'call') && isInset(at, node.query, node.start, node.end) ? at.open(box, { gap: isCursor ? GAPS.CLOSE : undefined, indent: at.step }) : box, at, !isLeading(node) && !isListed); at.rest(box, { gap: GAPS.NONE });
  },
  exists(node, box, at) { exists(node, box, at); },
  quantified(node, box, at) { at.take(box); plainly(node, box, at); },

  cast(node, box, at) {
    const { step } = at; if (node.value && node.style === 'CONVERT USING') { const name = new Align(); at.take(box, { align: name }); at.take(box, { gap: GAPS.SHUT, align: name }); wordy(at, box, [node.value], node.end - 1, new Align({ isBase: true }), wrapOf(at, 'needed')); at.rest(box, { gap: at.style.EXPR_CALL_SPACE_INSIDE_PARENTHESES ? GAPS.CLOSE : GAPS.SHUT, align: name }); return; } if (!node.value || !node.type) { plainly(node, box, at); return; } if (node.style === 'FORMAT') { at.node(node.value, box); at.rest(box); return; } if (node.style === '::') { at.node(node.value, box); at.take(box, { gap: AS_WRITTEN, indent: step }); typeOf(at, box, node.type, AS_WRITTEN); return; }
    const name = new Align(), end = at.leaves[at.end - 1], gap = at.style.EXPR_CALL_SPACE_INSIDE_PARENTHESES ? GAPS.CLOSE : GAPS.SHUT, { commaGap, after } = listGaps(at, 'EXPR_CALL', GAPS.SHUT); at.take(box, { align: name }); at.take(box, { gap: GAPS.SHUT, align: name });
    // CONVERT (int, a, 121): what stands behind the type is a list of its own.
    if (node.type.start < node.value.start) {
      const props = { align: new Align(), indent: step * 2 }; at.take(box, { gap, indent: step }); while (!at.has(node.type.end)) at.take(box, { gap: at.leaves[at.at - 1].text === ',' ? GAPS.ONE : GAPS.NONE });
      for (const item of [node.value, node.format]) if (item) { at.until(box, item, { indent: step, gap: commaGap }); at.node(item, box, { ...props, gap: after }); } at.until(box, end.start, { indent: step }); at.rest(box, { gap, align: name }); return;
    }
    at.comments(box, { indent: step }); const list = box.add(new Block({ gap, indent: step * 2 })); at.until(list, node.value); at.node(node.value, list);
    const isListed = at.sign(','); if (isListed) at.take(box, { gap: commaGap, indent: step }); at.until(box, node.type, { indent: step }); typeOf(at, box, node.type, isListed ? after : undefined); at.until(box, end.start, { indent: step }); at.rest(box, { gap, align: name });
  },
  // The words between are an operator, the zone and the name of the collation stand below what they belong to.
  zone(node, box, at) { const { first, next } = operands(at, box); if (!node.zone) { plainly(node, box, at); return; } first(node.value); next(node.zone); },
  collate(node, box, at) { const align = at.dialect === 'sqlserver' || at.dialect === 'h2' ? undefined : new Align(); at.node(node.value, box, { align }); const own = align ? box : at.open(box, { indent: at.step }); at.take(own, { indent: align ? at.step : 0 }); at.take(own, { align, indent: at.step }); at.rest(own); },
  /** INTERVAL '5' DAY (3), (a - b) DAY (3) TO SECOND (2) of Oracle have a blank before their parentheses. */
  interval(node, box, at) { plainly(node, box, at, node.value.end); while (at.leaf) at.take(box, at.dialect === 'oracle' && at.sign('(') ? { gap: GAPS.CLOSE, indent: at.step } : undefined); },
  /** @a := 1 */
  assign(node, box, at) { at.node(node.target, box); at.until(box, node.value, { indent: at.step }); at.node(node.value, box, { indent: at.step * 2 }); },
  index(node, box, at) {
    const isWritten = at.dialect === 'postgresql', isTight = isWritten || at.dialect === 'h2', isBehind = () => isWritten && at.leaves[at.at - 1]?.text === ',', isEnd = () => isTight && (/^:./.test(at.leaf.text) || at.sign('(') && at.leaves[at.at - 1].text.startsWith(':')); at.node(node.value, box); at.take(box, { gap: GAPS.SHUT, indent: at.step });
    const words = end => { while (at.leaf && !(end !== undefined && at.has(end))) at.take(box, { gap: isEnd() ? GAPS.SHUT : at.sign(':') || isWritten && at.sign(',') || isBehind() ? AS_WRITTEN : undefined, indent: at.step }); };
    // a[1:2], a[1:f(b)], a[(1):(2)]: what the reader takes for a parameter is the end of a slice.
    for (const item of node.items ?? []) { words(item.start); at.node(item, box, { gap: isEnd() ? GAPS.SHUT : isBehind() ? AS_WRITTEN : undefined, indent: at.step }); } words();
  },
  array(node, box, at) {
    if (node.query && at.dialect === 'h2') { at.take(box); enclosed(node.query, at.open(box, { gap: GAPS.CLOSE, indent: at.step }), at); at.rest(box); return; }
    if (node.query) { const name = new Align(); at.take(box, { align: name }); at.take(box, { gap: GAPS.SHUT, align: name }); const gap = at.style.EXPR_CALL_SPACE_INSIDE_PARENTHESES ? GAPS.CLOSE : GAPS.SHUT; subquery(node.query, box.add(new Block({ gap, indent: at.step * 2 })), at, true); at.rest(box, { gap, align: name }); return; }
    // The blanks between the elements stay as they are written.
    const isSpaced = at.dialect === 'postgresql' || at.dialect === 'h2', props = { gap: isSpaced ? AS_WRITTEN : undefined, indent: at.step }; at.take(box); if (at.sign('[') && box.kids[0].text !== '[') at.take(box, { gap: isSpaced ? GAPS.CLOSE : GAPS.SHUT, indent: at.step });
    for (const item of node.items ?? []) { at.until(box, item, props); at.node(item, box, item.kind === 'tuple' && item !== node.items[0] ? { indent: at.step } : props); } at.rest(box, props);
  },

  case(node, box, at) {
    const own = at.open(box), head = new Align(), { style } = at, isBroken = at.breaksIn(node.start, node.end) || isSpread(at, node), isSpaced = style.EXPR_CASE_COLLAPSE && !isBroken && style.EXPR_CASE_THEN_WRAP && !isBrief(at, node.start, node.end), mode = !style.EXPR_CASE_COLLAPSE || isBroken || isSpaced ? 'lines' : style.EXPR_CASE_THEN_WRAP || isBrief(at, node.start, node.end) ? 'glued' : 'chop';
    inMode(at, at.mode === 'glued' ? 'glued' : mode, undefined, () => {
      const wrap = wrapOf(at, 'always', true); if (isSpaced && wrap) wrap.isQuiet = true; at.take(own, { align: head }); if (node.subject) at.node(node.subject, own, { align: head, shift: at.step });
      const indent = style.EXPR_CASE_WHEN_INDENT ? at.step : 0, whens = style.EXPR_CASE_WHEN_WRAP ? undefined : new Align(), { thens } = at; at.thens = { wrap: style.EXPR_CASE_THEN_WRAP ? wrap : undefined, ...(style.EXPR_CASE_THEN_ALIGN && at.mode !== 'glued' ? { column: new Column(), align: new Align() } : undefined) };
      // What belongs to CASE is counted from its column, but not the comments on their own lines: they go a step to the right of the line, wherever CASE stands in it.
      const notes = () => { const isHere = at.leaves[at.at]?.isComment && at.leaves[at.at].lines > 0; if (isHere) at.comments(own, { indent: at.step }); return isHere; };
      node.branches.forEach((branch, index) => { const isNoted = notes(); at.node(branch, whens ? at.open(own, { wrap: index ? wrap : undefined, ...(index ? undefined : isNoted ? { indent: at.step } : { align: head, shift: indent }) }) : own, whens ? { align: whens, isAnchor: true } : { wrap, align: head, shift: indent }); }); notes();
      if (node.elseToken) { const place = at.open(own, { wrap, align: head, shift: indent }), last = at.open(place, { align: style.EXPR_CASE_ELSE_ALIGN_THEN && at.thens.align || whens }); at.thens = undefined; at.take(last); at.node(node.otherwise, last, { indent: at.step }); } at.thens = thens;
      if (style.EXPR_CASE_END === 1 || style.EXPR_CASE_END === 2) at.rest(own, { wrap, align: style.EXPR_CASE_END === 1 ? head : whens ?? head, shift: style.EXPR_CASE_END === 1 || whens ? 0 : indent }); else at.rest(box, { indent: at.step });
    });
  },
  when(node, box, at) {
    const { thens } = at; at.thens = undefined; at.take(box); at.node(node.when, box, { indent: at.step }); const { end } = node.when; at.until(box, end, { indent: at.step }); const inLine = thens.column && !thens.wrap && !at.breaksIn(end, node.thenToken?.start ?? node.then.start), own = at.open(at.open(box, { gap: GAPS.CLOSE, wrap: thens.wrap ?? wrapOf(at, 'needed'), indent: at.step, column: inLine ? thens.column : undefined, from: inLine ? box : undefined }), { align: thens.align }); at.until(own, node.then); at.node(node.then, box, { indent: at.step }); at.thens = thens;
  }
};

rules.literal = inBraces(plainly); rules.cast = inBraces(rules.cast);
briefly(rules, ['binary', 'in', 'like', 'between', 'cast', 'zone', 'collate', 'array', 'tuple']);

module.exports = { rules };
