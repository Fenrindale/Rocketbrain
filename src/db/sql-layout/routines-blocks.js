'use strict';

const { plainly } = require('./builder');
const { Align, Block, GAPS, Wrap } = require('./engine');
const { areShort, inMode, newClauses } = require('./lists');
const { declarations, rules: declared } = require('./routines-declarations');
const { CHANGES, PROCEDURAL, between, coded, last, leading, level, line, modeIn, onto, queryIn, semicolon } = require('./routines-lines');
const { AS_WRITTEN, hasClauses, isSpread } = require('./subqueries');

// The bodies of routines: blocks, declarations, IF, CASE, loops, and the statements in them.

/** The statements that stand in another one. */
const inner = node => [node.body, node.otherwise, ...node.branches?.map(branch => branch.body) ?? [], node.kind === 'perform' ? undefined : node.query].flat().filter(item => item?.kind);
/** Whether a branch has several statements where each of them has a line of its own. */
const hasSeveral = (at, node) => at.style.IMP_COMMON_WRAP_EVERY_STATEMENT && PROCEDURAL.has(at.dialect) && [...node.branches?.map(branch => branch.body) ?? [node.body], node.otherwise ?? []].some(body => body.length > 1);
/** The definitions that always have lines of their own in a block of PostgreSQL. */
const DEFINITIONS = new Set(['create-type', 'create-table', 'create-routine', 'create-trigger', 'create-view', 'alter-table']), isDefinition = (at, node) => at.dialect === 'postgresql' && DEFINITIONS.has(node?.kind) && node.what !== 'DOMAIN';
/** Whether a statement has more than one line. */
function isLong(at, node) {
  if (!node?.kind) return false; if (isDefinition(at, node)) return true; if (node.kind === 'block' || node.kind === 'loop' && node.type !== 'FORALL' && !(at.style.IMP_LOOP_COLLAPSE && PROCEDURAL.has(at.dialect))) return true; if (node.kind === 'create-routine') return node.body !== undefined;
  if ((node.kind === 'if' || node.kind === 'case-statement') && (!at.style[node.kind === 'if' || !PROCEDURAL.has(at.dialect) ? 'IMP_IF_THEN_COLLAPSE' : 'EXPR_CASE_COLLAPSE'] || at.breaksIn(node.start, node.end) || hasSeveral(at, node))) return true; if (node.kind === 'loop' && node.type !== 'FORALL' && (at.breaksIn(node.start, node.end) || hasSeveral(at, node))) return true;
  if (node.kind === 'cursor-definition' && node.query?.kind === 'query' ) return !at.declared;
  // SELECT 1 has no line break to get, whatever the settings say.
  if (node.kind === 'query' && !hasClauses(node) && at.style.QUERY_IN_ONE_STRING === 1 && !at.breaksIn(node.start, node.end)) return false;
  return CHANGES.has(node.kind) ? modeIn(at, node) === 'lines' : node.branches?.some(({ condition }) => condition?.kind && isSpread(at, condition)) || inner(node).some(item => isLong(at, item));
}
/** COMMIT, RAISE, RETURN and such: there is always a blank before them. */
const isOneWord = (at, node) => node.kind !== 'call-statement' && at.leaves[at.indexOf(node.start) + 1]?.start >= node.end;
/** The statements that begin a line because they have several of them. The others only end one. */
const BEGINS = new Set([...CHANGES, 'block', 'loop', 'if', 'case-statement']);

/**
 * Statements one after the other with their semicolons. Those that share a line in the text share it here, too, as long as they fit. first: the gap before the first of them; indent: of each; apart:
 * each has a line of its own; wrap: of the first one, and with isChopped of all; lead: how the comments before the first one stand (see leading); start: the first of these, where they have their place already; isTight: what stands directly behind a semicolon stays there, which is so in any list that is long or has a line break in it.
 */
