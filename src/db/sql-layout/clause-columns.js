'use strict';

// The setting "Align the first word of clause": the clauses of a query stand one step to the right of SELECT, or the first words of all of them end in one column.

const WITH_INDENT = 2, TO_RIGHT = 8;
/** What stays under the first word of a statement when its clauses go one step to the right. */
const LEFT = new Set(['SELECT', 'PERFORM', 'WITH', 'UNION', 'INTERSECT', 'EXCEPT', 'MINUS', 'INSERT', 'REPLACE', 'UPDATE', 'DELETE', 'MERGE', 'SET', 'ON', 'OUTPUT', 'WINDOW', 'TABLE', '(']);

/** Moves the clauses of the queries among the leaves of a statement. */
function moveClauses(leaves, choice, step) {
  if (choice !== WITH_INDENT && choice !== TO_RIGHT) return; const queries = new Map();
  for (const leaf of leaves) for (const block of leaf.own) if (block.align?.isClauses) { if (!queries.has(block.align)) queries.set(block.align, []); queries.get(block.align).push({ leaf, block }); }
  for (const clauses of queries.values()) {
    // Queries in parentheses that stand each on one line have a step before them, which the words between them do not have.
    const [{ leaf: head, block: first }] = clauses, isGroup = head.text === '(', isInset = isGroup && first.indent > 0, words = clauses.filter(({ block, leaf }) => !block.shift && leaf.text !== '(' && !(isInset && leaf.text.toUpperCase() === 'SELECT')), widest = Math.max(isGroup && !isInset ? 6 : 0, ...words.map(({ leaf }) => leaf.isComment ? 0 : leaf.size));
    const moveOf = ({ leaf, block }) => leaf.text === '(' ? 0 : choice === TO_RIGHT ? Math.max(0, widest - leaf.size) - (isInset ? step : 0) : leaf.isComment || LEFT.has(leaf.text.toUpperCase()) || leaf.own.some(({ isOuter }) => isOuter) ? 0 : step;
    // In parentheses the first word stays behind them, and longer ones begin to the left of it.
    const base = moveOf(clauses[0]), isLine = !head.index || head.gap.lines > 0 || head.gap.keep && head.lines > 0; if (isLine) first.indent += base; let last = base;
    for (const clause of clauses.slice(1)) {
      const { block } = clause; if (!block.shift) last = moveOf(clause); block.shift += last - base;
    }
  }
}

module.exports = { moveClauses };
