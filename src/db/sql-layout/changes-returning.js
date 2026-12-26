'use strict';

const { Align, GAPS } = require('./engine');
const { commaList, commaPlace, elements, isBelow, wrapBy, wrapOf } = require('./lists');
const { choiceOf, names } = require('./queries');
const { foreign, plain } = require('./changes-parts');

// What a change gives back: RETURNING and OUTPUT.

/** Where RETURNING begins a line. Elsewhere it is nothing that the database knows. */
const RETURNING = new Set(['sqlite', 'mariadb', 'postgresql', 'oracle']);

/** The values of OUTPUT, with the settings of SET. Those that are columns without another name stand below each other, and everything else stays on the line. */
function outputs(at, own, nodes, commas) {
  const isAction = ({ start }) => at.text[start] === '$', isPlain = node => node.expression?.kind === 'name' && !node.alias && !isAction(node), comma = commaPlace(at, choiceOf(at, 'SET_EL_COMMA'), commas), isUnder = isBelow(at, 'SET_EL_LINE'), list = elements(at, own, undefined, 'SET_EL_LINE'), wrap = at.style.SET_EL_WRAP === 0 ? wrapOf(at, 'needed') : wrapBy(at, 'SET_EL_WRAP');
  if (nodes.every(isPlain) || comma === 'begin' && !nodes.some(isAction)) { commaList(at, list, nodes, commas, { wrap, comma }); return; } if (wrap && isUnder) wrap.first = true;
  const align = isUnder ? undefined : new Align(); nodes.forEach((node, index) => { if (index) { at.until(list, commas[index - 1]); at.take(list, { gap: GAPS.TIGHT }); } at.node(node, list, { gap: index ? GAPS.SPACE : undefined, ...(isPlain(node) ? { wrap, align } : undefined) }); });
}
/** RETURNING and OUTPUT. Only OUTPUT has a line for each of its values. */
function returning(node, box, at) {
  if (!node.isOutput && !RETURNING.has(at.dialect)) { foreign(at, box); return; } const own = plain(at, box), nodes = node.items ?? []; at.until(own, nodes[0] ?? node.end); if (!nodes.length) { at.rest(own); return; } const { commas } = node;
  if (node.isOutput) outputs(at, own, nodes, commas);
  else commaList(at, own, nodes, commas, { align: null, hanging: at.step, first: at.sign('(') && !at.leaf.blanks && !at.leaf.lines ? GAPS.NONE : undefined, props: { indent: at.step } }); const isBelow = () => at.is('INTO') && !node.isOutput && (at.dialect === 'postgresql' || at.leaf.lines > 0 && nodes.length > 1); if (at.is('BULK')) while (at.leaf && !isBelow()) at.take(own); const last = isBelow() ? plain(at, box) : own; if (node.isOutput) intoNames(at, last, node); at.rest(last);
}
/** OUTPUT … INTO t (a, b): the names follow the settings of any list. isFar: whether they stand two steps to the right on a line of their own. */
function intoNames(at, own, { columns, table }, isFar = at.leaves[at.indexOf(table?.start)]?.lines > 0) {
  if (columns?.length) { at.until(own, table.end); names(at, own, columns, { gap: at.style.CORTEGE_SPACE_BEFORE_L_PAREN ? GAPS.CLOSE : GAPS.SHUT, indent: isFar ? at.step * 2 : at.step }); }
}

module.exports = { intoNames, returning };
