'use strict';

// The commit graph of the Git tool window's Log tab. Every row holds its commit and the lines that pass it, packed from the left
// without gaps. The order in a row follows the line of commits an item belongs to: lines are numbered while the history is walked
// from each branch head, first parents first, and heads that a remote branch points to are walked before the others.

const LONG_EDGE = 30; // rows; a longer line shows only its two ends unless Long Edges is on

// commits: [{ id, parents: [id], gaps?: [bool] }] in the order of the list. headRank(id) orders the heads, lower first.
function createGraph(commits, { headRank = () => 0 } = {}) {
  const rowOf = new Map(commits.map((commit, row) => [commit.id, row]));
  const children = new Uint32Array(commits.length);
  const parents = commits.map((commit, row) => {
    const seen = new Set(), list = [];
    commit.parents.forEach((id, index) => {
      const parent = rowOf.get(id);
      if (parent === undefined || parent <= row || seen.has(parent)) return;
      seen.add(parent); children[parent]++;
      list.push({ row: parent, dotted: !!commit.gaps?.[index] });
    });
    return list;
  });

  // Number the lines.
  const line = new Uint32Array(commits.length);
  const heads = [];
  for (let row = 0; row < commits.length; row++) if (!children[row]) heads.push(row);
  heads.sort((a, b) => headRank(commits[a].id) - headRank(commits[b].id) || a - b);
  let number = 0;
  for (const head of heads) {
    const stack = [head];
    let next = true;
    while (stack.length) {
      const row = stack[stack.length - 1];
      if (!line[row]) { if (next) number++; next = false; line[row] = number; }
      const parent = parents[row].find(item => !line[item.row]);
      if (parent) { stack.push(parent.row); continue; }
      stack.pop(); next = true;
    }
  }

  const edges = [];
  parents.forEach((list, up) => {
    for (const { row: down, dotted } of list) {
      edges.push({ up, down, dotted, key: Math.max(line[up], line[down]), color: line[down] > line[up] ? line[down] : line[up] });
    }
  });

  // The items between two rows' commits: [a, b] of an edge means that the edge has a place of its own in rows a..b.
  function passes(edge, longEdges) {
    const first = edge.up + 1, last = edge.down - 1;
    if (first > last) return [];
    if (edge.down - edge.up <= LONG_EDGE || longEdges) return [[first, last]];
    return [[first, first], [last, last]];
  }

  // Rows from..to (inclusive): the place of the commit, the widths and the lines to the next row.
  function rows(from, to, { longEdges = false } = {}) {
    from = Math.max(0, from); to = Math.min(commits.length - 1, to);
    if (to < from) return [];
    // One row more on both sides: widths and lines need the neighbours.
    const low = Math.max(0, from - 1), high = Math.min(commits.length - 1, to + 1);
    const items = [];
    for (let row = low; row <= high; row++) items.push([{ key: line[row], up: row, down: row, node: true }]);
    const near = edges.filter(edge => edge.up <= high && edge.down >= low);
    for (const edge of near) {
      for (const [a, b] of passes(edge, longEdges)) {
        for (let row = Math.max(a, low); row <= Math.min(b, high); row++) items[row - low].push(edge);
      }
    }
    const places = items.map(list => {
      list.sort((a, b) => a.key - b.key || (b.node ?? 0) - (a.node ?? 0) || a.up - b.up || a.down - b.down);
      return new Map(list.map((item, index) => [item.node ? 'node' : item, index]));
    });
    const place = (edge, row) => row === edge.up || row === edge.down ? places[row - low].get('node') : places[row - low].get(edge);
    const segments = items.map(() => []);
    for (const edge of near) {
      const long = edge.down - edge.up > LONG_EDGE;
      for (let row = Math.max(edge.up, low); row < Math.min(edge.down, high + 1); row++) {
        const a = place(edge, row), b = row + 1 <= high ? place(edge, row + 1) : undefined;
        if (a === undefined) continue;
        if (b === undefined) continue;
        segments[row - low].push({ a, b, color: edge.color, ...(edge.dotted ? { dotted: true, starts: row === edge.up, ends: row + 1 === edge.down } : {}) });
      }
      // The ends of a long line carry an arrow in the row next to its commit.
      if (long) {
        for (const [row, arrow] of [[edge.up + 1, 'down'], [edge.down - 1, 'up']]) {
          if (row < low || row > high) continue;
          const at = place(edge, row);
          if (at !== undefined) segments[row - low].push({ a: at, arrow, color: edge.color });
        }
      }
    }
    const count = row => row < low || row > high ? undefined : items[row - low].length;
    const result = [];
    for (let row = from; row <= to; row++) {
      const own = count(row), above = count(row - 1) ?? own, below = count(row + 1) ?? own;
      result.push({ row, place: places[row - low].get('node'), color: line[row],
        width: Math.max(own, (own + above) / 2, (own + below) / 2), lines: segments[row - low] });
    }
    return result;
  }

  // The width that the subjects keep free: the mean square of the rows' widths (3 for the 14 recorded rows, 2 for the 57).
  let usual;
  function usualWidth() {
    if (usual !== undefined) return usual;
    const add = new Int32Array(commits.length + 1);
    for (const edge of edges) for (const [a, b] of passes(edge, false)) { add[a]++; add[b + 1]--; }
    let open = 0, sum = 0, widest = 1;
    for (let row = 0; row < commits.length; row++) { open += add[row]; sum += (open + 1) ** 2; widest = Math.max(widest, open + 1); }
    return usual = commits.length ? Math.min(widest, Math.round(sum / commits.length)) : 1;
  }

  return { rows, usualWidth, rowOf: id => rowOf.get(id), parentRow: row => parents[row]?.[0]?.row, line: row => line[row],
    childRow: row => { for (let up = row - 1; up >= 0; up--) if (parents[up].some(item => item.row === row)) return up; } };
}

