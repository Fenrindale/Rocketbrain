'use strict';

// Where an expression stands. The original works out what a value is only in a query or a change that is a statement of its own, and not in every part of it.

const CHANGES = new Set(['insert', 'update', 'delete']), HOLDERS = new Set(['block', 'branch', 'if', 'case-statement', 'handler', 'try', 'loop', 'perform', 'explain', 'create-routine', 'create-trigger', 'do']);
/** Whether a query or a change is a statement of its own: not that of a view, a cursor, a FOR, a RETURN or an expression of a procedure. */
const isStatement = node => (node.kind === 'query' ? node.body.kind !== 'values' : CHANGES.has(node.kind)) && (!node.parent || HOLDERS.has(node.parent.kind) && !(node.parent.kind === 'loop' && node.parent.query === node));
/** Whether a part of a statement is left out: what stands behind OVER, RETURNING or ON CONFLICT, the FROM of an UPDATE, the third table of a FROM with commas and others. */
function isLeftOut(up, child) {
  switch (up.kind) {
    case 'over': case 'table-function': case 'conflict': case 'duplicate': return true; case 'returning': return !up.isOutput; case 'array': return Boolean(up.items); case 'cte': return CHANGES.has(child.kind);
    case 'from': return child !== up.items[0] && child !== up.items[1]; case 'call': return child === up.filter || child === up.order || child === up.within; case 'select': return Boolean(up.distinctOn?.includes(child) || up.connect?.includes(child));
    case 'insert': return child === up.with; case 'update': return child === up.with || child === up.from; case 'delete': return child === up.with || child === up.using; default: return false;
  }
}
/** Whether the original works out what an expression gives, where that is known of what stands around it. */
const isFollowedIn = (node, isAround) => isStatement(node) || isAround && Boolean(node.parent) && !isLeftOut(node.parent, node);
const known = new WeakMap();
/** The same for any expression. */
function isFollowed(node) {
  const passed = []; let found; for (let child = node; found === undefined; child = child.parent) { found = known.get(child); if (found !== undefined) break; passed.push(child); if (isStatement(child)) found = true; else if (!child.parent || isLeftOut(child.parent, child)) found = false; }
  for (const item of passed) known.set(item, found); return found;
}
/** Whether an expression is a part of what a call gets, EXISTS and CAST among them, or stands behind OVER. */
function isInCall(node) { for (let up = node.parent; up; up = up.parent) if (['call', 'exists', 'over'].includes(up.kind) || up.kind === 'cast' && up.style !== '::') return true; return false; }

module.exports = { isFollowed, isFollowedIn, isInCall };
