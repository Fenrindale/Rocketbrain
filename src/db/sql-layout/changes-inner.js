'use strict';

const { childrenOf } = require('../syntax');
const { Align, GAPS } = require('./engine');
const { OWN, target } = require('./changes-tables');
const { commasOf } = require('./changes-parts');
const { rows } = require('./matrix');

// A change in the WITH of another statement: it stays as it is written. Only what begins a line there goes to the right, and each part of it from the one that it belongs to:
//
//     with gone as (
//         delete from plant
//             where height is null
//                 and name = 'x'
//             returning id)

const isInner = node => node.parent?.kind === 'cte';

function inner(node, box, at) {
  const props = { indent: at.step, isFar: true };
  /** A part that begins with the next word in front of a place. */
  const part = (into, place) => { at.until(into, place, props); const own = at.open(into, into.kids.length ? props : undefined); at.take(own); return own; };
  const all = (into, nodes) => { for (const item of nodes) if (item && at.leaf && item.start >= at.leaf.start) { at.until(into, item, props); at.node(item, into, props); } };
  /** WHERE or ON before a condition: the word is the last one before it that may begin a clause. */
  const under = (into, word, condition, ...more) => { while (at.leaf && !at.is(word) && !at.has(condition.start)) at.take(into, props); const own = at.is(word) ? part(into, at.leaf) : into; all(own, [condition, ...more]); return own; };
  const setting = (into, nodes) => { while (at.leaf && !at.is('SET') && !at.has(nodes[0].start)) at.take(into, props); all(at.is('SET') ? part(into, at.leaf) : into, nodes); };
  const values = (into, { columns, values: word, rows: lines, rowCommas }) => {
    if (columns?.length) {
      at.until(into, columns[0], props, '(');
      if (at.sign('(')) {
        const open = new Align(), place = { align: open, shift: 1 }, list = at.open(into, { ...props, gap: GAPS.SPACE }); at.take(list, { align: open }); for (const name of columns) { if (name !== columns[0]) at.until(list, name, props); at.node(name, list, name === columns[0] ? { ...place, gap: GAPS.TIGHT } : place); }
        while (at.leaf && !at.sign(')')) at.take(list, props); at.take(list, { ...props, gap: GAPS.TIGHT });
      } else all(into, columns);
    }
    if (!lines?.length) return; at.until(into, word ?? lines[0], props); const own = word ? part(into, word) : into; rows(at, at.open(own, { gap: GAPS.ONE, isFar: true }), lines, rowCommas ?? commasOf(at, lines));
  };
  const conflict = (into, item) => {
    const own = part(into, item); all(own, item.target ?? []); if (item.targetWhere) under(own, 'WHERE', item.targetWhere); while (at.leaf && !at.is('DO') && at.leaf.start < item.end) at.take(own, props);
    if (at.is('DO')) { const action = part(own, at.leaf); if (item.sets?.length) setting(action, item.sets); if (item.where) under(action, 'WHERE', item.where); at.until(action, item.end, props); }
  };
  const branch = (into, item) => { const own = part(into, item); if (item.condition) all(own, [item.condition]); while (at.leaf && !at.is('THEN') && at.leaf.start < item.end) at.take(own, props); if (at.is('THEN')) at.take(own, props); if (at.leaf?.start < item.end) { const action = part(own, at.leaf); if (item.sets) setting(action, item.sets); values(action, item); at.until(action, item.end, props); } return own; };

  at.take(box); let last; const own = at.open(box, props); if (!at.is('INTO', 'FROM', 'ONLY') && !at.has(node.target?.start)) at.until(own, node.target ?? node.end, props);
  for (const kid of childrenOf(node)) {
    if (!at.leaf || kid.start < at.leaf.start) continue;
    if (kid === node.target || kid.kind === 'from' && !kid.token) { at.until(own, kid, own.kids.length ? props : undefined); if (kid.kind === 'from') target(at, kid, own, own.kids.length ? props : undefined); else at.node(kid, own, own.kids.length ? props : undefined, OWN[kid.kind]); if (node.kind === 'insert') values(own, node); continue; }
    if (kid.kind === 'from') target(at, kid, part(own, kid), props);
    else if (kid === node.sets?.[0]) setting(own, node.sets); else if (kid === node.where) under(own, 'WHERE', kid);
    else if (kid.kind === 'conflict') conflict(own, kid); else if (node.branches?.includes(kid)) last = branch(own, kid);
    else if (kid === node.source && node.kind === 'merge') { while (at.leaf && !at.is('USING') && !at.has(kid.start)) at.take(own, props); all(at.is('USING') ? part(own, at.leaf) : own, [kid, node.on]); }
    // Behind the branches of a MERGE it belongs to the last one.
    else if (kid.kind === 'returning') all(part(last ?? own, kid), childrenOf(kid)); else { at.until(own, kid, props); at.node(kid, own, props); }
  }
  at.rest(own, props);
}

module.exports = { inner, isInner };
