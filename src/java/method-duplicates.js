'use strict';

const { javaFile } = require('./java-syntax');
const { changed, moved } = require('./introduce');

// JDT can send a single edit spanning several methods. Walk the unchanged
// tokens in lockstep, skipping the new declaration. Only calls inserted by
// the engine are candidates; equal text elsewhere must stay untouched.
function separateCalls(before, after, range, places, declared) {
  const { tokens: old, parts: original } = javaFile(before), { tokens, parts } = javaFile(after);
  const method = parts.find(node => node.type === 'method' && node.name?.[0] === places[declared][0]);
  if (!method?.body) return;
  // JDT may remove redundant parentheses around each occurrence, including
  // ones outside the selection. Count only complete parenthesized expressions,
  // never a call's argument list or part of a larger expression.
  const groups = new Map();
  for (const part of original) if (part.type === 'value' && before[part.start] === '(' && before[part.end - 1] === ')') groups.set(part.start, part.end);
  let first = old.findIndex(word => word.start >= range[0]), last = old.findLastIndex(word => word.end <= range[1]);
  if (first < 0 || last < first) return;
  while (first < last && groups.get(old[first].start) === old[last].end) { first++; last--; }
  const count = last - first + 1, statements = [';', '}'].includes(old[last].value);
  const names = new Map(places.filter((_, i) => i !== declared).map(([start, end]) => [end, start]));
  const calls = new Map();
  for (const call of parts) {
    if (call.type !== 'call' || !names.has(call.name[1])) continue;
    let node = call;
    if (statements) {
      while (node && !['return', 'expression', 'declaration'].includes(node.type)) node = node.parent;
      if (!node) return;
    }
    if (calls.has(node.start)) return;
    calls.set(node.start, { start: node.start, end: node.end, name: names.get(call.name[1]) });
  }
  const restore = [], duplicates = [];
  let index = 0, skip = 0, shift = 0, primary;
  for (const token of tokens) {
    if (token.start < skip || token.start >= method.start && token.start < method.end) continue;
    const call = calls.get(token.start);
    if (!call) {
      if (token.value !== old[index++]?.value) return;
      continue;
    }
    const start = old[index]?.start;
    const wraps = [];
    while (groups.has(old[index]?.start) && groups.get(old[index].start) > (old[index + count - 1]?.end ?? Infinity)) {
      wraps.push(groups.get(old[index++].start));
    }
    const chosen = index === first;
    index += count;
    while (wraps.length) if (old[index++]?.end !== wraps.pop()) return;
    const end = old[index - 1]?.end;
    if (start === undefined || end === undefined) return;
    skip = call.end;
    if (chosen) { primary = call.name; continue; }
    const text = before.slice(start, end), at = call.start + shift;
    shift += text.length - (call.end - call.start);
    restore.push({ start: call.start, end: call.end, text });
    duplicates.push({ start: at, end: at + text.length, text: after.slice(call.start, call.end), nameAt: call.name - call.start });
  }
  if (index !== old.length || primary === undefined || duplicates.length !== names.size - 1) return;
  const kept = places.filter(([start], i) => i === declared || start === primary);
  return { after: changed(after, restore), places: kept.map(([start, end]) => [moved(start, restore), moved(end, restore)]), duplicates };
}

// A different name in the editor moves both the declaration and the first
// call. A duplicate can stand before, between or after them.
function duplicateEdits(made, name, written) {
  const rename = made.names.map(([start, end]) => ({ start, end, text: name }));
  const place = written?.placeOf ?? (offset => moved(offset, rename));
  const after = written?.after ?? changed(made.after, rename);
  const edits = made.duplicates.map(({ start, end, text, nameAt }) => {
    const from = place(start), to = place(end);
    if (after.slice(from, to) !== made.after.slice(start, end)) return;
    return { start: from, end: to, text: text.slice(0, nameAt) + name + text.slice(nameAt + made.name.length) };
  });
  if (edits.every(Boolean)) return { after, edits };
}

module.exports = { separateCalls, duplicateEdits };
