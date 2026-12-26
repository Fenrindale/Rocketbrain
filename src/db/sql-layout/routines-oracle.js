'use strict';

const { plainly } = require('./builder');
const { GAPS } = require('./engine');
const { body: elementsOf, columnsOf } = require('./definitions');
const { clause, commaList, inMode } = require('./lists');
const { nameOf, parameters, part, routineBody, triggerParts } = require('./routines-heads');
const { sections, statements } = require('./routines-blocks');
const { typed } = require('./routines-declarations');
const { coded, last, level, semicolon } = require('./routines-lines');
const { AS_WRITTEN, wrapsOf } = require('./subqueries');

// CREATE PROCEDURE, FUNCTION, TRIGGER, PACKAGE and TYPE of Oracle up to their bodies.

/** The name of a package or a type, the words behind it, and AS or IS, which goes back to the left. */
function named(node, box, at, end) { nameOf(node, box, at); let own = box; while (at.leaf && !at.is('AS', 'IS') && !at.has(end) && !(at.sign('(') && node.kind === 'create-type')) { if (at.is('UNDER', 'ACCESSIBLE')) own = part(at, box); at.take(own); } level(at); at.word(box, ['AS', 'IS'], { indent: 0, ...(at.style.ROUTINE_AS_WRAP && (node.kind === 'package' || node.isBody) ? { gap: GAPS.LINE } : undefined) }); }

/** What stands in a package or in the body of a type, each on a line of its own. */
const contents = (box, at, nodes) => inMode(at, 'lines', undefined, () => statements(at, box, nodes, { apart: true, lead: 'below' }));

/** Where a type ends, with its character set: VARCHAR2 CHARACTER SET a%CHARSET. */
const endOf = (at, { end }) => { const from = at.indexOf(end); return at.leaves[from]?.token?.upper === 'CHARACTER' ? at.leaves[from + 4]?.end ?? end : end; };

/**
 * INSERT INTO t VALUES l_rows(i): a record instead of a list in parentheses. The original doesn't know the element of a collection there. Where VALUES or the record begins a line, the parenthesis is for it the beginning
 * of another statement, which has a line of its own. What follows the record is unknown to it, too, and stays as it is written.
 */
function insertRecord(node, box, at) {
  const { rows: [{ items: [record] }], values, returning } = node, isElement = record.kind === 'call' && record.parts.length === 1, open = isElement ? record.open.start : record.end, { end } = at;
  const isApart = isElement && at.leaves.slice(at.indexOf(values.start), at.indexOf(open)).some(({ lines }) => lines > 0) && at.style.keepsBreaks, isLines = at.breaksIn(node.start, open) || !isApart && at.breaksIn(record.end, returning?.start ?? record.end), inForall = node.parent?.type === 'FORALL', isInset = inForall && !at.leaves[at.indexOf(node.start)].lines, gap = isLines ? GAPS.LINE : GAPS.ONE;
  box.goesOn = true; at.end = at.indexOf(values.start); inMode(at, isLines ? 'lines' : 'glued', undefined, () => { at.common.insert({ ...node, rows: undefined, values: undefined, returning: undefined }, box, at); }); at.end = end;
  let own = at.open(box, { gap, indent: isInset ? at.step : 0 }); own.goesOn = true; at.take(own); at.take(own, { gap: GAPS.CLOSE }); at.until(own, open);
  if (isElement) {
    if (isApart) { own = at.open(box, { gap: GAPS.LINE, indent: inForall && !isInset ? -at.step : 0 }); own.goesOn = true; at.take(own); } else at.take(own, { gap: GAPS.ASIS });
    record.items.forEach((item, index) => { at.until(own, item); at.node(item, own, { gap: index ? undefined : GAPS.SHUT, indent: at.step }); }); at.until(own, record.end); if (at.sign('.') || at.sign('(')) at.take(own, { gap: GAPS.ASIS });
  }
  while (at.leaf) {
    const isInto = isLines && !isApart && at.is('INTO'), isBegun = !isInto && at.leaf.lines > 0 && (!isApart || at.leaves[at.at - 1].text === ','); if (isBegun) at.leaf.isFixed = true; if (isInto) { own = at.open(box, { gap: GAPS.LINE }); own.goesOn = true; }
    at.take(own, isApart && !at.sign(',') && !at.sign(')') && !at.sign('(') && !isBegun ? { gap: GAPS.ONE } : undefined);
  }
}
/** Whether an INSERT has a record in its VALUES. */
const hasRecord = ({ rows, values }) => values && rows?.length === 1 && rows[0].items.length === 1 && rows[0].start === rows[0].items[0].start && rows[0].items[0].kind !== 'paren';

const isInTrigger = node => { let above = node.parent; while (above && above.kind !== 'create-trigger') above = above.parent; return above !== undefined; };
/** The pragmas that the original knows with their arguments. */
const PRAGMAS = new Set(['EXCEPTION_INIT', 'INLINE', 'RESTRICT_REFERENCES']);

