'use strict';

const { Align, Block, Column, GAPS } = require('./engine');
const { commaGaps, isShortList, notes, openingOf, parens } = require('./lists');
const { AS_WRITTEN } = require('./queries');

// What the rules of new tables share: a parenthesis with a line for every element, and the columns that types, defaults and NOT NULL stand in.

const isMySql = at => at.dialect === 'mysql' || at.dialect === 'mariadb';
/** Whether what stands between two places fits on a line that begins at a column, with single blanks. */
function isFitting(at, from, to, column) { let sum = column; for (let index = at.indexOf(from); sum <= 120 && index < at.leaves.length && at.leaves[index].start < to; index++) { const { size, text, isLine } = at.leaves[index]; if (isLine) return false; sum += size + (text === ',' || text === '(' || text === ')' ? 0 : 1); } return sum <= 120; }
/** Whether a statement is so short that a table in it stays on its line: its letters, and half a letter for every word and sign. at.within: the first and last word of a table in CREATE SCHEMA. */
function isShort(at, most = 71.25) { const [first, last] = at.within ?? [0, at.leaves.length]; let sum = 0; for (let index = first; sum <= most && index < last; index++) { if (at.leaves[index].lines && (index > first || !first) || at.leaves[index].isLine) return false; sum += at.leaves[index].size + 0.5; } return sum <= most; }
/** Whether a new type is defined. */
function isOfType(at) { return at.leaves[0].token?.upper === 'CREATE' && at.leaves.slice(1, 6).some(({ token }) => token?.upper === 'TYPE'); }
/** Collapse when short: the elements behind each other, on the line of the name, in one of their own, or in one between the parentheses. Gives false where even that is too narrow for them. */
function packed(at, box, nodes, each, isInside, isOption) {
  // Of a table with a query or a LOB behind it the elements stand below its name, those of an option one step to the right.
  const { isFull } = at, isLined = !isOption && (isInside || isFull || !isShort(at, 119.25)), last = nodes.at(-1).end, { inTable } = at, takeAll = into => nodes.forEach((node, index) => { if (index) { at.until(into, node.start, undefined, ','); if (at.sign(',')) at.take(into, { gap: GAPS.NONE }); } else at.comments(into); const props = { gap: index ? GAPS.ONE : into === box ? GAPS.NONE : into.kids.length ? GAPS.LINE : undefined }; if (node.kind || at.dialect !== 'sqlite') at.node(node, into, props); else each(node, at.open(into, props)); });
  if (nodes.some(node => node.constraints?.some(({ name }) => name))) return false;
  // The elements of a new type never stand on the line of its name.
  const isType = isOfType(at), isBeside = !isType && !(isFull === 'lines') && isShort(at); if (!isBeside && (isInside || !isShortList(at, nodes[0].start, last)) && !isFitting(at, nodes[0].start, last, at.step)) return false; at.inTable = undefined;
  if (isBeside || !isInside && isShortList(at, nodes[0].start, last)) { at.take(box, { gap: isBeside ? GAPS.ONE : GAPS.LINE, indent: isLined || isBeside || isType ? 0 : at.step }); takeAll(box); at.until(box, undefined, undefined, ')'); at.take(box, { gap: GAPS.NONE, indent: 0 }); at.inTable = inTable; return true; }
  const { open, inner, close } = parensOf(at); at.take(box, open); const list = at.open(box, inner); takeAll(list); at.until(list, undefined, undefined, ')'); at.take(box, isInside ? close(new Align()) : { gap: GAPS.NONE, indent: 0 }); at.inTable = inTable; return true;
}
/** The parenthesis of a new table, see parens. */
function parensOf(at) {
  const { style } = at, { open, inner, close } = parens(at, 'TABLE', { isBroken: true, isAlways: true }), opening = isOfType(at) && style.TABLE_OPENING > 1 ? { gap: GAPS.LINE, indent: 0 } : openingOf(at, 'TABLE');
  // Where only the end of the table is laid out, nothing stands below its parenthesis. What has no place of its own is counted from the opening one.
  const isKept = at.leaf?.isFixed; return { open: { ...open, ...opening ?? { gap: style.TABLE_OPENING ? GAPS.ONE : GAPS.SPACE, indent: 0 } }, inner: { ...inner, wrap: undefined, ...(inner.align || isKept ? undefined : { indent: inner.indent + (opening?.indent ?? 0) }) }, close: elements => { const props = close(elements); return isKept ? { ...props, align: undefined, indent: 0 } : props.align ? props : { ...props, indent: opening?.indent ?? 0 }; } };
}
/** Something in parentheses with a line for every element: the columns of a table. nodes: in the order of the text. each: makes the block of an element. */
function body(at, box, nodes, each = (node, own) => at.node(node, own), isOption = false) {
  const { style } = at, align = new Align(), isCollapsed = style.TABLE_COLLAPSE && nodes.length > 0 && at.leaf !== undefined, isInside = isCollapsed && at.breaksIn(at.leaf.start, at.leaves[at.indexOf(nodes.at(-1).end)]?.start ?? Infinity); let last; if (isCollapsed && packed(at, box, nodes, each, isInside, isOption)) { at.isPacked = !isInside; return; }
  const { open, inner, close } = parensOf(at), comma = commaGaps(at, 'CORTEGE', GAPS.NONE).commaGap;
  if (at.leaf) at.leaf.isLevel = true; at.take(box, open); const opened = at.at; for (let leaf; (leaf = at.leaves[at.at])?.isComment && !leaf.lines;) { at.at++; box.add(leaf, { gap: AS_WRITTEN }); }
  // What stands on lines of its own between the elements is a comment of the table: it goes one step to the right of it, wherever the elements are.
  let list; const begin = (gap = inner.gap) => { list = box.add(new Block({ ...inner, gap })); }, remark = () => { if (!at.leaves[at.at]?.isComment) return false; at.comments(box, { gap: GAPS.LINE, indent: at.step }); return true; };
  begin(); nodes.forEach((node, index) => {
    let isRemarked = false; if (index) { notes(at, list, undefined, last, true); const into = remark() || at.leaf?.lines || at.leaves[at.at - 1].isLine ? box : list; at.until(into, node.start, undefined, ','); if (at.sign(',')) { at.leaf.isLevel = true; at.take(into, into === box ? { gap: comma, indent: at.step } : { gap: comma }); } notes(at, into, undefined, last, true); if (remark() || into === box) begin(GAPS.LINE); } else { const isBelow = at.leaves[at.at]?.lines > 0; if (remark()) { isRemarked = isBelow; begin(); } }
    last = at.open(list, { align, gap: index || isRemarked ? GAPS.LINE : undefined, isAnchor: !index || at.leaf?.isFixed && !at.leaf.lines }); each(node, last);
  });
  notes(at, list, undefined, last, true); remark(); at.until(box, undefined, undefined, ')'); if (style.QUERY_ALIGN_LINE_COMMENTS) beside(at, opened); at.take(box, close(align));
}
/** All comments behind something in the parentheses of a table, up to the end of the line, stand in one column of the text, however deep they are. */
function beside({ leaves, at }, from) { const column = new Column({ isPlain: true }); for (let index = from; index < at; index++) if (leaves[index].isLine && !leaves[index].lines) leaves[index].set({ column, from: EDGE }); }
const EDGE = { head: { breaks: 1, at: 0, index: 0 } };

