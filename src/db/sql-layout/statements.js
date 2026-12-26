'use strict';

const { walk, childrenOf } = require('../syntax');
const { Routines } = require('../syntax/routines');
const { plainly } = require('./builder');
const { AS_WRITTEN, linedMode } = require('./subqueries');
const { GAPS } = require('./engine');
const { commaList, cortege, inMode } = require('./lists');
const { clauses, definition, table } = require('./clauses');

// The statements that neither ask for rows nor change them nor make something: SET, COPY, LOAD DATA, PREPARE, VACUUM, EXPLAIN. Their words stay on one line; a break of the text stays, and what follows it
// goes to the right.

/** The tree of a part of a statement that the reader only passes over: a query in COPY (…) or behind PREPARE … AS. first, last: numbers of leaves. */
function treeOf(at, first, last) {
  const tokens = at.leaves.slice(first, last).filter(leaf => !leaf.isComment).map(leaf => leaf.token), reader = new Routines(at.text, tokens, { dialect: at.dialect, comments: [] }), tree = tokens.length ? reader.attempt(() => reader.statement()) : undefined;
  if (!tree || !reader.isOver) return undefined; walk(tree, node => { for (const child of childrenOf(node)) child.parent = node; }); return tree;
}
/** Lays out a statement within another one, each of its clauses below its first word. */
function within(at, node, box, props) { const { isApart } = at; at.isApart = true; try { inMode(at, linedMode(at, node), undefined, () => at.node(node, box, props)); } finally { at.isApart = isApart; } }
/** Every query with a table has a line for each clause here, as it is outside of a routine. */
const apart = build => (node, box, at) => { const { isApart } = at; at.isApart = true; try { build(node, box, at); } finally { at.isApart = isApart; } };

/** The number of the leaf behind the parenthesis that opens at a leaf. */
function closing(at, index) { let depth = 0; for (; index < at.end; index++) { const { text, isComment } = at.leaves[index]; if (isComment) continue; if (text === '(') depth++; else if (text === ')' && --depth === 0) return index; } return at.end; }

/** All up to a sign or the end of the statement; behind a comma the blank stays as it is written. */
const asWritten = (at, box, props, sign) => { while (at.leaf && !(sign && at.sign(sign))) at.take(box, at.leaves[at.at - 1]?.text === ',' ? { ...props, gap: AS_WRITTEN } : props); };

/** Words behind which something belongs to them. */
const OTHERS = { mysql: table('LIKE COLLATE'), usual: table('') }; OTHERS.mariadb = OTHERS.mysql;
const LOAD = table('CHARACTER SET TERMINATED ENCLOSED ESCAPED STARTING');
const NAMED = new Set(['VACUUM', 'ANALYZE', 'COPY']), GIVEN = new Set(['EXECUTE', 'NOTIFY', 'IMPORT']);

const others = {
  /** COPY (SELECT …) TO: the query has a line for each clause. */
  COPY(node, box, at) {
    at.take(box); if (at.sign('(')) { const first = at.indexOf(at.leaf.start), last = closing(at, first), query = treeOf(at, first + 1, last); if (query) { const own = at.open(box, { indent: at.step, gap: GAPS.CLOSE }); at.take(own); within(at, query, own, { gap: GAPS.NONE }); at.until(own, at.leaves[last].start); at.take(own, { gap: GAPS.NONE }); } } named(node, box, at);
  },
  PREPARE(node, box, at) {
    let first = at.at; while (first < at.end && at.leaves[first].token?.upper !== 'AS') first++; const query = first < at.end ? treeOf(at, first + 1, at.end) : undefined; at.until(box, at.leaves[first]?.start ?? node.end, { gap: undefined }, '('); if (at.sign('(')) at.take(box, { gap: AS_WRITTEN }); if (!query) { at.rest(box); return; }
    at.until(box, query.start); within(at, query, box, { indent: at.step * 2 });
  }
};
/** VACUUM t (a, b): the names of columns below each other. */
function named(node, box, at) {
  const isCopy = node.word === 'COPY'; let isFirst = true, isGiven = false;
  while (at.leaf) {
    const before = at.leaves[at.at - 1]?.token; if (at.sign('(') && isFirst && before && before.kind !== 'symbol' && !at.next(1, 'FORMAT', 'ANALYZE', 'VERBOSE')) { isFirst = before === node.token; const own = at.open(box, { indent: at.step * 2, gap: GAPS.CLOSE }), end = closing(at, at.at), names = at.leaves.slice(at.at + 1, end).filter(leaf => !leaf.isComment && leaf.text !== ','); cortege(at, own, names, undefined, { each: (name, into) => at.until(into, name.end) }); continue; }
    // ( FORMAT csv,HEADER ) keeps the blanks behind its commas.
    const leaf = at.take(box, isGiven || !isCopy && at.leaves[at.at - 1].text === ',' || at.sign('(') && before?.kind === 'string' ? { gap: AS_WRITTEN } : at.sign('(') ? { gap: GAPS.CLOSE } : undefined); isGiven = isCopy && leaf.text === ',';
  }
}

