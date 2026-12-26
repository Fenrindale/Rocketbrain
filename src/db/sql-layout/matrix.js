'use strict';

const { Align, Column, GAPS, gap } = require('./engine');
const { commaList, commaPlace, inClause, isBelow, openingOf, wrapOf } = require('./lists');
const { choiceOf } = require('./queries');

// The rows behind VALUES. A setting puts them into columns like a table: every value begins where the widest one before it ends, but a few values that are much wider than the others do not count, and
// what follows them goes to the next line.

/** How long rows may be to stay on one line where a setting asks for that: their letters and half a letter for each word and sign. */
const TOGETHER = 113.5;
/** What the automatic choice adds to the end of a row for a line that it saves, and what it takes off for all of them. */
const LINE = 11, SPARE = 3;

/** How many letters a value takes on one line. */
function widthOf(at, { start, end }) {
  let sum = 0, before; for (let index = at.indexOf(start); index < at.leaves.length && at.leaves[index].start < end; index++) {
    const leaf = at.leaves[index], isTight = !before || '),.]'.includes(leaf.text) || '(.['.includes(before.text) || leaf.text === '::' || before.text === '::'; sum += leaf.size + (isTight ? 0 : leaf.text === '(' || before.text === '-' || before.text === '+' ? Math.min(1, leaf.blanks + leaf.lines) : 1); before = leaf;
  }
  return sum;
}
/** The width of a column that the automatic choice takes. shortest: where the shortest row ends. It goes on to a wider value as long as that adds few blanks to all rows for the lines that it saves. */
function automatic(sorted, name, shortest, least) {
  const counts = new Map(); for (const width of sorted) counts.set(width, (counts.get(width) ?? 0) + 1); const [first] = sorted, widths = [...counts.keys()].filter(width => width > name); let covered = 0, width = Math.max(name, first); if (name < first) widths.shift(); for (const own of sorted) if (own <= width) covered++;
  widths.every((next, index) => {
    const isFirst = index === 0, lines = least ? counts.get(next) + (isFirst && width >= 2 ? counts.get(width) ?? 0 : 0) : counts.get(width) ?? 0;
    if (covered * (next - width) > lines * (shortest + LINE) - (least ? SPARE : 0) && (isFirst || next - width >= least)) return false; width = next; covered += counts.get(next); return true;
  });
  return width;
}
/** The width of each column but the last: values that are wider have a line break behind them. */
function widthsOf(at, lines, inset, names = []) {
  const { INSERT_MATRIX_MODE: mode, INSERT_MATRIX_BREAK_THRESHOLD: spare, INSERT_MATRIX_MIN_WIDENING_THRESHOLD: threshold } = at.style, all = lines.map(line => line.map(node => widthOf(at, node))), shortest = Math.min(...all.map(line => line.reduce((sum, width) => sum + width + 2, inset - 2))), found = [];
  for (let column = 0; column < Math.max(...lines.map(line => line.length)) - 1; column++) {
    const name = names[column] ? widthOf(at, names[column]) : 0, sorted = all.filter(line => column < line.length).map(line => line[column]).sort((a, b) => a - b), widest = Math.max(name, sorted.at(-1)), width = mode === 100 ? widest : mode ? Math.max(name, sorted[Math.max(0, Math.floor(sorted.length * mode / 100) - 1)]) : automatic(sorted, name, shortest, threshold);
    found.push(widest - width <= spare ? widest : width);
  }
  return found;
}

