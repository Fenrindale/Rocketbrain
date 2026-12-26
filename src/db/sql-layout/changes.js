'use strict';

const { Align, GAPS, Wrap, gap } = require('./engine');
const { clause, commaList, elements, inMode, isBelow, isKept, newClauses, wrapOf } = require('./lists');
const { AS_WRITTEN, condition, hints, modeOf, outerMode, names, relations, sorts, rules: { cte } } = require('./queries');
const { mayShare } = require('./subqueries');
const { inner, isInner } = require('./changes-inner');
const { OWN, executed, isApart, isOneLine, LOOSE, mergeKey, nested, target } = require('./changes-tables');
const { intoNames, returning } = require('./changes-returning');
const { assigned, columnNames, commasOf, foreign, isTableBelow, merging, plain, sets } = require('./changes-parts');
const { columnsOf, lineOf, rows } = require('./matrix');

// Statements that change rows: INSERT, UPDATE, DELETE, MERGE and the RETURNING or OUTPUT of them.

/** Where ORDER BY of an UPDATE and a DELETE begins one, and LIMIT. */
const SORTED = new Set(['mysql', 'mariadb']);
/** Where UPDATE and DELETE take their rows from several tables: UPDATE a JOIN b, DELETE a FROM a JOIN b, UPDATE … FROM. */
const JOINS = new Set(['mysql', 'mariadb']), DELETES_FROM = new Set([...JOINS, 'sqlserver']), UPDATES_FROM = new Set(['postgresql', 'sqlite', 'sqlserver']);
/** What an INSERT stands behind on the same line: INTO stays beside it there, whatever the setting says. */
const WITHIN = new Set(['return', 'loop', 'cursor-definition']);
const hasJoin = ({ items }) => items?.some(item => item.kind === 'join' && !item.comma) ?? false;
/** Where the clause behind the tables of a change begins. */
const behindTables = (at, node) => { const next = node.setToken ?? node.whereToken; return next && next.start > (node.target?.start ?? 0) ? next.start : Infinity; };

/** A statement whose clauses stand each on a line of its own. */
const withClauses = build => (node, box, at) => isInner(node) ? inMode(at, 'chop', undefined, () => inner(node, box, at)) : inMode(at, at.mode ?? 'lines', undefined, () => { box.clauses = at.clauses = newClauses(at); if (node.with) at.node(node.with, box); build(node, box, at); });

/** A column or an expression of the target of ON CONFLICT. */
function sortOf(node, box, at) { box.goesOn = true; box.set({ indent: at.step }); at.node(node.expression ?? node, box); }

