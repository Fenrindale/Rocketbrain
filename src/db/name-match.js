'use strict';

// How Search Everywhere finds the names of database objects (docs/desktop-05750-database-search.md): a part of a name, or the beginnings of its words one
// after the other, as `sn` and `shname` for shelf_name. A space stands for the end of a word. What is before a dot is where the object is: `public.book`.

const isLetter = char => /[\p{L}\p{N}]/u.test(char);
/** Whether a word begins at a place of a name: after a sign, at a capital letter and at a number. */
function beginsWord(name, at) {
  const char = name[at], before = name[at - 1];
  if (at === 0) return true;
  if (!isLetter(char)) return false;
  if (!isLetter(before)) return true;
  if (/\p{N}/u.test(char) !== /\p{N}/u.test(before)) return /\p{N}/u.test(char);
  return /\p{Lu}/u.test(char) && (!/\p{Lu}/u.test(before) || at + 1 < name.length && /\p{Ll}/u.test(name[at + 1]));
}

/** What is typed, letter by letter. `isNew`: a space was before it, so a word of the name has to begin there. */
function lettersOf(text) {
  const letters = []; let isNew = false;
  for (const char of text.toLowerCase()) { if (/\s/u.test(char)) { isNew = letters.length > 0; continue; } letters.push({ char, isNew }); isNew = false; }
  return letters;
}

/** The places of the letters in a name when the first one is at `start`, or undefined. */
function placesFrom(letters, name, lower, start, begins) {
  const failed = new Set(), size = name.length + 1;
  const walk = (index, at) => {
    if (lower[at] !== letters[index].char) return undefined;
    if (index === letters.length - 1) return [at];
    const key = index * size + at; if (failed.has(key)) return undefined;
    const { isNew } = letters[index + 1];
    // The next letter of the name comes first, then the beginnings of the words behind it.
    let rest = !isNew || begins(at + 1) ? at + 1 < name.length && walk(index + 1, at + 1) : undefined;
    for (let next = at + 2; !rest && next < name.length; next++) if (begins(next)) rest = walk(index + 1, next);
    if (rest) return [at, ...rest];
    failed.add(key); return undefined;
  };
  return walk(0, start);
}

/** The letters that were found as [start, end] pairs. */
const marksOf = places => { const marks = []; for (const at of places) { const last = marks.at(-1); if (last?.[1] === at) last[1] = at + 1; else marks.push([at, at + 1]); } return marks; };

/**
 * Asks one name: { rank, marks }, or undefined. rank: 0 the whole name, 1 its beginning, 2 the beginnings of words from the first one on, 3 from a later word on, 4 inside a word.
 * One letter alone is only looked for at the beginning.
 */
function matchName(letters, name) {
  if (!letters.length || typeof name !== 'string' || !name) return undefined;
  const lower = name.toLowerCase(); if (lower.length !== name.length) return undefined;
  const [{ char: first }, second] = letters; if (!lower.includes(first)) return undefined;
  const begins = at => beginsWord(name, at), whole = letters.map(({ char }) => char).join(''), hasSpace = letters.some(({ isNew }) => isNew);
  if (lower === whole) return { rank: 0, marks: [[0, name.length]] };
  if (!hasSpace && lower.startsWith(whole)) return { rank: 1, marks: [[0, whole.length]] };
  const found = placesFrom(letters, name, lower, 0, begins); if (found) return { rank: 2, marks: marksOf(found) };
  if (!second) return undefined;
  const inside = [];
  for (let at = lower.indexOf(first, 1); at >= 0; at = lower.indexOf(first, at + 1)) {
    if (!begins(at)) { inside.push(at); continue; }
    const places = placesFrom(letters, name, lower, at, begins); if (places) return { rank: 3, marks: marksOf(places) };
  }
  // Inside a word two letters have to follow each other: one alone would be found nearly everywhere.
  for (const at of inside) { if (lower[at + 1] !== second.char || second.isNew) continue; const places = placesFrom(letters, name, lower, at, begins); if (places?.[1] === at + 1) return { rank: 4, marks: marksOf(places) }; }
  return undefined;
}

/** For what was typed: asks a name and the names of where it is, the outermost first. */
function nameMatcher(term) {
  // The types behind the name of a routine are not a part of its name.
  const text = String(term ?? '').trim().replace(/\([^]*$/u, '').trim(), parts = text.split('.'), whole = lettersOf(text), own = lettersOf(parts.at(-1)), around = parts.slice(0, -1).map(lettersOf).filter(letters => letters.length);
  if (parts.length > 1 && parts.some(part => !part.trim())) return nameMatcher(parts.filter(part => part.trim()).join('.'));
  return (name, places = []) => {
    const found = matchName(whole, name); if (found || !around.length) return found;
    let at = places.length - 1;
    for (const letters of around.toReversed()) { while (at >= 0 && !matchName(letters, places[at])) at--; if (at-- < 0) return undefined; }
    const inPlace = matchName(own, name); return inPlace && { rank: inPlace.rank, marks: [] };
  };
}

/** The best names first; those that are as good stay in their order. */
const byRank = list => list.map((item, index) => ({ item, index })).sort((one, other) => (one.item.rank ?? 1) - (other.item.rank ?? 1) || one.index - other.index).map(({ item }) => item);

module.exports = { nameMatcher, byRank };
