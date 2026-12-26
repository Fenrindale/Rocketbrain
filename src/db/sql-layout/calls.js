'use strict';

const { plainly } = require('./builder');
const { Align, GAPS, gap } = require('./engine');
const { gapBehind } = require('./call-names');
const { commaList, commaPlace, inMode, listGaps, wrapOf } = require('./lists');
const { briefly, inRow, isBrief } = require('./subqueries');

// Calls of functions: the name, the arguments in their parentheses, and what stands behind these: FILTER, WITHIN GROUP, KEEP and OVER.

const AS_WRITTEN = gap(0, 1), AS_IT_IS = gap(0, 1, 0, true, 0);

/** The words of a part up to a place, each one step to the right where it begins a line. An expression among them gets its own rule. */
function flow(at, box, nodes, end, isFlat = false) {
  box.goesOn = !isFlat; for (const node of nodes) { at.until(box, node); at.node(node, box, box.kids.length && !isFlat ? { indent: at.step } : undefined); } at.until(box, end);
}
const sortsOf = order => order.items.map(item => item.expression);
/** ROWS BETWEEN … of a window. What stands behind the word INTERVAL belongs to it. */
function framePart(at, box, end, props) {
  box.isNest = true; while (!at.isOver && !at.has(end)) { if (!at.is('INTERVAL')) { at.take(box, props); continue; } const own = at.open(box, { indent: at.step, ...props }); own.goesOn = true; at.take(own); at.take(own); while (at.is(...UNITS) && !at.has(end)) at.take(own); }
}
const UNITS = ['YEAR', 'MONTH', 'DAY', 'HOUR', 'MINUTE', 'SECOND', 'WEEK', 'QUARTER', 'TO'];
/** ORDER BY in parentheses: what stands behind its first word is one step to the right of it. */
function orderPart(at, box, order, props, isFlat) { flow(at, at.open(box, { indent: at.step, ...props }), sortsOf(order), order.end, isFlat); }

/** In NESTED_FRAME ROWS … belongs to the ORDER BY before it. */
const MYSQL = new Set(['mysql', 'mariadb']), NESTED_FRAME = new Set(['mysql', 'mariadb', 'h2', 'sqlite']), FLAT_FRAME = new Set(['oracle', 'sqlserver']);

/** CONTAINS (a, 'b') and FREETEXT of SQL Server and MATCH … AGAINST of MariaDB are conditions: all of it goes one step to the right of the line, or of a condition that begins with it. */
const SEARCHES = new Set(['CONTAINS', 'FREETEXT']);
function search(node, box, at) {
  const props = { indent: at.step }; at.take(box); at.take(box, { gap: GAPS.CLOSE, ...props });
  node.items.forEach((item, index) => { at.until(box, item, props); at.node(item, box, { gap: index ? GAPS.CLOSE : GAPS.SHUT, ...props }); }); if (node.against) { at.until(box, node.close.start, props); at.take(box, { gap: GAPS.SHUT, ...props }); at.until(box, node.against, { gap: GAPS.CLOSE, ...props }); at.node(node.against, box, { gap: GAPS.SHUT, ...props }); at.until(box, node.end - 1, props); } at.rest(box, { gap: GAPS.SHUT, ...props });
}

/** convert(a using b), extract(year from a), against('a' in boolean mode): arguments with words instead of commas. The words between them stand where these do. */
function wordy(at, box, items, end, align, wrap) {
  const inner = at.style.EXPR_CALL_SPACE_INSIDE_PARENTHESES ? GAPS.CLOSE : GAPS.SHUT, words = { align, indent: at.step * 2 }, gapOf = () => at.leaf?.text.startsWith(':') || at.leaves[at.at - 1].text === ':' ? undefined : GAPS.CLOSE;
  let gap = inner; const upTo = (place, props) => { while (at.leaf && !at.has(place)) { at.take(box, { ...props, gap }); gap = gapOf(); } };
  items.forEach((item, index) => { const props = { ...words, wrap: index ? wrap : undefined }; upTo(item.start, props); at.node(item, box, { ...props, gap }); gap = gapOf(); }); upTo(end, { ...words, wrap });
}
/** What stands behind the arguments. A part begins with its words, and its parenthesis with all that stands in it goes one step to the right. OVER belongs to the FILTER before it. */
function behind(at, box, node, end, place) {
  const { filter, within, keep, over } = node, own = at.open(box, { gap: GAPS.CLOSE, ...place() }); if (at.is('OVER') && over) { at.node(over, own); return; } own.goesOn = true; at.take(own);
  if (node.against && at.sign('(')) { const name = new Align(); own.goesOn = false; own.kids[0].align = name; at.take(own, { gap: GAPS.SHUT, align: name }); wordy(at, own, [node.against], end - 1, new Align({ isBase: true }), wrapOf(at, 'needed')); at.take(own, { gap: at.style.EXPR_CALL_SPACE_INSIDE_PARENTHESES ? GAPS.CLOSE : GAPS.SHUT, align: name }); return; }
  const next = [within, filter, keep, over].filter(part => part && at.leaf && part.end > at.leaf.start && part.start < end).sort((a, b) => a.start - b.start)[0];
  if (!next) { while (at.leaf && !at.has(end) && !at.is('OVER')) at.take(own); return; }
  if (next === filter) at.node(filter, own, { indent: at.step }); else if (next === over) { at.until(own, over); at.node(over, own); } else { at.until(own, next); orderPart(at, own, next, at.leaves[at.indexOf(next.start) - 1]?.lines && !at.leaf.lines ? { indent: 0 } : undefined); } at.until(own, next.end + 1); while (at.sign(')')) at.take(own);
  if (next === filter && over && at.leaf && !at.has(end)) at.node(over, at.open(own, { indent: at.step, wrap: wrapOf(at, 'needed') }));
}

