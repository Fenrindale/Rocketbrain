'use strict';

// Which lines two texts have in common, and what follows from it: where a few lines stood in an older text, and a patch.

const split = text => text === '' ? [] : text.replace(/\r\n?/gu, '\n').replace(/\n$/u, '').split('\n');
const MOST_STEPS = 2000;

const exactly = (one, other) => one === other;
/** The blocks that differ: [{ from, to, left, right }], lines from..to of the old text became left..right of the new one; the ends are not included. */
function lineChanges(before, after, equal = exactly) {
  let start = 0, endBefore = before.length, endAfter = after.length;
  while (start < endBefore && start < endAfter && equal(before[start], after[start])) start++;
  while (endBefore > start && endAfter > start && equal(before[endBefore - 1], after[endAfter - 1])) { endBefore--; endAfter--; }
  if (start === endBefore && start === endAfter) return [];
  const a = before.slice(start, endBefore), b = after.slice(start, endAfter), same = common(a, b, equal), blocks = [];
  let x = 0, y = 0;
  for (const [i, j] of [...same, [a.length, b.length]]) {
    if (i > x || j > y) blocks.push({ from: start + x, to: start + i, left: start + y, right: start + j });
    x = i + 1; y = j + 1;
  }
  return blocks;
}
// The pairs of equal lines on a shortest way from one text to the other (Myers). Texts with very little in common count as changed as a whole.
function common(a, b, equal) {
  // reach[k + d]: how far the diagonal k comes with d changes.
  const steps = Math.min(a.length + b.length, MOST_STEPS), trace = [];
  const down = (seen, d, k) => k === -d || k !== d && seen[k - 1 + d - 1] < seen[k + 1 + d - 1];
  let last;
  for (let d = 0; d <= steps && last === undefined; d++) {
    const seen = trace[d - 1], reach = new Int32Array(2 * d + 1).fill(-1);
    for (let k = -d; k <= d; k += 2) {
      let x = d === 0 ? 0 : down(seen, d, k) ? seen[k + 1 + d - 1] : seen[k - 1 + d - 1] + 1;
      while (x < a.length && x - k < b.length && equal(a[x], b[x - k])) x++;
      reach[k + d] = x;
      if (x >= a.length && x - k >= b.length) { last = d; break; }
    }
    trace.push(reach);
  }
  if (last === undefined) return [];
  const pairs = []; let x = a.length, y = b.length;
  for (let d = last; d > 0; d--) {
    const seen = trace[d - 1], k = x - y, below = down(seen, d, k), px = below ? seen[k + 1 + d - 1] : seen[k - 1 + d - 1], py = px - (below ? k + 1 : k - 1);
    for (const start = below ? px : px + 1; x > start;) { x--; y--; pairs.push([x, y]); }
    x = px; y = py;
  }
  while (x > 0 && y > 0) { x--; y--; pairs.push([x, y]); }
  return pairs.reverse();
}

/** Where the lines from..to (from 0, the end not included) of the new text stood in the old one. A changed block counts as a whole. */
function linesBefore(oldText, newText, from, to) {
  const blocks = lineChanges(split(oldText), split(newText));
  const place = (line, end) => {
    let shift = 0;
    for (const { from: first, to: past, left, right } of blocks) {
      if (line >= left && line < right) return end ? past : first;
      if (left > line) break;
      shift = past - right;
    }
    return line + shift + (end ? 1 : 0);
  };
  const first = place(from, false);
  return [first, Math.max(first, place(Math.max(from, to - 1), true))];
}

/** A patch of one file. `before` or `after` is undefined when there is no such file on that side. */
function unifiedPatch({ file, was = file, before, after, context = 3 }) {
  const left = split(before ?? ''), right = split(after ?? ''), open = text => !!text && !/[\r\n]$/u.test(text), openBefore = open(before), openAfter = open(after);
  // A last line without a line end differs from the same line with one.
  const told = (lines, ends) => ends ? [...lines.slice(0, -1), `${lines.at(-1)}\0`] : lines;
  const blocks = lineChanges(told(left, openBefore), told(right, openAfter)), out = [`diff --git a/${was} b/${file}`];
  if (before === undefined) out.push('new file mode 100644'); else if (after === undefined) out.push('deleted file mode 100644'); else if (was !== file) out.push(`rename from ${was}`, `rename to ${file}`);
  if (!blocks.length) return `${out.join('\n')}\n`;
  out.push(before === undefined ? '--- /dev/null' : `--- a/${was}`, after === undefined ? '+++ /dev/null' : `+++ b/${file}`);
  const mark = (ends, lines, at) => ends && at === lines.length - 1 ? ['\\ No newline at end of file'] : [];
  for (let index = 0; index < blocks.length;) {
    let end = index; while (end + 1 < blocks.length && blocks[end + 1].from - blocks[end].to <= context * 2) end++;
    const x = Math.max(0, blocks[index].from - context), y = Math.max(0, blocks[index].left - context), stop = Math.min(left.length, blocks[end].to + context), lines = [];
    let at = x, to = y;
    const keep = until => { for (; at < until; at++, to++) lines.push(` ${left[at]}`, ...mark(openBefore, left, at)); };
    for (const block of blocks.slice(index, end + 1)) {
      keep(block.from);
      for (; at < block.to; at++) lines.push(`-${left[at]}`, ...mark(openBefore, left, at));
      for (; to < block.right; to++) lines.push(`+${right[to]}`, ...mark(openAfter, right, to));
    }
    keep(stop);
    const part = (start, count) => `${count ? start + 1 : start}${count === 1 ? '' : `,${count}`}`;
    out.push(`@@ -${part(x, at - x)} +${part(y, to - y)} @@`, ...lines); index = end + 1;
  }
  return `${out.join('\n')}\n`;
}

module.exports = { lineChanges, linesBefore, split, unifiedPatch };
