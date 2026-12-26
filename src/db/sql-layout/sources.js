'use strict';

const { typed } = require('./calls');
const { Align, Column, GAPS } = require('./engine');
const { choiceOf, clause, commaList, commaPlace, cortege, inClause, isBeforeBreak, isBelow, notes, wrapOf } = require('./lists');
const { AS_WRITTEN, chain, enclosed, isBrief, isInset, subquery, wrapsOf } = require('./subqueries');
const { recognize } = require('./patterns');

// What stands in a FROM: tables, queries, calls, and the joins between them.

const rules = {
  table(node, box, at) {
    box.goesOn = true; if (at.is('ONLY') && at.dialect === 'postgresql') { const align = new Align(); at.take(box, { align }); at.signOf(box, '(', { gap: GAPS.TIGHT, align }); } at.until(box, node.named ?? node.parts.at(-1).end); if (at.sign('*')) at.take(box, { gap: AS_WRITTEN, indent: at.step });
    if (at.is('PARTITION') && MYSQL.has(at.dialect)) { const own = at.open(box, { indent: at.step }); at.take(own); while (at.leaf && at.leaves[at.at - 1].text !== ')') at.take(own, { indent: at.step, isFar: true }); }
    alias(node, box, at); if (at.is('USE', 'FORCE', 'IGNORE') && MYSQL.has(at.dialect)) { while (at.leaf) indexHint(at, box); return; } if (at.is('WITH') && at.after()?.text === '(') { if (hasHintClause(at, node)) hintClause(at, box); else tableHints(at, box, node); return; } if (at.is('TABLESAMPLE')) { const own = at.open(box, { indent: at.step }); own.goesOn = true; at.rest(own); } else if (at.dialect === 'oracle' && !node.alias) at.rest(box, { indent: at.step }); },
  derived(node, box, at) {
    if (node.source && node.query.kind === 'unknown') { at.node(node.source, box); recognize(at, box, node.query.end); alias(node, box, at); return; } box.goesOn = true; at.until(box, node.open ?? node.query); const { body } = node.query; if (node.open && body?.kind === 'group' && body.end === node.query.end) at.node({ kind: 'subquery', query: node.query, start: node.open.start, end: at.leaves[at.indexOf(node.query.end)]?.end ?? node.query.end }, box); else if (node.open && at.leaves[at.at - 1]?.token?.upper === 'LATERAL') lateral(node.query, box, at); else if (node.open) enclosed(node.query, box, at, at.isFreeTable || at.isOnlyJoin && at.style.FROM_ONLY_JOIN_INDENT > 0); else subquery(node.query, box, at); alias(node, box, at);
  },
  nested(node, box, at) { const { isInline, aliases } = at; at.isInline = true; at.aliases = undefined; at.take(box); at.node(node.inner, box, { gap: GAPS.TIGHT, indent: at.step }); at.take(box, { gap: GAPS.TIGHT, indent: at.step }); Object.assign(at, { isInline, aliases }); box.goesOn = true; },
  'table-function'(node, box, at) {
    const { definitions, call } = node; box.goesOn = true; at.until(box, call);
    // TABLE (f(a)) of Oracle is no call.
    if (at.dialect === 'oracle' && at.is('TABLE') && call.items?.length === 1) { box.isNear = true; const props = { gap: GAPS.TIGHT, indent: at.step }; at.take(box); at.take(box, { indent: at.step }); at.node(call.items[0], box, props); at.take(box, props); }
    else at.node(call, box, box.kids.length ? { indent: at.step } : undefined); if (!definitions?.length) { alias(node, box, at, node.lateral ? GAPS.SPACE : GAPS.ONE); return; }
    // OPENJSON (…) WITH (a int '$.a', b int) of SQL Server.
    if (at.is('WITH')) { typed(at, at.open(box, { behind: at.leaves[at.indexOf(call.open.start)], wrap: wrapOf(at, 'needed', true) }), definitions, at.leaves[at.indexOf(definitions.at(-1).end)]?.end); alias(node, box, at); return; }
    // as x(a int, b text): the columns are laid out as those of a table, but on their line.
    while (at.leaf && !at.sign('(')) at.take(box, { gap: at.leaves[at.at - 1].token?.upper === 'AS' ? GAPS.ONE : undefined }); const own = at.open(box, { gap: AS_WRITTEN, indent: at.step }), open = at.take(own), list = at.open(own, { gap: GAPS.TIGHT, behind: open }), align = new Align();
    for (const item of definitions) { at.until(list, item, { gap: GAPS.NONE }); if (!item.type || !item.name) { at.node(item, list, { align }); continue; } const own = at.open(list, { align, isNear: item === definitions[0] }), props = { indent: at.step }; at.until(own, item.type, props); at.node(item.type, own, props); at.until(own, item.end, props); } at.rest(own, { indent: at.step });
  },
  // The first table, the words of a JOIN, its table and its ON are four parts beside each other: an ON that begins a line stands below the table.
  /** t PIVOT (sum(a) FOR b IN (1, 2)) x. */
  pivot(node, box, at) {
    // It stands below its table or a step to the right of the line. The table of a join has it below only with the setting for these.
    const { step, style } = at, { parent } = node, isJoined = parent?.kind === 'join' && parent.left !== node, isNamed = parent?.kind === 'join' || node.alias && !(at.dialect === 'oracle' && at.leaves[at.indexOf(node.alias.start) - 1].text.toUpperCase() === 'AS'), isUnder = isJoined ? style.FROM_ALIGN_JOIN_TABLES : isNamed && style.QUERY_ALIGN_ELEMENTS && !at.isLed && !(at.isOnlyJoin && style.FROM_ONLY_JOIN_INDENT > 0), props = { indent: step, isFar: !isUnder }, next = { indent: step }; box.isNest = true; if (isUnder) box.isNear = true; at.node(node.source, box); at.until(box, undefined, props, '('); at.take(box, { gap: GAPS.SPACE, ...props });
    if (!node.values?.length || !node.over || !node.names?.length) { at.rest(box, props); return; }
    // The values, FOR with its names and IN with its list are three parts, and in each of them all but the first word goes one step further.
    const list = (into, items) => items.forEach((item, index) => { at.until(into, item, next); at.node(item, into, index || into.kids.length ? { gap: index ? AS_WRITTEN : GAPS.TIGHT, ...next } : undefined); });
    const values = at.open(box, { gap: GAPS.TIGHT, ...props }); list(values, node.values); const over = at.open(box, props); at.take(over); const isTuple = node.over.kind === 'tuple' && at.sign('('); if (isTuple) { at.take(over, next); list(over, node.over.items); at.until(over, node.over.end, { gap: GAPS.TIGHT, ...next }); } else at.node(node.over, over, next);
    const names = at.open(box, props); at.take(names); at.until(names, undefined, next, '('); at.take(names, { gap: GAPS.SPACE, ...next }); list(names, node.names); at.until(names, undefined, next, ')'); at.take(names, { gap: GAPS.TIGHT, ...next }); at.until(box, undefined, props, ')'); at.take(box, { gap: GAPS.TIGHT, ...props }); at.rest(box, { gap: GAPS.ONE });
  },
  join(node, box, at) {
    const { style, step, isInline } = at, { first, links } = chain(node, 'join'), choice = style.FROM_EL_LINE < 0 ? style.QUERY_EL_LINE : style.FROM_EL_LINE, tables = new Align(), joins = new Align(), wrap = isInline ? undefined : wrapOf(at, 'always', true), column = style.FROM_ALIGN_JOIN_TABLES && !isInline ? new Column({ isTable: true }) : undefined; at.node(first, box, { align: tables, isNear: !at.isLed });
    // Where the joins are below FROM, only if they are all that it has.
    const below = !isInline && at.isOnlyJoin && style.FROM_ONLY_JOIN_INDENT > 0 ? { indent: style.FROM_ONLY_JOIN_INDENT === 1 ? step : 0, isFar: true } : { align: tables, shift: style.FROM_INDENT_JOIN ? step : 0 };
    // Where the elements have no column a table on a line of its own begins that line.
    const isFree = choice !== 101 && (!style.QUERY_ALIGN_ELEMENTS || at.isLed || Boolean(below.isFar)); let joined;
    const lay = (link, isLast, isFirst) => {
      if (link.comma) { at.take(box, { gap: GAPS.TIGHT }); at.node(link.right, box, { align: tables }); return; } partitioned(at, box, { align: tables, shift: step });
      // The original does not know STRAIGHT_JOIN as a join: it and its table stay where they are, and ON stands below the table before it.
      if (!isInline && choice !== 1) notes(at, box, undefined, undefined, true); if (!isInline) at.comments(box, (!isFirst || choice !== 1) && at.leaves[at.at]?.lines ? { indent: choice === 0 && at.isOnlyJoin ? step * 2 : step, isFar: true } : at.leaves[at.at]?.lines || !at.clauses?.align ? below : { align: at.clauses.align }); const isStraight = at.leaf.token.upper === 'STRAIGHT_JOIN', beside = isStraight && !isInline ? joined || below.isFar || !style.QUERY_ALIGN_ELEMENTS || at.isLed ? { indent: step, isFar: true } : { align: tables, shift: step } : undefined, place = at.open(box, isInline ? { indent: step } : beside ?? { wrap: style[isFirst ? 'FROM_WRAP_JOIN_1' : 'FROM_WRAP_JOIN_2'] ? wrap : undefined, ...below }), words = isInline || isStraight || !style.FROM_WRAP_JOIN_1 && (below.isFar || !style.QUERY_ALIGN_ELEMENTS) ? place : at.open(place, { align: joins }), under = new Align(), upon = beside ? joined ?? tables : under; if (!beside) joined = under; joinWords(at, words, link.right, isInline ? undefined : { align: joins }, tables); const isNoted = Boolean(at.leaves[at.at]?.isComment) || isBeforeBreak(at), isUnder = isNoted && !isInline && at.leaves[at.at].lines > 0 && at.leaves[at.at].isComment, isLate = isNoted && !at.leaves[at.at].lines; if (isUnder) at.leaves[at.at].isLoose = true; if (isNoted) at.comments(box, isUnder ? { align: tables } : isLate ? undefined : { indent: step }); const isShortQuery = link.right.kind === 'derived' && link.right.open?.start === link.right.start && isInset(at, link.right.query, link.right.open.start, link.right.queryEnd), more = (isShortQuery ? step : 0) + (isBelow(at, 'FROM_EL_LINE') || choice === 0 ? step : 0);
      const right = at.open(box, { ...(beside ?? (isUnder ? { align: tables, shift: step } : isInline || isNoted ? { indent: step } : isFree ? { isFar: true, indent: more } : { align: tables, shift: more, indent: choice === 0 ? step : 0 })), isCounted: choice === 0 });
      // t JOIN u JOIN v ON … ON …: the second JOIN stands beside the first one.
      if (link.right.kind === 'join') { const inner = chain(link.right, 'join'); at.node(inner.first, right, { align: under }); inner.links.forEach((item, index) => lay(item, index === inner.links.length - 1, false)); } else at.node(link.right, right, { align: under, column, from: column && box, led: place, isNear: Boolean(column) }); partitioned(at, right);
      // Behind a name in brackets ON stays in the line.
      if (link.on || link.using) { const isStaying = isInline ? !isLast : !style.FROM_WRAP_ON && isBrief(at, link.right.start, link.end, link.right.alias && at.leaves[at.indexOf(link.right.alias.start) - 1].text.toUpperCase() !== 'AS' ? 73 : 72), on = at.open(link.right.kind === 'join' || isInline && !isLast ? box : right, { gap: style.FROM_WRAP_ON ? undefined : at.leaves[at.at - 1]?.text.endsWith(']') ? GAPS.ONE : GAPS.CLOSE, wrap: isStaying || link.using && at.dialect === 'h2' ? undefined : wrapOf(at, style.FROM_WRAP_ON ? 'always' : 'needed', style.FROM_WRAP_ON), ...(isInline && !isLast ? { indent: step } : placeOf(at, isInline ? undefined : beside ? upon : joins, isInline ? tables : upon)) }); if (link.on) at.until(on, link.on); else { if (at.dialect === 'h2') on.set({ gap: GAPS.ONE }); at.take(on); at.until(on, link.using[0], { indent: step }, '('); } if (link.on) { at.comments(on, at.leaves[at.at]?.lines ? { indent: step } : undefined); at.node(link.on, style.FROM_PLACE_ON === 11 || style.FROM_PLACE_ON === 12 ? box : on, { indent: step }); } else names(at, on, link.using, { indent: step, gap: GAPS.CLOSE }); at.until(on, link.end, { indent: step }); }
    }; links.forEach((link, index) => lay(link, index === links.length - 1, !index));
  }
};

