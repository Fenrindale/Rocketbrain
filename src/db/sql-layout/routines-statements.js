'use strict';

const { plainly } = require('./builder');
const { Align, GAPS, Wrap } = require('./engine');
const { body: elementsOf, columnsOf } = require('./definitions');
const { areShort, clause, inMode, wrapOf } = require('./lists');
const { condition } = require('./queries');
const { isLong, looped, statements } = require('./routines-blocks');
const { part } = require('./routines-heads');
const { CHANGES, cursor, last, line, onto, queryIn } = require('./routines-lines');
const { AS_WRITTEN } = require('./subqueries');

// The statements in the blocks of PostgreSQL and Oracle that have a layout of their own. A break inside of them stays, without blank lines, and what follows it stands one or two steps to the right.

/** The width of a line, and that of a node on one. */
const MARGIN = 120, widthOf = (at, node) => { let sum = 0; for (let index = at.indexOf(node.start); at.leaves[index]?.start < node.end; index++) sum += at.leaves[index].size + (at.leaves[index].blanks || at.leaves[index].lines ? 1 : 0); return sum; };

/** ELSE and END CASE behind the last statement: without a blank where the text has none. */
const FOLLOWING = { ...GAPS.SPACE, min: 0 };
/** The same from one place to another. */
const lengthOf = (at, start, end) => widthOf(at, { start: at.leaves[at.indexOf(start)].start, end });
/** How far the last field of a record reaches where all of them stand in a column behind "TYPE t IS RECORD (". */
function fits(at, node, fields) { const last = fields.at(-1); return at.step * 2 + lengthOf(at, node.start, at.leaf.end) + Math.max(...fields.map(({ start, type }) => type?.start ? lengthOf(at, start, type.start) : 0)) + lengthOf(at, last.type?.start ?? last.start, node.end); }
/** The INTO behind RETURNING: its break stays also where those of the text do not. */
const INTO = { ...GAPS.SPACE, isKept: true };
/** Whether a value begins with NEW or with a function that has no parentheses, such as SYSDATE: behind a break these stand further to the right than others. */
const isWorded = node => { while (node.left?.kind) node = node.left; return node.kind === 'system' || node.operator === 'NEW' || node.kind === 'name' && node.parts.length === 1 && WORDED.has(node.parts[0].upper); };
const WORDED = new Set(['ROWNUM', 'SQLERRM', 'SQLCODE']);
/** The comments behind THEN, which stay on its line, and how many they are. */
function notes(at, into) { const from = at.at; at.comments(into, { indent: at.step, gap: GAPS.ONE }, {}); return at.at - from; }
/** A statement in another one, without a semicolon of its own. */
function kidOf(at, node, into) { at.until(into, node); const own = at.open(into, { indent: at.step }); if (CHANGES.has(node.kind)) queryIn(at, node, own); else at.node(node, own); }

