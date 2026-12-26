'use strict';

const { GAPS, gap } = require('./engine');

// What only Oracle knows in a query: MATCH_RECOGNIZE (…) behind a table and MODEL … behind the clauses. The reader gives them as they stand, so the parts are found by their words here.

const AS_WRITTEN = gap(0, 1), PARTS = new Set(['PARTITION', 'ORDER', 'MEASURES', 'ONE', 'ALL', 'AFTER', 'PATTERN', 'SUBSET', 'DEFINE']), LISTS = new Set(['MEASURES', 'DEFINE']), RAW = new Set(['PATTERN', 'SUBSET']);
/** Whether a part begins here: ALL of a comparison and ORDER of a call do not. */
const isPart = at => at.leaf.token.kind === 'word' && PARTS.has(at.leaf.token.upper) && !(at.is('PARTITION', 'ORDER') && !at.next(1, 'BY')) && !(at.is('ALL') && !at.next(1, 'ROWS')) && !(at.is('ONE') && !at.next(1, 'ROW')) && !(at.is('AFTER') && !at.next(1, 'MATCH'));
/** The signs that stand between two values. */
const isOperator = leaf => leaf?.token.kind === 'symbol' && /^[-+*/%|<>=!^]+$/u.test(leaf.text);

/** t MATCH_RECOGNIZE (PARTITION BY … DEFINE …) m: the parts that begin a line stand one step to the right of the table, or of its line where it gets no other name, and what belongs to a part one further. */
function recognize(at, box, end) {
  const { step } = at, isNamed = at.indexOf(end) < at.end, props = { indent: step, isFar: !isNamed }; if (isNamed) box.isNear = box.isNest = true; at.take(box, { gap: GAPS.SPACE, ...props }); at.take(box, { gap: GAPS.SPACE, ...props });
  while (at.leaf && !at.has(end - 1)) {
    const word = at.leaf.token.upper, part = at.open(box, props); part.goesOn = true; at.take(part); let depth = 0, element = part;
    if (LISTS.has(word)) { element = at.open(part, { indent: step }); element.goesOn = true; }
    while (at.leaf && !at.has(end - 1) && (depth || !isPart(at))) {
      const { leaf } = at; depth += at.sign('(') ? 1 : at.sign(')') ? -1 : 0;
      if (RAW.has(word)) { at.take(element, { gap: word === 'PATTERN' && at.sign('(') && depth === 1 ? GAPS.SPACE : AS_WRITTEN }); continue; }
      if (isOperator(leaf) && element.kids.length > 1) { at.take(element, { indent: step * 2 }); continue; }
      const isNext = leaf.text === ',' && LISTS.has(word) && !depth; at.take(isNext ? part : element); if (leaf.text !== ',') continue; if (isNext && at.leaf) { element = at.open(part, { gap: AS_WRITTEN, indent: step }); element.goesOn = true; at.take(element); } else if (at.leaf && !at.has(end - 1)) at.take(element, { gap: AS_WRITTEN });
    }
  }
  at.take(box, props);
}

/** MODEL PARTITION BY (…) … RULES (…): one step to the right of the clauses, and all in it one step further. */
function model(at, box, end) {
  const own = at.open(box, { indent: at.step }), props = { indent: at.step }; own.goesOn = true; at.take(own); let isBehind = false;
  while (at.leaf && !at.has(end)) {
    const { leaf } = at, isEqual = leaf.text === '=' || isBehind, isBlank = at.sign('(') && at.leaves[at.at - 1].token?.kind === 'word' && leaf.token.kind === 'symbol' && !isCell(at);
    if (isOperator(leaf) && !isEqual) at.take(own, { indent: at.step * 2 }); else at.take(own, isEqual || at.leaves[at.at - 1].text === ',' ? { gap: AS_WRITTEN, ...props } : isBlank ? { gap: GAPS.SPACE, ...props } : undefined); isBehind = leaf.text === '=';
  }
}
/** The words of MODEL that a list in parentheses stands behind; before the parenthesis of a function there is no blank. */
const WORDS = new Set(['BY', 'MEASURES', 'RULES', 'ON', 'ORDER', 'UPSERT', 'UPDATE', 'ALL', 'ITERATE', 'UNTIL', 'IN', 'AND', 'OR', 'NOT', 'WHEN', 'THEN', 'ELSE']);
const isCell = at => !WORDS.has(at.leaves[at.at - 1].token.upper);

module.exports = { model, recognize };
