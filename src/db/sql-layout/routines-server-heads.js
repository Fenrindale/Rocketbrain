'use strict';

const { body, columnsOf } = require('./definitions');
const { Column, GAPS, Wrap } = require('./engine');
const { commaList, wrapBy } = require('./lists');
const { isTail, loosely, tail } = require('./routines-comments');
const { AS_WRITTEN, hasClauses, mayShare, subquery } = require('./subqueries');
const { parameters } = require('./routines-heads');
const { isOneWord, level, part, queryIn, spans } = require('./routines-parts');

// What stands before the statements of a routine of SQL Server: its name, the parameters, what it gives and its options.

/** ALTER FUNCTION and ALTER TRIGGER: the original knows nothing of their parts, so their words stay where they are written. ALTER PROCEDURE is laid out like CREATE PROCEDURE. */
const isAltered = (node, at) => node.isAlter && node.what !== 'PROCEDURE' && at.leaves[at.at + 1]?.token?.upper !== 'OR' && at.is('ALTER');
function altered(node, box, at) {
  at.until(box, node.target); at.node(node.target, box, { indent: at.step }); const { body: inner, parameters: nodes = [], returns, returnsTable } = node, last = inner?.start ?? node.end;
  if (at.sign('(')) { const own = part(at, box, { gap: AS_WRITTEN }); at.take(own); if (nodes.length) commaList(at, own, nodes, undefined, { align: null, first: GAPS.TIGHT, hanging: at.step, props: { indent: at.step } }); at.until(own, undefined, undefined, ')'); at.take(own, { gap: GAPS.TIGHT }); }
  if (returnsTable === true) { tableFunction(node, box, at); return; } if (returnsTable) variable(returnsTable, box, at, GAPS.SPACE); let own = box;
  while (at.leaf && !at.has(last)) { if (at.is('RETURNS', 'ON', 'WITH')) own = part(at, box); else if (at.is('AS', 'FOR', 'AFTER', 'INSTEAD')) own = box; if (returns?.kind && at.leaf.start === returns.start) at.node(returns, own, { indent: at.step }); else at.take(own); }
  // A semicolon that begins a line stands with the statements.
  const signs = () => { while (at.sign(';')) at.take(box, inner?.isBare && at.leaf.lines ? { gap: GAPS.LINE, indent: at.step } : undefined); };
  for (const [index, item] of (inner?.body ?? []).entries()) {
    signs(); at.until(box, item); const { text, lines } = at.leaves[at.at - 1]; at.node(item, box, { indent: at.step, gap: !index || !inner.isBare || at.leaves[at.at].lines && text === ';' ? GAPS.SPACE : text !== ';' ? GAPS.CLOSE : lines && isOneWord(at, item) ? GAPS.ONE : AS_WRITTEN });
  } signs(); at.rest(box);
}
/** What stands before the statements of CREATE PROCEDURE and FUNCTION. Gives whether these follow; those of a function that gives a table are its head. */
function head(node, box, at) {
  at.take(box); while (at.is('OR', 'ALTER', 'PROCEDURE', 'FUNCTION', 'PROC')) at.take(box, at.is('PROC') ? undefined : { gap: GAPS.ONE }); at.node(node.target, box, { indent: at.step }); const { body: inner, returnsTable } = node, end = inner?.start ?? node.end;
  if (at.sign(';')) { at.take(box); at.take(box, { gap: GAPS.TIGHT }); } if (at.sign('(')) parameters(node, box, at); else listed(node, box, at);
  if (returnsTable === true) { tableFunction(node, box, at); return false; } if (returnsTable) variable(returnsTable, box, at); else if (at.is('RETURNS')) { const { returns } = node, own = part(at, box, { gap: at.breaksIn(at.leaf.start, returns?.end ?? at.leaf.end) ? GAPS.NEXT : GAPS.CLOSE }); at.take(own); if (returns?.kind) at.node(returns, own, { indent: at.step }); }
  // WITH RECOMPILE, EXECUTE AS OWNER
  while (at.leaf && !at.has(end)) if (at.is('WITH')) { const own = part(at, box, { gap: GAPS.LINE }); at.take(own); while (at.leaf && !at.is('AS', 'BEGIN') && !at.has(end)) { const item = part(at, own); while (at.leaf && !at.sign(',') && !at.is('AS', 'BEGIN')) { const isUser = at.is('EXECUTE', 'EXEC'); at.take(item); if (isUser) { const user = at.open(item, { indent: at.step }); at.take(user); at.take(user); } } if (at.sign(',')) at.take(own, { gap: GAPS.ONE }); } } else if (at.is('EXTERNAL')) { const own = part(at, box, { gap: GAPS.LINE }); while (at.leaf && !at.sign(';')) at.take(own, { gap: GAPS.CLOSE }); } else { if (at.is('AS')) level(at); at.take(box, at.is('AS') ? { indent: 0 } : undefined); }
  return inner !== undefined;
}
/** @a int, @b int = 1 without parentheses: beside the name, or below it behind a comment. */
function listed(node, box, at) {
  const { parameters: nodes = [] } = node, { style, typesOf } = at, isList = nodes.length > 1; if (!nodes.length) return; at.typesOf = style.ROUTINE_ARG_ALIGN_TYPES ? new Column() : undefined;
  const isNoted = at.leaves[at.at].isComment, isBelow = isNoted && at.leaf.lines > 0; if (isNoted) at.comments(box, { indent: at.step }, {});
  // Place elements asks for a line below the name as soon as the list has several, Place comma and Chop if long take the breaks of the text away.
  const { ROUTINE_ARG_OPENING: opening, ROUTINE_ARG_CONTENT: content, ROUTINE_ARG_COMMA: comma } = style, first = nodes[0].start, wrap = wrapBy(at, 'ROUTINE_ARG_WRAP'), isFree = style.ROUTINE_ARG_WRAP !== 2, isLeading = nodes.some((item, index) => index && !at.leaves[at.indexOf(item.start)].lines && at.breaksIn(nodes[index - 1].end, item.start));
  const place = isList && content > 1 && !isLeading ? { gap: at.breaksIn(first, nodes.at(-1).start) ? GAPS.LINE : GAPS.ONE, wrap: new Wrap('chop', { first: true }), indent: content === 3 ? 0 : at.step } : { gap: isBelow ? GAPS.LINE : opening === 1 ? GAPS.ONE : GAPS.SPACE, indent: isLeading && (isNoted || opening !== 1 && opening !== 4) ? 0 : opening === 4 && isList && !isLeading ? at.step * 2 : at.step };
  const isSunk = isNoted && !isLeading, list = isSunk ? box : at.open(box, { ...place, isAnchor: isList && at.breaksIn(first, nodes[0].end) }), isBegin = comma === 1 && !isLeading, looseness = loosely(at, false, !isNoted); commaList(at, list, nodes, undefined, { wrap: isBegin || isLeading ? undefined : wrap, align: isList ? undefined : null, ...looseness, tail(item, into) { if (item === nodes.at(-1) && isTail(at)) tail(at, box, 0); else looseness.tail(item, into); }, ...(isSunk ? { first: place.gap, props: { indent: isBegin ? 0 : place.indent } } : undefined), after: isFree && !isBegin ? { ...GAPS.CLOSE, isKept: true } : GAPS.ONE, commaProps: { gap: isFree && (!comma || isLeading && comma === 1) ? { ...AS_WRITTEN, isKept: true } : GAPS.NONE, indent: 0, isFar: true, wrap: isBegin ? wrap : undefined } }); at.typesOf = typesOf;
}
/** RETURNS @t TABLE (a int, …) */
function variable(node, box, at, gap = GAPS.LINE) {
  const own = part(at, box, { gap }), nodes = (Array.isArray(node) ? [...node] : [...node.columns, ...node.constraints]).sort((a, b) => a.start - b.start), before = at.inTable, inTable = columnsOf(); while (at.leaf && !at.is('TABLE')) at.take(own);
  const table = at.open(own, { isAnchor: true, indent: at.step }); at.take(table); at.inTable = inTable; body(at, table, nodes, (item, into) => { inTable.line = into; at.node(item, into); }); at.inTable = before;
}
/** RETURNS TABLE AS RETURN (SELECT …): RETURNS begins a line as soon as the query has several. */
function tableFunction(node, box, at) {
  const { body: inner } = node, value = inner?.body?.[0], query = value?.value ?? value?.query, long = query && (at.breaksIn(at.leaves[at.at - 1].start, query.start) || spans(at, query) || hasClauses(query) && !mayShare(at)), own = part(at, box, { gap: long ? GAPS.LINE : GAPS.SPACE }); at.take(own); let words = part(at, own); while (at.leaf && !(query && at.has(query.start)) && !at.sign('(')) { if (at.is('WITH')) { const own = part(at, words); while (at.leaf && !at.is('AS')) at.take(own); } else at.take(words); } if (!query) { at.rest(words); return; } const isInParens = at.sign('('), inside = query.body?.kind === 'group' ? query.body.query : query; if (isInParens) at.take(words, { gap: GAPS.NONE });
  if (inside.kind === 'query' && isInParens) subquery(inside, words, at); else { const isBelow = at.leaves[at.at].lines > 0; queryIn(at, inside, isBelow ? at.open(words, { indent: at.step }) : words, true); } if (at.sign(')')) at.take(words, { gap: GAPS.NONE });
}

module.exports = { altered, head, isAltered };