const rules = {
  assign(node, box, at) { box.goesOn = true; at.along(box, node, node.value); if (!node.value?.kind) return; const from = at.at; at.comments(box, { indent: at.step * 2 }, {}); at.node(node.value, box, { gap: GAPS.CLOSE, wrap: wrapOf(at, 'needed'), indent: at.at > from ? at.step : at.step * (isWorded(node.value) ? 4 : 2) }); },
  iterate(node, box, at) { rules.leave(node, box, at); },
  leave(node, box, at) { box.goesOn = true; if (!node.when) { plainly(node, box, at); return; } while (at.leaf && !at.is('WHEN') && !at.has(node.when.start)) at.take(box); const own = part(at, box); at.until(own, node.when); at.node(node.when, own, { indent: at.step }); },
  // PERFORM a, b FROM t of PostgreSQL: what is computed stays on its line, and what goes to the right in it counts from this line.
  select(node, box, at) {
    // SELECT a, b BULK COLLECT INTO x: a break before BULK is one in the list.
    const { items = [], into } = node; if (into?.bulk && items.length) { const { start } = into.bulk, isNoted = items.length > 1 && at.leaves[at.indexOf(start) - 1].isComment; at.common.select({ ...node, items: isNoted ? items : [...items.slice(0, -1), { ...items.at(-1), end: start }], into: { ...into, start } }, box, at); return; }
    if (at.dialect !== 'postgresql' || !at.is('PERFORM') || !node.items?.length) { at.common.select(node, box, at); return; } const own = clause(at, box), { step } = at; own.goesOn = true; at.take(own);
    node.items.forEach((item, index) => { at.until(own, item, index ? { gap: GAPS.SHUT, indent: step * 2 } : undefined); at.node(item, own, { gap: index ? GAPS.ONE : GAPS.CLOSE, indent: step }); });
    for (const part of [node.from, node.where, node.group, node.having]) if (part && at.leaf) { if (part.kind === 'from' || part.kind === 'group-by') { at.until(box, part); at.node(part, box); } else condition(at, box, part); }
  },
  // Behind INTO and USING of PostgreSQL everything goes one step further.
  'execute-string'(node, box, at) {
    box.goesOn = true; const indent = at.step, isDeep = at.dialect === 'postgresql', kids = [node.value, ...node.into ?? [], ...node.using ?? []].filter(kid => kid?.kind).sort((a, b) => a.start - b.start); let own = box, next = 0;
    while (at.leaf) {
      if (isDeep && at.is('INTO', 'USING')) { own = part(at, box, { indent }); at.take(own); continue; } while (kids[next]?.end <= at.leaf.start) next++; const props = box.kids.length ? { indent: own === box ? indent : at.step } : undefined;
      if (kids[next]?.start === at.leaf.start) at.node(kids[next++], own, props); else at.take(own, props);
    }
  },
  return(node, box, at) { if (node.dynamic?.kind !== 'execute-string') { plainly(node, box, at); return; } box.goesOn = true; at.until(box, node.dynamic); onto(at, node.dynamic, box); },
  // USING errcode = 'a', hint = 'b' of PostgreSQL.
  raise(node, box, at) {
    box.goesOn = true; if (node.name?.kind) { at.until(box, node.name); at.node(node.name, box, { indent: at.step }); } let own = box, option;
    for (const item of [...node.items ?? [], undefined]) {
      while (at.leaf && !(item && at.has(item.start))) { if (at.is('USING')) { own = part(at, box); at.take(own); } else if (own === box || at.sign(',')) at.take(own); else { if (!option || at.leaves[at.at - 1].text === ',') option = part(at, own); at.take(option); } }
      if (item) at.node(item, own === box ? box : option ?? own, { indent: own === box ? at.step : at.step * 2 });
    }
  },
  // The fields of a record are laid out like the columns of a table, below the word RECORD.
  'type-definition'(node, box, at) {
    box.goesOn = true; const { fields = [] } = node; while (at.leaf && !at.is('RECORD', 'TABLE', 'REF', 'VARRAY', 'VARYING') && !(node.what === 'SUBTYPE' && at.has(node.base?.start ?? node.end))) at.take(box);
    // On one line only where the text has it there and it is short. A longer one has the parentheses beside its words as long as they fit into a line, and with them its last field, in its column.
    const isSpread = at.is('RECORD') && fields.length > 0 && (at.breaksIn(at.after()?.end ?? node.end, node.end) || lengthOf(at, at.leaf.end, node.end) + 2 * fields.filter(({ type }) => type?.arguments?.length).length > MARGIN || fits(at, node, fields) > MARGIN);
    if (isSpread || at.is('RECORD') && fields.length && !areShort(at, fields)) {
      const own = at.open(box, { indent: at.step, isAnchor: isSpread }), { inTable } = at, columns = columnsOf(); at.take(own); at.inTable = columns; const field = (item, into) => { columns.line = into; at.node(item, into); };
      if (isSpread) elementsOf(at, own, fields, field); else { const list = at.open(own, { gap: GAPS.CLOSE, isAnchor: true }); at.take(list); for (const item of fields) { at.until(list, item); field(item, at.open(list, { gap: GAPS.LINE, indent: at.step })); } at.rest(list); } at.inTable = inTable; return;
    }
    if (!at.is('RECORD', 'TABLE', 'REF', 'VARRAY', 'VARYING')) { plainly(node, box, at); return; } const own = part(at, box); if (at.is('RECORD')) { at.take(own); at.take(own, { gap: GAPS.CLOSE }); } else if (!at.is('TABLE', 'REF')) { at.until(own, undefined, undefined, '('); at.take(own, { gap: GAPS.NONE }); } plainly(node, own, at); at.rest(own);
  },
  open(node, box, at) {
    box.goesOn = true; const items = node.arguments ?? []; if (items.length) { at.until(box, node.cursor); let index = at.indexOf(items.at(-1).end); while (index < at.end - 1 && at.leaves[index].text !== ')') index++; cursor(at, box, items, at.leaves[index].end); }
    if (node.query?.kind === 'query') { at.along(box, node, node.query); const own = at.open(box, { indent: at.step }); queryIn(at, node.query, own); } else if (node.value) { at.until(box, node.value); rules['execute-string'](node, box, at); } else plainly(node, box, at);
  },
  into(node, box, at) {
    for (let indent = at.step; at.is('BULK', 'COLLECT');) { const isBegun = at.leaf.lines > 0; at.take(box, { gap: GAPS.CLOSE, indent }); if (isBegun) indent = 0; } const own = clause(at, box); own.goesOn = true; at.take(own); for (const target of node.targets ?? []) { at.until(own, target); at.node(target, own, { indent: at.step }); }
  },
  // RETURNING a INTO b: INTO stays beside the columns, and a break before it takes it one step to the right, but in Oracle not behind several of them.
  returning(node, box, at) {
    const [first] = node.items ?? []; if (!at.isInBlock || !first) { at.common.returning(node, box, at); return; } const own = clause(at, box); own.goesOn = true; at.take(own);
    for (const item of node.items) { at.until(own, item); at.node(item, own, { gap: item === first ? GAPS.SPACE : undefined, indent: at.step }); } while (at.leaf && !at.is('INTO', 'BULK')) at.take(own);
    if (at.dialect === 'oracle') { while (at.is('BULK', 'COLLECT')) at.take(own, { gap: INTO }); const isBeside = node.items.length < 2 && !at.leaves[at.at]?.isComment; at.comments(own); if (at.leaf) at.take(own, { gap: INTO, ...(isBeside ? { indent: at.step } : { indent: 0, isFar: true }) }); at.take(own, { gap: GAPS.SPACE }); at.rest(own); } else if (at.leaf) at.rest(part(at, own, { gap: INTO }));
  },
  loop(node, box, at) {
    const isBulk = node.type === 'FORALL', isEndless = node.type === 'LOOP', { condition } = node, [first] = node.body, { isLater, mayChop, mode, step, style } = at, isOpen = mode !== 'glued' && !style.IMP_LOOP_COLLAPSE || isLong(at, node), wrap = isBulk || isOpen || mode === 'glued' ? undefined : new Wrap('chop', { first: true }), gap = isOpen ? undefined : GAPS.SPACE; box.goesOn = true; if (wrap) box.chops = wrap;
    if (mode !== 'glued') at.mayChop = !isOpen; inMode(at, isBulk || isOpen ? 'lines' : mode === 'glued' ? 'glued' : 'chop', undefined, () => {
      if (node.label && !at.has(node.label.end)) at.until(box, node.label.end, { gap: GAPS.TIGHT }); const head = box.kids.length ? line(at, box) : box, from = at.leaf?.start; let own = head; head.goesOn = true;
      const isHead = () => at.leaf && !at.is('LOOP') && !(first && at.has(first.start)) && !(isBulk && at.is('SAVE'));
      if (!isEndless) {
        at.take(head); if (isBulk) at.take(own = part(at, head)); else if (!condition) at.take(head, { gap: GAPS.ONE }); const kids = [node.target, condition, node.source, ...node.items ?? [], node.query, node.dynamic].filter(kid => kid?.kind && at.leaf && kid.start >= at.leaf.start).sort((a, b) => a.start - b.start);
        for (const kid of kids) { while (isHead() && at.leaf.start < kid.start) at.take(own); if (kid.kind === 'query') { kidOf(at, kid, own); if (at.dialect === 'oracle') { own.kids.at(-1).gap ??= AS_WRITTEN; if (at.sign(')')) at.take(own, { gap: AS_WRITTEN }); } } else if (kid.kind === 'execute-string') onto(at, kid, own); else if (kid === node.source && kid.kind === 'call') cursor(at, own, kid.items, kid.end); else at.node(kid, own, { indent: step }); }
        while (isHead()) at.take(own);
      }
      if (isBulk) { at.until(head, first ?? node.end); if (first) kidOf(at, first, head); return; }
      // LOOP begins a line behind a head that has several of them in the text, whatever the setting says.
      looped(at, head, isEndless ? head : line(at, head, { isCounted: style.IMP_LOOP_LOOP_WRAP, wrap: style.IMP_LOOP_LOOP_WRAP ? wrap : undefined, gap: gap ?? (style.IMP_LOOP_LOOP_WRAP || at.breaksIn(from, at.leaf?.start ?? node.end) ? GAPS.LINE : GAPS.CLOSE), indent: style.IMP_LOOP_LOOP_INDENT ? step : 0 }), node.body, { gap, wrap, indent: isEndless ? step : 0, isTight: gap && !isLater ? true : undefined });
    }); at.mayChop = mayChop;
  },
  'case-statement'(node, box, at) {
    const { step, style } = at, { EXPR_CASE_END: end } = style, long = at.mode !== 'glued' && isLong(at, node), wrap = long || at.mode === 'glued' || areShort(at, [node], 74 - node.branches.length - (node.elseToken ? 1 : 0)) ? undefined : new Wrap('chop', { first: true }), gap = long ? GAPS.LINE : GAPS.SPACE, indent = step;
    // The first WHEN beside CASE has the others below it.
    const isBeside = !style.EXPR_CASE_WHEN_WRAP, props = { gap: wrap || long ? gap : AS_WRITTEN, wrap, indent: style.EXPR_CASE_WHEN_INDENT ? step : 0, align: isBeside ? new Align() : undefined }; at.take(box); if (node.subject) at.node(node.subject, box, { gap: GAPS.ONE }); box.chops = wrap; box.goesOn = true;
    inMode(at, long ? 'lines' : wrap ? 'chop' : 'glued', undefined, () => {
      const own = (into, item, body) => { const inner = at.is('THEN') ? at.open(into, { ...(style.EXPR_CASE_THEN_WRAP ? { gap, wrap } : { gap: GAPS.CLOSE }), indent }) : into; if (inner !== into) at.take(inner); const count = notes(at, inner); statements(at, inner, body, { first: count ? GAPS.CLOSE : GAPS.ONE, indent: count === 1 ? 0 : indent, align: new Align(), isFar: count === 1, isTight: true }); };
      const branch = (item, into) => { into.goesOn = true; at.take(into); if (item.condition) at.node(item.condition, into, { gap: GAPS.ONE }); while (at.leaf && !at.is('THEN') && !at.has((item.body[0] ?? item).start)) at.take(into); own(into, item, item.body); };
      for (const [index, item] of node.branches.entries()) { while (at.leaf && !at.has(item.start)) at.take(box); at.node(item, box, isBeside && !index ? { ...props, gap: GAPS.CLOSE, wrap: undefined } : props, branch); }
      if (node.elseToken) { while (at.leaf && !at.has(node.elseToken.start)) at.take(box); const into = at.open(box, long ? props : { ...props, gap: FOLLOWING }); into.goesOn = true; at.take(into); own(into, node, node.otherwise ?? []); }
      last(at, box, end === 1 || end === 2 ? { gap, wrap, indent: end === 1 ? 0 : step } : { gap: FOLLOWING, indent });
    });
  }
};

module.exports = { rules };
