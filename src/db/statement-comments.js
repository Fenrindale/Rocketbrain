'use strict';

// What the comments before a statement say of it: the title of its result, and that it may change every row without a question.

/** The comments that stand before an offset, the nearest first: { text, isNear }. isNear: no empty line stands between it and what follows. */
function* commentsBefore(text, offset) {
  let at = offset;
  for (;;) {
    let end = at; while (end > 0 && /\s/u.test(text[end - 1])) end--; if (!end) return;
    const isNear = (text.slice(end, at).match(/\n/gu) ?? []).length < 2, from = text.lastIndexOf('\n', end - 1) + 1, line = text.slice(from, end), lead = /^[ \t]*(--|#)/u.exec(line);
    if (lead) { yield { text: line.slice(lead[0].length).trim(), isNear }; at = from + lead[0].length - lead[1].length; continue; }
    if (!line.endsWith('*/')) return; const open = text.lastIndexOf('/*', end - 3); if (open < 0) return;
    yield { text: text.slice(open + 2, end - 2).split(/\r?\n/u).map(part => part.replace(/^[ \t]*\*?/u, '').trim()).find(Boolean) ?? '', isNear, isHint: /^[+!]/u.test(text.slice(open + 2, end - 2)) }; at = open;
  }
}

/** The title that the comment right before a statement gives its result. A comment for the inspections, a hint and a line of signs are none. */
function titleBefore(text, offset) {
  for (const { text: words, isNear, isHint } of commentsBefore(text, offset)) { if (!isNear) return undefined; if (isHint || /^noinspection\b/u.test(words)) continue; return /[\p{L}\p{N}]/u.test(words) ? words.replace(/\p{Cc}/gu, ' ').slice(0, 80).trim() : undefined; }
  return undefined;
}

/** Whether "-- noinspection <name>" stands before a statement, or the same for the whole file at its head. `name` is without the word Inspection at its end. */
function isQuietBefore(text, offset, name) {
  const says = (words, ...wanted) => { const list = /^noinspection[ \t]+(.+)$/u.exec(words)?.[1].split(/[ \t]*,[ \t]*/u) ?? []; return wanted.some(one => list.includes(one)); };
  for (const comment of commentsBefore(text, offset)) if (says(comment.text, name, 'ALL')) return true;
  for (const line of text.split(/\r?\n/u, 50)) { const words = /^[ \t]*(?:--|#)[ \t]*(.*?)[ \t]*$/u.exec(line); if (!words && line.trim()) return false; if (words && says(words[1], `${name}ForFile`)) return true; }
  return false;
}

module.exports = { isQuietBefore, titleBefore };