/** Where the word COLUMNS stands before the first of them. */
function columnsAt(at, node) { let index = at.indexOf(node.start); while (index > 0 && at.leaves[index].text.toUpperCase() !== 'COLUMNS') index--; return at.leaves[index]?.start; }
/** COLUMNS (a int path '$.a', …) of JSON_TABLE and XMLTABLE: the word stands below the arguments, and all behind it one step to the right. */
function columnsOf(at, box, nodes, place, end, align, wrap) {
  if (at.leaf?.start > place) return; at.until(box, place, { align }); typed(at, at.open(box, { align, wrap }), nodes, end);
}
/** Names with types and what stands around them, up to a place: all behind the first word goes one step to the right. Each of them is a part of its own, and so is a list within it: NESTED PATH '$.a' COLUMNS (…). For MySQL the words before that list belong to the outer one. */
function typed(at, box, nodes, end) {
  const isFlat = MYSQL.has(at.dialect); box.goesOn = true; box.isNest ||= isFlat; at.take(box); if (at.sign('(')) at.take(box); let own, depth = 0;
  while (at.leaf && !at.has(end)) {
    if (!depth && (at.sign(',') || at.sign(')'))) { at.take(box); own = undefined; continue; } if (isFlat && at.is('NESTED')) own = box; if (!own) { own = at.open(box, { indent: at.step }); own.goesOn = true; }
    const type = nodes.find(node => node.type?.start === at.leaf.start)?.type; if (type) { at.node(type, own, { indent: at.step }); continue; }
    if (at.is('COLUMNS') && at.after()?.text === '(') { const list = at.open(own, { indent: at.step }); let to = at.at + 1, inner = 0; do { if (at.leaves[to].text === '(') inner++; else if (at.leaves[to].text === ')') inner--; to++; } while (inner && to < at.leaves.length); typed(at, list, nodes, at.leaves[to - 1].end); continue; }
    if (at.sign('(')) depth++; else if (at.sign(')')) depth--; at.take(own);
  }
}

/** {fn now()} and {d '2026-01-01'} of ODBC: the blanks inside the braces stay as they are. */
const inBraces = rule => (node, box, at) => {
  if (!node.isEscape || !at.sign('{')) { rule(node, box, at); return; }
  const { end } = at, props = { gap: AS_WRITTEN, indent: at.step }; at.take(box); at.take(box, props); at.end = at.indexOf(node.end - 1); const own = at.open(box, node.kind === 'literal' ? { ...props, gap: GAPS.CLOSE } : props); rule(node, own, at); at.rest(own); at.end = end; at.take(box, props);
};