/** LEFT OUTER JOIN. A comment among these words divides them for the original: the word behind it begins a line. */
function joinWords(at, box, right, props, tables) {
  if (!props) { at.words(box, right); return; } at.take(box); while (at.leaf && !at.has(right.start)) { const isNoted = at.leaves[at.at].isComment; if (isNoted) at.comments(box, at.leaves[at.at].lines ? { align: tables } : undefined); at.take(box, isNoted ? { gap: GAPS.NEXT, ...props } : { gap: GAPS.ONE }); }
}
/** PARTITION BY (a, b) of Oracle behind the table of an outer join. */
function partitioned(at, box, place = { indent: at.step, isFar: true }) {
  if (!at.is('PARTITION') || !at.next(1, 'BY')) return; const own = at.open(box, place), props = { indent: at.step }; at.take(own); let depth = 0;
  do { if (at.sign('(')) depth++; else if (at.sign(')')) depth--; at.take(own, at.sign(',') ? { ...props, gap: GAPS.TIGHT } : props); } while (at.leaf && (depth || at.leaves[at.at - 1].text !== ')'));
}

/** Where the setting puts an ON that begins a line: below JOIN, one or two steps to the right of the line, below the table or a step to the right of it. */
function placeOf(at, join, table) {
  const { step } = at; switch (at.style.FROM_PLACE_ON) { case 10: return join ? { align: join } : { isFar: true }; case 11: return { indent: step, isFar: true }; case 12: return { indent: step * 2, isFar: true }; case 21: return { align: table, shift: step }; default: return { align: table }; }
}

