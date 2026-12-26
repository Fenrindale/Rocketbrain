'use strict';

const { Align, GAPS } = require('./engine');
const { commaGaps, commaList, elements, inMode } = require('./lists');
const { AS_WRITTEN, enclosed, modeOf, names, subquery } = require('./queries');
const { mayShare } = require('./subqueries');
const { rows } = require('./matrix');

// The tables of the statements that change rows. Other than those of a FROM they stay on the line of the word before them.

/** Whether a table is the one behind DELETE FROM. */
const isMain = ({ parent }) => parent.kind === 'from' && parent.parent.kind === 'delete' && parent.parent.target === parent && Boolean(parent.parent.fromToken);
/** Words behind the first one, which stand two steps to the right where they begin a line. */
function nested(at, box, end) { const own = at.open(box, { indent: at.step }); own.goesOn = true; at.until(own, end); return own; }
/** A table of a change. A break before the second name of it stays, other than in a FROM. */
const OWN = {
  table(node, box, at) { box.goesOn = true; if (at.is('ONLY')) at.take(box); at.until(box, node.named ?? node.parts.at(-1).end, { indent: 0 }); if (at.is('PARTITION')) partition(at, box, isMain(node)); surname(node, box, at); },
  derived(node, box, at) { box.goesOn = true; at.until(box, node.open ?? node.query); if (node.open) enclosed(node.query, box, at); else subquery(node.query, box, at); surname(node, box, at); }
};
function surname(node, box, at) {
  const isFirst = isMain(node), isOfUpdate = node.parent.parent?.kind === 'update', further = place => { const own = at.open(box, { indent: isOfUpdate ? 0 : at.step, isFar: isFirst || isOfUpdate }); at.take(own); at.until(own, place, { indent: node.parent.kind === 'merge' ? 0 : at.step }); };
  if (at.is('INDEXED', 'NOT')) { const own = at.open(box, { indent: at.step }); own.goesOn = true; at.until(own, node.end); } if (at.is('WITH')) further(node.as?.start ?? node.alias?.start ?? node.end); if (node.as) at.take(box); if (node.alias) at.take(box, isFirst ? { gap: GAPS.ONE } : undefined); if (at.is('WITH')) further(node.end); const list = node.columns ?? node.definitions; if (list?.length && list[0].start >= (at.leaf?.start ?? Infinity)) { at.until(box, list[0].start - 1); if (node.columns) names(at, box, list, { gap: AS_WRITTEN, indent: at.step }); }
}
/** Between the tables that MySQL changes at once the commas stay as they are written. */
const LOOSE = { commaGap: AS_WRITTEN, hanging: 0, after: AS_WRITTEN, props: { isFar: true } };
/** The tables of a change, which the reader gives as a FROM. They stay on their line, and what belongs to a table goes to the right of it. */
function target(at, node, box, props, further = 0, isLoose = false) {
  const { isInline } = at; at.isInline = true; const { step } = at, table = (item, into, own) => {
    if (item.kind !== 'join') { at.node(item, into, own, OWN[item.kind]); return; } const links = []; let first = item; for (; first.kind === 'join' && !first.comma; first = first.left) links.unshift(first); const box = at.open(into, own); box.goesOn = true; at.node(first, box, undefined, OWN[first.kind]);
    for (const link of links) { at.until(box, link.right); at.node(link.right, box, { indent: step }, OWN[link.right.kind]); if (link.on) { at.until(box, link.on); at.node(link.on, box, { indent: step * 2 }); } else if (link.using) { while (at.leaf && !at.sign('(')) at.take(box); if (at.leaf) names(at, box, link.using, { indent: step * 2 }); } at.until(box, link.end); }
  };
  if (node.kind === 'from') { const list = at.open(box, props); commaList(at, list, node.items, node.commas, { align: null, props: { isAnchor: node.items.length > 1 }, ...(isLoose ? LOOSE : undefined), each: (item, into, index) => table(item, index ? into.set({ indent: further }) : into) }); } else table(node, box, props); at.isInline = isInline;
}
/** MERGE INTO t (a) KEY (id) VALUES (1) of H2: what stands behind the table. All of it is one line, only the rows and the clauses of the query stand below each other. The names follow the settings of any list and not those of INSERT. */
function mergeKey(at, own, node) {
  const { step } = at, part = () => { const inner = at.open(own, { indent: step }); inner.goesOn = true; return inner; }, list = (into, columns, gap) => { if (columns?.length && at.sign('(')) names(at, into, columns, { gap, indent: step }); };
  list(own.kids.at(-1), node.columns, at.style.CORTEGE_SPACE_BEFORE_L_PAREN ? GAPS.CLOSE : GAPS.SHUT); if (at.is('KEY')) { const into = part(); at.take(into); list(into, node.keys, GAPS.CLOSE); }
  if (node.rows?.length) { const into = part(), word = new Align(); while (at.leaf && !at.is('VALUES')) at.take(into); at.take(into, { align: word }); rows(at, elements(at, into, { align: word, shift: step, indent: undefined }, 'INSERT_VALUES_EL_LINE'), node.rows); } else if (node.source) { at.until(own, node.source); inMode(at, at.mode, undefined, () => at.node(node.source, own, { indent: step })); }
}
/** EXEC p 1, 2 behind an INSERT: the values stand below the name. */
function executed(at, box, { arguments: values = [] }) {
  const { step } = at, isLow = at.leaf.lines > 0; at.take(box); if (at.sign('(')) { at.rest(box, { indent: step }); return; } const isWide = isLow || values.length > 0 && at.breaksIn(at.leaf.start, values.at(-1).end), own = at.open(box, { indent: isWide ? step * 3 : step, isNear: true });
  while (at.leaf && !values.some(value => at.has(value.start) && at.leaf.start < value.end)) at.take(own); commaList(at, own, values, undefined, { align: null, ...commaGaps(at, 'EXPR_CALL') });
}
/** Whether a break before the table of an INSERT stays. */
const isApart = (at, table) => at.dialect !== 'sqlite' && Boolean(table.alias || table.kind !== 'table' || table.parts?.[0].value[0] === '@' || at.dialect === 'oracle' && table.end > table.named);
/** PARTITION (a, b) behind the table. */
function partition(at, box, isFar = false) { at.take(box, { indent: at.step, isFar }); if (!at.sign('(')) return; const list = at.open(box, { isFar, indent: !isFar && (at.dialect === 'mysql' || at.dialect === 'mariadb') ? 0 : at.step }); at.take(list); const inner = at.open(list, { isNear: true, gap: GAPS.TIGHT }); at.until(inner, undefined, undefined, ')'); at.take(list, { gap: GAPS.TIGHT }); }

/** Whether the source of a MERGE is a query that stays on one line: it goes further to the right. */
const isOneLine = (at, { kind, query, open, queryEnd }) => kind === 'derived' && !(at.dialect === 'h2' && query.body.kind === 'values') && (at.isInBlock || !query.body.from || mayShare(at)) && modeOf(at, query, open?.start, queryEnd) === 'glued';

module.exports = { OWN, executed, isApart, isMain, isOneLine, LOOSE, mergeKey, nested, target };
