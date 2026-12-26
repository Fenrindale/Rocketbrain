'use strict';

const { plainly } = require('./builder');
const { Align, Column, GAPS, Wrap } = require('./engine');
const { commaList, inMode, wrapBy } = require('./lists');
const { isTail, loosely } = require('./routines-comments');
const { AS_WRITTEN } = require('./subqueries');
const { CHANGES, KEPT, closing, ending, insetOfValue, isLong, isOneWord, isOver, level, outermost, part, queryIn, spans, statements, valueOf } = require('./routines-parts');
const { altered, head, isAltered } = require('./routines-server-heads');

// The routines and batches of SQL Server: procedures, functions, triggers and the statements that stand in them or alone in a script.

/** The statements that begin a line in a routine without BEGIN, to the right of its name. Queries, declarations and blocks begin one below it, and the others stay where they are. */
const INSET = new Set(['set', 'set-option', 'open', 'fetch', 'close', 'use', 'grant', 'create-index', 'goto']);
const isInset = (node, at) => INSET.has(node.kind) || node.kind === 'return' && Boolean(node.value ?? node.query) || node.kind === 'transaction' && at.after(1)?.start < node.end || node.kind === 'raise' && node.items?.length > 0 || node.word === 'KILL' || node.word === 'GRANT';
/** The columns of the types and of the = of variables that stand below DECLARE. */
const columnsIn = ({ style }) => ({ type: style.IMP_DECLARE_ALIGN_TYPE ? new Column() : undefined, equals: style.IMP_DECLARE_ALIGN_EQ ? new Column() : undefined, line: undefined });
/** Behind a condition the first statement begins a line, and blank lines stay only behind a comment. */
const nextIn = at => at.leaves[at.at]?.isComment ? GAPS.LINE : GAPS.NEXT;
/** A condition or a value of SET. A variable of the server at its beginning, such as @@ROWCOUNT, stands far to the right where it has a line of its own, and the signs behind it do not. */
function conditionOf(at, box, node, props) {
  const far = at.step * 2, isGlobal = at.leaves[at.indexOf(node.start)]?.text.startsWith('@@'); at.global = isGlobal ? node.start : undefined; valueOf(at, box, node, { gap: GAPS.CLOSE, ...props }); if (!isGlobal) return;
  for (let block = box.kids.at(-1); block?.kids.length; [block] = block.kids) for (const kid of block.kids.slice(1)) if (kid.indent > 0) kid.indent -= far;
}

