'use strict';

const { Align, GAPS } = require('./engine');
const { inMode } = require('./lists');
const { isTail, tail } = require('./routines-comments');
const { CHANGES, closing, isLong, isAnyBeside, level, line, outermost, part, queryIn, spans, statements, valueOf, widthOf } = require('./routines-parts');

// IF, CASE and the loops of MySQL and MariaDB.

/** END, END IF: the word behind END goes to the right where it stands on a line of its own. */
const end = (at, box, props) => { if (!at.leaf) return; const own = line(at, box, props); own.goesOn = true; at.rest(own); };
/** The place of the first of several statements behind WHEN. Its later parts stand there, and what continues its first line counts from the beginning of this line. */
const jointOf = at => { const { joint } = at; at.joint = undefined; return joint; };
/** How many comments stand here. */
const commentsHere = at => { let count = 0; while (at.at + count < at.end && at.leaves[at.at + count].isComment) count++; return count; };
/** l: before a block or a loop. */
function label(at, box, token) { at.until(box, token.start, undefined, ':'); if (at.sign(':')) at.take(box, { gap: GAPS.TIGHT }); }
/** END LOOP l. The label counts from the loop, wherever a setting puts END. */
function last(at, box, indent = at.step, inset = 0) { if (!at.leaf) return; const own = closing(at, box, { indent: inset }); own.goesOn = true; at.take(own); at.take(own, { gap: GAPS.ONE }); at.rest(own, { indent: indent - inset }); }
/** The statements of a branch of IF. */
function insideOf(at, box, nodes, isLines) { statements(at, box, nodes, { first: isLines ? GAPS.LINE : GAPS.SPACE, isBranch: true }); }

/** Blank lines before a condition fall away. */
const CONDITION = { gap: GAPS.CLOSE };
/** What stands in the one statement behind WHEN counts from the line of WHEN, and of several the first branch of an IF. */
const besideWhen = (at, node, isFirst = false) => { const { beginsWhen } = at; if (beginsWhen?.node === node && (beginsWhen.isOnly || isFirst)) at.column = beginsWhen.column; };