const rules = {
  // PRAGMA EXCEPTION_INIT(e, -1): what stands in the parentheses stays as it is written, but there is a blank before a name behind a comma.
  other(node, box, at) {
    if (node.word !== 'PRAGMA') { (at.common.other ?? plainly)(node, box, at); return; } box.goesOn = true; const { step: indent } = at; at.take(box); const { leaf } = at; if (leaf) at.take(box, { indent }); if (!at.sign('(')) return; at.take(box, { indent, gap: PRAGMAS.has(leaf.token.upper) ? GAPS.CLOSE : AS_WRITTEN });
    while (at.leaf) at.take(box, { indent, gap: at.leaves[at.at - 1].text === ',' && at.leaf.token.kind !== 'number' && at.leaf.token.kind !== 'string' && at.leaf.token.kind !== 'symbol' ? GAPS.CLOSE : AS_WRITTEN });
  },
  // Outside of the statements of SQL a word like ADD or DATE before a parenthesis is a name like any other, and so is UPDATING outside of a trigger.
  call(node, box, at) {
    const { parts } = node, isName = parts?.length === 1 && (parts[0].upper === 'UPDATING' ? !isInTrigger(node) : at.isInBlock && !at.clauses && parts[0].kind === 'word'); at.common.call(isName ? { ...node, parts: [{ ...parts[0], kind: 'name', upper: undefined }] } : node, box, at);
  },
  // WITH FUNCTION f … END; before the queries. What stands beside the word before it counts from the beginning of the line; a break stays between the routines, but not before the queries.
  with(node, box, at) {
    const routines = node.items.filter(({ kind }) => kind === 'create-routine'), queries = node.items.slice(routines.length); if (!routines.length || queries.some(({ kind }) => kind === 'create-routine')) { at.common.with(node, box, at); return; }
    const own = clause(at, box), props = { gap: GAPS.CLOSE, indent: at.step }; own.goesOn = true; at.take(own); for (const item of routines) { at.comments(own, { indent: at.step }); at.node(item, own, props); semicolon(at, own); }
    if (queries.length) { at.comments(own, { indent: at.step }); commaList(at, at.open(own, { ...props, gap: GAPS.ONE }), queries, queries.map(item => item.comma).filter(Boolean), wrapsOf(at, 'WITH_EL_WRAP', own, queries)); }
  },
  insert(node, box, at) { if (at.isInBlock && hasRecord(node)) insertRecord(node, box, at); else at.common.insert(node, box, at); },
  'create-routine'(node, box, at) {
    // CREATE OR REPLACE and the word behind it are never parted.
    coded(at); const { declared } = at, { body, returns } = node; at.declared = undefined; box.goesOn = true; if (at.is('CREATE')) { at.take(box); while (at.is('OR', 'REPLACE')) at.take(box, { gap: GAPS.ONE }); if (!at.is('EDITIONABLE', 'NONEDITIONABLE')) at.take(box, { gap: GAPS.ONE }); }
    nameOf(node, box, at); parameters(node, box, at); const end = body?.start ?? node.end;
    // As soon as RETURN and the type have several lines, they begin one, and then blank lines stay before them.
    if (at.is('RETURN') && !at.has(end)) {
      const own = part(at, box, { isAlone: true, gap: returns?.kind && at.breaksIn(at.leaf.start, endOf(at, returns)) ? GAPS.LINE : undefined }); at.take(own);
      if (returns?.kind && !at.has(returns.end)) { at.until(own, returns); typed(at, own, returns, { indent: at.step }); } else if (at.is('SELF')) { at.take(own); at.take(box, { indent: 0 }); at.take(box); }
    }
    // The library of an external routine in a package and what belongs to it stand on lines of their own.
    let own = box, isExternal = false; while (at.leaf && !at.has(end)) { if (at.sign(';')) { semicolon(at, box, { isFree: true }); continue; } if (isExternal && at.is('LIBRARY', 'NAME', 'LANGUAGE', 'CONTEXT') || node.isLocal && (at.is('AGGREGATE') || at.is('USING') && at.leaves[at.at - 1].token?.upper !== 'AGGREGATE')) own = part(at, box, { gap: GAPS.LINE, indent: 0 }); isExternal ||= node.isLocal && at.is('EXTERNAL'); at.take(own, at.is('AS') ? { indent: 0 } : undefined); } if (body) routineBody(body, box, at); at.declared = declared;
  },
  'create-trigger'(node, box, at) {
    coded(at); const { body, call } = node, end = (body?.isBare ? body.declarations?.[0] ?? body.body[0] : body ?? call)?.start ?? node.end, others = { FOLLOWS: 'CLOSE', PRECEDES: 'CLOSE', FORWARD: 'CLOSE', REVERSE: 'CLOSE' };
    // The original doesn't know the rows of a nested table: what follows stays as it is written.
    nameOf(node, box, at); triggerParts(at, box, node, end, node.isNested ? { ON: 'LINE', REFERENCING: 'CLOSE', FOR: 'CLOSE' } : { ON: 'LINE', REFERENCING: 'LINE', FOR: 'LINE', ENABLE: 'LINE', DISABLE: 'LINE', WHEN: 'LINE', COMPOUND: 'CLOSE', TRIGGER: 'CLOSE', CALL: 'LINE', ...others });
    if (body?.isBare) sections(at, box, body); else if (body) routineBody(body, box, at);
  },
  package(node, box, at) {
    coded(at); const { declarations = [], body } = node; named(node, box, at, (declarations[0] ?? body)?.start ?? node.end); const [first = body] = declarations; while (at.leaf && !(first ? at.has(first.start) : at.is('END'))) at.take(box); contents(box, at, declarations);
    if (body?.kind === 'block') { at.isPackage = true; at.node(body, box, { gap: GAPS.LINE }); return; } while (at.sign(';')) at.take(box); last(at, box, undefined, at.step);
  },
  'create-type'(node, box, at) {
    const nodes = [...node.fields ?? [], ...node.members ?? []].sort((a, b) => a.start - b.start); if (!nodes.length && !node.isBody) { at.common['create-type'](node, box, at); return; } coded(at); named(node, box, at, nodes[0]?.start ?? node.end); if (node.isBody) { contents(box, at, nodes); last(at, box, undefined, at.step); return; }
    while (at.leaf && !at.sign('(')) at.take(box); const columns = columnsOf(); at.inTable = columns; elementsOf(at, box, nodes, (item, own) => { columns.line = own; own.goesOn = true; at.node(item, own); }); at.inTable = undefined;
  }
};

module.exports = { rules };
