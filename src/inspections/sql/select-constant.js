'use strict';

const { insert, remove, replace } = require('./report');
const { isFollowedIn, isInCall } = require('./select-places');
const { valuesOf } = require('./select-values');

// Conditions and values that are always the same, whatever the rows hold.

const EQUALS = new Set(['=', '<>', '!=', '^=']), STATEMENTS = new Set(['query', 'select', 'values', 'insert', 'update', 'delete', 'merge']), CLAUSES = ['where', 'having', 'on'];
// What gives true or false. A constant that is written as one is no finding.
const isCondition = node => node.kind === 'binary' && !/^(?:[-+*/%|&^#]|DIV|MOD|<<|>>|\|\|)$/u.test(node.operator) || ['not', 'is', 'in', 'between', 'like'].includes(node.kind) || node.kind === 'unary' && node.operator === '!';
/** Whether an expression decides which rows a statement takes: it stands in WHERE, HAVING or ON. */
function isInClause(model, node) {
  for (let child = node, up = node.parent; up; child = up, up = up.parent) { if (up.kind === 'call' && up.filter === child) return false; const clause = up.kind !== 'merge' && CLAUSES.find(name => up[name] === child); if (clause) return !(clause === 'having' && model.dialect === 'sqlite' && !up.group); if (up.kind === 'select') return false; } return false;
}
/** Whether a JOIN is a side of another one, or one of several items of a FROM. */
function isInJoin(node) { let up = node.parent; while (up.kind === 'nested') up = up.parent; return up.kind === 'join' || up.kind === 'from' && up.items.length > 1; }
/** Whether the original looks for two equal sides there: in no query with a WITH, and with every step into the only subquery of a FROM, into a JOIN beside others, or into the items or the ORDER BY of a query, it turns from yes to no and back. */
function isHeeded(node) {
  let isSeen = true; for (let child = node, up = node.parent; up; child = up, up = up.parent) { if (up.kind === 'query' && up.with) return false; if (up.kind === 'join' && isInJoin(up) || up.kind === 'query' && up.order === child || up.kind === 'select' && (child === up.from ? child.items.length === 1 && child.items[0].kind === 'derived' : !CLAUSES.some(name => up[name] === child))) isSeen = !isSeen; } return isSeen;
}

const SqlConstantExpressionInspection = {
  * check({ model, dialect, report, text }) {
    const values = valuesOf(model), isDecided = node => isInClause(model, node) && isHeeded(node), isNull = node => node.kind === 'null';
    // A comparison with the word NULL itself. In what a call gets the original does not look for it, but there it may still see that the result is always NULL.
    const isWritten = ({ operator, left, right }) => EQUALS.has(operator) && (operator !== '^=' || dialect === 'oracle') && (isNull(left) || isNull(right));
    for (const node of model.all('binary')) {
      if (!isWritten(node) || isInCall(node)) continue; const { operator, left, right } = node, isEqual = operator === '=', words = `IS ${isEqual ? '' : 'NOT '}NULL`;
      // NULL = a: the other side comes first in the new one.
      const { token } = node, edits = isNull(right) ? [replace(token, `${token.start === left.end ? ' ' : ''}IS${isEqual ? '' : ' NOT'}${token.end === right.start ? ' ' : ''}`), replace(right, 'NULL')] : [remove(text, left), remove(text, token), insert(node.end, ` ${words}`)];
      report(node, `Nothing is ever ${isEqual ? 'equal to' : 'different from'} NULL: this comparison is never true.`, { fixes: [{ name: `Use ${words} operator`, edits }] });
    }
    if (!values.counts) { for (const node of model.all('binary')) { const found = values.sameSides(node); if (found !== undefined && isDecided(node)) tell(report, node, found); } return; }
    // Of conditions inside one another only the outermost is told, and nothing inside what is always NULL. A long chain of AND is deep: no function may call itself for each of its parts.
    const left = []; const look = (node, isInStatement, isFollowed, isCovered, isInNull) => left.push({ node, isInStatement, isFollowed: isFollowedIn(node, isFollowed), isCovered, isInNull }); for (const { tree } of model.statements) if (tree) look(tree, false, false, false, false);
    for (let count = 1; left.length; count++) {
      if (count % 200 === 0) yield; const { node, isFollowed, ...at } = left.pop(); let { isCovered, isInNull } = at; const isOwn = STATEMENTS.has(node.kind), isIn = at.isInStatement || isOwn || node.parent?.kind === 'create-index' && node.parent.where === node, isKnown = isIn && isFollowed; if (isOwn) isCovered = isInNull = false;
      if (isIn && !isInNull) {
        // In a view, a cursor and an expression of a procedure only two equal sides are told.
        const all = isKnown ? values.valuesOf(node) : undefined; let found = isKnown ? values.truthOf(node) : undefined; if (found === undefined && node.kind === 'binary') { const same = values.sameSides(node); if (same !== undefined && isDecided(node)) found = same; }
        if (all?.some(value => value.kind === 'null') && (all.length === 1 || isCondition(node) && all.every(value => value.kind === 'null' || value.value === false))) { if (!['null', 'paren', 'case', 'subquery'].includes(node.kind) && (node.kind !== 'binary' || !isWritten(node) || isInCall(node))) { tell(report, node, null); isInNull = isCovered = true; } }
        else if (!isCovered && typeof found === 'boolean' && isCondition(node)) { tell(report, node, found); isCovered = true; }
      }
      if (node.kind !== 'case' || node.subject || !isKnown) { for (const child of model.childrenOf(node)) look(child, isIn, isFollowed, isCovered, isInNull); continue; }
      // What stands behind a WHEN that is always true, or in one that never is, is not reached.
      let isReached = true; for (const { when, then } of node.branches) { look(when, isIn, isFollowed, isCovered, isInNull); const found = values.truthOf(when); if (found !== false && found !== null) look(then, isIn, isFollowed, isCovered, isInNull); if (found) { isReached = false; break; } } if (isReached && node.otherwise) look(node.otherwise, isIn, isFollowed, isCovered, isInNull);
    }
  }
};

function tell(report, node, value) { report(node, value === null ? isCondition(node) ? 'This condition is never true, since it works with NULL.' : 'The result is always NULL.' : `This condition is always ${value}.`); }

module.exports = { SqlConstantExpressionInspection };
