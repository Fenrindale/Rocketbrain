'use strict';

// Compares the rows of two grids the way Compare Data of DataGrip does (_local/qa-0317/observed.md): rows in their order like the lines
// of a text, columns in pairs by their place, and the columns only one side has are left out.

const { lineChanges } = require('../line-diff');

const keyOf = value => value === null || value === undefined ? '\0' : typeof value === 'object' ? JSON.stringify(value) : String(value);

/** How much two columns have in common: the share of values that stand in both, wherever their rows are. */
function likeness(left, right, size) {
  let both = 0;
  for (const [value, times] of left) both += Math.min(times, right.get(value) ?? 0);
  return size ? both / size : 0;
}
const tally = (rows, at) => { const counts = new Map(); for (const row of rows) counts.set(row[at], (counts.get(row[at]) ?? 0) + 1); return counts; };

/** The pairs [place in the short side, place in the long side]. With nothing in common the last columns of the long side are the pairs. */
function byValues(short, long) {
  const size = Math.max(short.rows.length, long.rows.length), left = short.columns.map((_name, at) => tally(short.rows, at)), right = long.columns.map((_name, at) => tally(long.rows, at));
  const m = short.columns.length, n = long.columns.length, best = Array.from({ length: m + 1 }, () => new Float64Array(n + 1).fill(-1)), taken = Array.from({ length: m + 1 }, () => new Uint8Array(n + 1));
  for (let j = 0; j <= n; j++) best[0][j] = 0;
  // best[i][j]: the first i columns of the short side among the first j of the long one.
  for (let i = 1; i <= m; i++) for (let j = i; j <= n - (m - i); j++) {
    const same = short.columns[i - 1].toLowerCase() === long.columns[j - 1].toLowerCase() ? 0.01 : 0;
    const here = best[i - 1][j - 1] + likeness(left[i - 1], right[j - 1], size) + same, before = j > i ? best[i][j - 1] : -1;
    taken[i][j] = here >= before ? 1 : 0; best[i][j] = Math.max(here, before);
  }
  const pairs = [];
  for (let i = m, j = n; i > 0; j--) if (taken[i][j]) { pairs.unshift([i - 1, j - 1]); i--; }
  return pairs;
}
/** Without the search the same names in the same order are the pairs, else the first columns. */
function byNames(short, long) {
  const pairs = []; let from = 0;
  for (const [at, name] of short.columns.entries()) {
    const found = long.columns.findIndex((other, place) => place >= from && other.toLowerCase() === name.toLowerCase());
    if (found < 0) return short.columns.map((_name, place) => [place, place]);
    pairs.push([at, found]); from = found + 1;
  }
  return pairs;
}
function pairColumns(left, right, detect) {
  if (left.columns.length === right.columns.length) return left.columns.map((_name, at) => [at, at]);
  const turned = left.columns.length > right.columns.length, [short, long] = turned ? [right, left] : [left, right], pairs = (detect ? byValues : byNames)(short, long);
  return turned ? pairs.map(([a, b]) => [b, a]) : pairs;
}

/**
 * `left`, `right`: { columns: [name], rows: [[value]] }. `tolerance` is how many cells of a row may differ.
 * Gives { pairs, extra: { left, right }, blocks: [{ from, to, left, right }], cells: [[left row, right row, [pair]]] }: rows from..to at the left stand
 * against left..right at the right, the ends are not included. `cells` are the rows that count as the same although some of their cells differ.
 */
function compareData(left, right, { detect = true, tolerance = 0 } = {}) {
  const keys = side => ({ columns: side.columns.map(String), rows: side.rows.map(row => row.map(keyOf)) }), a = keys(left), b = keys(right), pairs = pairColumns(a, b, detect);
  const rest = (side, at) => side.columns.map((_name, place) => place).filter(place => !pairs.some(pair => pair[at] === place));
  const told = { pairs, extra: { left: rest(a, 0), right: rest(b, 1) }, blocks: [], cells: [] };
  const differing = (one, other) => pairs.flatMap(([x, y], at) => one[x] === other[y] ? [] : [at]);
  if (!(tolerance > 0)) {
    const line = at => row => JSON.stringify(pairs.map(pair => row[pair[at]]));
    return { ...told, blocks: lineChanges(a.rows.map(line(0)), b.rows.map(line(1))) };
  }
  const close = (one, other) => { let left = tolerance; for (const [x, y] of pairs) if (one[x] !== other[y] && --left < 0) return false; return true; };
  told.blocks = lineChanges(a.rows, b.rows, close);
  let x = 0, y = 0;
  for (const block of [...told.blocks, { from: a.rows.length, to: a.rows.length, left: b.rows.length, right: b.rows.length }]) {
    for (; x < block.from; x++, y++) { const cells = differing(a.rows[x], b.rows[y]); if (cells.length) told.cells.push([x, y, cells]); }
    x = block.to; y = block.right;
  }
  return told;
}

module.exports = { compareData };