const rules = {
  // a => 1: the blanks beside the sign stay as they are.
  argument(node, box, at) {
    const isArrow = node.name && at.leaves[at.at + 1]?.text === '=>', props = { gap: isArrow ? AS_IT_IS : undefined, indent: at.step }, isSigned = node.value && /^[-+]/u.test(at.text[node.value.start]);
    if (node.name) at.take(box); if (!node.value) return; at.until(box, node.value, props); at.node(node.value, box, isSigned ? { indent: at.step } : props);
  },
  /** a (+) of Oracle. */
  outer(node, box, at) { at.node(node.value, box); at.take(box, { gap: AS_IT_IS, indent: at.step }); at.rest(box, { gap: GAPS.SHUT, indent: at.step }); },
  /** CURRENT_DATE, LOCALTIME (3): words that are functions, also without parentheses. */
  system(node, box, at) { at.take(box); if (at.sign('(')) at.take(box, { gap: gapBehind(at.dialect, [node.token]), indent: at.step }); plainly(node, box, at); },
  call(node, box, at) {
    const { step, style } = at, { items, order, over, close } = node, isRead = items.length > 0 && !node.opaque, hasMore = Boolean(node.within || node.filter || node.keep || over || node.open && close && node.end > close.end); if (node.against ? at.dialect === 'mariadb' : at.dialect === 'sqlserver' && node.parts?.length === 1 && SEARCHES.has(node.parts[0].upper)) { search(node, box, at); return; }
    // What stands behind the arguments goes below the first one. In PostgreSQL it goes below the name, and then the arguments do so, too.
    const isSplit = hasMore && at.dialect === 'postgresql', name = new Align(), paren = isSplit ? new Align() : name, args = isSplit ? name : new Align({ isBase: true }), inner = style.EXPR_CALL_SPACE_INSIDE_PARENTHESES ? GAPS.CLOSE : GAPS.SHUT;
    // The first of several arguments may begin a line, a single one only behind DISTINCT or if it is an operation, by the wrap of that.
    const wrap = wrapOf(at, 'needed', items.length > 1 || Boolean(node.distinct)), props = { indent: step * 2 }; box.isNest = true;
    // (select a from t).value ('.', 'int')
    // In a statement with a fault the reader makes a call without a name of (distinct a).
    if (node.of) at.node(node.of, box, { align: name }); if (!node.open || at.leaf?.start !== node.open.start) at.take(box, { align: name, shift: node.of ? step : 0, ...(isSplit && (at.breaksIn(node.start, node.end) || !isBrief(at, node.start, node.end)) ? { ...props, isAside: true } : undefined) }); at.until(box, node.open, { indent: step });
    // UPDATING ('a') of a trigger is no call for the original.
    at.take(box, { gap: at.isInBlock && items.length && node.parts?.length === 1 && node.parts[0].upper === 'UPDATING' ? GAPS.CLOSE : gapBehind(at.dialect, node.parts), align: paren, indent: isSplit ? step : 0 });
    const columns = node.definitions?.length ? columnsAt(at, node.definitions[0]) : undefined, commas = columns && !node.commas.length ? items.slice(1).map(item => at.leaves[at.indexOf(item.start) - 1]).filter(leaf => leaf.text === ',').map(leaf => leaf.token) : node.commas;
    if (isRead) {
      const isLed = at.leaf?.start < items[0].start && items[0].kind !== 'argument'; if (isLed && node.distinct) at.until(at.open(box, { align: args, gap: inner, ...props }), items[0]);
      // extract(year from a): the words between the arguments stand where these do.
      if (items.length > 1 && !commas.length) {
        wordy(at, box, items, items.at(-1).end, args, wrap); at.until(box, columns ?? close?.start, { indent: step });
      } else {
      const each = (item, into) => { const isBehind = at.leaf?.start < item.start; at.until(into, item); if (item.kind === 'interval' && item.value && MYSQL.has(at.dialect)) { const props = { align: args, wrap }; at.take(into); at.until(into, item.value, props); at.node(item.value, into, props); at.until(into, item.end, props); return; } inRow(at, item, into, isBehind ? { align: args } : undefined); };
      commaList(at, box, items, commas, { wrap: items.length > 1 || order || node.distinct ? wrap : undefined, remark: { indent: step }, first: isLed && node.distinct ? GAPS.CLOSE : inner, hanging: step, ...listGaps(at, 'EXPR_CALL'), commaGap: style.EXPR_CALL_SPACE_BEFORE_COMMA ? GAPS.CLOSE : GAPS.SHUT, align: args, isBase: !isSplit && !isLed && items.length + (order ? 1 : 0) + (hasMore ? 1 : 0) > 1, each, props });
      if (order && at.leaf && !at.has(close?.start ?? node.end)) {
        if (at.dialect !== 'postgresql') { const words = (own, end, gap) => at.until(own, end, { align: args, wrap, gap }), { commaGap, after } = listGaps(at, 'EXPR_CALL', GAPS.SHUT); for (const [index, item] of order.items.entries()) { if (index) at.until(box, order.commas[index - 1].end, { indent: step, gap: commaGap }); words(box, item.expression); at.node(item.expression, box, { align: args, wrap, gap: index ? after : undefined }); words(box, item.end); } words(box, close?.start); }
        else orderPart(at, box, order, { align: args, wrap });
      } }
    } else if (close) inMode(at, 'glued', undefined, () => plainly(node, box, at, close.start));
    if (columns !== undefined && close) columnsOf(at, box, node.definitions, columns, close.start, args, wrapOf(at, 'needed', true));
    if (close) { at.until(box, close.start, args.head || isRead ? { align: args } : undefined); at.take(box, { gap: inner, align: paren }); }
    // row_number() over (…): without arguments the next part never begins a line.
    while (at.leaf) behind(at, box, node, at.leaves[at.end - 1].end, () => (args.head || isRead || isSplit ? { align: args, wrap: wrapOf(at, 'needed'), ...props } : props));
  },
  // PARTITION BY stands beside the parenthesis, ORDER BY and the frame go on one step further to the right.
  over(node, box, at) {
    box.goesOn = true; const isOnLine = at.leaf.lines > 0; if (at.is('OVER')) at.take(box, { indent: box.kids.length ? at.step : 0 }); if (!at.sign('(')) return; const { order, frame, partition } = node, { step } = at, isBelow = at.leaf.lines > 0, isFlat = isBelow && isOnLine, own = at.open(box, { isNest: !isOnLine && (at.dialect === 'sqlserver' ? 'all' : at.dialect !== 'oracle'), indent: box.kids.length ? step : 0 }); at.take(own); let isFirst = true;
    // The parts stand below a parenthesis that begins a line, and otherwise one step to the right of the line.
    const open = (into = own, isUnder = isBelow) => { const part = at.open(into, { indent: isUnder ? 0 : step, gap: isFirst ? AS_WRITTEN : undefined }); part.goesOn = !isFlat || at.leaf?.lines > 0; isFirst = false; return part; };
    if (node.name) at.until(open(), node.name.end); if (partition?.length) { const props = { indent: isFlat && !at.leaf.lines || at.dialect === 'sqlserver' && (isBelow || at.leaf.lines) ? 0 : step }, part = open(); at.take(part); for (const item of partition) { at.until(part, item.start, props); at.node(item, part, props); } }
    let last = own, isUnder = isBelow; if (order) { const part = open(); if (NESTED_FRAME.has(at.dialect)) { last = part; isUnder = at.leaf.lines > 0 || isBelow; } orderPart(at, part, order, { indent: 0 }, isFlat && !at.leaf.lines); } if (frame) { const part = open(last, isUnder); framePart(at, part, frame.end, FLAT_FRAME.has(at.dialect) ? { indent: isBelow || at.leaf.lines ? 0 : step } : undefined); }
    if (!at.has(node.end - 1)) at.until(open(), node.end - 1); at.take(own, { gap: isFirst ? GAPS.SHUT : AS_WRITTEN, indent: isBelow ? 0 : step });
  }
};