const rules = {
  // In parentheses, too, the rows count from the word, and a setting that breaks them does so however short they are.
  values(node, box, at) {
    const own = clause(at, box), word = new Align(), { INSERT_CLOSING: closing, INSERT_OPENING: opening } = at.style; at.take(own, { align: word });
    inMode(at, opening > 2 || closing > 2 ? 'lines' : at.mode, at.clauses, () => rows(at, elements(at, own, { align: word, shift: at.step, indent: undefined }, 'INSERT_VALUES_EL_LINE'), node.rows, commasOf(at, node.rows), undefined, node));
  },
  cte(node, box, at) {
    if (node.query.kind === 'query') { cte(node, box, at); return; } const { step } = at; box.goesOn = true; at.take(box); if (node.columns) names(at, box, node.columns, { gap: AS_WRITTEN, indent: step });
    // Where the line is too long AS goes to the next one, unless something within the change can.
    const wrap = wrapOf(at, 'needed', true), own = at.open(box, { gap: GAPS.CLOSE, indent: step, wrap }); at.until(own, node.open); at.take(own); at.node(node.query, own, { gap: GAPS.TIGHT, indent: step, isFar: true, within: Object.assign(new Wrap('none'), { parent: wrap }) }); at.rest(own, { gap: GAPS.NONE });
  },
  insert: withClauses((node, box, at) => {
    const own = plain(at, box); at.take(own); top(at, own, node); let last = own; while (at.leaf && !at.is('INTO') && !at.has(node.target?.start ?? node.headEnd) && !at.is('SELECT', 'VALUES', 'WITH')) at.take(last, at.is('REPLACE') ? { gap: GAPS.LINE, indent: 0 } : undefined);
    // INTO stands beside INSERT unless the text or a setting puts it below.
    if (at.is('INTO')) { const choice = at.style.INSERT_INTO_NL === 1 && WITHIN.has(node.parent?.kind) ? 0 : at.style.INSERT_INTO_NL; if (choice === 2 && at.leaf.lines && !node.with) at.take(last, { indent: at.step }); else { if (node.with || choice === 1 || at.leaf.lines && node.token?.upper !== 'REPLACE') last = plain(at, box); at.take(last, { gap: choice === 2 ? GAPS.ONE : choice === 1 ? GAPS.LINE : undefined }); } }
    if (node.target) { at.until(last, node.target, { gap: GAPS.ONE }); const isInset = (isTableBelow(at, node) || at.leaf?.lines && isKept(at, 'INSERT_TABLE_EL_LINE')) && !node.target.alias && at.text[node.target.start] !== '@'; at.node(node.target, last, isInset ? { gap: isTableBelow(at, node) ? GAPS.LINE : GAPS.NEXT, indent: at.step } : isApart(at, node.target) ? { indent: at.step } : { gap: GAPS.ONE }, OWN[node.target.kind]); }
    at.until(last, node.open ?? node.headEnd, { gap: GAPS.ONE }); const columns = columnsOf(at, node), head = columns?.hasHeader ? last : undefined;
    if (head) lineOf(at, at.open(last, { gap: GAPS.ONE, column: columns.opening, from: last }), node.columns, columns, (name, into) => at.until(into, name.end), at.style.INSERT_EL_WRAP === 1); else if (node.open && node.columns?.length) columnNames(at, last, node.columns); else if (node.open) { at.take(last, { gap: gap(0, 1) }); at.until(last, node.close.end); }
    if (at.is('OVERRIDING')) { nested(at, last, at.after(3)?.start); }
    if (node.returning?.isOutput) { at.until(last, node.returning); at.node(node.returning, box); }
    // Behind OUTPUT the call begins a line, otherwise it stays beside the names.
    if (node.call) { const own = node.returning?.isOutput ? plain(at, box) : at.open(last, { indent: at.step }); own.goesOn = true; executed(at, own, node.call); }
    if (node.defaults) { at.word(last, 'DEFAULT'); plain(at, box, at.after(1)?.start); }
    else if (node.rows?.length) {
      at.until(last, node.values ?? node.rows[0]);
      // VALUES … AS new and VALUE stay behind the names of the columns.
      if (node.newRow || node.values?.upper === 'VALUE') { const list = at.open(last, { indent: at.step, goesOn: true }); at.take(list); at.until(list, node.rows[0], { gap: GAPS.ONE }); commaList(at, list, node.rows, node.rowCommas); at.until(list, node.duplicate, undefined, '('); if (at.sign('(') && !at.has(node.duplicate?.start)) at.take(list, { gap: GAPS.NONE }); at.until(list, node.duplicate); } else if (node.values) { const values = clause(at, box); at.take(values); rows(at, elements(at, values, head ? { column: columns.opening, from: values } : undefined, 'INSERT_VALUES_EL_LINE'), node.rows, node.rowCommas, columns); }
    } else if (node.sets?.length) { while (!at.isOver && !at.is('SET')) at.take(last); sets(at, box, node.sets); }
    else if (node.source) { at.until(last, node.source); const { kind } = node.source.body ?? {}; if (kind === 'table-query') nested(at, last, node.source.end); else if (kind === 'group') inMode(at, at.mode, undefined, () => at.node(node.source, last, { indent: at.step })); else {
      // Of a UNION the first query in parentheses stays beside the table, and the others have their lines.
      let first = node.source.body; while (first?.kind === 'union') first = first.left; if (first?.kind === 'group' && !node.source.with) inMode(at, at.mode, newClauses(at), () => at.node(first, last, { indent: at.step })); at.node(node.source, box);
    } }
    for (const [index, part] of [...node.conflict ?? [], node.duplicate, node.returning?.isOutput ? undefined : node.returning].filter(Boolean).entries()) {
      // The original knows one ON CONFLICT alone.
      const before = box.kids.at(-1); at.until(before, part); if (part.kind === 'conflict' && index && part.where) { while (at.leaf && !(at.is('WHERE') && at.after()?.start >= part.where.start)) at.take(before); condition(at, box, part.where); } else if (part.kind === 'conflict' && index || part.kind === 'returning' && node.conflict?.length > 1) at.until(before, part.end); else at.node(part, box);
    }
    foreign(at, box);
  }),
  duplicate(node, box, at) { const own = plain(at, box); at.take(own); while (at.leaf && !at.is('UPDATE')) at.take(own, { gap: GAPS.ONE }); assigned(at, at.leaves[at.at + 1]?.isComment && node.sets.length === 1 ? own : at.open(own, { indent: at.step }), node.sets); },
  // ON CONFLICT and DO UPDATE stay together.
  conflict(node, box, at) {
    let own = plain(at, box); at.take(own); at.take(own, { gap: GAPS.ONE }); if (at.is('ON')) { at.take(own); at.take(own, { gap: GAPS.ONE }); } for (const item of node.target ?? []) { at.until(own, item); at.node(item, own, undefined, sortOf); }
    if (node.targetWhere) { while (!at.isOver && !(at.is('WHERE') && at.leaf.start < node.targetWhere.start)) at.take(own); condition(at, box, node.targetWhere); at.word(box.kids.at(-1), 'DO', { indent: at.step }); own = plain(at, box); at.word(own, 'UPDATE'); own = plain(at, box); } else { while (!at.isOver && !at.is('DO')) at.take(own); at.word(own, 'DO'); at.word(own, 'UPDATE', { gap: GAPS.ONE }); }
    if (node.sets?.length) { while (at.leaf && !at.is('SET') && !at.has(node.sets[0].start)) at.take(own); assigned(at, at.leaves[at.at + 1]?.isComment && node.sets.length > 1 ? at.open(own, { indent: at.step }) : own, node.sets); } if (node.where) { while (!at.isOver && !at.is('WHERE')) at.take(own); condition(at, box, node.where); } else at.rest(own);
  },
  update: withClauses((node, box, at) => {
    const own = plain(at, box); at.take(own); top(at, own, node); at.until(own, node.target); if (hasJoin(node.target) && !JOINS.has(at.dialect)) { foreign(at, box, own, node.whereToken?.start); tail(node, box, at); return; }
    target(at, node.target, own, { indent: at.step, isCounted: node.target.items?.length > 1 }, 0, true); while (!at.isOver && !at.is('SET')) at.take(own); sets(at, box, node.sets ?? [], node.sets?.[0] ?? node.setToken?.end); tail(node, box, at);
  }),
  delete: withClauses((node, box, at) => {
    const isLines = at.dialect === 'mysql' || at.dialect === 'mariadb', { targets, returning, target: table } = node, { isInline } = at; let own = plain(at, box); at.take(own); top(at, own, node); let list; const isKnown = DELETES_FROM.has(at.dialect) || at.dialect === 'postgresql' && !table?.token;
    if (at.dialect === 'sqlite' && !at.is('FROM')) { at.rest(at.open(box, { gap: GAPS.LINE, goesOn: true })); return; }
    if (targets && !isKnown) { if (at.dialect === 'oracle') { at.until(own, table); at.take(own); } foreign(at, box, own, behindTables(at, node)); tail(node, box, at); return; }
    if (!targets && hasJoin(table)) { foreign(at, box, own, behindTables(at, node)); tail(node, box, at); return; }
    // The words before the tables, and FROM with a line of its own.
    const from = part => { while (at.leaf && !at.has(part.start) && !at.is('FROM')) at.take(own); if (!at.is('FROM')) return elements(at, own, { gap: GAPS.SPACE }); own = plain(at, box); at.take(own); return elements(at, own, at.is('ONLY') ? { gap: GAPS.SPACE } : undefined, 'FROM_EL_LINE'); };
    if (targets) { const align = new Align(); list = from(targets); const isBare = at.leaves[at.at - 1]?.token?.upper !== 'FROM'; list.isCounted = isBare; const { commas, items } = targets, isBelow = isLines && at.leaves[at.indexOf(targets.start) - 1]?.token?.upper === 'FROM' && table?.token?.upper === 'USING'; at.node(targets, list, undefined, (item, into) => commaList(at, into, items, commas, { ...(isBare ? { ...LOOSE, align: null } : { align }), wrap: isBelow ? wrapOf(at, 'always') : undefined, each: (part, element) => { element.goesOn = true; at.until(element, part.end); } })); list.names = align; }
    if (returning?.isOutput && returning.start < table?.start) { at.until(own, returning); at.node(returning, box); own = box.kids.at(-1); }
    if (table) {
      at.isInline = !targets || table.token?.upper === 'USING' && !isLines;
      if (table.token?.upper === 'USING') { list.goesOn = true; at.take(list, { indent: at.step }); if (isLines && (table.commas?.length || targets.commas?.length)) commaList(at, list, table.items, table.commas, { align: list.names, wrap: wrapOf(at, 'always'), first: GAPS.LINE, props: { isAnchor: true } }); else at.node(table, list, isLines ? { gap: GAPS.ONE, indent: at.step } : { indent: at.step }, relations); } else if (table.token) { at.until(own, table); at.node(table, box); } else { const list = from(table), isBehind = at.leaves[at.indexOf(table.start) - 1]?.token?.upper !== 'FROM'; if (isBehind) target(at, table, list); else at.node(table, list, undefined, (from, into) => commaList(at, into, from.items, from.commas, { align: null, props: { isAnchor: true }, each: (item, own) => at.node(item, own, undefined, OWN[item.kind]) })); }
      at.isInline = isInline;
    }
    if (returning?.isOutput && at.leaf?.start <= returning.start) { at.until(box.kids.at(-1), returning); at.node(returning, box); }
    tail(node, box, at);
  }),
  // Its clauses stand where its line begins, not under the word MERGE.
  merge: withClauses((node, box, at) => {
    at.clauses.align = undefined; let own = plain(at, box); at.take(own); top(at, own, node); while (at.leaf && !at.is('INTO') && !at.has(node.target.start)) at.take(own); if (at.is('INTO') && (at.leaf.lines || at.style.INSERT_INTO_NL === 1)) { own = plain(at, box); at.take(own, at.style.INSERT_INTO_NL === 1 ? { gap: GAPS.LINE } : undefined); } at.until(own, node.target); target(at, node.target, own, { indent: at.step }); if (at.dialect === 'h2' && !node.on) { own.goesOn = true; mergeKey(at, own, node); at.rest(own); return; } if (!node.source) { at.rest(box); return; }
    while (!at.isOver && !at.is('USING')) at.take(own); const using = at.dialect === 'h2' ? at.open(own, { indent: at.step }) : plain(at, box); using.goesOn = true; at.until(using, node.source);
    // At the top its source has a line for every clause.
    const indent = isOneLine(at, node.source) ? at.step * 2 : at.step; if (!at.isInBlock && !mayShare(at)) at.spread = node.source.query; target(at, node.source, using, { indent }); at.spread = undefined;
    if (node.on) { while (!at.isOver && !at.is('ON')) at.take(using); const on = plain(at, box, node.on); merging(at, node.on, on); while (!at.isOver && !at.is('WHEN')) at.take(on); }
    for (const branch of node.branches ?? []) at.node(branch, box, { wrap: at.clauses.wrap, align: at.clauses.align }); if (at.leaf && !at.sign(';')) { const end = at.open(box, { indent: at.step }); end.goesOn = true; if (node.returning?.table) { const into = at.indexOf(node.returning.table.start); intoNames(at, end, node.returning, at.leaves.slice(into - 1, into + 1).some(({ lines }) => lines)); } while (at.leaf && !(at.sign(';') && at.after() === undefined)) at.take(end); } at.rest(box);
  }),
  'merge-branch'(node, box, at) {
    box.goesOn = true; if (node.condition) { while (at.leaf && !at.is('AND') && !at.has(node.condition.start)) at.take(box); const own = at.dialect === 'h2' || at.dialect === 'sqlserver' ? at.open(box, { indent: at.step }) : box; at.until(own, node.condition); if (at.dialect === 'oracle') at.node(node.condition, own, { indent: at.step }); else merging(at, node.condition, own); } while (!at.isOver && !at.is('THEN')) at.take(box); at.take(box); if (node.isDelete && !node.sets || at.is('DO')) { at.rest(box); return; }
    // In a routine its change may stay on one line, elsewhere only where a setting asks for that.
    const inner = at.open(box, { gap: GAPS.LINE, indent: at.step }), change = { ...node, start: at.leaf?.start ?? node.start }, isSplit = node.rows?.length > 0 && (at.style.INSERT_OPENING > 2 || at.style.INSERT_CLOSING > 2), mode = at.isInBlock === undefined ? outerMode(at, change) : isSplit ? 'lines' : modeOf(at, change); inMode(at, mode, undefined, () => {
      at.clauses = newClauses(at); const own = plain(at, inner); at.take(own);
      if (node.sets?.length) sets(at, inner, node.sets); else { if (node.columns?.length && at.sign('(')) columnNames(at, own, node.columns, true); if (node.rows?.length) { const values = plain(at, inner, node.rows[0]); rows(at, elements(at, values, undefined, 'INSERT_VALUES_EL_LINE'), node.rows); } }
      if (node.where && at.leaf?.start < node.where.start) condition(at, inner, node.where); if (at.leaf) { at.take(inner); if (at.leaf) { const own = at.open(inner, { indent: at.step }); own.goesOn = true; if (node.deleteWhere) { at.until(own, node.deleteWhere); at.node(node.deleteWhere, own, { indent: at.step }); } at.rest(own); } }
    });
  },
  returning,
  // INTO t (a) and VALUES (1) each begin a line. What stands before an INTO, WHEN … THEN and ELSE, stays where it is written.
  'insert-all': withClauses((node, box, at) => {
    let own = clause(at, box), isBehind = false; at.take(own); const props = { indent: at.step }; for (const { condition, target, columns, rows: given } of node.branches) {
      while (at.leaf && at.leaf.start < (condition ?? target).start && !at.is('INTO')) at.take(own, props); if (condition) at.node(condition, own, { indent: at.step * 2 }); while (at.leaf && !at.is('INTO')) at.take(own, props);
      if (isBehind) own = clause(at, box); at.take(own, isBehind ? undefined : props); at.until(own, target); at.node(target, own, isBelow(at, 'INSERT_TABLE_EL_LINE') ? { gap: GAPS.LINE, ...props } : { gap: GAPS.ONE }); if (columns && at.sign('(')) columnNames(at, own, columns); isBehind = Boolean(given);
      if (given) { own = clause(at, box); at.take(own); rows(at, elements(at, own, undefined, 'INSERT_VALUES_EL_LINE'), given); }
    }
    if (node.source) at.node(node.source, box);
  })
};

