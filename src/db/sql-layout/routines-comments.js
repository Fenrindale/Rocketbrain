'use strict';

const { Block, GAPS } = require('./engine');

// The comments between the statements of routines in MySQL, MariaDB and SQL Server, and those in the lists of these statements.

/** The comments of a list in a statement stand in no column, and those before an element one step to the right of the line. isFirst, isLater: also the later ones of several whose first one is behind the first element, or behind another one. */
function loosely(at, isFirst = false, isLater = isFirst) { const remark = { indent: at.step, isCounted: isFirst }; let count = 0; return { hasColumn: false, remark, tail(node, into) { remark.isCounted = count++ ? isLater : isFirst; let next = at.at; while (next < at.end && at.leaves[next].isComment) next++; if (next < at.end && (at.leaves[next].text === ',' || at.leaves[next].text === ')')) at.comments(into, remark, {}); } }; }
/** Whether several comments stand here, of which the first one stays behind the word before it. */
const isTail = at => { const first = at.leaves[at.at]; return at.at < at.end && first.isComment && !first.lines && isSeveral(at); };
function tail(at, box, indent, place) { const own = box.add(new Block()); own.add(at.leaves[at.at++]); if (indent > 0 && !place) at.leaves[at.at].isFirst = false; while (at.at < at.end && at.leaves[at.at].isComment) own.add(at.leaves[at.at++], place ?? { indent }); }
/**
 * The comments before a statement. One behind the statement before it stays there; several belong to the next one, and the first of them does not stay in the first column. isApart: the first one has a line of its own, and not there. under: before the first statement of a list, how far to the right of the
 * word that begins the list the comments stand of which the first one is beside this word. place: where these stand instead. isBehind: the statement before them has several lines, and so not even two comments stay on the last of these.
 */
function comments(at, box, props, isApart = false, under, isBehind = false, place) {
  if (under !== undefined && isTail(at)) { tail(at, box, under, place); return; }
  const first = at.leaves[at.at], next = at.leaves[at.at + 1]; if (at.at >= at.end || !first.isComment) return; if (under < 0 && next?.isComment) props = { ...props, indent: props.indent + under }; if (first.lines && next?.isComment) first.isFirst = false;
  if (isApart || next?.isComment && !first.lines && box.kids.length && (isBehind || isSeveral(at))) { first.isFirst = false; first.isApart = true; at.at++; box.add(first, { ...props, gap: GAPS.LINE }); } at.comments(box, props);
}
/** Whether the comments that stand here have several lines. */
function isSeveral(at) { let to = at.at + 1; while (at.leaves[to]?.isComment && !at.leaves[to].lines) to++; return Boolean(at.leaves[to]?.isComment); }

module.exports = { comments, isTail, loosely, tail };
