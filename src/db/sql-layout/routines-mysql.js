'use strict';

const { isVersion, plainly } = require('./builder');
const { GAPS, Wrap } = require('./engine');
const { rules: definitions } = require('./definitions');
const { rules: views } = require('./definitions-views');
const { clause, commaList, inMode } = require('./lists');
const { isTail, loosely } = require('./routines-comments');
const { parameters } = require('./routines-heads');
const { CHANGES, KEPT, closing, ending, insetOfValue, isOver, line, outermost, part, queryIn, statements, valueOf } = require('./routines-parts');
const { besideWhen, label, rules: branches } = require('./routines-mysql-branches');
const { eventParts, packageOf } = require('./routines-mysql-events');

// The routines of MySQL and MariaDB: procedures, functions, triggers and events, and the statements of their bodies.

/** The statements that begin a line below the head of a routine. The others stay behind it. */
const BELOW = new Set(['set', 'set-option', 'return', 'leave', 'open', 'fetch', 'close', 'grant', 'revoke', 'create-index', 'use', 'show']);
const BELOW_WORDS = new Set(['SAVEPOINT', 'KILL', 'ANALYZE', 'RENAME', 'PREPARE', 'SIGNAL', 'LOCK', 'START', 'ITERATE', 'SHOW']);
/** How many words an option of a routine has, by the first one. */
const OPTIONS = { COMMENT: 2, LANGUAGE: 2, NOT: 2, DETERMINISTIC: 1, CONTAINS: 2, NO: 2, READS: 3, MODIFIES: 3, SQL: 3 };

/** Whether the one statement of a routine begins a line. */
function isBelow(at, node) {
  const { word } = node; if (BELOW.has(node.kind) && !(node.kind === 'set-option' && at.next(1, 'PASSWORD')) || BELOW_WORDS.has(word ?? node.token?.upper)) return true;
  return word === 'ROLLBACK' && at.next(1, 'TO') || at.is('ALTER') && at.next(1, 'DATABASE', 'EVENT');
}

