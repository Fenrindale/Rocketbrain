'use strict';

const { Align, Block, Column, GAPS, Wrap, gap } = require('./engine');
const { windows } = require('./calls');
const { FIRM, condition, element, sorts } = require('./conditions');
const { choiceOf, clause, commaList, commaPlace, cortege, elements, inMode, isBelow, isHung, isKept, newClauses, openingOf, inClause, wrapBy, wrapOf } = require('./lists');
const { AS_WRITTEN, chain, enclosed, hasTables, isBrief, isInset, isLines, isOver, isShort, isSpread, modeOf, outerMode, styleOf, subquery, wrapsOf } = require('./subqueries');
const { isLoose, names, relations } = require('./sources');
const { model } = require('./patterns');

// Queries: SELECT with its clauses, WITH and UNION. sources.js has the tables of a FROM, subqueries.js the queries within something else.

const PLACED = new Set(['TOP', 'ON']);
/** Where every part of an INTO may begin a line. */
const WORDED_INTO = new Set(['oracle', 'mysql', 'mariadb']);
const rules = {
  query(node, box, at) {
    // TABLE t as a statement: with its ORDER BY and LIMIT it is one line.
    if (node.body.kind === 'table-query' && !node.parent && !node.with) { box.goesOn = true; at.rest(box); return; }
    const build = () => { box.clauses = at.clauses; if (node.with) at.node(node.with, box); at.node(node.body, box); if (node.body.kind === 'union') apart(node.body.right, box, at, node.end); tail(node, box, at); };
    if (at.clauses) build(); else inMode(at, at.mode ?? 'lines', undefined, () => { at.clauses = newClauses(at); build(); });
  },
  union(node, box, at) {
    const { first, links } = chain(node, 'union'); at.node(first, box);
    let prior = first; for (const link of links) { apart(prior, box, at, link.token?.end ?? link.right.end); prior = link.right; let own = clause(at, box); own.goesOn = true; at.take(own); if (at.leaves[at.at]?.isComment && !at.has(link.right.start)) { apart(undefined, box, at); own = clause(at, box); own.goesOn = true; } if (at.is('DISTINCT')) { own = clause(at, box); own.goesOn = true; } at.until(own, link.right); apart(undefined, box, at); at.node(link.right, box); }
  },
  group(node, box, at) {
    // To the right, the words between the queries too, unless the first query has several lines.
    const own = clause(at, box, at.at && !at.clauses?.align || !isInset(at, node.query, node.start, node.end) || !at.at && node.parent?.kind === 'query' && !isBrief(at, node.start, node.parent.end) ? undefined : { indent: at.step }); enclosed(node.query, own, at); },
  'table-query'(node, box, at) { const own = clause(at, box); at.rest(own); },
  row(node, box, at) { while (at.leaf && !at.sign('(')) at.take(box); cortege(at, box, node.items, node.commas, { isTight: true, by: 'INSERT', isRow: true, wrap: wrapBy(at, 'INSERT_EL_WRAP'), comma: commaPlace(at, choiceOf(at, 'INSERT_EL_COMMA'), node.commas) }); },

  with(node, box, at) {
    const own = clause(at, box), words = new Align(), start = new Align(); own.goesOn = own.isAnchor = true; at.take(own, { align: start }); const isRecursive = !at.has(node.items[0].start); at.until(own, node.items[0], { align: words, indent: at.step, gap: isBelow(at, 'WITH_EL_LINE') ? GAPS.LINE : undefined }); const { shared } = at; at.shared = { opening: new Align(), content: new Align(), closing: new Align(), hasMore: node.items.length > 1 };
    const { items } = node, commas = items.map(item => item.comma).filter(Boolean), isMiddle = at.style.WITH_EL_COMMA === 3, isUnder = isBelow(at, 'WITH_EL_LINE'), comma = isMiddle || items.length < 2 ? 'end' : commaPlace(at, choiceOf(at, 'WITH_EL_COMMA'), commas), wraps = isMiddle ? {} : wrapsOf(at, 'WITH_EL_WRAP', own, items), { wrap } = wraps; if (at.style.WITH_ALIGN_AS) at.shared.as = new Column({ isTable: true }), at.shared.from = own;
    const isLed = comma === 'begin' || !at.style.QUERY_ALIGN_ELEMENTS; at.shared.isLed = isLed; at.shared.wrap = wrap;
    // Behind WITH RECURSIVE -- … the queries stand one step to the right.
    const isNoted = isRecursive && at.leaves[at.at]?.isLine && !at.leaves[at.at].lines; if (isNoted) { at.comments(own); own.isNear = true; }
    // Behind WITH RECURSIVE a first query with several lines goes below these words, if there are others.
    const isApart = isRecursive && !isNoted && items.length > 1 && comma === 'end' && !isMiddle && at.mode !== 'glued', isDropped = isApart && (at.breaksIn(items[0].start, items[0].end) || at.style.SUBQUERY_CONTENT > 1 || isSpread(at, items[0]));
    const each = isApart ? (item, into, index) => { if (!index) { if (isDropped) into.parent.gap = GAPS.LINE; else into.isAlone = at.style.SUBQUERY_OPENING < 2; } at.node(item, into); }
      // In the middle of a line the others count from its beginning.
      : isMiddle ? (item, into, index) => { const isWithin = index > 0 && !at.leaf.lines; if (isWithin) into.isNear = false; at.shared.isLed = isLed || isWithin; at.node(item, into); } : undefined;
    commaList(at, elements(at, own, isNoted ? { gap: GAPS.SPACE } : undefined, 'WITH_EL_LINE'), items, commas, { ...wraps, comma, owner: node, each, commaProps: comma === 'begin' && !isUnder && !isHung(at, 'WITH_EL_LINE') ? { gap: GAPS.TIGHT, wrap, align: start, shift: at.step - 1 } : undefined, ...inClause(at, comma, 'WITH_EL_LINE', comma === 'begin' ? undefined : { isNear: true }), ...(isDropped && !at.style.QUERY_ALIGN_ELEMENTS ? { hanging: at.step, props: { indent: 0 } } : undefined) }); at.shared = shared;
  },
  cte(node, box, at) {
    const name = new Align(), { style } = at; box.goesOn = true; at.take(box, { align: name }); if (node.columns) { names(at, box, node.columns, { gap: AS_WRITTEN, indent: at.step }); box.kids.at(-1).kids.at(-1).isFar = true; }
    const own = at.open(box, { gap: GAPS.CLOSE, indent: at.step, wrap: wrapOf(at, 'needed', true) }), { parent } = node, props = parent.items?.length === 1 && at.style.SUBQUERY_CONTENT < 2 && isBrief(at, parent.start, parent.end) && !isSpread(at, parent) ? undefined : openingOf(at, 'SUBQUERY'), shared = at.shared && !style.QUERY_ALIGN_ELEMENTS ? { ...at.shared, opening: undefined, content: new Align(), closing: new Align() } : at.shared, { opening, as, from, isLed, wrap } = shared ?? {}, isBelow = at.leaf?.lines > 0; own.set({ column: as, from, led: box }); at.until(own, node.open);
    // Where a setting moves them, all of them stand in the column of the first one, unless the elements have none.
    const extra = isInset(at, node.query, node.open.start, node.end) ? at.step : 0; if (!props) at.comments(own, { align: name, shift: at.step });
    // The places within the query are no part of this one: where one of them comes before what does not fit, AS stays in its line.
    const within = Object.assign(new Wrap('none'), { parent: wrap }); enclosed(node.query, props ? at.open(at.open(own, { within, ...props, isFar: true }), { align: opening }) : at.open(own, { within, ...(style.SUBQUERY_OPENING ? { gap: GAPS.ONE } : isLed ? { indent: (isBelow ? 0 : at.step) + extra } : { align: name, shift: at.step + extra }) }), at, true, shared);
  },

  select(node, box, at) {
    const { style } = at, { items } = node; at.style = styleOf(at, 'SELECT', node.start, node.token.end, items); const end = (items[0] ?? node.into ?? node.from ?? node.whereToken)?.start ?? node.end, own = clause(at, box, { isAnchor: !style.QUERY_ALIGN_ELEMENTS || style.QUERY_SECTION_1ST_WORD_ALIGN % 8 > 0 && isBelow(at, 'SELECT_EL_LINE') }); let place = end; for (let index = at.at; index < at.end && at.leaves[index].start < place; index++) if (PLACED.has(at.leaves[index].token?.upper)) place = at.leaves[index].start;
    // SELECT DISTINCT may have a break before ON.
    if (node.distinctOn?.length && at.next(2, 'ON') && at.after(2).lines) { at.words(own, at.after(2).start); at.take(own, { gap: GAPS.SPACE, indent: at.step }); } else at.words(own, place);
    if (!at.has(end)) at.take(own, { gap: GAPS.ONE, indent: at.step }); if (node.top?.count && at.sign('(')) { const gap = style.EXPR_SPACE_WITHIN_PARENTHESES ? GAPS.CLOSE : undefined; at.until(own, node.top.count, { indent: at.step }); at.node(node.top.count, own, { gap, indent: at.step }); if (at.sign(')')) at.take(own, { gap, indent: at.step }); } at.until(own, end, { indent: at.step });
    if (items.length) {
      const isWide = items.length > style.SELECT_KEEP_N_ITEMS_IN_LINE && (node.parent !== at.unfolded || at.unfolded === at.spread || at.breaksIn(node.parent.start, node.parent.end)) || at.breaksIn(node.token.end, items.at(-1).end) || (style.SUBQUERY_CONTENT > 1 ? items : items.slice(0, -1)).some(item => isSpread(at, item)) || isFull(at, node.start, items.at(-1).end); const isStar = !items[0].expression?.parts?.length && items[0].expression?.kind === 'star' && !style.SELECT_ASTERISK_REGULAR || isAlone(at, node), isEach = isWide || isBelow(at, 'SELECT_EL_LINE') && !isAlone(at, node), isStaying = !isEach && at.mode !== 'glued' && style.SELECT_EL_WRAP === 1 && isBrief(at, node.start, items.at(-1).end) && !isSpread(at, items.at(-1)); at.names = style.SELECT_ALIGN_AS && style.SELECT_EL_WRAP !== 3 && !isStaying ? { as: new Column({ isPlain: true }), alias: new Column({ isPlain: true }) } : undefined;
      const isApart = style.SELECT_NEW_LINE_AFTER_ALL_DISTINCT && isWide && own.kids.filter(kid => !kid.isComment).length > 1, list = isApart && !isBelow(at, 'SELECT_EL_LINE') ? at.open(own, { gap: GAPS.LINE, indent: own.kids.reduce((sum, { isComment, size }) => isComment ? sum + size + 1 : sum, BEHIND_SELECT) }) : elements(at, own, undefined, isStar ? undefined : 'SELECT_EL_LINE'), comma = node.items.length < 2 ? 'end' : commaPlace(at, choiceOf(at, 'SELECT_EL_COMMA'), node.commas);
      const sides = at.names && isEach ? sidesOf(at, items, own) : undefined; inMode(at, isStaying ? 'glued' : at.mode, at.clauses, () => { const wraps = style.SELECT_EL_WRAP === 1 ? { wrap: wrapOf(at, items.length > 1 && isEach ? 'always' : 'chop') } : wrapsOf(at, 'SELECT_EL_WRAP', own, items); commaList(at, list, items, node.commas, { ...wraps, each: (item, block) => { if (item !== items.at(-1)) block.chops = wraps.wrap; if (sides) beside(at, item, block, comma, sides); at.node(item, block); }, noteColumn: sides?.values && { isPlain: true }, comma, isMoved: choiceOf(at, 'SELECT_EL_COMMA') > 0, ...inClause(at, comma, 'SELECT_EL_LINE', { isNear: true }), ...(sides?.values && comma === 'begin' && !items[0].equals ? { commaProps: { gap: GAPS.TIGHT, wrap: wraps.wrap, align: own.align, shift: (isBelow(at, 'SELECT_EL_LINE') ? at.step : own.kids.reduce((sum, { size, isComment }) => isComment || !size ? sum : sum + size + 1, 0)) - 2 } } : undefined) }); }); at.names = undefined; if (isApart) own.isAnchor = true;
    }
    at.style = style;
    const parts = [node.into, node.from, node.where, ...node.connect ?? [], node.group, node.having, node.qualify].filter(part => part && at.leaf && part.start >= at.leaf.start).sort((a, b) => a.start - b.start);
    for (const part of parts) {
      if (part === node.having && !node.group && at.dialect === 'sqlite') { at.until(box, part); at.node(part, box); } else if (part.kind === 'from' || part.kind === 'group-by') { others(node, box, at, part); at.node(part, box); }
      else if (part === node.into) { if (at.dialect === 'sqlite' || at.dialect === 'h2') at.until(box, part.end); else at.node(part, box, undefined, at.isInBlock || WORDED_INTO.has(at.dialect) ? undefined : rules.into); } else if (part === node.qualify) at.until(box, part.end); else condition(at, box, part);
    }
    others(node, box, at);
  },
  // The AS of a list stands in one column, and so do the names behind it. In a = b.c of SQL Server the = does.
  item(node, box, at) {
    const { expression } = node, { names: columns } = at; at.names = undefined; box.goesOn = true; if (node.target) { at.until(box, expression); at.node(expression, box); } else if (node.equals) {
      at.take(box); at.take(box, { gap: AS_IT_IS, column: columns?.equals, from: box }); at.node(expression, box, { gap: AS_IT_IS, indent: at.step, column: columns?.values, from: box });
    } else element(at, expression, box);
    if (node.as) at.take(box, { column: columns?.as, from: box }); if (node.alias) { if (node.expression?.end === node.alias.start) at.leaf.isApart = true; at.take(box, { column: columns?.alias, from: box }); } at.names = columns;
  },
  into(node, box, at) {
    while (at.is('BULK', 'COLLECT')) at.take(box, { gap: GAPS.ONE }); const own = clause(at, box), targets = node.targets ?? []; own.goesOn = true; at.words(own, targets[0] ?? node.table); const place = at.leaf?.lines && isKept(at, 'INSERT_TABLE_EL_LINE') ? { gap: GAPS.NEXT } : undefined;
    if (targets.length) commaList(at, elements(at, own, place, 'INSERT_TABLE_EL_LINE'), targets, undefined, { wrap: wrapOf(at, 'needed'), align: null });
    else if (node.table) at.node(node.table, elements(at, own, place, 'INSERT_TABLE_EL_LINE'));
  },
  from(node, box, at) {
    const { style } = at; at.style = styleOf(at, 'FROM', node.start, node.start + 4, node.items); const own = clause(at, box), [item] = node.items; at.take(own); let first = item; while (first?.kind === 'join') first = first.left;
    // On a line of its own, be it because of a comment, a short query stands one step further to the right.
    const note = at.leaves[at.at], isNoted = note?.isComment && !note.isLine && at.leaf?.lines > 0;
    const list = elements(at, own, item?.kind === 'table-function' && !item.alias && !(at.dialect === 'oracle' && at.is('TABLE')) || item?.kind === 'table' && isLoose(at, item) ? { gap: GAPS.CLOSE, ...(style.QUERY_ALIGN_ELEMENTS || isBelow(at, 'FROM_EL_LINE') ? undefined : { indent: 0 }) } : undefined, 'FROM_EL_LINE'), isFurther = (isBelow(at, 'FROM_EL_LINE') || isNoted) && first?.kind === 'derived' && first.open?.start === first.start && isInset(at, first.query, first.start, first.queryEnd);
    relations(node, isFurther ? at.open(list, { indent: at.step }) : list, at); at.style = style;
  },
  'group-by'(node, box, at) { sorts(node, box, at); },
  'order-by'(node, box, at) { sorts(node, box, at); },
  sort(node, box, at) { element(at, node.expression, box, { isNear: true }); at.rest(box); },
  limit(node, box, at) { const own = clause(at, box); at.words(own); },

};