function statements(at, box, nodes, { first = GAPS.LINE, indent = at.step, apart = false, wrap, isChopped = true, align, lead, isFar, start, isTight } = {}) {
  const isBranch = isTight; let beside = isTight ? AS_WRITTEN : GAPS.SPACE;
  const next = at.style.IMP_COMMON_WRAP_EVERY_STATEMENT && at.mode !== 'glued' ? new Wrap('always', { first: true }) : isChopped && wrap || new Wrap(at.mode === 'glued' ? 'none' : 'needed', { first: true }); let before, prior;
  const isBelow = node => node?.kind === 'block' && node.declareToken !== undefined && PROCEDURAL.has(at.dialect);
  for (const [index, node] of nodes.entries()) {
    if (at.leaf && at.leaf.start >= node.end || node.kind === 'label' && isBelow(nodes[index + 1])) continue; const named = namedBy(at, nodes, index), isBroken = !at.declared && at.opens(node.start, named.end) || at.breaksIn(node.start, named.end), name = nodes[index - 1]?.kind === 'label' ? nodes[index - 1] : undefined; let long = isBroken || isLong(at, named), gap = first;
    if (before !== undefined) gap = at.mode !== 'glued' && (before || isBroken || long && (BEGINS.has(named.kind) || isDefinition(at, named)) || apart) ? GAPS.LINE : isBranch && isOneWord(at, node) ? GAPS.SPACE : beside;
    if (gap === beside && isTight === undefined && at.leaves[at.at] && !at.leaves[at.at].blanks && PROCEDURAL.has(at.dialect)) { isTight = !areShort(at, nodes, 73) || at.breaksIn(nodes[0].start, nodes.at(-1).end) || nodes.some(item => isLong(at, item)); if (isTight) gap = beside = AS_WRITTEN; }
    // A break behind a semicolon stays even where those of the text do not.
    if (!at.style.keepsBreaks && before !== undefined && at.leaf?.lines) gap = GAPS.LINE;
    // The statement behind a label stays beside it, but not a loop or a block. When it begins a line of the text it stands to the right of the label. In PostgreSQL it is on its own.
    const isLabelled = name && isBelow(node), isBeside = name && !isLabelled && at.dialect !== 'postgresql' && !(node.kind === 'case-statement' ? at.breaksIn(name.end, node.start) : STANDING.has(node.kind) && node.kind !== 'merge' && long); if (name) long ||= before;
    const into = isBeside ? prior : box, isLine = isBeside && at.breaksIn(name.end, node.start), inset = isBeside ? isLine ? at.step : 0 : indent; if (isBeside) gap = isLine ? GAPS.NEXT : AS_WRITTEN; else if (name && at.dialect === 'postgresql' && at.breaksIn(name.end, node.start)) gap = GAPS.LINE;
    const from = before === undefined && start !== undefined ? start : at.at; if (before === undefined) gap = leading(at, box, lead, indent) ?? gap; else if (name) { at.comments(prior, { indent: at.step }, {}); if (isBeside && at.at > from) gap = GAPS.SPACE; } else if (between(at, box, prior, { indent, isFlat: apart }) && !(isBroken || long && BEGINS.has(named.kind))) gap = GAPS.SPACE;
    // Behind one comment on its line it stays there, and what stands in it counts its indents as if it began the line.
    const note = at.at === from + 1 ? at.leaves[from] : undefined, isNoted = !name && !(apart && before !== undefined) && note?.isComment && !note.isLine && !at.leaf?.lines && (before !== undefined || note.lines > 0 || lead === 'below'); if (isNoted) gap = GAPS.SPACE;
    const own = into.add(new Block({ isListed: node.kind !== 'handler', gap, indent: inset, isCounted: isNoted, isFar, align, wrap: before === undefined ? wrap : next.type === 'always' && (isBeside || at.leaves[at.at - 1]?.isComment) ? undefined : next, prior, isAlone: before !== undefined && at.mode !== 'glued' && !isBeside && !isNoted })); if (prior) prior.isPrior = true; at.isLater = before !== undefined && !name; before = long;
    // Behind a break the label takes the place of the first word of the statement: only this word goes to the right.
    if (isLine && (!CHANGES.has(node.kind) || node.kind === 'merge') && node.kind !== 'assign' && at.leaf?.start === node.start) {
      const { length } = prior.kids; prior.goesOn = true; if (node.kind === 'merge') { inMode(at, 'lines', undefined, () => { at.clauses = newClauses(at); onto(at, node, prior); }); prior.kids[length].set({ indent: at.step, gap: GAPS.NEXT, wrap: undefined }); } else onto(at, node, prior); semicolon(at, prior); continue;
    }
    prior = own; if (isLabelled) labelled(at, name, node, own); own.goesOn = true; level(at); at.until(own, node.start); if (at.declared) at.declared.line = own;
    if (own.kids.length && long && BEGINS.has(node.kind) && !isNoted) at.node(node, own, { gap: GAPS.LINE }); else if (CHANGES.has(node.kind)) queryIn(at, node, own); else at.node(node, own); semicolon(at, own, node.kind === 'block' || node.kind === 'loop' ? { gap: GAPS.NONE } : { isFree: apart });
  }
  if (lead && (prior || leading(at, box, lead, indent))) between(at, box, prior, { indent, isFlat: apart });
}
/** The statements that begin a line behind their label. */
const STANDING = new Set([...CHANGES, 'block', 'loop', 'case-statement']);
/** What a label names, and any other statement itself. In PostgreSQL a label is a statement of its own. */
const namedBy = (at, nodes, index) => { const node = nodes[index]; if (node.kind !== 'label') return node; const found = nodes.slice(index + 1).find(item => item.kind !== 'label'); return found && (at.dialect !== 'postgresql' || STANDING.has(found.kind)) ? found : node; };
/** <<a>> and a block with declarations. A DECLARE below the label goes to the right, but BEGIN stands below the label. */
function labelled(at, name, node, own) { if (name) { at.take(own); at.until(own, name.end, { gap: GAPS.TIGHT, indent: 0 }); } onto(at, node, own); }
/** LOOP … END LOOP behind the head of a loop. Several comments behind the word LOOP belong to the head, and what follows them stands in a block of its own. */
function looped(at, head, own, nodes, { indent = 0, gap, wrap, isTight } = {}) {
  at.take(own); const isParted = own !== head && at.leaves[at.at + 1]?.isComment && at.leaves[at.at]?.isComment && at.at + 1 < at.end; if (isParted) at.comments(head, { indent: at.step }, { gap: GAPS.CLOSE }); const into = isParted ? head : own, inset = isParted ? at.step : 0;
  statements(at, into, nodes, { first: gap, wrap, isChopped: false, lead: 'below', indent: at.step + inset, isTight }); if (at.sign(';')) at.take(into); last(at, into, { gap: isTight ? { ...gap, min: 0 } : gap ?? GAPS.LINE, wrap, indent: inset + (at.style.IMP_LOOP_END_INDENT ? at.step : 0) }, indent);
}
/** CREATE, ALTER and COMMENT of PostgreSQL, and SAVEPOINT. */
function isNaming(at, { start }) { const index = at.indexOf(start), [first, next] = [at.leaves[index], at.leaves[index + 1]].map(leaf => leaf?.token?.upper); return first === 'SAVEPOINT' || at.dialect === 'postgresql' && (first === 'CREATE' ? next !== 'CAST' : first === 'ALTER' || first === 'COMMENT' || first === 'PREPARE'); }
/** Statements in a block of their own: only this one goes to the right, so what follows a statement that stays on the line of the words before it begins below these words. */
function within(at, into, nodes, { gap, wrap, isTight = at.mode === 'glued' || undefined }) {
  const start = at.at; at.comments(into, { indent: at.step }, { gap: GAPS.CLOSE });
  // What gives something a name stays behind THEN if it is written there, and what follows it has a line of its own.
  if (nodes.length && isNaming(at, nodes[0])) {
    const own = at.open(into, { gap: GAPS.CLOSE, indent: at.breaksIn(at.leaves[at.at - 1].start, nodes[0].start) ? at.step : 0 }); statements(at, own, nodes.slice(0, 1), { first: GAPS.CLOSE, indent: 0 }); nodes = nodes.slice(1); if (!nodes.length) return; if (gap === GAPS.CLOSE || isNaming(at, nodes[0])) gap = GAPS.SPACE;
  }
  const note = at.at > start ? at.leaves[at.at - 1] : undefined, isNoted = note?.lines > 0 && !note.isLine && !at.leaf?.lines;
  const own = at.open(into, { gap, wrap, indent: at.step, isCounted: isNoted }); statements(at, own, nodes, { first: gap, indent: 0, start: isNoted ? start : undefined, isTight });
}