const rules = {
  ...branches,
  'create-routine'(node, box, at) {
    const { isInBlock, column = 0, isApart } = at; at.isInBlock = false; at.isApart = true; box.goesOn = true; if (node.what === 'EVENT') event(node, box, at); else routine(node, box, at); at.isInBlock = isInBlock; at.column = column; at.isApart = isApart;
  },
  'create-trigger'(node, box, at) {
    const { body, table } = node, last = body?.start ?? node.end, { isInBlock, isApart, column } = at; if (!table) { plainly(node, box, at); return; } box.goesOn = true; at.isInBlock = false; at.isApart = true; head(node, box, at);
    let own; while (at.leaf && !at.has(last)) {
      if (at.is('BEFORE', 'AFTER', 'ON', 'FOR', 'INSTEAD')) own = part(at, box, { gap: GAPS.LINE }); else if (at.is('FOLLOWS', 'PRECEDES', 'CALL')) own = part(at, box); at.take(own ?? box, at.sign('(') ? { gap: GAPS.NONE } : undefined);
    }
    if (body) single(body, box, at, true); at.isInBlock = isInBlock; at.isApart = isApart; at.column = column;
  },
  'parameter-definition'(node, box, at) { if (at.typesOf && node.type?.kind) { at.until(box, node.type); at.node(node.type, box, { column: at.typesOf, from: box, indent: at.step }); } plainly(node, box, at); },
  package: packageOf,

  block(node, box, at) {
    const { isInBlock, isApart, column = 0 } = at; inMode(at, 'lines', undefined, () => {
      if (node.isBare) { statements(at, box, node.body, { indent: 0 }); return; } if (isInBlock === undefined) at.column = 0; besideWhen(at, node); at.isInBlock = true; at.isApart = false; const { beginToken, endToken } = node;
      if (!at.has(beginToken.start)) label(at, box, beginToken); const head = box.kids.length ? line(at, box) : box; head.goesOn = true; at.take(head); const [first = endToken] = [...node.declarations, ...node.body], isAtomic = at.is('NOT'); at.until(isAtomic ? at.open(head, { gap: GAPS.LINE, indent: at.step }) : head, first); statements(at, box, [...node.declarations, ...node.body], isAtomic ? { first: GAPS.SPACE } : undefined); while (at.leaf && !(endToken && at.has(endToken.start))) at.take(box, { indent: at.step });
      if (at.leaf) { const last = closing(at, box); at.take(last); at.rest(last); }
    }); at.isInBlock = isInBlock; at.isApart = isApart; at.column = column;
  },
  // The query of a new table or view is laid out like the other queries of a block.
  'create-table'(node, box, at) { created(node, box, at, definitions); },
  'create-view'(node, box, at) { created(node, box, at, views); },

  // DECLARE … HANDLER FOR 1062, NOT FOUND …
  handler(node, box, at) {
    box.goesOn = true; const { body = [] } = node; while (at.leaf && !(body[0] && at.has(body[0].start))) if (at.is('SQLSTATE', 'NOT') && body.length) { const own = part(at, box); at.take(own); while (at.is('VALUE', 'FOUND') || at.leaf?.token.kind === 'string') at.take(own); } else at.take(box);
    const [item] = body; if (!item) return; if (CHANGES.has(item.kind)) queryIn(at, item, at.open(box, { indent: at.step })); else at.node(item, box, { indent: at.step });
  },
  // DECLARE c CONDITION FOR …, DECLARE c CURSOR FOR …: what follows the name goes one step further.
  'condition-definition'(node, box, at) {
    box.goesOn = true; at.take(box); const own = part(at, box); at.take(own); while (at.leaf && !at.is('SQLSTATE')) at.take(own); if (at.leaf) at.rest(part(at, own));
  },
  'cursor-definition'(node, box, at) {
    box.goesOn = true; const { query, parameters = [] } = node; at.take(box); const own = part(at, box); at.take(own); if (parameters.length) { at.until(own, parameters[0]); commaList(at, own, parameters, undefined, { ...loosely(at), props: { indent: at.step } }); at.until(own, undefined, undefined, ')'); at.take(own); }
    at.until(own, query); if (query?.kind === 'query') queryIn(at, query, at.open(own, { gap: GAPS.CLOSE, indent: at.step }));
  },
  declare(node, box, at) {
    const { variables = [], type, value } = node; box.goesOn = true; at.take(box); if (!type?.kind || !variables.length) { plainly(node, box, at); return; } commaList(at, box, variables, undefined, { ...loosely(at), align: null, props: { indent: at.step } });
    typed(at, box, type, at.leaves[at.indexOf(value?.start ?? node.end) - 1]?.start ?? type.end); if (value) { const own = part(at, box); at.until(own, value); valueOf(at, own, value); }
  },
  'call-statement'(node, box, at) { outermost(at); plainly(node, box, at); },
  set(node, box, at) { outermost(at); box.goesOn = true; at.take(box); assignments(at, box, node.items); },
  raise(node, box, at) {
    box.goesOn = true; at.take(box); if (at.is('SQLSTATE')) { const own = part(at, box); at.take(own); at.word(own, ['VALUE']); at.take(own); } while (at.leaf && !at.is('SET')) at.take(box); if (!at.leaf) return;
    const own = part(at, box); at.take(own); const wrap = valueWrap(at); while (at.leaf) { let to = at.at + 1, depth = 0; for (; to < at.end; to++) { const { text } = at.leaves[to]; if (text === '(') depth++; else if (text === ')') depth--; else if (text === ',' && !depth) break; } const isKept = !isOver(at, at.leaf.start, at.leaves[to - 1].end, 72), last = at.leaves[to]?.start ?? node.end, item = part(at, own, isKept ? undefined : { wrap }); at.take(item); if (at.sign('=')) at.take(item); if (at.leaf && !at.has(last)) { const value = part(at, item, { indent: at.step * 2, wrap: isKept ? undefined : wrap }); while (at.leaf && !at.has(last)) at.take(value, at.sign('(') && at.leaves[at.at - 1].token.kind !== 'symbol' ? { gap: GAPS.TIGHT } : undefined); } if (at.sign(',')) at.take(own); }
  },
  into(node, box, at) { const own = at.clauses ? clause(at, box) : at.open(box); at.take(own); own.goesOn = true; if (at.is('OUTFILE')) at.rest(own, { indent: at.step }); else if (at.leaf) at.rest(at.open(own, { indent: at.step, goesOn: false })); },
  fetch(node, box, at) { box.goesOn = true; const { into = [] } = node, isFrom = !at.next(1, 'INTO') && !at.next(2, 'INTO'); while (at.leaf && !at.is('INTO')) at.take(box); if (at.leaf) names(at, box, into, isFrom ? 0 : at.step); },
  open(node, box, at) { box.goesOn = true; at.until(box, node.arguments?.[0]?.start ?? node.end, undefined, '('); if (at.sign('(')) at.take(box, { gap: GAPS.TIGHT }); plainly(node, box, at); },
  return(node, box, at) { box.goesOn = true; at.take(box); if (node.value) valueOf(at, box, node.value); },
  // COMMIT WORK AND NO CHAIN RELEASE
  transaction(node, box, at) {
    box.goesOn = true; while (at.leaf) if (at.is('AND')) { const own = part(at, box); at.take(own); at.word(own, ['NO']); at.word(own, ['CHAIN']); } else at.take(box);
  },
  do(node, box, at) {
    outermost(at); box.goesOn = true; at.take(box); commaList(at, box, node.items, undefined, { ...loosely(at), align: null, props: { indent: at.step } });
  },
  // EXECUTE s USING a, b
  other(node, box, at) { box.goesOn = true; if (node.word === 'ALTER' && altered(node, box, at)) return; if (node.word !== 'EXECUTE') { (at.common.other ?? plainly)(node, box, at); return; } while (at.leaf && !at.is('USING')) at.take(box, at.sign('(') ? { gap: GAPS.TIGHT } : undefined); if (at.leaf) { const own = part(at, box); at.take(own); while (at.leaf) { if (at.leaves[at.at].isComment) at.comments(own, isTail(at) ? { indent: at.step, isCounted: true } : undefined); at.take(own); } } }
};