const rules = {
  // On one line as long as it fits, else a line for each branch and each statement.
  if(node, box, at) {
    outermost(at); const long = at.mode !== 'glued' && isLong(at, node); inMode(at, long ? 'lines' : 'glued', undefined, () => {
      const align = jointOf(at); box.goesOn = true; const { style, step } = at, inset = style.IMP_IF_THEN_INDENT_THEN_ELSE ? step : 0, next = { gap: long && style.IMP_IF_THEN_WRAP_ELSE ? GAPS.LINE : GAPS.SPACE, indent: inset, align }, isInner = long && style.IMP_IF_THEN_WRAP_INNER;
      const branch = item => {
        const own = at.open(box, box.kids.length ? { ...next, gap: long ? GAPS.LINE : GAPS.SPACE } : { align }); at.take(own); if (item.condition) valueOf(at, own, item.condition, CONDITION); let into = own; if (at.is('THEN')) { level(at); if (long && style.IMP_IF_THEN_WRAP_THEN || align) into = at.open(own, { gap: long && style.IMP_IF_THEN_WRAP_THEN ? GAPS.LINE : undefined, indent: inset, align }); at.take(into); } const { column } = at; besideWhen(at, node, item === node.branches[0]); insideOf(at, into, item.body, isInner); at.column = column;
      };
      node.branches.forEach(branch); if (node.elseToken) { const before = at.indexOf(node.elseToken.start) - 1; if (at.leaves[before].isComment) at.leaves[before + 1].isLevel = true; const own = at.open(box, next); at.until(own, node.elseToken.start); at.take(own); besideWhen(at, node); insideOf(at, own, node.otherwise ?? [], isInner); } end(at, box, { align, indent: style.IMP_IF_THEN_INDENT_END ? step : 0 });
    });
  },
  'case-statement'(node, box, at) {
    outermost(at); const long = at.mode !== 'glued' && isLong(at, node); besideWhen(at, node); box.goesOn = true; at.take(box); if (node.subject) at.node(node.subject, box, { gap: GAPS.ONE }); if (isTail(at)) tail(at, box, at.step);
    inMode(at, long ? 'lines' : 'glued', undefined, () => {
      const branch = item => {
        // THEN begins a line where the first statement fits on it only so.
        const { column = 0 } = at, [node] = item.body, after = item.condition && node && !at.leaves[at.indexOf(node.start) - 1].isComment && !spans(at, node) ? widthOf(at, node.start, node.end) + column + at.step + 6 : 0, isMoved = long && after + at.step <= 120 && after + widthOf(at, at.leaf.start, item.condition?.end) >= 120;
        const low = new Align(), { start: first } = at.leaf, own = line(at, box, { isListed: true, indent: at.step, align: low }); at.take(own); let into = own; if (item.condition) { at.node(item.condition, own, { gap: GAPS.ONE }); into = part(at, own, isMoved ? { gap: GAPS.LINE } : undefined); at.take(into); } const count = commentsHere(at), isBroken = count === 1 && at.leaves[at.at - 1].lines > 0; if (count) { at.leaves[at.at].isFirst = false; for (let index = 0; index < count; index++) into.add(at.leaves[at.at++], index ? undefined : { gap: GAPS.ONE }); }
        at.beginsWhen = count ? undefined : { node, low, column: column + at.step, isOnly: !isAnyBeside(item.body) }; at.column = column + at.step + (count === 1 ? 0 : count ? at.step : isMoved ? at.step + 5 : widthOf(at, first, at.leaves[at.at - 1].end) + 1);
        statements(at, count && !isBroken ? own : into, item.body, { first: count ? GAPS.SPACE : GAPS.ONE, indent: count > 1 ? at.step : 0, align: count ? undefined : new Align(), isPart: true, behind: 0, isFlat: count === 1, low: count ? undefined : low }); at.column = column;
      };
      node.branches.forEach(branch); if (node.elseToken) branch({ body: node.otherwise ?? [] }); if (at.leaf) { const last = at.open(box, { gap: GAPS.SPACE, indent: at.step }); at.take(last); at.rest(last, { gap: GAPS.ONE }); }
    });
  },
  loop(node, box, at) {
    outermost(at); const { style } = at, inset = style.IMP_LOOP_END_INDENT ? at.step : 0, isLined = !(style.IMP_LOOP_COLLAPSE && !isLong(at, node)), first = isLined ? undefined : GAPS.SPACE, align = jointOf(at), low = at.beginsWhen?.node === node ? at.beginsWhen.low : undefined; inMode(at, isLined && at.mode !== 'glued' ? 'lines' : 'glued', undefined, () => {
      const notes = { under: 0, notes: low && { align: low, shift: node.label && !style.IMP_LOOP_COLLAPSE ? at.step : 0 } }; box.goesOn = true; if (node.label && !at.has(node.label.end)) label(at, align ? at.open(box, { align }) : box, node.token); const head = box.kids.length ? line(at, box, style.IMP_LOOP_COLLAPSE && (node.type === 'LOOP' || node.type === 'REPEAT') ? { gap: GAPS.SPACE } : { align }) : align ? at.open(box, { align }) : box, { type, body } = node; besideWhen(at, node); const { column = 0 } = at; head.goesOn = true; at.take(head); if (type === 'FOR') at.take(head, { gap: GAPS.ONE });
      if (type === 'LOOP') { statements(at, head, body, { first, isLined, ...notes }); last(at, head, undefined, inset); return; }
      if (type === 'REPEAT') { statements(at, head, body, { first, isLined, ...notes }); const until = closing(at, head, { indent: inset }); until.goesOn = true; at.until(until, node.condition); if (node.condition) valueOf(at, until, node.condition, CONDITION); at.rest(until); return; }
      for (const item of [node.condition, node.source, ...node.items ?? [], node.query].filter(item => item?.kind)) { at.until(head, item); if (CHANGES.has(item.kind)) queryIn(at, item, at.open(head, { indent: at.step })); else valueOf(at, head, item, item === node.condition ? CONDITION : undefined); } while (at.leaf && !at.is('DO', 'LOOP')) at.take(head);
      const isWrapped = isLined && (style.IMP_LOOP_LOOP_WRAP || Boolean(node.condition) && spans(at, node.condition)), own = line(at, head, { isCounted: isWrapped, gap: isWrapped ? GAPS.LINE : GAPS.CLOSE, indent: style.IMP_LOOP_LOOP_INDENT ? at.step : 0, align, shift: style.IMP_LOOP_LOOP_INDENT ? at.step : 0 }); at.take(own); at.column = column + at.step; statements(at, own, body, { first, isLined, under: isWrapped && style.IMP_LOOP_LOOP_INDENT ? -at.step : 0, notes: low && { align: low, shift: isWrapped || node.label ? at.step : 0 } }); const isBeyond = isWrapped && !align, inner = isBeyond && style.IMP_LOOP_LOOP_INDENT ? at.step : 0; at.column = column; last(at, isBeyond ? head : own, isWrapped && align && style.IMP_LOOP_LOOP_INDENT ? 0 : at.step, inset + inner);
    });
  }
};

module.exports = { besideWhen, label, rules };
