'use strict';

const { Align, GAPS, gap } = require('./engine');
const { columnsOf, body: elementsOf } = require('./definitions');
const { nameOf, parameters, part, routineBody, triggerParts } = require('./routines-heads');
const { coded, level } = require('./routines-lines');

// CREATE FUNCTION, PROCEDURE and TRIGGER and DO of PostgreSQL up to their bodies.

/** The options of a function: how many words each has behind its first one. What else stands behind these belongs to it, too. */
const OPTIONS = { LANGUAGE: 1, TRANSFORM: 3, WINDOW: 0, IMMUTABLE: 0, STABLE: 0, VOLATILE: 0, LEAKPROOF: 0, STRICT: 0, NOT: 1, CALLED: 3, RETURNS: 4, EXTERNAL: 2, SECURITY: 1, PARALLEL: 1, COST: 1, ROWS: 1, SUPPORT: 1, SET: 3 };
const isOption = at => at.leaf?.token.kind === 'word' && Object.hasOwn(OPTIONS, at.leaf.token.upper);
/** The blanks beside the commas of a setting stay. */
const AS_WRITTEN = gap(0, 1);
/** What stands behind the options: AS or a body without it. */
const isBody = at => !at.leaf || at.sign(';') || at.leaf.token.kind === 'quote' || at.is('AS', 'RETURN') || at.is('BEGIN') && at.next(1, 'ATOMIC');
/** One option. What stands behind its first word goes to the right. isGlued: LANGUAGE and its name are never parted. */
function option(at, into, props, isGlued = true) {
  const own = part(at, into, props), { upper } = at.leaf.token; at.take(own);
  // SET a.b = 1, 2: behind the name everything goes one step further.
  if (upper === 'SET' && !isBody(at)) { const inner = part(at, own); at.take(inner); while (at.sign('.')) { at.take(inner); at.take(inner); } if (at.sign('=')) { at.take(inner); at.take(inner, { indent: at.step * 2 }); } else at.take(inner); while (!isBody(at) && !isOption(at)) at.take(inner, at.sign(',') || at.leaves[at.at - 1].text === ',' ? { gap: AS_WRITTEN } : undefined); return; }
  for (let left = OPTIONS[upper]; left > 0 && !isBody(at); left--) at.take(own, isGlued && upper === 'LANGUAGE' ? { gap: GAPS.ONE } : undefined);
  while (!isBody(at) && !isOption(at)) at.take(own);
}
/** RETURNS int. As soon as it has several lines, it begins one, and so does the AS behind it; then blank lines stay before both. */
function returned(node, box, at, gap) {
  const own = at.open(box, { indent: at.step, isAlone: true, gap }), { returns } = node; own.goesOn = true; at.take(own); const type = part(at, own); if (returns?.kind) { at.until(type, returns); at.node(returns, type, type.kids.length ? { indent: at.step } : undefined); } else at.take(type); return own;
}
/** RETURNS TABLE ( … ): its columns are laid out like those of a table. */
function returnedTable(node, box, at) {
  const own = at.open(box, { gap: GAPS.LINE, indent: at.step }); while (at.leaf && !at.is('TABLE')) at.take(own); const table = at.open(own, { gap: GAPS.CLOSE, indent: at.step, isAnchor: true }), { inTable } = at, columns = columnsOf(); at.take(table);
  at.inTable = columns; elementsOf(at, table, [node.returnsTable].flat(), (item, into) => { columns.line = into; at.node(item, into); }); at.inTable = inTable;
}
/** The options behind the body. The first stays there, the others stand below it, each on a line of its own; LANGUAGE does not count. isBelow: whether the first begins a line in any case. */
function tail(at, box, isBelow) {
  const { style } = at, { POST_OPT_WRAP_1: isFirst, POST_OPT_WRAP_2: isNext, POST_OPT_ALIGN: isAligned } = style, indent = style.POST_OPT_INDENT ? at.step : 0, align = isAligned ? new Align() : undefined; let count = 0;
  while (at.leaf && !at.sign(';')) {
    if (!isOption(at)) { at.take(box); continue; } const isLanguage = at.is('LANGUAGE'), gap = isBelow || !isLanguage && (count ? isNext : isFirst) ? GAPS.LINE : GAPS.CLOSE;
    option(at, box, isLanguage ? { gap, indent: at.step } : { gap, indent: isBelow ? at.step : indent, align }); isBelow = false; if (!isLanguage) count++;
  }
}

const rules = {
  'create-routine'(node, box, at) {
    coded(at); const { declared, style } = at, { body } = node, [first] = [node.returnsTable].flat(), isQuoted = Boolean(body?.token?.inside); at.declared = undefined; nameOf(node, box, at); parameters(node, box, at); let before, spread, isFirst = true;
    if (first?.kind) returnedTable(node, box, at); else if (at.is('RETURNS') && !at.next(1, 'NULL')) { if (node.returns?.kind && at.breaksIn(at.leaf.start, node.returns.end)) spread = GAPS.LINE; before = returned(node, box, at, spread); }
    // LANGUAGE and the first of the others begin a line, the rest stays beside them.
    while (!isBody(at)) { if (!isOption(at)) { at.take(box); continue; } const isLanguage = at.is('LANGUAGE'); option(at, box, { gap: isLanguage || isFirst ? GAPS.LINE : GAPS.CLOSE }); isFirst &&= isLanguage; }
    level(at); if (at.is('AS')) at.take(at.open(box, { gap: first?.kind || style.ROUTINE_AS_WRAP ? GAPS.LINE : spread ?? GAPS.CLOSE, isAlone: before !== undefined, prior: before }));
    if (isQuoted) routineBody(body, box, at); else if (at.leaves[at.at - 1]?.token?.upper === 'AS') while (at.leaf && at.leaf.token.kind !== 'word') at.take(box, at.sign(',') ? undefined : { gap: GAPS.LINE, indent: 0 }); else if (body) routineBody(body, box, at);
    // Without LANGUAGE the original doesn't know a body in dollar quotes, nor what stands behind it.
    if (isQuoted && !node.language && body.isBare) { const own = at.open(box, { gap: GAPS.LINE, indent: at.step }); while (at.leaf && !at.sign(';')) at.take(own); }
    tail(at, box, isQuoted && (style.ROUTINE_PG_R_QUOTE_WRAP_AFTER || body.kind === 'block' && body.isBare && !body.body.length)); at.declared = declared;
  },
  do(node, box, at) {
    coded(at); const { body } = node; at.take(box); if (body?.token) { while (at.leaf && at.leaf.start < body.token.start) option(at, box, { indent: 0 }, false); routineBody(body, box, at, { indent: at.step, isDo: true }); }
    while (at.leaf) if (isOption(at)) option(at, box, { indent: 0 }, false); else at.take(box, { indent: 0 });
  },
  'create-trigger'(node, box, at) {
    nameOf(node, box, at); triggerParts(at, box, node, node.call?.start ?? node.end, { ON: 'LINE', FROM: 'CLOSE', NOT: 'CLOSE', DEFERRABLE: 'CLOSE', INITIALLY: 'CLOSE', REFERENCING: 'LINE', FOR: 'LINE', WHEN: 'LINE', EXECUTE: 'LINE' });
  }
};

module.exports = { rules };
