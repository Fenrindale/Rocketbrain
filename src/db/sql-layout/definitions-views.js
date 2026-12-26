'use strict';

const { childrenOf } = require('../syntax');
const { isVersion, plainly } = require('./builder');
const { Align, GAPS, Wrap } = require('./engine');
const { clauses, gapOf, listOf, partsOf, table } = require('./clauses');
const { inCommon, postfix } = require('./definitions-options');
const { spaceOut } = require('./definitions-blanks');
const { isMySql, parensOf } = require('./definitions-parts');
const { inMode, isShortList, newClauses } = require('./lists');
const { AS_WRITTEN, modeOf, names, outerMode } = require('./queries');
const { linedMode } = require('./subqueries');

// CREATE VIEW and INDEX, and the query behind the head of a view or a new table.

/** The query of a view or of a new table, below the words before it. */
function source(at, box, query, isTable) {
  // Behind a new table that collapses when it is short the query begins on the line of AS.
  const { VIEW_INDENT_QUERY: isIndented } = at.style, isWrapped = at.style.VIEW_WRAP_QUERY && !(isTable && at.style.TABLE_COLLAPSE), isPlain = isWrapped && !isIndented, place = isPlain ? { gap: GAPS.LINE } : { gap: isWrapped ? GAPS.LINE : undefined, indent: isIndented ? at.step : 0, isAnchor: true };
  if (query.body?.kind === 'group' && (isTable ? query.end === query.body.end : true)) {
    const inner = query.body.query, isBroken = at.breaksIn(inner.end, query.body.end);
    if (isTable && at.dialect === 'hsqldb') { at.until(box, query.start); const { open, inner: place, close } = parensOf(at); at.take(box, open); inMode(at, 'lines', undefined, () => { at.clauses = newClauses(at); at.node(inner, box, place); }); at.take(box, close(new Align())); return; }
    // That of a new table stays behind AS.
    if (isTable) { at.until(box, query.start); inMode(at, at.isInBlock && at.dialect === 'postgresql' ? modeOf(at, query) : linedMode(at, query), undefined, () => { const own = at.open(box, { indent: at.step }); at.take(own); at.clauses = newClauses(at); at.node(inner, own, { gap: GAPS.NONE }); at.until(own, query.end, { gap: GAPS.NONE }); }); return; }
    // CREATE VIEW v AS (SELECT …): the parenthesis has a line of its own, the closing one stays where it is written. ORDER BY and LIMIT behind it begin a line.
    at.until(box, query.start); const own = isPlain ? box : at.open(box, place); own.goesOn = false; at.take(own, isPlain ? { gap: GAPS.LINE, indent: 0 } : undefined);
    const mode = linedMode(at, query); inMode(at, mode, undefined, () => { at.clauses = newClauses(at); at.node(inner, own, { gap: mode === 'chop' ? GAPS.ONE : GAPS.LINE }); at.take(own, isBroken ? { gap: GAPS.LINE, indent: at.step } : { gap: GAPS.NONE }); for (const kid of childrenOf(query)) if (kid !== query.body && at.leaf?.start === kid.start) at.node(kid, own, { gap: GAPS.LINE, indent: 0 }); }); own.goesOn = true; return;
  }
  // CREATE TABLE t AS TABLE u stays on its line.
  at.until(box, query.start); if (isTable && at.is('TABLE')) { const own = at.open(box, { indent: at.step }); own.goesOn = at.dialect === 'postgresql' || at.dialect === 'mysql' || at.dialect === 'mariadb'; at.until(own, query.end); return; } inMode(at, outerMode(at, query), undefined, () => at.node(query, box, place));
}
/** What the last SELECT of a query ends with: 'table' without a hint, 'group', or undefined for everything else. */
function lastPart({ body, order }) {
  while (body?.kind === 'union') body = body.right; if (order || body?.kind !== 'select' || body.having) return undefined; if (body.group) return 'group'; const source = body.where ? undefined : body.from?.items.at(-1); return source?.kind === 'table' && source.end === body.end ? 'table' : undefined;
}
/** WITH CHECK OPTION, WITH READ ONLY, WITH NO DATA behind the query. Behind that of a new table they stay on its last line. */
function behind(at, box, isTable, query) {
  if (!at.is('WITH')) return;
  // The original takes the WITH of SQL Server behind the name of a table for a hint of it, and the one behind GROUP BY a for WITH ROLLUP.
  const last = at.dialect === 'sqlserver' && !isTable && at.leaves[at.at - 1].text !== ')' ? lastPart(query) : undefined, { step } = at, inset = at.style.VIEW_INDENT_QUERY ? step : 0;
  if (last) { at.take(box, last === 'group' ? { gap: GAPS.LINE, indent: inset } : { gap: GAPS.CLOSE, indent: step + 'from '.length + inset }); const own = at.open(box, { gap: GAPS.LINE, indent: 0 }); at.rest(own, { gap: GAPS.ONE }); return; }
  // A comment behind the query leaves its line, and what stands below it goes to the right.
  const isNoted = !isTable && at.dialect !== 'h2' && at.leaves[at.at].isComment; if (isNoted) { at.comments(box, { gap: GAPS.LINE, indent: 0 }); if (at.leaf.lines || at.leaves[at.at - 1].isLine) { const own = at.open(box, { gap: GAPS.LINE, indent: at.dialect === 'oracle' ? 0 : ['postgresql', 'hsqldb', 'derby'].includes(at.dialect) ? step * 2 : step }); own.goesOn = true; at.rest(own); return; } const own = at.open(box, { gap: GAPS.ONE }); at.rest(own); return; }
  const isOne = !isTable && (at.dialect === 'sqlserver' || at.next(1, 'DATA', 'NO')), own = at.open(box, isTable ? postfix(at, true, inCommon()) : { gap: GAPS.LINE, indent: 0 }); own.goesOn = true; at.rest(own, isOne ? { gap: GAPS.ONE } : undefined);
}
/** The words of a view that stand on the line of CREATE. */
const HEAD = new Set(['OR', 'REPLACE', 'ALTER', 'TEMP', 'TEMPORARY', 'GLOBAL', 'LOCAL', 'MATERIALIZED', 'RECURSIVE', 'UNLOGGED', 'FORCE', 'EDITIONABLE', 'NONEDITIONABLE', 'ALGORITHM', 'DEFINER', 'SQL', 'VIEW']);
/** Whether there is a break behind the first word between the name of a view and AS. */
function isSpread(at, node) { if (at.is('AS') || !at.style.keepsBreaks) return false; for (let index = at.at + 1; index < at.end && at.leaves[index].start < node.query.start && at.leaves[index].token?.upper !== 'AS'; index++) if (at.leaves[index].lines) return true; return false; }
/** Of a view, the longest names in their parenthesis that AS stands behind. */
const NAMES = 120;
/** The names of the columns of a view. As soon as there is a break in them or in the options behind them they have lines of their own, and AS too; they get one also where they do not fit behind the name of the view. */
function columns(at, box, node, isOpen) {
  const end = at.leaves[at.indexOf(node.columns.at(-1).end)]?.end ?? node.target.end, isBroken = !hasWord(at, node, 'RECURSIVE') && (isOpen || at.breaksIn(at.leaf.start, end)); at.until(box, node.columns[0].start - 1, { indent: at.step }, '('); const { leaf: { lines, start } } = at;
  // Behind the name of ALTER VIEW in MySQL and SQL Server they stay where they are.
  if (node.isAlter && (isMySql(at) || at.dialect === 'sqlserver')) { names(at, box, node.columns, { gap: AS_WRITTEN, indent: at.step }); return false; }
  // A short list stays behind the name, however long that is, and goes less far to the right where the text puts it below.
  const isLong = !isShortList(at, node.columns[0].start, node.columns.at(-1).end);
  names(at, box, node.columns, { gap: isBroken ? GAPS.LINE : AS_WRITTEN, wrap: isLong ? new Wrap('chop', { first: true }) : undefined, indent: isBroken || isLong || !lines ? at.step * 3 : at.step }); return isBroken || end - start >= NAMES;
}