// The commits of a filtered list keep their place in the history: a commit hangs on the nearest listed ones before it. A line that
// leaves commits out is marked with a gap.
function connectFiltered(commits, shown) {
  const reach = new Map(); // a commit that is left out -> the listed commits behind it
  const byId = new Map(commits.map(commit => [commit.id, commit]));
  const behind = id => {
    const commit = byId.get(id);
    if (!commit) return [];
    if (shown.has(id)) return [id];
    return reach.get(id) ?? [];
  };
  // Parents come after their children, so the walk from the end meets every parent first.
  for (let index = commits.length - 1; index >= 0; index--) {
    const commit = commits[index];
    if (shown.has(commit.id)) continue;
    reach.set(commit.id, [...new Set(commit.parents.flatMap(behind))].slice(0, 8));
  }
  return commits.filter(commit => shown.has(commit.id)).map(commit => {
    const parents = [], gaps = [];
    commit.parents.forEach((id, index) => {
      for (const next of behind(id)) if (!parents.includes(next)) { parents.push(next); gaps.push(next !== id || !!commit.gaps?.[index]); }
    });
    return { ...commit, parents, gaps };
  });
}

/**
 * Collapse Linear Branches: of a straight part of the history only its two ends stay, with a gap between them. A commit inside such a part has one parent
 * and one child, and so have the lines to both: the child has no other parent, and the parent no other child. isKept: commits that stay, as those that a branch or a tag points to.
 */
function collapseLinear(commits, isKept = () => false) {
  const rowOf = new Map(commits.map((commit, row) => [commit.id, row])), count = new Uint32Array(commits.length), child = new Uint32Array(commits.length);
  const isStraight = commits.map(({ parents }, row) => {
    for (const id of new Set(parents)) { const at = rowOf.get(id); if (at !== undefined) { count[at]++; child[at] = row; } }
    return parents.length === 1 && rowOf.has(parents[0]);
  });
  const shown = new Set(commits.filter(({ id }, row) => !(isStraight[row] && count[row] === 1 && isStraight[child[row]] && count[rowOf.get(commits[row].parents[0])] === 1) || isKept(id)).map(({ id }) => id));
  return shown.size === commits.length ? commits : connectFiltered(commits, shown);
}

module.exports = { LONG_EDGE, createGraph, connectFiltered, collapseLinear };
