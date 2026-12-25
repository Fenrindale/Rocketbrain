'use strict';

// How an inspection tells what it found, and the edits of its fixes.
//
// A problem: { id, start, end, message, shown?, fixes: [{ name, edits: [[from, to, words]], select? } or { name, action, data }] }
//   shown: nothing means as the severity of the profile says; 'unused' grey; 'unknown' the red name of something that does not exist; 'error' red; 'warning' a warning
//     whatever the severity of the profile is; 'weak' a weak warning; 'offered' shows nothing at all, only Alt+Enter offers the fixes.
//   fixes stand in the order of the menu. edits are places in the old text; none may touch another. A fix that opens something names an action instead, and data tells it what for (sql-live.js carries them out).
//   select is a place [from, to] of the new text that is chosen afterwards, to be typed over.

/** The places an inspection may give: a node, a token, or a pair of offsets. */
const placeOf = place => Array.isArray(place) ? place : [place.start, place.end];

/**
 * What an inspection gets: { model, dialect, text, option(name), report(place, message, { shown, fixes }) }. option: the value of one of its options, by its name in the profile.
 * found: the list its problems go to.
 */
function checkFor(id, model, options, found) {
  return {
    model, dialect: model.dialect, text: model.text,
    option(name) { if (!Object.hasOwn(options, name)) throw Error(`${id} has no option ${name}`); return options[name]; },
    report(place, message, { shown, fixes = [] } = {}) {
      const [start, end] = placeOf(place), usable = fixes.filter(Boolean).map(fix => fix.edits ? { ...fix, edits: inOrder(fix.edits) } : fix).filter(fix => fix.edits !== null); found.push({ id, start, end, message, ...shown ? { shown } : {}, fixes: usable });
    }
  };
}
/** The edits from the first to the last, or null when two of them would change the same place: then the fix is not offered. */
function inOrder(edits) {
  for (const [from, to, words] of edits) if (!Number.isInteger(from) || !Number.isInteger(to) || to < from || typeof words !== 'string') throw Error('An edit of a fix is no [from, to, words].');
  const sorted = [...edits].sort((a, b) => a[0] - b[0] || a[1] - b[1]); for (let at = 1; at < sorted.length; at++) if (sorted[at][0] < sorted[at - 1][1]) return null; return sorted;
}
/** The text after a fix. */
function applied(text, edits) { let made = '', at = 0; for (const [from, to, words] of edits) { made += text.slice(at, from) + words; at = to; } return made + text.slice(at); }

const isBlank = sign => sign === ' ' || sign === '\t', isEnd = sign => sign === undefined || sign === '\n' || sign === '\r';
/** One edit that puts words in a place. */
const replace = (place, words) => [...placeOf(place), words];
const insert = (at, words) => [at, at, words];
/** One edit that takes a place away, with the blanks that would be left over: a line that gets empty goes as a whole, and between two words one blank stays. */
function remove(text, place) {
  let [from, to] = placeOf(place); while (isBlank(text[to])) to++; let head = from; while (isBlank(text[head - 1])) head--; const isFirst = head === 0 || text[head - 1] === '\n', isLast = isEnd(text[to]);
  if (isFirst && isLast) { if (text[to] === '\r') to++; if (text[to] === '\n') to++; return [head, to, '']; } if (isLast || /[,;)]/u.test(text[to])) return [head, to, '']; return [from, to, ''];
}
/** One edit that takes an item out of a list with commas, together with one comma: the one behind it, or for the last item the one before it. Comments beside the others stay. */
function removeItem(text, items, commas, item) {
  const at = items.indexOf(item), [start, end] = placeOf(item); if (at < commas.length) { const next = items[at + 1]; return [start, next && !/--|#|\/\*/u.test(text.slice(commas[at].end, next.start)) ? next.start : commas[at].end, '']; } return at ? [commas[at - 1].start, end, ''] : [start, end, ''];
}

module.exports = { applied, checkFor, insert, placeOf, remove, removeItem, replace };