const rules = {
  'create-routine'(node, box, at) {
    const outer = [at.isInBlock, at.isApart, at.column]; at.isInBlock = undefined; at.isApart = true; box.goesOn = true; if (isAltered(node, at)) altered(node, box, at); else if (head(node, box, at)) bare(node.body, box, at); [at.isInBlock, at.isApart, at.column] = outer;
  },
  'create-trigger'(node, box, at) {
    const { body, table } = node, last = body?.start ?? node.end, outer = [at.isInBlock, at.isApart, at.column]; at.isInBlock = undefined; at.isApart = true; box.goesOn = true; if (isAltered(node, at)) { altered(node, box, at); [at.isInBlock, at.isApart, at.column] = outer; return; } at.until(box, node.target); at.node(node.target, box, { indent: at.step });
    // A trigger of a database or a server has no line of its own for its parts.
    let own = box; while (at.leaf && !at.has(last)) { if (at.is('AS')) own = part(at, box); else if (table && (at.is('ON', 'AFTER', 'INSTEAD', 'NOT', 'WITH') || at.is('FOR') && at.leaves[at.at - 1].token?.upper !== 'NOT')) own = part(at, box, { gap: at.is('NOT', 'WITH') ? GAPS.SPACE : GAPS.LINE }); if (at.is('EXECUTE')) { own = part(at, own); at.take(own); at.take(own); } at.take(own); if (at.sign(',')) { at.take(own); own = part(at, box); } }
    if (body) bare(body, box, at, true, table !== undefined); [at.isInBlock, at.isApart, at.column] = outer;
  },
  'parameter-definition'(node, box, at) {
    box.goesOn = true; const { type, value } = node; if (type?.kind) { at.until(box, type); at.node(type, box, { indent: at.step, ...(at.typesOf ? { column: at.typesOf, from: box } : undefined) }); } if (!value) { plainly(node, box, at); return; }
    // @a int=1 stays as it is written.
    while (at.leaf && !at.sign('=') && !at.has(value.start)) at.take(box); if (at.sign('=')) at.take(box, { gap: AS_WRITTEN }); at.node(value, box, { gap: AS_WRITTEN, indent: at.step });
  },

  block(node, box, at) {
    const outer = [at.isInBlock, at.isApart, at.column]; inMode(at, 'lines', undefined, () => {
      if (node.isBare) { statements(at, box, node.body, { indent: 0 }); return; } if (outer[0] === undefined) at.column = 0; at.isInBlock = true; at.isApart = false; at.take(box); statements(at, box, node.body); if (at.leaf) { const last = closing(at, box); last.goesOn = true; at.rest(last); }
    }); [at.isInBlock, at.isApart, at.column] = outer;
  },
  // On one line as long as it fits, else a line for each branch and each statement.
  if(node, box, at) {
    outermost(at); const long = at.mode !== 'glued' && isLong(at, node); inMode(at, long ? 'lines' : 'glued', undefined, () => {
      const { style, step } = at, [branch] = node.branches, inset = long && style.IMP_IF_THEN_INDENT_THEN_ELSE ? step : 0, inside = (into, nodes, more = 0, isLevel = false) => statements(at, into, nodes, { isLevel, first: long && style.IMP_IF_THEN_WRAP_INNER ? isLevel ? nextIn(at) : GAPS.LINE : isLevel ? GAPS.CLOSE : GAPS.SPACE, indent: step + more, isBranch: true }); box.goesOn = true; at.take(box); if (branch.condition) conditionOf(at, box, branch.condition); const { isInBlock } = at; at.isInBlock ??= false; inside(box, branch.body, inset, true);
      if (node.elseToken) { const before = at.indexOf(node.elseToken.start) - 1; if (at.leaves[before].isComment) at.leaves[before + 1].isLevel = true; const own = at.open(box, { gap: long && style.IMP_IF_THEN_WRAP_ELSE ? GAPS.LINE : GAPS.SPACE, indent: inset }); at.take(own); inside(own, node.otherwise ?? []); } at.isInBlock = isInBlock;
    });
  },
  // WHILE: BEGIN stays behind the condition if it stands there.
  loop(node, box, at) {
    outermost(at); const [first] = node.body, isBeside = !first || !at.breaksIn(node.condition?.end ?? node.start, first.start); box.goesOn = true; at.take(box); if (node.condition) conditionOf(at, box, node.condition, { gap: at.sign('(') ? GAPS.ONE : GAPS.SPACE }); if (!first) return; const { isInBlock } = at, isOuter = at.isApart; at.isInBlock ??= false;
    inMode(at, isBeside && !isOuter && !spans(at, first) ? 'glued' : 'lines', undefined, () => { if (isBeside) { if (CHANGES.has(first.kind)) queryIn(at, first, box, isOuter); else at.node(first, box); } else statements(at, box, node.body, { first: nextIn(at), isBranch: true }); }); at.isInBlock = isInBlock;
  },
  try(node, box, at) {
    const { handler } = node, outer = [at.isInBlock, at.isApart, at.column]; at.isInBlock = true; at.isApart = false; inMode(at, 'lines', undefined, () => {
      const two = into => { at.take(into); at.take(into, { gap: GAPS.ONE }); }; two(box); statements(at, box, node.body); two(closing(at, box)); at.until(box, handler.start); level(at); const own = at.open(box, { gap: GAPS.CLOSE }); two(own); statements(at, own, handler.body); if (at.leaf) two(closing(at, own));
    }); [at.isInBlock, at.isApart, at.column] = outer;
  },

  declare(node, box, at) {
    const { variables } = node; if (!variables?.length) { plainly(node, box, at); return; } outermost(at); const { declared, isFlat } = at; const isFree = at.isInBlock === undefined && (at.isOnly || at.isBare); at.isFlat = !isFree && at.isInBlock === undefined; const { table } = variables[0]; at.table = table?.kind ? variables[0] : undefined;
    // Alone in a script the variables stand below DECLARE as soon as one of them is on a new line, and their types in a column.
    at.take(box); const isAlone = isFree && (isLong(at, node) || variables.slice(1).some((item, index) => at.isBare ? at.text.slice(variables[index].end, item.start).includes('\n') : at.breaksIn(variables[index].end, item.start))); if (isAlone) at.declared = columnsIn(at); const { style } = at, isBeside = isAlone && !style.IMP_DECLARE_CONTENT_WRAP, wrap = isAlone ? wrapBy(at, 'IMP_DECLARE_EL_WRAP') : undefined, isJoined = isAlone && style.IMP_DECLARE_EL_WRAP === 2;
    commaList(at, box, variables, undefined, { ...loosely(at, isAlone && !isBeside), each: isAlone ? (item, own, index) => { const sign = index ? box.kids.at(-2) : undefined; at.declared.line = sign?.text === ',' && sign.lines ? sign : own; at.node(item, own); } : undefined, first: isAlone && !isBeside ? GAPS.LINE : isFree ? KEPT : GAPS.CLOSE, align: isBeside ? undefined : null, wrap, hanging: at.step, ...(isJoined ? { commaGap: GAPS.NONE, after: GAPS.ONE } : at.isOnly && !at.isInBlock ? { after: { ...GAPS.CLOSE, isKept: true } } : { commaGap: AS_WRITTEN, after: AS_WRITTEN }), props: { indent: at.step } }); at.declared = declared; at.isFlat = isFlat;
  },
  'variable-definition'(node, box, at) {
    const { declared, isFlat } = at, { type, value } = node; box.goesOn = !isFlat; if (at.table && node !== at.table) { while (at.leaf) at.take(box, at.isInBlock && at.leaves[at.at - 1].text !== '=' ? { gap: at.sign('(') || at.leaves[at.at - 1].text === ',' ? AS_WRITTEN : undefined } : undefined); return; } if (node.table?.kind) { while (at.leaf && !at.is('TABLE')) at.take(box); const table = at.open(box, { isAnchor: true, indent: isFlat ? 0 : at.step }); at.take(table); at.node(node.table, table); return; }
    if (declared?.line && type && !declared.line.kids.length) {
      const props = column => column ? { column, from: declared.line, indent: at.step } : { indent: at.step }; at.until(box, type); at.node(type, box, props(declared.type)); if (value) { while (at.leaf && !at.has(value.start) && !at.sign('=')) at.take(box); if (at.sign('=')) at.take(box, props(declared.equals)); valueOf(at, box, value, { gap: GAPS.ONE }); return; }
    } if (!isFlat) { if (!value) { plainly(node, box, at); return; } if (type?.kind) { at.until(box, type); at.node(type, box, { indent: at.step }); } at.until(box, value.start); valueOf(at, box, value); return; } const indent = at.leaves[at.at].lines ? 0 : at.step; for (const item of [type, value]) if (item?.kind) { at.until(box, item, { indent }); valueOf(at, box, item, { indent }); }
  },
  // DECLARE c CURSOR FOR …: what follows the name goes one step further.
  'cursor-definition'(node, box, at) {
    outermost(at); box.goesOn = true; const { query } = node; if (!at.is('DECLARE')) { at.until(box, query); if (query?.kind === 'query') queryIn(at, query, at.open(box, { indent: at.step })); return; } at.take(box); const own = part(at, box, (at.isOnly || at.isBare) && at.isInBlock === undefined && query?.kind === 'query' && spans(at, query) ? { gap: GAPS.LINE } : undefined); at.take(own); const isFlat = !at.isOnly && !at.isBare && at.isInBlock === undefined, isBelow = at.leaves[at.at - 1].lines > 0; if (isFlat && isBelow) own.goesOn = false; at.until(own, query); if (query?.kind === 'query') queryIn(at, query, at.open(own, { gap: isFlat ? KEPT : undefined, indent: isFlat && isBelow ? 0 : at.step })); at.rest(own);
  },
  set(node, box, at) {
    outermost(at); box.goesOn = true; at.take(box); const wrap = new Wrap(at.mode === 'glued' ? 'none' : 'needed', { first: true });
    commaList(at, box, node.items, undefined, { ...loosely(at), align: null, props: { indent: at.step }, each: (item, own) => {
      const { target, value, operator } = item; own.goesOn = true; if (value?.kind === 'cursor-definition') { at.until(own, value.start); at.node(value, own, { indent: at.step * 2 }); return; } if (!value?.kind) { while (at.leaf) at.take(own, at.sign('(') ? { gap: GAPS.TIGHT } : undefined); return; } at.until(own, target?.kind ? target.end : value.start);
      // The signs of @a+=1 keep the blanks that they have.
      const isPlain = operator === '='; at.until(own, value.start, isPlain ? undefined : { gap: AS_WRITTEN }); conditionOf(at, own, value, isPlain ? { indent: insetOfValue(at), isCounted: at.leaves[at.at - 1].lines > 0, wrap: isOver(at, item.start, item.end, 72) ? wrap : undefined } : { gap: AS_WRITTEN, indent: at.step });
    } });
  },
  // The name and the arguments stand in one column.
  execute(node, box, at) {
    const { arguments: nodes = [], target, value } = node; box.goesOn = true; at.take(box);
    if (value || !target) { while (at.leaf) at.take(box, at.leaves[at.at - 1].text === '(' ? { gap: GAPS.TIGHT, indent: at.step } : undefined); return; } if (node.result) { at.until(box, node.result.end ?? target); if (at.sign('=')) at.take(box, { gap: AS_WRITTEN }); }
    const align = new Align(), isBelow = at.leaf?.lines > 0, isFar = nodes.some(item => at.leaves[at.indexOf(item.start)]?.lines); at.node(target, box, { gap: node.result ? AS_WRITTEN : undefined, align, indent: at.step * (isFar ? 3 : 1) }); if (at.sign(';')) { const sign = at.leaves[at.at++]; box.add(sign, { gap: AS_WRITTEN }); at.take(box, { gap: GAPS.TIGHT }); } if (nodes.length) { const wrap = new Wrap(at.mode === 'glued' ? 'none' : 'needed', { first: true }), hasLeading = nodes.some((item, index) => index && at.leaves[at.indexOf(item.start) - 1].lines), isBroken = at.leaf.lines > 0, list = hasLeading ? box : at.open(box, { gap: GAPS.CLOSE, align, wrap }); commaList(at, list, nodes, undefined, { ...loosely(at, isBroken, true), align, first: hasLeading ? GAPS.CLOSE : undefined, commaGap: at.style.EXPR_CALL_SPACE_BEFORE_COMMA ? GAPS.CLOSE : GAPS.SHUT, after: at.style.EXPR_CALL_SPACE_AFTER_COMMA ? GAPS.CLOSE : GAPS.SHUT, hanging: at.step * (isBelow ? 2 : 1), wrap }); } at.rest(at.open(box, { align, indent: at.step }));
  },
  argument(node, box, at) { box.goesOn = true; const isNamed = Boolean(node.name); if (isNamed) { at.take(box); at.take(box, { gap: AS_WRITTEN }); } if (node.value) at.node(node.value, box, isNamed ? { gap: AS_WRITTEN, indent: at.step } : undefined); },
  variable(node, box, at) { if (node.start === at.global) box.indent += at.step * 2; at.rest(box); },
  // IF UPDATE(a)
  call(node, box, at) { if (!at.is('UPDATE')) { at.common.call(node, box, at); return; } at.take(box); at.take(box, { gap: GAPS.NONE }); at.rest(box); },
  print(node, box, at) { outermost(at); box.goesOn = true; at.take(box); if (node.value) valueOf(at, box, node.value); },
  // RAISERROR ('x',16,1), THROW 50000,'x',1: the blanks around the commas stay as they are written.
  raise(node, box, at) {
    box.goesOn = true; at.take(box); const takes = () => { const isSign = at.sign(','), before = at.leaves[at.at - 1].text; at.take(box, isSign || before === ',' ? { gap: AS_WRITTEN } : box.kids.length === 1 && at.sign('(') ? { gap: GAPS.CLOSE } : undefined); };
    for (const item of node.items ?? []) if (item.kind) { while (at.leaf && !at.has(item.start)) takes(); at.node(item, box, { indent: at.step, gap: at.leaves[at.at - 1].text === ',' ? AS_WRITTEN : undefined }); } while (at.leaf) takes();
  },
  fetch(node, box, at) { box.goesOn = true; const { into = [] } = node; while (at.leaf && !at.is('INTO')) at.take(box, at.leaves[at.at - 1]?.text === '-' ? { gap: GAPS.NONE } : undefined); if (!at.leaf) return; const own = part(at, box); at.take(own); if (into.length) commaList(at, own, into, undefined, { ...loosely(at, !at.leaves[at.at - 1].lines), align: null, props: { indent: at.step } }); },
  return(node, box, at) { rules.print(node, box, at); },
  label(node, box, at) { at.take(box); at.rest(box, { gap: GAPS.TIGHT }); }
};

