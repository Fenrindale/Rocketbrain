'use strict';

const { GAPS } = require('./engine');
const { inMode } = require('./lists');
const { closing, part, statements } = require('./routines-parts');

// When an event of MySQL runs, and its other options: ON SCHEDULE EVERY 1 DAY STARTS … ENDS … COMMENT …

const MOMENT_ENDS = new Set(['STARTS', 'ENDS', 'ON', 'RENAME', 'ENABLE', 'DISABLE', 'COMMENT', 'DO']);
function eventParts(box, at, last) {
  const isPart = () => at.is('ON', 'RENAME', 'ENABLE', 'DISABLE', 'COMMENT', 'DO'), goesOn = () => at.leaf && !at.has(last) && !isPart();
  while (at.leaf && !at.has(last)) {
    const isSwitch = at.is('DISABLE'), own = part(at, box); at.take(own); if (isSwitch && at.is('ON') && at.next(1, 'SLAVE')) { at.take(own); at.take(own); } if (!at.is('SCHEDULE')) { while (goesOn()) at.take(own); continue; }
    at.take(own); let every; while (goesOn()) { const isAt = at.is('EVERY', 'AT'), words = part(at, isAt ? own : every ?? own); at.take(words); if (isAt) every = words; const isMoment = () => goesOn() && !at.is('STARTS', 'ENDS'); moment(at, words, isMoment); }
  }
}
/** CURRENT_TIMESTAMP + INTERVAL 1 DAY, 1 DAY. */
function moment(at, into, goesOn) {
  const take = box => at.take(box, at.sign('(') ? { gap: GAPS.NONE } : undefined); let isSum = false; for (let place = at.at + 1; place < at.end && !MOMENT_ENDS.has(at.leaves[place].token?.upper); place++) if (/^[+-]$/u.test(at.leaves[place].text)) isSum = true;
  if (!isSum) { const first = part(at, into); if (goesOn()) take(first); const words = part(at, first); while (goesOn()) take(words); return; }
  const operand = () => part(at, into, { indent: at.step * 3 }); let own = operand(); while (goesOn()) if (at.sign('+') || at.sign('-')) { at.take(into, { indent: at.step * 2 }); own = operand(); if (goesOn()) take(own); own = at.open(own, { indent: at.step }); } else take(own);
}

/** A package of MariaDB. The original does not know it and leaves most of its lines as they are; here everything in it stands on a line of its own, like in a package of Oracle. */
function packageOf(node, box, at) {
  const { declarations, body } = node, isBare = body?.isBare, parts = isBare ? [...declarations, ...body.body] : declarations, next = parts[0] ?? body, { isInBlock } = at; box.goesOn = true; at.isInBlock = false;
  while (at.leaf && !at.is('AS', 'IS') && !(next ? at.has(next.start) : at.is('END'))) at.take(box); at.word(box, ['AS', 'IS'], { indent: 0 });
  inMode(at, 'lines', undefined, () => statements(at, box, parts, { isEach: true })); if (body && !isBare) at.node(body, box, { gap: GAPS.LINE }); at.isInBlock = isInBlock; if (at.leaf && !at.sign(';')) { const last = closing(at, box); at.take(last); at.rest(last); } else at.rest(box);
}

module.exports = { eventParts, packageOf };