/** DEFINER = x of a trigger and an event: the blank behind the sign stays as it is written. Unlike elsewhere the sign of a version behind one of the words themselves always has a blank before it. */
function head(node, box, at) {
  let own = box; while (at.leaf && at.leaf.start < node.target.start) {
    if (at.is('DEFINER')) own = part(at, box);
    const isWord = at.is('CREATE', 'TRIGGER', 'EVENT'); if (isWord) own = box; at.take(own, at.leaves[at.at - 1]?.text === '=' ? { gap: GAPS.ASIS } : undefined); const sign = at.leaves[at.at]; if (isWord && sign?.isComment && isVersion(sign.text)) sign.isApart = true;
  }
  at.node(node.target, box, { indent: at.step });
}
function created(node, box, at, rules) {
  const { query } = node; if (!at.isInBlock || !query) { rules[node.kind](node, box, at); return; }
  if (node.open) rules[node.kind]({ ...node, query: undefined, end: at.leaves[at.indexOf(query.start) - 1].start }, box, at); else { box.isAnchor = true; box.goesOn = true; }
  while (at.leaf && !at.is('AS') && !at.has(query.start)) at.take(box); at.word(box, 'AS', { indent: 0 }); at.until(box, query); queryIn(at, query, at.open(box, { gap: GAPS.LINE }));
}
/** A type, and its character set and collation a step further: VARCHAR(10) CHARACTER SET utf8 COLLATE utf8_bin. */
function typed(at, into, type, to) {
  const own = part(at, into), isSet = () => at.is('CHARSET', 'COLLATE') || at.is('CHARACTER') && at.next(1, 'SET'); let first = at.indexOf(type.start) + 1; while (first < at.end && at.leaves[first].start < to && !['CHARSET', 'COLLATE', 'CHARACTER'].includes(at.leaves[first].token?.upper)) first++;
  const { start: end = to } = at.leaves[first] ?? {}; at.node(end < type.end ? { ...type, end } : type, own); while (at.leaf && !at.has(to) && isSet()) { const words = part(at, own); at.take(words); do at.take(part(at, words)); while (at.leaf && !at.has(to) && !isSet() && at.leaves[at.at - 1].token?.upper === 'SET'); }
}
/** INTO a, b. */
function names(at, box, nodes, indent) { const own = part(at, box); at.take(own); if (nodes.length) commaList(at, own, nodes, undefined, { ...loosely(at, !at.leaves[at.at - 1].lines), align: null, props: { indent } }); }
/** A value that does not fit behind its sign goes to a line of its own, and so does a long assignment. */
const valueWrap = at => new Wrap(at.mode === 'glued' ? 'none' : 'needed', { first: true });
/** a = 1, b = 2: the sign goes to the right of the name, and the value to the right of the sign. */
function assignments(at, box, nodes) {
  const wrap = valueWrap(at);
  commaList(at, box, nodes, undefined, { ...loosely(at), align: null, props: { indent: at.step }, each: (node, own) => {
    const { target, value } = node, isKept = !isOver(at, node.start, node.end, 72); if (!isKept) own.wrap = wrap; if (!value) { at.until(own, node.end); return; } while (at.leaf && !(target?.kind ? at.has(target.end) : at.sign('=') || at.sign(':=')) && !at.has(value.start)) at.take(own); if (at.has(value.start)) { at.node(value, own); return; }
    at.until(own, value.start, { indent: at.step }); valueOf(at, own, value, { gap: GAPS.CLOSE, indent: insetOfValue(at), isCounted: at.leaves[at.at - 1].lines > 0, wrap: isKept ? undefined : wrap });
  } });
}