/** The columns of a table: types, defaults and NOT NULL each in one column over all lines. */
function columnsOf(at, nodes = []) {
  // Where NOT NULL stands before DEFAULT in one line and behind it in another, both cannot be in columns: what most lines have goes before.
  const isBoth = !at || at.style.TABLE_DEFAULTS_ALIGN && at.style.TABLE_NULLABILITIES_ALIGN, places = ({ constraints }) => [constraints.findIndex((item, index) => isNullity(at, constraints, index)), constraints.findIndex(item => item.word === 'DEFAULT')], made = new Map(); let sum = 0;
  // In Oracle and in ALTER TABLE NOT NULL always stands in its column. A DEFAULT behind it has none in Oracle, and in ALTER TABLE one that is not that of the others.
  const isAlter = at !== undefined && !nodes.length, isOracle = isAlter || at?.dialect === 'oracle'; if (!isOracle) for (const node of nodes) if (node.kind === 'column-definition' && node.constraints.length > 1) { const [none, usual] = places(node); if (none >= 0 && usual >= 0) sum += none < usual ? 1 : -1; }
  return {
    line: undefined,
    of(kind, node) {
      if (isBoth && kind !== 'type' && node.constraints.length > 1) { const [none, usual] = places(node); if (none >= 0 && usual >= 0 && (none < usual ? (sum < 0 || isOracle) && kind === 'default' : sum >= 0 && !isOracle && kind === 'null')) { if (!isAlter || at.dialect === 'oracle') return undefined; kind = 'later'; } }
      if (!made.has(kind)) made.set(kind, new Column()); return made.get(kind);
    }
  };
}
/** WITHOUT_NULL: the databases in which NULL alone is no attribute of a column. It stands in no column there, and neither does what follows it. */
const NULLS = new Set(['NOT NULL', 'NULL']), WITHOUT_NULL = new Set(['derby', 'generic']);
/** Where DEFERRABLE belongs to the reference before it. */
const DEFERRING = new Set(['postgresql', 'sqlite', 'oracle', 'generic']);
/** Whether a constraint of a column stands in the column of NOT NULL: also a reference that ends with SET NULL. */
function isNullity(at, constraints, index) {
  const { word, name, start, end } = constraints[index]; if (NULLS.has(word)) return !(word === 'NULL' && WITHOUT_NULL.has(at?.dialect)); if (!at || name || word !== 'REFERENCES' && !(word === 'FOREIGN KEY' && at.dialect === 'sqlserver')) return false;
  // Oracle and Derby have no ON UPDATE SET NULL: what stands there no longer belongs to the reference.
  let last = at.indexOf(end); if (at.dialect === 'oracle' || at.dialect === 'derby') for (let place = at.indexOf(start); place < last; place++) if (at.leaves[place].token?.upper === 'UPDATE') last = place - 1;
  const wordAt = place => { let own = place; while (own < at.leaves.length && at.leaves[own].isComment) own++; return at.leaves[own]?.token?.upper; }; if (at.leaves[last - 1]?.token?.upper !== 'NULL') return false; return !DEFERRING.has(at.dialect) || !constraints[index + 1] || !['DEFERRABLE', 'NOT', 'INITIALLY'].includes(wordAt(last)) || wordAt(last) === 'NOT' && wordAt(last + 1) === 'NULL';
}

/** A parenthesis that is no table for the original: the elements stand one step to the right of the line that it opens in. Gives its block. each: takes one of them, a node or a part of the text; the third argument is its indent. isFlat: they stand below the parenthesis where that begins a line. */
function enclosed(at, box, items, each, isFlat = false) {
  const { step } = at, further = isFlat && at.leaf?.lines ? 0 : step, list = at.open(box, { indent: step, gap: isFlat ? AS_WRITTEN : undefined }); list.goesOn = true; at.take(list); items.forEach((item, index) => { at.until(list, item.start, { gap: AS_WRITTEN }); const own = index ? list : at.open(list, { gap: AS_WRITTEN }); each(item, own, further); }); at.until(list, undefined, undefined, ')'); at.take(list, { gap: AS_WRITTEN, indent: further }); return list;
}

module.exports = { enclosed, isShort, NULLS, WITHOUT_NULL, body, isNullity, columnsOf, isMySql, parensOf };