/** The windows behind WINDOW: w as (partition by a order by b), … */
function windows(at, into, nodes) {
  const commas = []; for (let index = at.indexOf(nodes[0].start), next = 1; next < nodes.length; index++) { const leaf = at.leaves[index]; if (leaf.start >= nodes[next].own.start) next++; else if (leaf.text === ',') commas[next - 1] = leaf; }
  const each = ({ own, name, partition, order, frame, end }, box) => {
    box.goesOn = true; at.until(box, own.end); at.take(box); const group = at.open(box, { indent: at.step, isNest: true }), props = { indent: at.step * 2, wrap: wrapOf(at, 'needed', true) }; let isFirst = true; at.take(group, { indent: 0 });
    const part = (from, build) => { const block = at.open(group, { ...props, gap: isFirst ? AS_WRITTEN : undefined }); isFirst = false; if (build) build(block); else at.until(block, from); };
    if (name) part(name.end); if (partition?.length) part(0, block => flow(at, block, partition, partition.at(-1).end)); if (order) part(0, block => flow(at, block, sortsOf(order), order.end)); if (frame) part(0, block => { block.goesOn = true; framePart(at, block, frame.end); });
    at.until(group, end - 1, props); at.take(group, { gap: isFirst ? GAPS.SHUT : AS_WRITTEN, ...props });
  };
  commaList(at, into, nodes.map(node => ({ ...node, start: node.own.start })), commas, { wrap: Object.assign(wrapOf(at, 'needed'), { isHeld: true }), hanging: at.step, comma: commaPlace(at, 0, commas), isAlone: true, each, props: { isNear: true } });
}

rules.call = inBraces(rules.call); briefly(rules, ['call']);

module.exports = { rules, flow, inBraces, typed, windows, wordy };