/** What gets no other name and is no table alone: a call, a pivot, and in Oracle also ONLY (t) and t SAMPLE (1). No line begins with it because of the list, and nothing stands below it. */
function isLoose(at, { kind, alias, source, parts, start, end, definitions }) {
  if (alias) return false; const isOracle = at.dialect === 'oracle';
  return kind === 'table-function' ? !(isOracle && at.leaves[at.indexOf(start)].token.upper === 'TABLE') && !(at.dialect === 'postgresql' && definitions?.length) : kind === 'pivot' || kind === 'derived' ? source !== undefined && (isOracle || at.dialect === 'sqlserver') : isOracle && kind === 'table' && at.leaves[at.indexOf(end) - 1].start > parts.at(-1).start && at.leaves[at.indexOf(end) - 1].text !== '*' && at.leaves[at.indexOf(parts.at(-1).end)]?.text !== '@';
}
/** The tables behind FROM, UPDATE or USING. */
function relations(node, box, at) {
  // Behind hints that are a clause the other tables stay on that line.
  const hinted = at.dialect === 'sqlserver' ? node.items.findIndex(item => hasHintClause(at, item)) : -1, isBehindHints = item => hinted >= 0 && node.items.indexOf(item) > hinted;
  const { aliases, isOnlyJoin, isLed, isFreeTable } = at, isFree = !at.style.QUERY_ALIGN_ELEMENTS && !at.isInline && !at.style.FROM_ALIGN_ALIASES; at.isOnlyJoin = node.items.length === 1; at.aliases = at.style.FROM_ALIGN_ALIASES ? { as: new Column({ isTable: true }), alias: new Column({ isTable: true }), from: box } : undefined; const first = node.items.findIndex(item => !isLoose(at, item)), comma = commaPlace(at, choiceOf(at, 'FROM_EL_COMMA'), first > 0 ? node.commas?.slice(first) : first ? [] : node.commas); at.isLed = comma === 'begin' && node.items.length > 1; commaList(at, box, node.items, node.commas, { ...(at.isInline ? undefined : wrapsOf(at, 'FROM_EL_WRAP', box, node.items)), comma, owner: node, isLoose: item => isLoose(at, item) || isBehindHints(item), ...inClause(at, comma, 'FROM_EL_LINE'), each: (item, into, index) => { at.isFreeTable = isFree && !index; at.node(item, into, { indent: isFree && index && !at.isLed && item.open?.start === item.start && item.query && isInset(at, item.query, item.open.start, item.queryEnd) ? at.step : 0, isNear: !at.isLed && (!index || into.align !== undefined) && item.kind !== 'join' && !((item.kind === 'table' || item.kind === 'table-function') && isLoose(at, item)) }); } }); Object.assign(at, { aliases, isOnlyJoin, isLed, isFreeTable });
}

