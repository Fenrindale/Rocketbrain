'use strict';

const { childrenOf, walk } = require('../syntax');
const { Routines } = require('../syntax/routines');
const { elementsOf, partOf } = require('./clause-parts');
const { GAPS, Wrap } = require('./engine');
const { inMode, newClauses } = require('./lists');

// What the reader only passes over in a policy, a domain and a rule: USING (…), CHECK (…), WHERE … and DO INSTEAD …. It is read here, so that it stands as it does everywhere else.

const depthOf = ({ token, text }) => token?.kind !== 'symbol' ? 0 : text === '(' ? 1 : text === ')' ? -1 : 0;
/** The number of the first leaf from `index` on that `isEnd` is true for and that stands in no parenthesis, or the one behind the last. */
function endOf(at, index, isEnd) { for (let depth = 0; index < at.end; index++) { const leaf = at.leaves[index]; depth += depthOf(leaf); if (depth < 0 || !depth && isEnd(leaf)) break; } return index; }
/** What stands between two leaves, read as a condition or as a statement, or undefined where it is not understood. */
function readAt(at, from, to, isStatement) {
  const tokens = []; for (let index = from; index < to; index++) { const { token } = at.leaves[index]; if (token) tokens.push(Object.assign(Object.create(Object.getPrototypeOf(token)), token, { close: undefined })); }
  const reader = new Routines(at.text, tokens, { dialect: at.dialect, comments: [] }); let found; try { found = reader.attempt(() => isStatement ? reader.statement() : reader.expression()); } catch { return undefined; /* The tokens end where the reader looks at the next one. */ }
  if (!found || reader.at < tokens.length) return undefined; walk(found, node => { for (const child of childrenOf(node)) child.parent = node; }); return found;
}
/** Lays out a condition. A query in it has a line for each of its clauses, however short it is. */
function expressed(at, value, into, props) { let hasQuery = false; walk(value, child => { hasQuery ||= child.kind === 'select'; }); if (hasQuery) inMode(at, 'lines', undefined, () => at.node(value, into, props)); else partOf(at, value, into, props); }

/** A clause with a condition in a parenthesis: its words and the condition. */
function condition(at, node, box, { indent }) {
  const own = at.open(box, { indent }); own.goesOn = true; at.take(own); while (at.leaf && !at.sign('(') && !at.is('USING')) at.take(own); if (!at.sign('(')) return own; const found = elementsOf(at), value = found && readAt(at, at.at + 1, at.leaves.indexOf(found.close), false); if (!value) return own;
  at.take(own); expressed(at, value, own, { gap: GAPS.TIGHT, indent: 0 }); at.until(own, found.close.start); at.take(own, { gap: GAPS.TIGHT, indent: 0 }); return undefined;
}
/** Whether a condition begins with a IN (SELECT …): only then it may begin a line of its own. */
function beginsWithQuery(value) { let isFound = false; walk(value, child => { isFound ||= child.kind === 'in' && child.start === value.start && Boolean(child.query); }); return isFound; }
/** The same of a policy: its words, its parenthesis and its condition stand side by side in the statement. */
function ruled(at, node, box, { indent }) {
  const props = { indent }; at.take(box, props); if (at.is('CHECK')) at.take(box, props); if (!at.sign('(')) return undefined; const found = elementsOf(at), value = found && readAt(at, at.at + 1, at.leaves.indexOf(found.close), false); if (!value) return undefined;
  const own = at.open(box, props); at.take(own); expressed(at, value, own, { gap: GAPS.TIGHT, wrap: beginsWithQuery(value) ? new Wrap('needed', { first: true }) : undefined, indent, goesOn: true }); at.until(own, found.close.start); at.take(own, { gap: GAPS.TIGHT, indent }); return undefined;
}
/** WHERE … of a rule. */
function filtered(at, node, box, { indent }) {
  const own = at.open(box, { indent }); own.goesOn = true; at.take(own); const end = endOf(at, at.at, leaf => leaf.token?.upper === 'DO'), value = readAt(at, at.at, end, false); if (!value) return own; expressed(at, value, own, { indent: at.step }); return undefined;
}
/** DO INSTEAD UPDATE … of a rule: the clauses of the statement stand below its first word. */
function acted(at, node, box) {
  const { step, leaf: { lines } } = at, own = at.open(box, { indent: step }); own.goesOn = true; at.take(own); if (at.is('ALSO', 'INSTEAD')) at.take(own, { indent: lines ? 0 : step }); if (at.is('NOTHING')) { at.take(own, { indent: lines ? 0 : step }); return undefined; } const isOpen = at.sign('('); if (isOpen) at.take(own);
  while (at.leaf && !(isOpen && at.sign(')'))) {
    const { at: first } = at, end = endOf(at, first, ({ text, token }) => token?.kind !== 'string' && text === ';'), tree = readAt(at, first, end, true); if (tree) inMode(at, 'lines', undefined, () => { at.clauses = newClauses(at); at.node(tree, own, { isAnchor: true, indent: lines ? 0 : step }); }); while (at.leaf && at.at < end) at.take(own); if (at.leaf && !at.sign(')')) at.take(own);
  }
  at.rest(own); return undefined;
}

module.exports = { acted, condition, filtered, ruled };
