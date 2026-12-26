'use strict';

// How long a part of a statement is, in letters, before anything is laid out: a part under a certain length stays on its line, and a list over 120 gets a line for every element.
// The original does not count its blanks but half a letter on each side of a word, none beside a sign and none beside the words that stand between two parts as signs do.

const wordsOf = list => new Set(list.split(' '));
/** The words that stand between two parts. */
const BETWEEN = wordsOf('and or xor like ilike rlike similar between in as is over filter case then end escape collate at zone interval');
/** The words that begin a clause: half a letter is before each of them. */
const CLAUSES = wordsOf('from where group having order limit offset fetch for select union intersect except minus asc desc nulls when else values');
/** What else stands between two parts within a call, what belongs to the word behind it and what begins there without anything before it. */
const BETWEEN_IN_CALL = wordsOf('by from for placing nulls preceding following rows range groups distinct all both leading trailing where'), FIRST_IN_CALL = wordsOf('distinct all both leading trailing where'), CLAUSES_IN_CALL = wordsOf('order rows range groups');
/** The first words of a query in parentheses. */
const QUERY = wordsOf('select with values (');

/** Whether the letters between two places are more than so many. */
function isOver(at, from, to, limit) {
  const inner = []; let sum = 0, last; for (let index = at.indexOf(from); index < at.leaves.length && at.leaves[index].start < to; index++) {
    const leaf = at.leaves[index], word = leaf.text.toLowerCase(), isOpen = word === '(' || word === '[', isEnd = word === ')' || word === ']'; if (isOpen) inner.push(!QUERY.has(at.leaves[index + 1]?.text.toLowerCase())); else if (isEnd) inner.pop();
    // IS NULL counts as two words.
    const isCall = inner.at(-1) === true && !isOpen, isJoint = leaf.token?.kind === 'symbol' || isCall && BETWEEN_IN_CALL.has(word) || BETWEEN.has(word) && !(word === 'is' && at.leaves[index + 1]?.token?.upper === 'NULL');
    if (last !== undefined && !last.isFirst && !(isEnd && last.isOpen) && !(isCall && !last.isOpen && CLAUSES_IN_CALL.has(word))) sum += isOpen && last.isName || !isJoint && !last.isJoint && !CLAUSES.has(word) || last.isSign ? 1 : 0.5;
    sum += leaf.size; if (sum > limit) return true;
    last = { isJoint, isOpen, isEnd, isFirst: word === 'within' || isCall && last?.isOpen && FIRST_IN_CALL.has(word), isName: !isJoint && !last?.isFirst && leaf.token !== undefined && leaf.token.kind !== 'number', isSign: isJoint && last?.isJoint && !last.isEnd && (word === '-' || word === '+') };
  } return false;
}

module.exports = { isOver };