function hasWord(at, node, word) { for (let index = at.indexOf(node.start); at.leaves[index].start < node.target.start; index++) if (at.leaves[index].token?.upper === word) return true; return false; }
const rules = {
  'create-view'(node, box, at) {
    const { step, dialect } = at, isMine = dialect === 'mysql' || dialect === 'mariadb'; box.goesOn = true; at.take(box);
    const isSplit = dialect === 'postgresql' && hasWord(at, node, 'IF') || dialect === 'sqlite'; let own = box;
    while (at.leaf && !at.has(node.target.start)) {
      // ALGORITHM = MERGE of ALTER VIEW is a clause.
      if (isMine && isVersion(at.leaves[at.at].text)) at.comments(box, { gap: GAPS.ONE }); if (node.isAlter && isMine && at.is('ALGORITHM')) { own = at.open(box, { indent: step }); own.goesOn = true; at.take(own); continue; } if (at.is('VIEW')) own = box;
      at.take(own, { gap: isMine && at.is('CURRENT_USER') ? GAPS.SPACE : gapOf(at) ?? (at.leaf.text[0] === '@' || at.leaves[at.at - 1].text === '@' || node.isAlter && (isMine || dialect === 'sqlserver') || isSplit && !HEAD.has(at.leaf.token.upper) || isMine && (!HEAD.has(at.leaf.token.upper) || at.leaves[at.at - 1].token?.upper === 'SECURITY') ? undefined : GAPS.ONE) });
    }
    if (node.target.end > (at.leaf?.start ?? Infinity)) at.node(node.target, box, { indent: step }); const isOpen = Boolean(node.query) && isSpread(at, node), { leaf: first } = at, isBroken = (node.columns?.length ? columns(at, box, node, isOpen) : false) || isOpen; if (!node.query) { plainly(node, box, at); return; }
    if (node.isAlter && (isMine || dialect === 'sqlserver')) {
      // The query of ALTER VIEW stands behind AS, a clause below the other.
      while (at.leaf && !at.is('AS') && !at.has(node.query.start)) at.take(box, { indent: step }); const own = at.open(box, { indent: step }); at.until(own, node.query.start); inMode(at, 'lines', undefined, () => { at.clauses = newClauses(at); at.node(node.query, own, { indent: step }); }); at.rest(box, { indent: step }); return;
    }
    // As soon as there is a break in the options they begin on a line of their own, further to the right.
    const further = isOpen ? step * 3 : step; own = box; let isOne = false;
    while (at.leaf && !at.is('AS') && !at.has(node.query.start)) {
      if (dialect === 'oracle' && at.is('REFRESH')) isOne = true; if (at.is('WITH') && dialect === 'sqlserver') { own = at.open(box, { indent: further, gap: isOpen && at.leaf === first ? GAPS.LINE : undefined }); own.goesOn = true; at.take(own); continue; }
      const { leaves, at: index } = at, before = leaves[index - 1].token?.upper; if (dialect === 'postgresql' && isBroken && at.is('TABLESPACE')) { at.take(own, { gap: GAPS.LINE, indent: step }); at.take(own, { indent: step * 2 }); continue; } at.take(own, { indent: own !== box ? undefined : at.is('REFRESH', 'TABLESPACE') ? step : further, gap: isOpen && (at.leaf === first || dialect === 'oracle' && at.is('REFRESH')) ? GAPS.LINE : isOne && !at.is('REFRESH') || before === 'TABLESPACE' ? GAPS.ONE : gapOf(at) });
    }
    if (at.leaf) at.leaf.isLevel = true; at.take(box, { indent: 0, gap: isBroken || at.style.VIEW_WRAP_AS ? GAPS.LINE : undefined }); source(at, box, node.query); behind(at, box, false, node.query);
  },
  'create-index'(node, box, at) {
    spaceOut(at); box.goesOn = true; if (!node.table) { plainly(node, box, at); return; } const parts = partsOf(node), { step } = at; while (at.leaf && !at.is('ON') && !at.has(node.table.start)) at.take(box); const on = at.open(box, { indent: step }); on.goesOn = true; at.until(on, node.table); const isOnly = at.dialect === 'postgresql' && at.leaves[at.at - 1].token?.upper === 'ONLY';
    // USING and the columns belong to the table: they stand one step to the right of it where it begins a line.
    const what = at.open(on, { indent: isOnly ? step * 2 : step }); what.goesOn = true; at.node(node.table, what); if (at.is('USING')) { const how = at.open(what, { indent: step }); how.goesOn = true; at.take(how); at.take(how); }
    if (at.sign('(')) listOf(at, parts, what, 'under'); clauses(at, node, box, INDEX[at.dialect] ?? INDEX.usual, { parts });
  },
};
/** What stands behind the columns of an index. */
const INDEX = { usual: table('INCLUDE WHERE WITH ON TABLESPACE USING COMMENT ALGORITHM LOCK', { WITH: { list: 'parts', props: { isNest: true } }, INCLUDE: { list: 'under' } }), postgresql: table('INCLUDE WHERE NULLS -WITH -TABLESPACE'), oracle: table('') };

module.exports = { rules, behind, source };
