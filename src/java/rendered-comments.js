'use strict';

// The documentation comments of a Java file as the editor draws them in place of their text (docs/desktop-05620-rendered-comments.md).
// A comment belongs to the class, method, field or constant below it, and is drawn as Quick Documentation shows it (documentation-page.js).

const { classesOf, memberOf, source } = require('./class-members');
const { declarationAt, documented, pageOf } = require('./documentation-page');

/** What a comment belongs to: where its name stands, and where it ends. */
function declarationsOf(file) {
  const classes = classesOf(file), known = new Set(classes.flatMap(own => own.members.map(member => member.node)));
  const members = [...classes.flatMap(own => own.members), ...file.parts.filter(part => ['method', 'field'].includes(part.type) && !known.has(part)).flatMap(part => memberOf(file, part))];
  return [...classes.map(own => ({ nameAt: own.node.name, end: own.end })), ...members.filter(member => member.nameAt).map(member => ({ nameAt: member.nameAt, end: member.stop })),
    ...file.parts.filter(part => part.type === 'constant').map(part => ({ nameAt: part.name, end: part.end }))].filter(item => item.nameAt);
}
/** The number of the line of each offset, from 0. */
function lineCounter(text) {
  const starts = [0]; for (let at = text.indexOf('\n'); at >= 0; at = text.indexOf('\n', at + 1)) starts.push(at + 1);
  const lineOf = offset => { let low = 0, high = starts.length - 1; while (low < high) { const middle = low + high + 1 >> 1; if (starts[middle] <= offset) low = middle; else high = middle - 1; } return low; };
  return { starts, lineOf };
}

/**
 * The comments of a text: first and last, the lines from 0; until, the last line of what the comment belongs to; content and sections as in a
 * page, whose links are numbers of the list behind them. A comment that shares a line with code keeps its text.
 */
function renderedComments(text, uri, isLibrary = false) {
  const file = source(text), { starts, lineOf } = lineCounter(text), comments = [], links = [], seen = new Set();
  for (const { nameAt, end } of declarationsOf(file)) {
    const declaration = declarationAt(file, nameAt[0]), range = declaration?.nameAt[0] === nameAt[0] ? declaration.doc : undefined; if (!range || seen.has(range[0])) continue;
    const first = lineOf(range[0]), last = lineOf(range[1] - 1), stop = starts[last + 1] ?? text.length;
    if (text.slice(starts[first], range[0]).trim() || text.slice(range[1], stop).trim() || starts[last + 1] === undefined) continue;
    const page = pageOf(documented(file, declaration, uri, isLibrary)); seen.add(range[0]);
    const moved = item => typeof item === 'string' ? item : { ...item, ...item.to === undefined ? {} : { to: links.push(page.links[item.to]) - 1 }, c: item.c.map(moved) };
    comments.push({ first, last, until: Math.max(last, lineOf(Math.max(range[1], end - 1))), content: page.content.map(moved), sections: page.sections.map(({ label, items }) => ({ label, items: items.map(list => list.map(moved)) })) });
  }
  return { comments: comments.sort((a, b) => a.first - b.first), links };
}

module.exports = { renderedComments };
