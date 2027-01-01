'use strict';

// A three-way merge of texts: the common text (base) and two changed texts (ours and theirs). The Conflicts dialog and the merge
// window use it to find what each side changed, which changes meet, and which conflicts resolve word by word
// (docs/desktop-03820-git-conflicts.md, docs/desktop-05890-merge-window.md).

// What counts as the same line under Ignore Differences of the merge window: all of it, all but the blanks around it, or all but
// its blanks.
const COMPARED = Object.freeze({ none: line => line, trim: line => line.trim(), all: line => line.replace(/\s+/g, '') });
const MOST_WORDS = 6000;

// The lines of a text with their line ends, so that joining them gives the text back.
function linesOf(text) {
  const lines = String(text).match(/[^\n]*\n|[^\n]+$/g);
  return lines ?? [];
}

// Words, runs of spaces and single other characters: the pieces a conflict is merged in.
function wordsOf(text) {
  return String(text).match(/\s+|\w+|[^\w\s]/g) ?? [];
}

// The pairs [i, j] of a longest common subsequence of a and b, in order (Myers). A very long difference stops the search and
// gives the pairs found by the common start and end only.
function common(a, b, limit = 4000) {
  let start = 0, endA = a.length, endB = b.length;
  while (start < endA && start < endB && a[start] === b[start]) start++;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) { endA--; endB--; }
  const head = Array.from({ length: start }, (_, index) => [index, index]);
  const tail = Array.from({ length: a.length - endA }, (_, index) => [endA + index, endB + index]);
  const n = endA - start, m = endB - start;
  if (!n || !m) return [...head, ...tail];
  const max = n + m, offset = max, trace = [];
  let v = new Int32Array(2 * max + 2), found = -1;
  for (let d = 0; d <= Math.min(max, limit) && found < 0; d++) {
    trace.push(v.slice());
    for (let k = -d; k <= d; k += 2) {
      let x = k === -d || (k !== d && v[offset + k - 1] < v[offset + k + 1]) ? v[offset + k + 1] : v[offset + k - 1] + 1, y = x - k;
      while (x < n && y < m && a[start + x] === b[start + y]) { x++; y++; }
      v[offset + k] = x;
      if (x >= n && y >= m) { found = d; break; }
    }
  }
  if (found < 0) return [...head, ...tail];
  const middle = [];
  let x = n, y = m;
  for (let d = found; d > 0; d--) {
    const before = trace[d], k = x - y;
    const down = k === -d || (k !== d && before[offset + k - 1] < before[offset + k + 1]);
    const previousK = down ? k + 1 : k - 1, previousX = before[offset + previousK], previousY = previousX - previousK;
    while (x > previousX && y > previousY) { x--; y--; middle.push([start + x, start + y]); }
    x = previousX; y = previousY;
  }
  while (x > 0 && y > 0) { x--; y--; middle.push([start + x, start + y]); }
  middle.reverse();
  return [...head, ...middle, ...tail];
}

const same = (a, b) => a.length === b.length && a.every((item, index) => item === b[index]);

// The merge as a list of chunks over the three sequences. A chunk is { kind, base: [from, to], ours: [from, to],
// theirs: [from, to] } with kind 'same' (nobody changed it), 'ours' or 'theirs' (one side changed it), 'both' (both sides
// made the same change) or 'conflict'. compared gives what counts of an item.
function chunks(baseItems, oursItems, theirsItems, compared = COMPARED.none) {
  const [base, ours, theirs] = [baseItems, oursItems, theirsItems].map(list => list.map(compared));
  const inOurs = new Int32Array(base.length).fill(-1), inTheirs = new Int32Array(base.length).fill(-1);
  for (const [i, j] of common(base, ours)) inOurs[i] = j;
  for (const [i, k] of common(base, theirs)) inTheirs[i] = k;
  const list = [];
  let i = 0, j = 0, k = 0;
  const push = (kind, toI, toJ, toK) => { if (toI > i || toJ > j || toK > k) list.push({ kind, base: [i, toI], ours: [j, toJ], theirs: [k, toK] }); i = toI; j = toJ; k = toK; };
  while (i < base.length || j < ours.length || k < theirs.length) {
    // The lines that stand in all three, one after another.
    let stable = i;
    while (stable < base.length && inOurs[stable] === j + stable - i && inTheirs[stable] === k + stable - i) stable++;
    if (stable > i) { push('same', stable, j + stable - i, k + stable - i); continue; }
    // The next line that both sides kept ends the changed part.
    let next = i;
    while (next < base.length && (inOurs[next] < 0 || inTheirs[next] < 0)) next++;
    const toJ = next < base.length ? inOurs[next] : ours.length, toK = next < base.length ? inTheirs[next] : theirs.length;
    const b = base.slice(i, next), o = ours.slice(j, toJ), t = theirs.slice(k, toK);
    const kind = same(o, b) ? 'theirs' : same(t, b) ? 'ours' : same(o, t) ? 'both' : 'conflict';
    push(kind, next, toJ, toK);
  }
  return list;
}