/** The statements of a routine without BEGIN. isBeside: of a trigger, whose statements stand behind its head; to a trigger of a database only the first one belongs. */
function bare(node, box, at, isBeside = false, isShared = true) {
  const { isBare } = at, signs = () => { let isSigned = false; for (; at.sign(';'); isSigned = true) at.take(box, !isSigned || at.leaf.lines ? { gap: at.style.keepsBreaks ? GAPS.LINE : GAPS.SPACE, indent: isShared ? at.step : 0 } : undefined); return isSigned; }; at.isBare = true; inMode(at, 'lines', undefined, () => {
    for (const [index, item] of node.body.entries()) {
      const isChange = CHANGES.has(item.kind) && item.kind !== 'merge', isBelow = item.kind === 'block' || item.kind === 'try' || !isBeside && item.kind === 'cursor-definition' || isBeside && index > 0 && !isShared || !isBeside && (isChange || item.kind === 'declare'), isLine = isBelow || !isBeside && isInset(item, at);
      const isSigned = signs(); const first = at.leaves[at.at]; if (first?.lines && first.isComment && at.leaves[at.at + 1]?.isComment) first.isFirst = false; at.comments(box, { indent: at.step }, isTail(at) ? {} : undefined); at.until(box, item.start, { indent: at.step }); const own = at.open(box, { gap: isLine ? GAPS.LINE : isSigned && !at.leaves[at.at].lines ? isOneWord(at, item) ? GAPS.ONE : AS_WRITTEN : at.leaves[at.at - 1].text === ';' ? GAPS.SPACE : GAPS.CLOSE, indent: isBelow ? 0 : at.step }); at.column = own.indent; if (CHANGES.has(item.kind)) queryIn(at, item, own, true); else at.node(item, own); if (!at.sign(';') || !at.leaf.lines) ending(at, own, node.body.length < 2 || !at.breaksIn(node.start, node.end));
    } signs();
  }); at.isBare = isBare;
}

module.exports = { rules };
