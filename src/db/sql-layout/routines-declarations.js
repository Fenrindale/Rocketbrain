'use strict';

const { plainly } = require('./builder');
const { Align, Block, Column, GAPS, Wrap, gap } = require('./engine');
const { queryIn, semicolon } = require('./routines-lines');

// What a block declares: variables, cursors, types.

/** The kinds of declarations that a DECLARE has below it. All the others stay behind the words before them if they stand there. */
const VARIABLES = new Set(['variable-definition', 'cursor-definition', 'alias-definition']);
/** An exception, a pragma or a routine stays directly behind the semicolon if it stands there. */
const UNSPACED = new Set(['exception-definition', 'other', 'create-routine']), FREE = { ...GAPS.SPACE, min: 0 };
/**
 * The declarations of a block: the types of the variables stand in one column, and so do their := signs. Neighbours that belong together are a section, which begins a line; those that share a line of the
 * text do not leave it, however long it is, unless the setting asks for it. isRoutine: behind the IS of a routine of Oracle, where types and pragmas belong to a section, too, and each exception stands alone.
 */
function declarations(at, box, nodes, { isRoutine = false } = {}) {
  const { declared, style } = at, type = ['none', 'always', 'chop', 'needed'][style.IMP_DECLARE_EL_WRAP], indent = at.step, align = style.IMP_DECLARE_CONTENT_WRAP ? undefined : new Align(); let kind, wrap, hasSection = false; const isPlain = type === 'none' && isRagged(at, nodes, isRoutine), columns = () => isPlain ? { line: undefined } : columnsOf(at, isRoutine); at.declared = columns();
  for (const node of nodes) {
    if (at.leaf && at.leaf.start >= node.end) continue; const before = kind; kind = node.kind === 'create-routine' ? 'routine' : isRoutine && node.kind === 'exception-definition' ? 'alone' : isRoutine || VARIABLES.has(node.kind) ? 'section' : 'other';
    const isNext = kind === 'section' && (isRoutine ? before === 'section' : hasSection), isLine = !isNext && (isRoutine ? kind !== 'routine' : kind === 'section' && style.IMP_DECLARE_CONTENT_WRAP) || !style.keepsBreaks && before && at.leaf?.lines > 0;
    let gap = isLine ? isNext ? GAPS.NEXT : GAPS.LINE : isNext && type === 'chop' ? GAPS.ONE : isNext && type === 'always' ? GAPS.LINE : !isNext && !isRoutine && kind === 'section' && type !== 'none' && !(before && type === 'needed') ? GAPS.ONE : isNext || !before ? GAPS.CLOSE : UNSPACED.has(node.kind) ? FREE : GAPS.SPACE; if (!isNext) { if (kind === 'section') wrap = type === 'none' ? undefined : new Wrap(type, { first: true, isLoose: type === 'chop' }); if (isRoutine) at.declared = columns(); }
    // Behind a comment beside the declaration before it the others stand at the left edge, unless both belong to one section.
    if (at.leaves[at.at]?.isComment) { at.comments(box, { indent: isRoutine && before && !isNext && !at.leaves[at.at].lines ? 0 : indent }, isRoutine && !before ? { gap: GAPS.CLOSE } : undefined); if (!gap.lines) gap = GAPS.SPACE; } const own = box.add(new Block({ gap, indent, isCounted: isRoutine && kind === 'section', wrap: isNext ? wrap : undefined, align: kind === 'section' && !isRoutine ? align : undefined })); at.until(own, node.start); at.declared.isFirst = type !== 'none' || !before || gap.lines > 0 || at.leaf?.lines > 0; if (at.declared.isFirst) { at.declared.head = own; at.declared.typedAt = at.declared.equalsAt = at.declared.valuedAt = undefined; } at.declared.line = own; at.node(node, own); semicolon(at, box, { isFree: true, indent }); hasSection ||= kind === 'section';
  }
  if (!isRoutine) at.comments(box, { indent }); at.declared = declared;
}
/** A type. In Oracle its character set stands behind it: VARCHAR2 CHARACTER SET a%CHARSET. */
function typed(at, box, node, props) {
  const own = at.node(node, box, props); if (at.dialect !== 'oracle' || !own || !at.is('CHARACTER')) return; own.goesOn = true; at.take(own); at.take(own); at.take(own); while (at.sign('%') || at.sign('.')) { at.take(own); at.take(own); }
}
/** Whether a declaration gets several lines by what stands in it: a value, the fields of a record, the query of a cursor. */
function hasLines(at, { fields, query, value }) {
  if (query?.body && !at.isNested && (query.body.kind !== 'select' || query.body.from)) return true; return [value, query, fields?.length && { start: fields[0].start, end: fields.at(-1).end }].some(part => part?.end && at.breaksIn(part.start, part.end));
}
/** Whether two variables that stand beside each other in the text have a declaration of several lines between them. A column would then begin behind the end of that, a hundred blanks away: such a section has none. */
function isRagged(at, nodes, isRoutine) {
  let hasType = false, isBroken = false; for (const [index, node] of nodes.entries()) {
    const before = nodes[index - 1]; if (!before || at.leaves[at.indexOf(node.start)].lines || isRoutine && node.kind === 'exception-definition') hasType = isBroken = false; else if (hasLines(at, before)) isBroken = true; else if (at.breaksIn(before.start, before.end)) hasType = isBroken = false;
    if (node.kind !== 'variable-definition' || !node.type) continue; if (hasType && isBroken) return true; hasType = true; isBroken = false;
  } return false;
}
const columnsOf = ({ style }, isRoutine) => ({ constant: !isRoutine && style.IMP_DECLARE_ALIGN_TYPE ? new Column() : undefined, type: style.IMP_DECLARE_ALIGN_TYPE ? new Column() : undefined, equals: style.IMP_DECLARE_ALIGN_EQ ? new Column() : undefined, value: style.IMP_DECLARE_ALIGN_DEFAULT ? new Column() : undefined, line: undefined });