const rules = {
  other: apart((node, box, at) => {
    if (definition(node, box, at)) return; box.goesOn = true; const { word } = node; if (others[word] && !(word === 'PREPARE' && at.dialect !== 'postgresql')) { others[word](node, box, at); return; } if (word === 'ANALYZE' && at.dialect !== 'postgresql') { asWritten(at, box); return; }
    if (node.isLine && word !== 'SET') { at.rest(box, { gap: GAPS.ASIS }); return; } if (NAMED.has(word)) { at.take(box); named(node, box, at); } else if (GIVEN.has(word)) { let isGiven = false; while (at.leaf) { const isOpen = at.sign('('), leaf = at.take(box, isOpen && word !== 'IMPORT' || isGiven ? { gap: AS_WRITTEN } : isOpen ? { gap: GAPS.CLOSE } : undefined); isGiven = leaf.text === ',' && word !== 'NOTIFY'; } } else { at.take(box); clauses(at, node, box, OTHERS[at.dialect] ?? OTHERS.usual); }
  }),
  // SET a = b, SET a TO b: what stands behind the name belongs to it.
  'set-option'(node, box, at) {
    box.goesOn = true; at.take(box); if ((at.dialect === 'h2' || at.dialect === 'sqlserver') && at.leaves.slice(at.at, at.end).some(leaf => leaf.text === '=')) {
      // The value stands behind the name, and in SQL Server also behind the sign.
      const own = at.open(box, { indent: at.step }); own.goesOn = true; at.take(own); if (at.dialect === 'h2') { at.rest(own, { indent: at.step }); return; }
      const value = at.open(own, { indent: at.step }); value.goesOn = true; at.until(value, node.end, undefined, '='); at.take(value); at.rest(value, { indent: at.step }); return;
    }
    if (at.dialect !== 'postgresql') { clauses(at, node, box, OTHERS[at.dialect] ?? OTHERS.usual); return; } while (at.is('LOCAL', 'SESSION')) at.take(box); const isPlain = at.is('TIME', 'CHARACTERISTICS', 'TRANSACTION', 'ROLE', 'AUTHORIZATION', 'CONSTRAINTS'), { step } = at;
    if (isPlain) { at.rest(box); return; } const own = at.open(box, { indent: step }); own.goesOn = true; asWritten(at, own, undefined, '='); if (at.sign('=')) { at.take(own); asWritten(at, own, { indent: step * 2 }); }
  },
  set: apart((node, box, at) => {
    const { step } = at; box.goesOn = true; at.take(box); commaList(at, box, node.items, undefined, { align: null, props: { indent: step }, each: (item, own) => { own.goesOn = true; if (!item.value) { at.rest(own); return; } at.node(item.target, own); at.until(own, item.value); at.node(item.value, own, { indent: item.value.kind === 'subquery' ? step : step * 2 }); } });
  }),
  'call-statement': apart(plainly), print: apart(plainly),
  'load-data'(node, box, at) {
    box.goesOn = true; at.take(box); at.take(box); const own = at.open(box, { indent: at.step }), props = { indent: at.step }; own.goesOn = true; at.take(own); at.until(own, node.target.end); while (at.leaf && !at.is('SET') && !at.sign('(')) clauses(at, node, own, LOAD, { end: Math.min(node.end, firstOf(at)) });
    if (at.sign('(')) { const end = closing(at, at.at), names = at.leaves.slice(at.at + 1, end).filter(leaf => !leaf.isComment && leaf.text !== ','); cortege(at, at.open(own, props), names, undefined, { each: (name, into) => at.until(into, name.end) }); }
    if (at.leaf) { const list = at.open(own, props); list.goesOn = true; at.take(list); while (at.leaf) at.take(list, at.sign('(') ? { gap: AS_WRITTEN } : undefined); }
  },
  explain(node, box, at) {
    const { statement } = node, isKept = at.dialect === 'mysql' || at.dialect === 'mariadb', isShort = !statement || statement.kind === 'query' && !statement.with && !statement.order && (statement.body.kind === 'values' || statement.body.kind === 'select' && !statement.body.from && !statement.body.where);
    if (isShort || isKept && at.next(1) === false && at.after()?.text === '(' && at.leaf.token.upper !== 'EXPLAIN') at.along(box, node); else { box.goesOn = isKept; at.take(box); while (at.leaf && !at.has(statement.start)) at.take(box, isKept && at.leaves[at.at - 1] !== box.kids[0] ? undefined : { gap: at.leaves[at.at - 1].text === '(' || ',)'.includes(at.leaf.text) ? GAPS.NONE : GAPS.ONE }); const mode = linedMode(at, statement); if (mode === 'chop') within(at, statement, box, { gap: GAPS.CLOSE }); else at.node(statement, box, { gap: GAPS.LINE }); }
  }
};
/** The place of the next SET or parenthesis. */
function firstOf(at) { for (let index = at.at; index < at.end; index++) { const { text, token, start } = at.leaves[index]; if (token && (text === '(' || token.upper === 'SET' && at.leaves[index - 1]?.token?.upper !== 'CHARACTER')) return start; } return Infinity; }

module.exports = { rules, treeOf };
