'use strict';

// What a new name of a row of the Project or the Files window changes outside of code: the paths in other files that lead to a file,
// and the words in comments, strings and files of other kinds (docs/desktop-05000-several-connections.md).
const path = require('node:path');

const NOT_IN_PATH = /[^\s"'`()<>[\]{}=,;|*?]*$/u, AFTER = /^(?:[\s"'`()<>[\]{}=,;|*?#:!&]|\.(?![\p{L}\p{N}])|$)/u, BELOW = /^[\\/]/u, SCHEME = /^([a-z][\w+.-]+):(?:\/\/)?/iu;

/** The path that ends with a name, or goes on below it when it is that of a folder: { path, isMarked }. isMarked: it stands in quotes or the like, or names another folder too, so it is no word of a sentence. Of a folder only the second counts. */
function pathAt(text, start, end, isFolder = false) {
  const after = text.slice(end, end + 2), isBelow = isFolder && BELOW.test(after); if (!isBelow && !AFTER.test(after)) return undefined;
  const before = NOT_IN_PATH.exec(text.slice(Math.max(0, start - 1000), start))[0], sign = text[start - before.length - 1] ?? '', scheme = SCHEME.exec(before);
  // What a variable stands for is not known, and an address leads out of the project.
  if (sign === '}' || scheme && !/^(?:classpath|file)$/iu.test(scheme[1])) return undefined;
  const found = (scheme ? before.slice(scheme[0].length) : before) + text.slice(start, end);
  return { path: found.replaceAll('\\\\', '/').replaceAll('\\', '/'), isMarked: !isFolder && /["'`(<[=]/u.test(sign) || /[\\/]/u.test(before) || isBelow };
}
/** Whether a path that stands in a file leads to another file. roots: the project and its source folders, which paths may begin at. */
function leadsTo(found, { from, file, roots }) {
  let given = found; try { given = decodeURI(found); } catch { /* It is no address. */ }
  return [given, found].some(own => { const inside = own.replace(/^\/+/u, ''); return [...own.startsWith('/') ? [] : [path.dirname(from)], ...roots].some(base => !path.relative(path.resolve(base, inside), file)); });
}
/**
 * The places of a file name that change with it. 'path': it leads to the file; 'word': it only says the name, which the user looks at first.
 * undefined: something else has the name.
 */
function placeOfName(text, { start, end }, { from, file, roots, isJava, isFolder }) {
  const found = pathAt(text, start, end, isFolder), leads = found !== undefined && leadsTo(found.path, { from, file, roots });
  // The name of a folder is an everyday word, so the text has to mean the folder.
  if (isFolder) return leads && (found.isMarked || /["'`]/u.test(text[start - 1] ?? '')) ? found.isMarked ? 'path' : 'word' : undefined;
  return leads && found.isMarked ? 'path' : isJava || leads ? 'word' : undefined;
}

const before = (a, b) => a.line - b.line || a.character - b.character;
const overlaps = (a, b) => before(a.start, b.end) < 0 && before(b.start, a.end) < 0;
/** The edits without those that touch one of the places. */
const without = (edits, places) => edits.filter(edit => !places.some(place => overlaps(edit.range, place)));

module.exports = { leadsTo, overlaps, pathAt, placeOfName, without };