/** TOP (5) PERCENT. */
function top(at, box, { top: node }) { if (!node) return; const own = at.open(box, { indent: at.step }); own.goesOn = true; at.until(own, node.end); if (at.is('PERCENT')) at.take(own); }

/** What an UPDATE and a DELETE have behind their first clauses, in the order of the text. */
function tail(node, box, at) {
  const parts = [node.from, node.using, node.where, node.order, ...node.limits ?? [], node.returning].filter(part => part && at.leaf && part.start >= at.leaf.start).sort((a, b) => a.start - b.start), hasOrder = SORTED.has(at.dialect) && !node.targets || at.dialect === 'sqlite' && node.kind === 'delete'; let isLimited = false;
  if (node.current) { while (!at.isOver && !at.is('WHERE')) at.take(box.kids.at(-1)); const own = plain(at, box); while (at.leaf && !at.is('OF')) at.take(own); at.take(own); at.take(own, { gap: GAPS.ONE }); }
  for (const part of parts) {
    const last = box.kids.at(-1); if (part === node.where) { while (!at.isOver && !at.is('WHERE')) at.take(last); condition(at, box, part); continue; }
    if (part === node.using) { const list = last.kids.findLast(kid => !kid.isLeaf) ?? last; at.until(list, part, { indent: at.step }); const [first] = part.items ?? [], isBelow = at.leaf?.lines > 0 || first?.kind === 'derived'; if (at.is('USING')) at.take(list, { indent: at.step }); const own = at.open(list, { indent: isBelow ? at.step : 0 }); own.goesOn = true; target(at, part, own, { indent: at.step }, at.step); continue; }
    if (part.kind === 'from' && !part.token) { at.until(last, part); target(at, part, last); } else if (part === node.from && !UPDATES_FROM.has(at.dialect)) at.until(last, part.end); else if (part.kind === 'returning' && node.kind === 'delete' && !node.fromToken && at.dialect !== 'oracle') at.until(last, part.end); else if (part.kind === 'from' || part.kind === 'returning') { at.until(last, part); at.node(part, box); } else if (part.kind === 'order-by') { at.until(last, part); if (hasOrder) at.node(part, box, undefined, sorts); else at.until(at.dialect === 'h2' && node.kind === 'update' ? plain(at, box) : last, part.end); }
    // A limit alone stays on the line before it where the dialect has none, like FETCH FIRST in H2.
    else if (at.dialect === 'sqlserver' || at.dialect === 'h2' && at.is('FETCH') || isLimited || at.dialect !== 'h2' && !hasOrder && !node.order || at.dialect === 'sqlite' && !node.order) at.until(last, part.end, isLimited || at.dialect === 'h2' ? { gap: GAPS.ONE } : undefined); else { const own = plain(at, box); at.take(own); at.until(own, part.end, { gap: GAPS.ONE }); isLimited = at.dialect === 'sqlite'; }
  }
  foreign(at, box);
}


for (const kind of ['insert', 'update', 'delete', 'merge']) { const rule = rules[kind]; rules[kind] = (node, box, at) => { rule(node, box, at); hints(at, box); }; }

module.exports = { rules, withClauses };