const rules = {
  // The query of a cursor has a line for each of its clauses, but in a block in another one it is a part like others.
  'cursor-definition'(node, box, at) {
    box.goesOn = true; const { parameters = [], query, returns } = node, { declared } = at, inColumn = declared?.constant && declared.isFirst; if (parameters.length) { at.until(box, parameters[0], undefined, '('); const isWord = at.leaves[at.at - 1]?.token?.upper === 'CURSOR'; if (at.sign('(')) at.take(box, { gap: gap(0, 1), ...(isWord && inColumn ? { column: declared.constant, from: declared.head, lead: 'cursor '.length } : undefined) }); }
    // RETURN t%ROWTYPE of a DECLARE stands among the types of the variables.
    if (returns?.kind && inColumn) { at.along(box, node, returns); at.node(returns, box, { column: declared.type, from: declared.head, indent: at.step }); }
    if (query?.kind === 'query') { at.along(box, node, query); const own = at.open(box, { indent: at.step }); own.goesOn = true; queryIn(at, query, own, !at.isNested); } else plainly(node, box, at);
  },
  'type-definition'(node, box, at) { box.goesOn = true; if (node.what === 'VARRAY') { at.until(box, node.of, undefined, '('); if (at.sign('(')) at.take(box, { gap: GAPS.TIGHT }); } plainly(node, box, at); },
  'variable-definition'(node, box, at) {
    // A query in the first DECLARE of PostgreSQL has a line for each of its clauses.
    const { declared, isApart } = at, { type, value } = node; box.goesOn = true; if (value?.kind && at.dialect === 'postgresql' && !at.isNested) at.isApart = true;
    if (declared?.line && type && !declared.line.kids.length) {
      // Behind a break of the text a type stands in the column, too, and not only that of the first variable on a line; so does the := sign.
      const { isFirst = true, head = declared.line } = declared, props = column => column ? { column, from: head, indent: at.step } : undefined, isOwn = last => !(last >= 0) || at.breaksIn(last, at.leaf.start);
      if (isFirst) { while (at.leaf && at.leaf.start < type.start && !at.is('CONSTANT')) at.take(box); if (at.is('CONSTANT')) at.take(box, props(declared.constant)); } at.until(box, type); const isTyped = at.leaf && isOwn(declared.typedAt); if (isTyped) declared.typedAt = type.end; typed(at, box, type, isTyped && props(declared.type) || { indent: at.step });
      if (value) { while (at.leaf && !at.has(value.start) && !at.sign(':=') && !at.sign('=')) at.take(box); if (at.sign(':=') || at.sign('=')) { const { start } = at.leaf; at.take(box, isOwn(declared.equalsAt) ? props(declared.equals) : undefined); declared.equalsAt = start; } }
      if (value?.kind && declared.value && node.end - node.start < 100) { at.until(box, value); const isValued = at.leaf && isOwn(declared.valuedAt); if (isValued) { declared.valuedAt = at.leaf.start; at.node(value, box, { gap: GAPS.CLOSE, ...props(declared.value) }); } }
    }
    if (value?.kind && at.leaf && !at.has(value.end)) { at.until(box, value); at.node(value, box, { gap: GAPS.CLOSE, indent: at.step }); } at.isApart = isApart; plainly(node, box, at);
  }
};

module.exports = { declarations, rules, typed };