/** The columns of a list with a = b.c: the names, the = and, if one of the others has an AS or a name behind it, all the values. */
function sidesOf(at, items, own) {
  if (!items.some(({ equals }) => equals)) return undefined; own.align ??= new Align(); Object.assign(at.names, { equals: new Column({ isPlain: true }), values: items.some(({ equals, target, alias }) => alias && !equals && !target) ? new Column({ isPlain: true }) : undefined }); return { names: items[0].equals ? new Align() : own.align, shift: items[0].equals ? 0 : at.step, values: at.names.values };
}
/** Puts an element of such a list into its column. */
function beside(at, { equals }, block, comma, { names, shift, values }) {
  const indent = isBelow(at, 'SELECT_EL_LINE') ? 0 : at.step; if (values && !equals) Object.assign(block, { align: undefined, indent: comma === 'begin' ? block.indent : indent, column: values, from: block }); else if (equals && comma !== 'begin' && (values && shift || !at.style.QUERY_ALIGN_ELEMENTS)) Object.assign(block, { align: names, shift, indent });
}
/** Nothing, a blank or a break, as it is written. */
const AS_IT_IS = gap(0, 1, 0, true, 0);
/** A short SELECT without any other clause stays on its line. */
const isAlone = (at, node) => !(isBelow(at, 'SELECT_EL_LINE') && node.parent?.parent?.kind === 'insert' || node.into || node.from || node.where || node.group || node.having || node.qualify || node.connect?.length || node.parent?.with) && node.parent?.kind !== 'union' && !at.breaksIn(node.start, node.end) && !isFull(at, node.start, node.end);
/** Where the elements stand that a setting puts below SELECT DISTINCT or SELECT TOP 5. */
const BEHIND_SELECT = 'select '.length;
/** WINDOW, WITH ROLLUP and what else stands between the clauses of a SELECT. */
function others(node, box, at, before) {
  while (at.leaf && !(before && at.has(before.start))) {
    if (node.model && at.has(node.model.start) && !at.has(node.model.end)) { model(at, box, node.model.end); continue; }
    if (at.is('WINDOW') && !WITHOUT_WINDOW.has(at.dialect)) { const own = clause(at, box); at.take(own); if (node.windows?.length) windows(at, elements(at, own), node.windows); at.until(own, before); if (before) return; continue; }
    const own = at.is('WITH') && WITH_ROLLUP.has(at.dialect) ? clause(at, box) : box; own.goesOn = own !== box; at.take(own); while (at.leaf && !(before && at.has(before.start)) && !at.is('WINDOW')) at.take(own);
  }
}
const WITHOUT_WINDOW = new Set(['oracle', 'sqlserver']), WITH_ROLLUP = new Set(['mysql', 'mariadb', 'postgresql', 'sqlserver']), WITHOUT_LIMIT = WITHOUT_WINDOW, WITH_OFFSET = new Set(['postgresql', 'oracle', 'h2', 'sqlserver']), UPDATE_BELOW = new Set(['mysql', 'mariadb', 'sqlserver']);