/** CREATE PROCEDURE and FUNCTION. */
function routine(node, box, at) {
  let hasOption = false; at.take(box); if (at.leaves[at.at]?.text === '*/') at.leaves[at.at].isTight = true; while (at.is('OR', 'REPLACE')) at.take(box, { gap: GAPS.ONE });
  // DEFINER stands below CREATE, and then the options below the name need no line.
  if (at.is('DEFINER')) { hasOption = true; const own = part(at, box, { gap: GAPS.LINE }); while (at.leaf && !at.has(node.target.start) && !at.is('PROCEDURE', 'FUNCTION', 'AGGREGATE')) at.take(own); } else if (at.is('PROCEDURE', 'FUNCTION')) at.take(box, { gap: GAPS.ONE });
  at.until(box, node.target); at.node(node.target, box, { indent: at.step }); parameters(node, box, at); const { body, returns } = node;
  if (at.is('RETURNS')) { const own = part(at, box, { gap: at.breaksIn(at.leaf.start, returns?.end ?? at.leaf.end) ? GAPS.NEXT : GAPS.CLOSE }); at.take(own); if (returns?.kind) typed(at, own, returns, body?.start ?? node.end); }
  options(at, box, hasOption, body);
  if (body) single(body, box, at);
}
/** COMMENT 'x', READS SQL DATA: the first one has a line of its own unless there is a DEFINER, and all of them as soon as one does not fit. */
function options(at, box, isSecond, body) {
  const wrap = new Wrap('chop', { first: true }); let isBehind = false; while (at.leaf && !(body && at.has(body.start)) && OPTIONS[at.leaf.token.upper]) {
    const isLanguage = at.is('LANGUAGE'), own = part(at, box, { gap: isSecond && !isBehind ? KEPT : GAPS.LINE, wrap }); for (let count = OPTIONS[at.leaf.token.upper]; count > 0; count--) at.take(own); isSecond = true; isBehind = isLanguage;
  }
}
/** The body of a routine. isBeside: of a trigger, whose one statement stands behind its head. */
function single(node, box, at, isBeside = false) {
  if (!node.isBare) { at.node(node, box, { gap: GAPS.LINE }); return; }
  inMode(at, 'lines', undefined, () => { for (const item of node.body) {
    const isQuery = CHANGES.has(item.kind), own = at.open(box, isBeside || !isQuery ? { gap: isBeside ? GAPS.CLOSE : isBelow(at, item) ? GAPS.LINE : GAPS.SPACE, indent: at.step } : { gap: GAPS.LINE }); at.column = isQuery ? 0 : at.step; if (isQuery) queryIn(at, item, own, true); else at.node(item, own); ending(at, own, true); } });
}
/** CREATE EVENT and ALTER EVENT: ON SCHEDULE EVERY 1 DAY STARTS … DO … */
function event(node, box, at) {
  const { body } = node; head(node, box, at); eventParts(box, at, body?.start ?? node.end); if (!body) return; if (body.isBare) { single(body, box, at, true); return; } at.node(body, box, { indent: at.step });
}
/** ALTER PROCEDURE, ALTER FUNCTION and an ALTER EVENT that gives no new body: the same parts as behind CREATE. */
function altered(node, box, at) {
  let what = 1; if (at.next(1, 'DEFINER')) while (at.after(what) && !at.next(what, 'EVENT')) what++; if (!at.next(what, 'PROCEDURE', 'FUNCTION', 'EVENT')) return false; at.take(box);
  if (at.is('DEFINER')) { const own = part(at, box); while (!at.is('EVENT')) at.take(own, at.leaves[at.at - 1]?.text === '=' ? { gap: GAPS.ASIS } : undefined); } const isEvent = at.is('EVENT'); at.take(box); at.take(box); if (at.sign('.')) { at.take(box); at.take(box); }
  if (isEvent) eventParts(box, at, node.end); else options(at, box, true); return true;
}

module.exports = { rules };
