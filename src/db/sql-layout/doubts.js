'use strict';

const { parseScript } = require('../syntax');
const { tokenize } = require('../syntax/tokens');

// Where nobody has said which dialect a text is written in, the layout must not part what another server reads as one: a comment behind #, a name between backquotes, the text between two $$. Each statement is
// compared as the other dialects read it before and after its layout. What the style asks for is no doubt: another case of a word, an AS more or less, and a comma on the other side of a comment.

/** The tokens and the comments of a dialect, each in the order of the text. Undefined where it finds a text without an end. */
function readingOf(text, dialect, modes) {
  const { tokens, comments, open } = tokenize(text, dialect, modes); return open ? undefined : [tokens.filter(({ kind, upper }) => kind !== 'word' || upper !== 'AS'), comments];
}
const wordOf = (text, { start, end, kind, upper }) => kind === 'word' ? upper : kind === 'end' ? text.slice(start, end).trimEnd() : text.slice(start, end);
/** The numbers of the parts in which a dialect reads something else after the layout. places, moved: where the parts begin before and after it. */
function partsApart(text, before, places, after, now, moved) {
  const found = new Set(); for (const [index, olds] of before.entries()) {
    const news = now[index]; let a = 0, b = 0; for (let part = 0; part < places.length; part++) {
      const end = places[part + 1] ?? Infinity, last = moved[part + 1] ?? Infinity; let isApart = false;
      for (;;) { const left = olds[a]?.start < end ? olds[a++] : undefined, right = news[b]?.start < last ? news[b++] : undefined; if (!left && !right) break; if (!isApart && (!left || !right || left.kind !== right.kind || wordOf(text, left) !== wordOf(after, right))) isApart = true; } if (isApart) found.add(part);
    }
  }
  return [...found].sort((a, b) => a - b);
}

/**
 * Takes away the changes that mean something else to one of the other dialects. statements: { start, end, isRead, isSure }. A dialect that does not read a statement, or that reads much less of the whole text, has no say in it if ours does,
 * and none has where the text between two $$ was read as the body of a routine.
 * Gives { edits, doubted }: the numbers of the statements that stay as they are.
 */
function settled(text, edits, statements, others, modes) {
  // The text in parts: what stands before the first statement, and then each statement and what stands behind it.
  const places = [0]; for (const { start, end } of statements) places.push(start, end); const partOf = edit => { let low = 0, high = places.length; while (low < high) { const middle = low + high >> 1; if (places[middle] <= edit.start) low = middle + 1; else high = middle; } return low - 1; };
  const own = places.map(() => []), doubted = new Set(), faults = new Map(); for (const edit of edits) own[partOf(edit)].push(edit); let after = '', moved = [];
  const apply = () => { const pieces = []; let last = 0, length = 0; moved = []; const put = piece => { pieces.push(piece); length += piece.length; }; places.forEach((place, at) => { put(text.slice(last, place)); last = place; moved.push(length); for (const { start, end, text: words } of own[at]) { put(text.slice(last, start)); put(words); last = end; } }); put(text.slice(last)); after = pieces.join(''); };
  const lettersOf = list => list.reduce((sum, { start, end }) => sum + end - start, 0), most = 3 * lettersOf(statements.filter(statement => !statement.isRead)) + 100;
  const faultsOf = dialect => { let list = faults.get(dialect); if (!list) { list = parseScript(text, { dialect, ...modes }).statements.filter(({ tree }) => !tree || tree.kind === 'unknown'); faults.set(dialect, list); } return list; };
  /** Whether a dialect has a say in a statement, or in what stands behind one. */
  const isAsked = (dialect, statement) => { if (statement?.isSure) return false; if (statement && !statement.isRead) return true; const list = faultsOf(dialect); return lettersOf(list) <= most && !(statement && list.some(({ start, end }) => start < statement.end && end > statement.start)); };
  apply(); for (const dialect of others) {
    const before = readingOf(text, dialect, modes); if (!before) continue;
    for (let round = 0; ; round++) {
      const now = readingOf(after, dialect, modes); let isDone = true; for (const at of now ? partsApart(text, before, places, after, now, moved) : places.keys()) {
        if (!isAsked(dialect, at % 2 ? statements[at - 1 >> 1] : undefined)) continue;
        // The change may stand before the part in which it shows, as with a line that has to begin with GO.
        for (const number of [at, at - 1, at + 1]) if (own[number]?.length && (number === at || !own[at].length || round > 2)) { own[number] = []; isDone = false; if (number % 2) doubted.add(number - 1 >> 1); }
      }
      if (isDone) break; if (round === 5) return { edits: [], doubted: new Set(statements.keys()) }; apply();
    }
  }
  return { edits: own.flat(), doubted };
}

module.exports = { settled };