/** The comments behind the words of a set operation, or behind a query in parentheses when its set operation goes on, are a line of their own. */
function apart(query, box, at, end = Infinity) {
  const leaf = at.leaves[at.at]; if (leaf?.isComment && leaf.start < end && (!query || query.kind === 'group' && !leaf.lines)) at.comments(box.add(new Block({ wrap: at.clauses?.wrap, align: at.clauses?.align })));
}

/** What stands behind the branches of a query. */
function tail(node, box, at) {
  if (node.body.kind === 'group' && !at.breaksIn(node.body.end, node.end)) { hints(at, box); return; } const parts = [node.order, ...node.limits ?? [], ...node.locking ?? [], node.into, node.output].filter(Boolean).sort((a, b) => a.start - b.start); let limits;
  for (const part of parts) {
    if (part.kind === 'limit') {
      if (!limits && (part.word === 'LIMIT' ? !WITHOUT_LIMIT.has(at.dialect) : part.word === 'OFFSET' ? WITH_OFFSET.has(at.dialect) : at.dialect === 'sqlserver')) { limits = clause(at, box); at.take(limits); }
      const isFirm = !(part.word === 'FETCH' && at.dialect === 'sqlserver'), end = at.leaves[at.indexOf(part.end) - 2]?.text.toUpperCase() === 'WITH' ? at.leaves[at.indexOf(part.end) - 2].start : part.end;
      // Where a dialect has no such clause, the words stay behind those before them.
      if (!limits) spoken(at, box, end); else { if (!isFirm) at.take(limits, { gap: GAPS.ONE }); const values = [part.offset, part.count]; while (!at.has(end)) { const value = values.find(item => item && at.leaf.start === item.start), props = { gap: at.sign(',') || at.leaves[at.at - 1].text === ',' ? FIRM : value && isFirm && !at.leaf.blanks && !at.leaf.lines && at.sign('(') ? GAPS.NONE : isFirm ? GAPS.ONE : GAPS.SPACE, indent: at.step }; if (value) at.node(value, limits, props); else at.take(limits, props); } }
      if (!at.has(part.end)) { const own = clause(at, box); own.goesOn = true; at.until(own, part.end); } continue;
    }
    if (part.kind === 'order-by') at.node(part, box, { isOuter: node.body.kind === 'union' }); else if (part.kind === 'into') at.node(part, box, undefined, at.isInBlock || WORDED_INTO.has(at.dialect) ? undefined : rules.into);
    else if (part.kind === 'for-output') { const own = clause(at, box); at.take(own); while (!at.has(part.end)) at.take(own, { gap: FIRM }); }
    else if (!UPDATE_BELOW.has(at.dialect)) { const own = at.open(box, { indent: at.step, align: at.clauses?.align, shift: at.step, gap: limits ? GAPS.ONE : undefined }); own.goesOn = true; at.until(own, part.end); }
    else { let own = limits ? clause(at, box, { isOuter: true }) : at.open(box, { indent: at.step, align: at.clauses?.align, shift: at.step }); at.take(own); if (at.is('UPDATE') || limits && at.is('SHARE')) { own = clause(at, box); own.goesOn = true; at.until(own, part.end); } else spoken(at, box, part.end); }
  }
  hints(at, box);
}
/** Words that begin no clause: each of them may begin a line, one step to the right of the clauses. */
function spoken(at, box, end) { at.until(box, end, { indent: at.step, align: at.clauses?.align, shift: at.step }); }
/** The end of a statement: OPTION (…) of SQL Server has a line of its own. */
function hints(at, box) { if (at.dialect === 'sqlserver') { while (at.leaf && !(at.is('OPTION') && at.after()?.text === '(')) at.take(box); if (at.leaf) { const own = clause(at, box); own.goesOn = true; at.rest(own); } } at.rest(box); }
/** Whether the list of a query is too long for its line. */
const isFull = (at, from, to) => isOver(at, from, to, 120);

module.exports = { rules, AS_WRITTEN, chain, choiceOf, condition, element, enclosed, hasTables, hints, isLines, isShort, modeOf, names, outerMode, relations, sorts, subquery };