/** A query behind LATERAL. Unlike the others it keeps the breaks and the blanks beside its parentheses. */
function lateral(query, box, at) {
  at.take(box, { gap: GAPS.CLOSE, indent: at.step }); const isBelow = at.leaf.lines > 0 || at.leaf.isComment, own = at.open(box, isBelow ? { gap: GAPS.SHUT, indent: at.step } : { gap: AS_WRITTEN });
  subquery(query, at.open(own, { align: new Align() }), at, true); at.take(box, { gap: AS_WRITTEN, indent: at.step });
}
/** Whether several hints stand behind a table of a FROM. Of these the original makes a clause of the query, unless the table has joins. */
function hasHintClause(at, { parent, start, end }) {
  if (at.dialect !== 'sqlserver' || parent?.kind !== 'from') return false; let index = at.indexOf(start); const last = at.indexOf(end); while (index < last && at.leaves[index].token?.upper !== 'WITH') index++;
  for (; index < last; index++) if (at.leaves[index].text === ',') return true; return false;
}
function hintClause(at, box) { const own = clause(at, box); own.goesOn = true; at.take(own); while (at.leaf) at.take(own, at.leaves[at.at - 1].text === ',' ? { gap: GAPS.ONE } : undefined); }
/** The blanks in the parentheses of hints. */
const blanksOf = ({ style }) => ({ commaGap: style.CORTEGE_SPACE_BEFORE_COMMA ? GAPS.ONE : GAPS.NONE, after: style.CORTEGE_SPACE_AFTER_COMMA ? undefined : GAPS.SHUT, inner: style.CORTEGE_SPACE_WITHIN_PARENTHESES ? GAPS.ONE : undefined });
/** USE INDEX FOR JOIN (a, b) of MySQL. */
function indexHint(at, box) {
  const own = at.open(box, { indent: at.step }), props = { indent: at.step, isFar: true }, align = new Align(), { inner, commaGap, after } = blanksOf(at); at.take(own); while (at.leaf && !at.sign('(')) at.take(own, props); if (!at.leaf) return;
  const open = at.take(own, props), list = at.open(own, { gap: inner, behind: open }); while (at.leaf && !at.sign(')')) at.take(list, at.sign(',') ? { gap: commaGap } : { align, gap: list.kids.length ? after : undefined }); if (at.leaf) at.take(own, { ...props, gap: inner }); if (at.sign(',')) at.take(own, props);
}
const MYSQL = new Set(['mysql', 'mariadb']);
/** WITH (NOLOCK, INDEX (a)) of SQL Server. */
function tableHints(at, box, node) {
  // An element of a list that a comma follows: what stands behind the hints goes on below the clause.
  let to = at.at, depth = 0; while (at.leaves[to] && !((at.leaves[to].text === ')' || at.leaves[to].text === ',') && depth === 1)) { if (at.leaves[to].text === '(') depth++; else if (at.leaves[to].text === ')') depth--; to++; } if (at.leaves[to]?.text === ',' && node.parent?.kind === 'from' && at.clauses) box = clause(at, box);
  const { inner, commaGap, after } = blanksOf(at); at.take(box); const open = at.take(box), own = at.open(box, { gap: inner }), list = at.open(own, { behind: open }), align = new Align(); own.goesOn = list.goesOn = true; depth = 0; let isFirst = true;
  while (at.leaf && !(at.sign(')') && !depth)) { if (at.sign('(')) depth++; else if (at.sign(')')) depth--; const isComma = at.sign(',') && !depth, gap = at.sign(',') ? commaGap : at.sign(')') || at.leaves[at.at - 1].text === '(' ? list.kids.length ? inner : undefined : at.leaves[at.at - 1].text === ',' ? after : undefined; at.take(list, isComma || !isFirst ? { gap } : { align, gap }); isFirst = isComma; } at.take(own, { gap: at.leaves[at.at - 1].text === ')' ? undefined : inner, indent: at.step });
}

/** The names of columns in parentheses. */
function names(at, box, tokens, props) { const own = at.open(box, props); cortege(at, own, tokens, undefined, { opening: undefined, each: (token, into) => at.until(into, token.end) }); }
/** What stands behind a table: as t(a, b), and the hints. */
function alias(node, box, at, gap = GAPS.ONE) {
  const { aliases } = at;
  if (node.alias) { if (aliases && at.is('AS')) at.take(box, { column: aliases.as, from: aliases.from }); at.until(box, node.alias.start); at.take(box, { gap, column: aliases?.alias, from: aliases?.from }); } const list = node.columns ?? node.definitions; if (list?.length && list[0].start >= (at.leaf?.start ?? Infinity)) { at.until(box, list[0], undefined, '('); if (node.columns) names(at, box, list, { gap: AS_WRITTEN, indent: at.step }); }
}

module.exports = { isLoose, rules, names, relations };