/** The sections of a compound trigger of Oracle, with what is declared before them. The first section begins a line, and only what follows it stands to its right. */
function sections(at, box, node) {
  inMode(at, 'lines', undefined, () => {
    for (const [index, item] of (node.declarations ?? []).entries()) { const isNext = index > 0 || at.leaves[at.at]?.isComment, own = at.open(box, { gap: isNext ? GAPS.SPACE : GAPS.CLOSE, indent: at.step }); at.node(item, own); semicolon(at, own); }
    node.body.forEach((item, index) => { const own = at.open(box, index ? { gap: GAPS.SPACE, indent: at.step } : { gap: GAPS.LINE }); at.node(item, own); semicolon(at, own); });
    if (at.leaf) at.rest(at.open(box, { gap: GAPS.CLOSE, indent: at.step }));
  });
}

const rules = {
  ...declared,
  block(node, box, at) {
    coded(at); const { isInBlock, isNested, isPackage = false } = at; at.isPackage = false; box.goesOn = true; inMode(at, 'lines', undefined, () => {
      if (node.isBare) { statements(at, box, node.body, { indent: 0 }); return; } at.isInBlock = true;
      if (node.timing) while (at.leaf && at.leaves[at.at - 1]?.token?.upper !== 'IS' && at.leaves[at.at - 1]?.token?.upper !== 'AS') at.take(box, box.kids.length ? { indent: at.step } : undefined);
      const { declareToken, beginToken, exceptionToken, endToken } = node, to = token => { while (at.leaf && token && !at.has(token.start)) at.take(box); }; if (at.after()?.text === ':' && !at.is('BEGIN')) { at.take(box); at.take(box, { gap: GAPS.NONE }); } if (at.sign('<<')) { at.take(box); at.until(box, undefined, { gap: GAPS.TIGHT }, '>>'); at.take(box, { gap: GAPS.TIGHT }); }
      to(declareToken); if (declareToken && at.leaf?.start === declareToken.start) at.take(box, box.kids.length ? { gap: GAPS.CLOSE, indent: at.step } : undefined); const { declarations: declared, handlers } = node;
      if (declared.length) declarations(at, box, declared);
      to(beginToken); if (beginToken) at.take(box.kids.length ? line(at, box) : box); at.isNested = true; statements(at, box, node.body, { lead: isPackage ? 'below' : handlers.length ? 'apart' : 'beside' });
      // Behind the statements of a package EXCEPTION is one more of them.
      if (handlers.length && isPackage) { to(exceptionToken); const own = at.open(box, { gap: !node.body.length || at.breaksIn(exceptionToken.start, handlers.at(-1).end) ? GAPS.LINE : GAPS.SPACE, indent: at.step }); at.take(own); statements(at, own, handlers, { first: GAPS.SPACE, lead: 'beside' }); } else if (handlers.length) { to(exceptionToken ?? handlers[0]); if (exceptionToken) at.take(line(at, box)); statements(at, box, handlers, { lead: 'beside' }); } to(endToken); last(at, box, undefined, isPackage ? at.step : 0);
    }); at.isInBlock = isInBlock; at.isNested = isNested;
  },
  handler(node, box, at) {
    // DECLARE … HANDLER FOR … of MySQL has one statement, WHEN … THEN of the others several.
    const body = [node.body].flat().filter(Boolean); if (node.token?.upper !== 'WHEN') { at.until(box, body[0]); if (body[0]) at.node(body[0], box); return; }
    box.goesOn = true; at.take(box); while (at.leaf && !at.is('THEN')) at.take(box);
    const own = at.open(box, { gap: GAPS.CLOSE, indent: at.step }); at.take(own); inMode(at, 'lines', undefined, () => within(at, own, body, { gap: GAPS.CLOSE, isTight: true }));
  },
  // On one line as long as it fits, else a line for each branch and each statement.
  if(node, box, at) {
    // A short one never gets a line break, whatever stands before it.
    const long = at.mode !== 'glued' && isLong(at, node), { isLater, mayChop, step, style } = at, mode = !long && areShort(at, [node], 75 - node.branches.length - (node.elseToken ? 1 : 0)) ? 'glued' : at.mode, wrap = long || mode === 'glued' ? undefined : new Wrap('chop', { first: true }), gap = long ? GAPS.LINE : GAPS.SPACE;
    const inset = style.IMP_IF_THEN_INDENT_THEN_ELSE ? step : 0, isTight = mode === 'glued' && (at.mode === 'glued' || !isLater), next = { gap: isTight || mode === 'glued' && !style.IMP_IF_THEN_WRAP_ELSE ? AS_WRITTEN : style.IMP_IF_THEN_WRAP_ELSE ? gap : GAPS.SPACE, wrap, indent: inset }, inner = style.IMP_IF_THEN_WRAP_INNER ? { gap, wrap } : { gap: GAPS.CLOSE }; box.chops = wrap; box.goesOn = true; const isLabelled = box.kids.length > 0;
    if (mode !== 'glued') at.mayChop = !long; inMode(at, long ? 'lines' : mode === 'glued' ? 'glued' : 'chop', undefined, () => {
      const branch = (item, own) => {
        own.goesOn = true; at.take(own); if (item.condition) at.node(item.condition, own, { gap: GAPS.CLOSE, indent: step }); while (at.leaf && !at.is('THEN') && !at.has(item.body[0]?.start ?? item.end)) at.take(own, { indent: step });
        level(at); const part = at.is('THEN') ? at.open(own, { ...(style.IMP_IF_THEN_WRAP_THEN ? { gap, wrap } : { gap: GAPS.CLOSE }), indent: inset }) : own; if (part !== own) at.take(part); within(at, part, item.body, inner);
      };
      node.branches.forEach((item, index) => { if (index) level(at); while (at.leaf && !at.has(item.start)) at.take(box); if (isLabelled && !index) onto(at, item, box, branch); else at.node(item, box, index ? next : undefined, branch); });
      if (node.elseToken) { while (at.leaf && !at.has(node.elseToken.start)) at.take(box); level(at); const own = at.open(box, style.IMP_IF_THEN_WRAP_ELSE ? next : { ...next, wrap: undefined }); at.take(own); within(at, own, node.otherwise ?? [], { ...inner, isTight: mode === 'glued' ? isTight : undefined }); }
      last(at, box, { gap, wrap, indent: style.IMP_IF_THEN_INDENT_END ? step : 0 });
    }); at.mayChop = mayChop;
  },
  'case-statement'(node, box, at) {
    const long = at.mode !== 'glued' && isLong(at, node), wrap = long || at.mode === 'glued' ? undefined : new Wrap('chop', { first: true }), gap = long ? GAPS.LINE : GAPS.SPACE, indent = at.step;
    at.take(box); if (node.subject) at.node(node.subject, box);
    inMode(at, long ? 'lines' : 'glued', undefined, () => {
      const branch = (item, own) => { at.take(own); if (item.condition) at.node(item.condition, own); at.until(own, item.body[0] ?? item.end); statements(at, own, item.body, { first: GAPS.ONE, align: new Align() }); };
      for (const item of node.branches) { while (at.leaf && !at.has(item.start)) at.take(box); at.node(item, box, { gap, wrap, indent }, branch); }
      if (node.elseToken) { while (at.leaf && !at.has(node.elseToken.start)) at.take(box); const own = at.open(box, { gap, wrap, indent }); at.take(own); statements(at, own, node.otherwise ?? [], { first: GAPS.ONE, align: new Align() }); }
      last(at, box, { gap: GAPS.SPACE, indent });
    });
  },
  loop(node, box, at) {
    if (node.type === 'FORALL') { plainly(node, box, at); return; }
    inMode(at, 'lines', undefined, () => {
      if (node.label && !at.has(node.label.end)) { at.until(box, node.label.end); if (at.sign(':')) at.take(box, { gap: GAPS.TIGHT }); } const isPlain = node.type === 'LOOP' || node.type === 'REPEAT', head = box.kids.length ? line(at, box) : box;
      if (!isPlain) { const [first] = node.body; for (const part of [node.condition, node.source, ...node.items ?? [], node.query].filter(part => part?.kind)) { at.until(head, part); if (part === node.query && part.kind === 'query') queryIn(at, part, head); else at.node(part, head); } while (at.leaf && !at.is('DO', 'LOOP') && !(first && at.has(first.start))) at.take(head); }
      const own = isPlain ? head : line(at, head, { indent: at.step }); at.take(own); statements(at, own, node.body, { lead: 'below' });
      if (at.sign(';')) at.take(own); if (node.type === 'REPEAT' && node.condition) { const until = line(at, own); at.until(until, node.condition); at.node(node.condition, until); at.rest(until); } else last(at, own);
    });
  },
  label(node, box, at) { at.take(box); at.rest(box, { gap: GAPS.TIGHT, indent: 0 }); },
  open(node, box, at) { box.goesOn = true; at.until(box, node.arguments?.[0]?.start ?? node.end, undefined, '('); if (at.sign('(') && node.arguments?.length) at.take(box, { gap: GAPS.TIGHT }); plainly(node, box, at); }
};

module.exports = { CHANGES, isLong, labelled, looped, queryIn, rules, sections, statements };