/** The columns of the rows of an INSERT where a setting asks for them, for the names of its columns too. */
function columnsOf(at, node) {
  if (!at.style.INSERT_MATRIX_ALIGN || !(node.rows?.length > 1) || isTogether(at, node.rows) || node.newRow || node.rows.some(row => !row.items?.length)) return undefined; const hasHeader = at.style.INSERT_MATRIX_INCLUDING_HEADER && node.columns?.length > 0, lines = node.rows.map(row => row.items);
  return { hasHeader, widths: widthsOf(at, lines, widthOf(at, hasHeader ? { start: node.start, end: node.open.start } : node.values) + 1, hasHeader && at.style.INSERT_EL_WRAP !== 1 ? node.columns : undefined), opening: hasHeader ? new Column({ isTable: true }) : undefined, cells: [], close: new Column({ isTable: true }) };
}
/** One line of the table. from: the block that begins its line. */
function lineOf(at, box, nodes, { widths, cells, close }, each = (node, into) => at.node(node, into), isChopped = false) {
  const from = box, isWide = at.style.INSERT_SPACE_WITHIN_PARENTHESES, edge = isWide ? GAPS.ONE : GAPS.NONE; at.take(box); nodes.forEach((node, index) => {
    if (index) { at.until(box, node, { gap: GAPS.NONE }); }
    const isBehind = index > 0 && widthOf(at, nodes[index - 1]) > widths[index - 1]; each(node, at.open(box, { gap: !index ? edge : isBehind || isChopped ? GAPS.NEXT : GAPS.ONE, indent: at.step, ...(index ? { column: cells[index] ??= new Column({ isTable: true }), from } : undefined) }));
  });
  at.until(box, undefined, undefined, ')'); at.take(box, { gap: edge, column: close, from });
}
/** The rows of VALUES, each in a line. columns: see columnsOf. owner: the VALUES that is a query of its own. */
function rows(at, into, nodes, commas = [], columns, owner) {
  if (at.is('ROW') && nodes.length > 1) { worded(at, into, nodes, commas); return; }
  const comma = commaPlace(at, choiceOf(at, 'INSERT_EL_COMMA'), commas); if (columns) { commaList(at, into, nodes, commas, { wrap: wrapOf(at, 'always'), comma, ...inClause(at, comma, 'INSERT_VALUES_EL_LINE', { isAnchor: true }), each: (row, box) => { while (at.leaf && !at.sign('(')) at.take(box); lineOf(at, box, row.items, columns); } }); return; }
  if (openingOf(at, 'INSERT')) into.set({ gap: isBelow(at, 'INSERT_VALUES_EL_LINE') ? GAPS.LINE : GAPS.NEXT }); const isBehind = at.style.INSERT_CLOSING > 2 && at.style.INSERT_OPENING === 1, isOne = isTogether(at, nodes); if (isBehind) into.set({ isAnchor: true, gap: into.gap === GAPS.ONE ? GAPS.SPACE : into.gap });
  // Parentheses that a setting breaks leave no blank line before them, and that of a single row goes back to VALUES.
  if (at.style.INSERT_CLOSING > 2 && at.leaf?.lines && !openingOf(at, 'INSERT') && !isBelow(at, 'INSERT_VALUES_EL_LINE')) into.set({ gap: nodes.length > 1 ? GAPS.NEXT : GAPS.ONE });
  commaList(at, into, nodes, commas, { wrap: wrapOf(at, isBehind || isOne ? 'none' : 'always'), comma, owner, after: isBehind ? gap(0, 1) : at.style.keepsBreaks || isOne ? GAPS.SPACE : { ...GAPS.SPACE, isKept: true }, ...(isBehind ? undefined : inClause(at, comma, 'INSERT_VALUES_EL_LINE', { isNear: true })) });
}
/** ROW (1), ROW (2) of MySQL: only the parentheses stand below each other. */
function worded(at, into, nodes, commas) {
  const isBelow = at.leaf.lines > 0 && at.style.keepsBreaks, align = isBelow ? undefined : new Align(), wrap = wrapOf(at, 'always'); if (isBelow) { into.set({ gap: GAPS.LINE }); into.parent.isNear = true; }; nodes.forEach((row, index) => { if (index) { at.until(into, commas[index - 1]?.start ?? row.start); at.take(into, { gap: GAPS.TIGHT }); } if (at.leaf) at.take(into, { gap: index ? GAPS.ONE : GAPS.SPACE, indent: 0 }); if (at.leaf) at.node({ ...row, start: at.leaf.start }, into, { align, wrap, gap: GAPS.SPACE, indent: at.step }); });
}
/** Whether a setting keeps several rows on the line of VALUES: they were on it before, and they are short. Where no breaks are kept only those within a row count. */
function isTogether(at, nodes) {
  const first = at.indexOf(nodes[0].start), { end } = nodes.at(-1); if (!at.style.INSERT_COLLAPSE_MULTI_ROW_VALUES || nodes.length < 2) return false; const starts = at.style.keepsBreaks ? undefined : new Set(nodes.map(({ start }) => start));
  let sum = 0; for (let index = first; index < at.leaves.length && at.leaves[index].start < end; index++) { const leaf = at.leaves[index]; if (leaf.lines && (!starts || at.leaves[index - 1].isLine || !starts.has(leaf.text === ',' ? at.leaves[index + 1]?.start : leaf.start))) return false; sum += leaf.size + 0.5; } return sum <= TOGETHER;
}

module.exports = { columnsOf, lineOf, rows };