// The text a chunk leaves in the result when it is taken as Git would take it; a conflict has no such text.
function taken(chunk, base, ours, theirs) {
  const pick = (list, [from, to]) => list.slice(from, to).join('');
  if (chunk.kind === 'same') return pick(base, chunk.base);
  if (chunk.kind === 'ours' || chunk.kind === 'both') return pick(ours, chunk.ours);
  if (chunk.kind === 'theirs') return pick(theirs, chunk.theirs);
  return undefined;
}

// A conflict whose sides changed different words of the same lines resolves word by word; undefined when they meet.
function resolveWords(base, ours, theirs) {
  const b = wordsOf(base), o = wordsOf(ours), t = wordsOf(theirs), parts = [];
  for (const chunk of chunks(b, o, t)) {
    const text = taken(chunk, b, o, t);
    if (text === undefined) return undefined;
    parts.push(text);
  }
  return parts.join('');
}

// The merge of three texts by lines: the chunks with their texts, and how many conflicts are left.
function merge3(baseText, oursText, theirsText, ignore = 'none') {
  const base = linesOf(baseText), ours = linesOf(oursText), theirs = linesOf(theirsText);
  const list = chunks(base, ours, theirs, COMPARED[ignore] ?? COMPARED.none).map(chunk => ({ ...chunk, text: {
    base: base.slice(...chunk.base).join(''), ours: ours.slice(...chunk.ours).join(''), theirs: theirs.slice(...chunk.theirs).join('') } }));
  // With blanks passed over, a last line without a line end is the same as one that has it, and lines can come after it.
  const end = /\r\n/.test(baseText) ? '\r\n' : '\n', last = list.at(-1);
  if (last && last.kind !== 'same' && last.base[0] === base.length && base.length && !base.at(-1).endsWith('\n')) for (const side of ['ours', 'theirs']) if (last.text[side]) last.text[side] = end + last.text[side];
  return { base, ours, theirs, chunks: list, conflicts: list.filter(chunk => chunk.kind === 'conflict').length };
}

// The words of a chunk that differ, as [from, to] in its three texts: in a side what it brought, in the base what a side changed or
// took away. Lines that came or went as a whole have none, nor has a chunk that is too long for it.
function changedWords({ kind, text }, ignore = 'none') {
  const words = { base: wordsOf(text.base), ours: wordsOf(text.ours), theirs: wordsOf(text.theirs) };
  if (Object.values(words).some(list => list.length > MOST_WORDS)) return undefined;
  const changed = { base: new Set(), ours: new Set(), theirs: new Set() };
  for (const side of ['ours', 'theirs']) {
    if (kind === (side === 'ours' ? 'theirs' : 'ours') || !text.base || !text[side]) continue;
    const pairs = common(words.base, words[side]), kept = [new Set(pairs.map(([at]) => at)), new Set(pairs.map(([, at]) => at))];
    for (const [name, has] of [['base', kept[0]], [side, kept[1]]]) words[name].forEach((word, at) => { if (!has.has(at) && (ignore === 'none' || word.trim())) changed[name].add(at); });
  }
  const placed = name => {
    const list = [];
    let offset = 0;
    words[name].forEach((word, at) => {
      if (changed[name].has(at)) { if (list.at(-1)?.[1] === offset) list.at(-1)[1] = offset + word.length; else list.push([offset, offset + word.length]); }
      offset += word.length;
    });
    return list;
  };
  const found = { base: placed('base'), ours: placed('ours'), theirs: placed('theirs') };
  return Object.values(found).some(list => list.length) ? found : undefined;
}

// Two texts with no common one, as Git leaves a file that both sides added: their common lines stand for the base.
function commonBase(oursText, theirsText) {
  const ours = linesOf(oursText), theirs = linesOf(theirsText);
  return common(ours, theirs).map(([i]) => ours[i]).join('');
}

module.exports = { linesOf, wordsOf, common, chunks, merge3, changedWords, resolveWords, commonBase };
