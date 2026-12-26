'use strict';

const { childrenOf, walk } = require('../syntax');
const { Align, Block, Column, GAPS, Wrap, gap } = require('./engine');

// What the clauses of all statements share: a clause begins with its words, and its elements follow them with commas or AND between them.

/** How the parts of a query are laid out: 'lines' each on its own, 'chop' on one line as long as they fit, 'glued' on one line in any case. */
const wrapOf = (at, type, first = false) => new Wrap(at.mode === 'lines' ? type : at.mode === 'chop' ? type === 'always' ? 'chop' : type : 'none', { first });
/** The wrap that one of the settings with the choices Do not change, Chop, Chop if long, Wrap if long asks for. */
const wrapBy = (at, field, first) => wrapOf(at, ['none', 'always', 'chop', 'needed'][at.style[field]] ?? 'always', first);
/** Runs a rule with another way to lay out the queries in it. */
function inMode(at, mode, clauses, build) { const { mode: before, clauses: others } = at; at.mode = mode; at.clauses = clauses; try { return build(); } finally { at.mode = before; at.clauses = others; } }
/** The clauses of one query, which stand in one column: unless the setting says so, each of them stands where the line would have it. */
const newClauses = (at, type = 'always') => ({ wrap: wrapOf(at, type), align: at.style.QUERY_SECTION_1ST_WORD_ALIGN === 0 ? undefined : new Align({ isClauses: true }) });

/** A clause of the query that is laid out now: SELECT, FROM, WHERE. */
const clause = (at, into, props) => { into.clauses ??= at.clauses; return at.open(into, { wrap: at.clauses?.wrap, align: at.clauses?.align, isFar: at.style.QUERY_SECTION_1ST_WORD_ALIGN === 0, ...props }); };
/** Where a comment on a line of its own stands in a list. One between -- and the end of its line stands like the word behind it, and one between /* and *\/ one step to the right of the clause. */
const remarkOf = (at, leaf, props) => leaf?.isLine && props ? props : at.clauses?.align ? { align: at.clauses.align, shift: at.step } : { indent: at.step };

/** Whether the break before the next comment is kept: then all the elements go below the words of the clause. */
const startsWithComment = at => at.at < at.end && at.leaves[at.at].isComment && at.leaves[at.at].lines > 0;
/** Whether a comment stands here, or right before this place, on the line of a word, and what follows it on the next one. */
function isBeforeBreak(at) { let index = at.at; if (index && at.leaves[index - 1].isComment && !at.leaves[index - 1].isLine && at.leaves[index]?.lines > 0 && at.style.keepsBreaks) return true; if (!at.leaves[index]?.isComment || at.leaves[index].lines) return false; while (index < at.end && at.leaves[index].isComment) index++; return index < at.end && at.leaves[index].lines > 0 && !at.leaves[index - 1].isLine && at.style.keepsBreaks; }
/** Whether one of the settings "Place elements on" asks for a new line. As in common is -1. */
const lineOf = (at, field) => at.style[field] < 0 ? at.style.QUERY_EL_LINE : at.style[field], isBelow = (at, field) => at.mode === 'lines' && lineOf(at, field) === 101, isKept = (at, field) => lineOf(at, field) === 0;
/** Without the column of the elements what follows a line break stands one step to the right of the clause where the place of the elements is left to the text. */
const isHung = (at, field) => !at.style.QUERY_ALIGN_ELEMENTS && lineOf(at, field) === 0;
/** Where one of the settings "Place comma" wants it. */
const choiceOf = (at, field) => at.style[field] < 0 ? at.style.QUERY_EL_COMMA : at.style[field];
/** SELECT(a), GROUP BY(a), SELECT* stay together, but behind these words there is always a blank. */
const BESIDE = new Set(['(', '*']), AFTER_BLANK = new Set(['FROM', 'WHERE', 'HAVING', 'SET', 'VALUES']);
/** The block for the elements of a clause, behind its words. field: the setting that may place them below these. */
function elements(at, box, props, field) { const isLate = isBeforeBreak(at); if (isLate) at.comments(box); if (isLate || startsWithComment(at)) box.isNear = true; return box.add(new Block({ gap: isLate || startsWithComment(at) ? GAPS.SPACE : BESIDE.has(at.leaf?.text) && !at.leaf.blanks && !at.leaf.lines && !AFTER_BLANK.has(at.leaves[at.at - 1].token?.upper) ? GAPS.NONE : GAPS.ONE, indent: at.step, ...props, ...(field && isBelow(at, field) ? { gap: GAPS.LINE } : undefined) })); }

/** Whether a setting places a query of an element below its parenthesis: where the elements fill their lines its own do not count, and the element stays where it is. */
const isUnfolded = (at, node, wrap) => { let found = false; if (wrap?.type === 'needed' && at.style.SUBQUERY_CONTENT === 2 && at.mode !== 'glued') walk(node, item => { if (item.kind === 'subquery' || item.kind === 'derived') found = true; return !found && item.kind !== 'exists'; }); return found; };
/** Whether an element of several lines begins one: not where the direction of a sorting has a line of its own. */
const isAloneAt = (at, node, wrap) => !isUnfolded(at, node, wrap) && !(node.kind === 'sort' && at.breaksIn(node.expression.end, node.end));

/** What a list of a clause gives commaList. field: the setting that may place its elements below the clause. By another one they do not stand below the first of them but a step to the right of the clause. */
function inClause(at, comma, field, props) {
  const isUnder = isBelow(at, field), hanging = isUnder ? at.step : at.step * 2, base = comma === 'end' ? at.clauses?.align : undefined; if (at.style.QUERY_ALIGN_ELEMENTS) return { hanging: base ? at.step * 2 : hanging, base, props: comma === 'begin' && props?.isNear ? { ...props, isNear: false } : props, ...(comma === 'begin' ? isUnder ? { hasColumn: false } : { isInClause: true } : undefined) };
  return comma === 'begin' ? { hanging, hang: isHung(at, field) ? null : isUnder ? 0 : 2 } : { hanging, align: null, props: { indent: isUnder ? 0 : at.step } };
}
/** Where the commas stand: 0 as they come, 1 at the beginning of a line, 2 at its end. As they come, all of them begin a line if more of them do so in the text than end one. */
function commaPlace(at, choice, commas) {
  if (choice === 1 || choice === 2) return choice === 1 ? 'begin' : 'end';
  let more = 0; for (const comma of commas ?? []) {
    const index = at.indexOf(comma.start), before = at.leaves[index - 1], isFirst = at.leaves[index]?.lines > 0 || Boolean(before?.lines > 0 && before.isComment && !before.isLine); let isLast = false; for (let next = index + 1; next < at.leaves.length && !isLast; next++) { isLast = at.leaves[next].lines > 0; if (!at.leaves[next].isComment) break; }
    if (isFirst !== isLast) more += isFirst ? 1 : -1;
  }
  return more > 0 ? 'begin' : 'end';
}

const PARTS = new Set(['from', 'with', 'select', 'query', 'union', 'insert', 'update', 'delete']);
/** The comment behind the last element of a list stands in the column of the others, if the query of the list goes on behind it. */
function lastNote(at, into, column, from, node) {
  const leaf = at.leaves[at.at]; if (!column || !from || !leaf?.isLine || leaf.lines) return; let whole = node, index = at.at; while (whole.parent && PARTS.has(whole.parent.kind)) whole = whole.parent;
  while (at.leaves[index]?.isComment) index++; const next = at.leaves[index]; if (next && next.start < whole.end && next.text !== ')') { at.at++; into.add(leaf, { column, from }); }
}
/** The comments that stand here. Those behind an element, up to the end of its line, stand in one column. sign: of the comma behind them, below which others stand. */
function notes(at, into, column, from, isInLine = false, sign, isSame = false) {
  while (at.at < at.end && at.leaves[at.at].isComment && !(isInLine && at.leaves[at.at].lines)) { const leaf = at.leaves[at.at++]; into.add(leaf, leaf.isLine && !leaf.lines && column ? { column, from } : sign && leaf.lines ? isSame ? sign : remarkOf(at, leaf, sign) : undefined); }
}

/** Whether comments stand here and something follows the last one on its line. */
function isBesideNote(at) { let index = at.at; while (index < at.end && at.leaves[index].isComment) index++; return index > at.at && index < at.end && !at.leaves[index].lines && !at.leaves[index - 1].isLine; }

/** One blank or a break and nothing or a break, without blank lines also where the setting may begin a line. */
const DENSE = { SPACE: gap(1, 1, 0, true, 0), TIGHT: gap(0, 0, 0, true, 0) };
/** Lets a comma and the comment at the end of its line change places, so that the comma ends the line of its element or begins the next one. In the text each of them goes to where the other one was. */
function moveComma(at, comma) {
  const { leaves, at: index } = at, [first, second, next] = [leaves[index], leaves[index + 1], leaves[index + 2]], [note, sign] = comma === 'end' ? [first, second] : [second, first]; if (!note?.isLine || note.lines && comma === 'end' || sign?.text !== ',' || sign.isComment || next?.isComment) return;
  for (const key of ['text', 'size', 'token', 'isComment', 'isLine', 'isFirst']) [first[key], second[key]] = [second[key], first[key]]; first.isChanged = second.isChanged = true; if (comma === 'end') second.lines = 0; else { first.isApart = true; first.lines = second.lines; }
}

/**
 * Elements with commas between them. nodes, commas: of the reader (a token may stand for a node). wrap: before every element. each: makes the block of an element. props: of its block. first, after: the
 * gaps before the first element and behind a comma. hasColumn: whether the comments behind the elements stand in one column. hanging: the indent of a comma that stands on a line alone. A comma that begins a line hangs, by so many blanks, before the column of the elements. isBase: what stands directly in an element counts its indent from the
 * column of the first one. tail: adds what belongs to an element but stands beside it. isAlone: an element with several lines begins one. commaProps: of every comma, instead of those that comma, commaGap and hanging give it. remark: of the comments before an element, which stand below it if this is not given. isMoved: a comma changes its place with a comment beside it. isDense: no blank lines between the elements. owner: the node of a list that ends before the comment behind its last element. isLoose: for elements that no line begins with because of this list, and that others do not stand below. isInClause: the list of a clause, whose words the commas
 * count from. noteColumn: props of the column of the comments.
 */
function commaList(at, into, nodes, commas, { wrap, comma = 'end', isBase = false, isAlone = false, isDense = false, align = new Align({ isBase }), hanging = at.step * 2, base, commaGap = GAPS.TIGHT, commaProps, first, after = isDense ? DENSE.SPACE : GAPS.SPACE, hang = after === GAPS.SHUT ? 1 : 2, each = (node, box) => at.node(node, box), tail, props, remark, noted, isMoved = false, isLoose, owner, noteColumn, isKept = false, isInClause = false, hasColumn = at.style.QUERY_ALIGN_LINE_COMMENTS } = {}) {
  // With a comment before the first element that one begins a line, one step to the right. The commas stand where they would without it.
  const words = into.parent, isNoted = isInClause && comma === 'begin' && (at.leaves[at.at]?.isComment || at.leaves[at.at - 1]?.isComment); if (isNoted) { commaProps ??= { gap: GAPS.TIGHT, wrap, align: words.kids[0].align ??= new Align(), shift: words.kids.reduce((sum, { size, isComment }) => isComment || !size ? sum : sum + size + 1, 0) - 2 }; noteColumn = { isPlain: true }; }
  if (isLoose && (comma === 'begin' || !nodes.some(isLoose))) isLoose = undefined; let isLed = !isLoose;
  // Where the elements do not stand below each other, the comments do all the same.
  const isFree = hasColumn && !align, column = hasColumn ? new Column({ isTable: isFree, isPlain: isFree, ...noteColumn }) : undefined; let last; const own = () => isFree ? into : last;
  if (isNoted && !into.kids.length) { const { align: to, shift } = commaProps; words.isNear = true; words.kids.pop(); while (at.leaves[at.at]?.isComment) { const leaf = at.leaves[at.at++]; words.add(leaf, leaf.lines ? { align: to, shift } : leaf.isLine ? { column, from: words } : undefined); } words.kids.push(into); }
  nodes.forEach((node, index) => {
    if (index) {
      const sign = commaProps ?? (comma === 'begin' ? { gap: isDense ? DENSE.TIGHT : commaGap === GAPS.ONE || commaGap === GAPS.SPACE ? GAPS.SPACE : GAPS.TIGHT, wrap, ...(hang === null ? { indent: at.step } : { align, shift: -hang }), ...(isAlone && last && !nodes[index - 1].direction ? { isAlone, prior: Object.assign(last, { isPrior: true }) } : undefined) } : { gap: commaGap, ...(base ? { align: base, shift: hanging } : { indent: hanging }) }), { align: below, shift, indent } = sign; if (isKept && sign.gap.keep) sign.gap = { ...sign.gap, isKept };
      if (isMoved) moveComma(at, comma); notes(at, into, column, own(), false, noted ?? { align: below, shift, indent }, noted !== undefined); at.until(into, commas?.[index - 1]?.start ?? node.start, { indent: at.step }, ',');
      if (at.sign(',')) at.take(into, sign); if (comma === 'end' && !remark) notes(at, into, column, own(), true);
    }
    // Behind a comment on its own line the others stand below the first element and not below the comment.
    const isBehind = !index && isBesideNote(at);
    const place = align ? { align: isBehind ? undefined : align, indent: isLed ? props?.indent : at.step } : undefined; at.comments(into, remark ?? (index ? noted ?? remarkOf(at, at.leaves[at.at], place) : noted && at.leaves[at.at]?.isLine && !at.leaves[at.at].lines ? noted : place), remark && {}); const isFree = Boolean(isLoose?.(node)), isBeside = isFree || !isLed; if (!isFree) isLed = true;
    last = into.add(new Block({ ...(comma === 'begin' && index || index && isFree ? { indent: at.step } : isFree ? undefined : { align: isNoted ? undefined : align ?? undefined, indent: isBeside ? at.step : 0 }), gap: index ? comma === 'begin' && after === GAPS.SHUT ? GAPS.NONE : comma === 'begin' || isBeside ? GAPS.ONE : after : first, wrap: index && (comma === 'begin' || isBeside) ? undefined : wrap, isNear: isBase && !index, isAlone: index > 0 && comma !== 'begin' && !isFree && (isAlone && isAloneAt(at, node, wrap) || isBeside), isMulti: isAlone && at.breaksIn(node.start, node.end), ...props, ...(isAlone && index && isUnfolded(at, node, wrap) ? { align: undefined, isNear: false } : undefined) })); each(node, last, index); tail?.(node, into);
  });
  if (at.at < at.end && at.leaves[at.at].isComment && !at.leaves[at.at].lines) notes(at, into, column, own(), true); else if (owner) lastNote(at, into, column, own(), owner); return align;
}

/** Where the settings …_OPENING put the block that begins with a parenthesis: on a new line, or nowhere else than the rule does. by: the beginning of the names of the settings, INSERT, SUBQUERY or ROUTINE_ARG. */
const openingOf = (at, by) => { const { [`${by}_OPENING`]: choice } = at.style; return choice > 1 ? { gap: GAPS.LINE, indent: choice === 3 ? 0 : at.step } : undefined; };
/**
 * The props of a parenthesis for the settings …_CONTENT and …_CLOSING: open of "(", inner of the block in it, close(elements) of ")" with the Align of the elements. isBroken: whether it has several lines
 * in any case. isAlways: whether the closing one goes to a line of its own also where there is only one. isPlaced: the same as isBroken for the closing one alone.
 */
function parens(at, by, { isBroken, isAlways = false, isPlaced = false }) {
  const { style, step } = at, content = style[`${by}_CONTENT`], closing = style[`${by}_CLOSING`], paren = new Align(), gaps = style[`${by}_SPACE_WITHIN_PARENTHESES`] ?? style[`${by}_PAR_SPACE_INSIDE`] ? [GAPS.SPACE, GAPS.ONE] : [GAPS.TIGHT, GAPS.NONE];
  const inner = content > 1 ? { wrap: new Wrap(at.mode === 'glued' ? 'none' : 'chop', { first: true }), gap: isBroken || isAlways && closing > 1 ? GAPS.LINE : gaps[1], ...(content === 2 ? { indent: step } : { align: paren, shift: content === 3 ? 0 : step }) } : { gap: gaps[content], indent: step };
  return { open: { align: paren }, inner, close: elements => closing > 1 && (isAlways || isBroken || isPlaced) ? { gap: GAPS.LINE, ...(closing < 4 ? { indent: 0 } : { align: closing === 4 ? paren : elements }) } : { gap: gaps[closing > 1 ? 1 : closing], indent: 0 } };
}

/** Whether a list in parentheses is so short that it never gets a line break, whatever stands behind it: its letters, and half a letter for every word and sign, the parentheses too. */
function isShortList(at, from, to, most = 72.5) { let sum = 3; for (let index = at.indexOf(from); sum <= most && index < at.leaves.length && at.leaves[index].start < to; index++) sum += at.leaves[index].size + 0.5; return sum <= most; }
/** The same with the nodes of the elements at hand, and exactly: besides the letters every second child of a node counts for a blank, wherever the blanks stand. */
function areShort(at, nodes, most = 72) {
  let sum = nodes.length + 2; const last = at.indexOf(nodes.at(-1).end), left = [...nodes]; for (let index = at.indexOf(nodes[0].start); sum <= most && index < last; index++) sum += at.leaves[index].size;
  while (sum <= most && left.length) {
    const node = left.pop(); let { start: place } = node, count = 0; for (const kid of childrenOf(node)) if (kid.start >= place && kid.end > kid.start) { count += at.indexOf(kid.start) - at.indexOf(place) + 1; place = kid.end; left.push(kid); }
    sum += count + at.indexOf(node.end) - at.indexOf(place) >> 1;
  }
  return sum <= most;
}
/** About as many letters fit in a line behind VALUES or behind the name of a table. */
const LONG = 105;
/** The gaps around a comma in parentheses, for the settings …_SPACE_BEFORE_COMMA and …_SPACE_AFTER_COMMA of CORTEGE and EXPR_CALL. gap: the usual one before it. */
const commaGaps = (at, by, gap = GAPS.TIGHT) => ({ commaGap: at.style[`${by}_SPACE_BEFORE_COMMA`] ? gap === GAPS.NONE ? GAPS.ONE : GAPS.SPACE : gap, after: at.style[`${by}_SPACE_AFTER_COMMA`] ? GAPS.SPACE : GAPS.TIGHT });
/** The same for a list that keeps no empty line. */
const listGaps = (at, by, gap) => { const { commaGap, after } = commaGaps(at, by, gap); return { commaGap, after: after === GAPS.SPACE ? GAPS.CLOSE : GAPS.SHUT }; };
/**
 * (1, 2): the parenthesis and what stands in it. Elements that do not fit go below the first one. isTight: the breaks behind the opening and before the closing parenthesis fall away; otherwise the
 * elements begin a line in the column behind the parenthesis. opening: the gap before it. by: the settings that say where the parentheses stand instead, see parens. isRow: the closing one stands below the opening one where it begins a line.
 */
function cortege(at, box, nodes, commas, { opening, isSpaced = at.style.CORTEGE_SPACE_WITHIN_PARENTHESES, isTight = false, by, isRow = false, wrap = wrapOf(at, 'needed'), each, hanging = at.step, comma } = {}) {
  // A row that is short is broken all the same where a long comment stands behind it.
  let isShort = false; const isApart = at.style.CORTEGE_SPACE_BEFORE_COMMA, tight = isApart ? GAPS.ONE : GAPS.NONE, gaps = listGaps(at, 'CORTEGE', isTight ? GAPS.TIGHT : GAPS.NONE); if (nodes.length && (wrap?.type === 'needed' || wrap?.type === 'chop') && isShortList(at, nodes[0].start, nodes.at(-1).end)) { if (isRow) isShort = true; else wrap = undefined; }
  if (by && nodes.length && at.leaf) {
    const { open, inner, close } = parens(at, by, { isBroken: at.breaksIn(at.leaf.end, nodes.at(-1).end) || by === 'INSERT' && !isShortList(at, nodes[0].start, nodes.at(-1).end), isAlways: at.mode !== 'glued' }), under = new Align({ isBase: nodes.length > 1 }), noted = isRow ? { align: open.align, shift: at.step } : { indent: at.step }, isSole = by === 'INSERT' && nodes.length < 2 && at.style.INSERT_CLOSING > 2; at.take(box, { gap: opening, ...open }); if (isSole && at.style.INSERT_CONTENT > 2) Object.assign(inner, isRow ? noted : { align: undefined, shift: 0, indent: at.step });
    // What stands alone in its parentheses belongs to the line and not to a column, as soon as the closing one is placed. Of an INSERT that is wrapped where it has to be, a short list keeps no break, and a comma that has to end its line none before it.
    if (by === 'INSERT' && (at.style.INSERT_EL_WRAP === 2 && (isShort || !wrap) || !isRow && at.style.INSERT_MATRIX_ALIGN && at.style.INSERT_EL_WRAP !== 1)) { comma = 'end'; gaps.commaGap = tight; gaps.after = at.style.CORTEGE_SPACE_AFTER_COMMA || at.style.INSERT_MATRIX_ALIGN ? GAPS.ONE : GAPS.NONE; } else if (by === 'INSERT' && (choiceOf(at, 'INSERT_EL_COMMA') === 2 || comma === 'end' && wrap?.type === 'always')) gaps.commaGap = tight;
    // Before commas that begin a line, those of an INSERT too, the first element has a blank: ( a below it , b.
    if (comma === 'begin' && inner.gap === GAPS.NONE && at.style.CORTEGE_SPACE_AFTER_COMMA && (by !== 'INSERT' || nodes.length > 1 && (wrap?.type === 'always' || wrap && wrap.type !== 'none' && !isShortList(at, nodes[0].start, nodes.at(-1).end, LONG)) || nodes.slice(1).some(({ start }) => { let index = at.indexOf(start) - 1; while (at.leaves[index].isComment) index--; return at.leaves[index].lines > 0; }))) inner.gap = GAPS.ONE;
    // The breaks between its elements stay even where a setting takes those of the text away.
    const isKept = by === 'INSERT' && !at.style.keepsBreaks; if (isKept && gaps.after.keep) gaps.after = { ...gaps.after, isKept };
    if (at.leaves[at.at]?.isLine && !at.leaves[at.at].lines) at.comments(box, { indent: at.step }); commaList(at, at.open(box, inner), nodes, commas, { wrap, each, hanging, noted, ...gaps, comma, isKept, isBase: nodes.length > 1, align: under }); at.until(box, undefined, { indent: at.step }, ')'); at.comments(box, { indent: at.step }); at.take(box, { ...(isRow && at.style.INSERT_CLOSING < 2 ? open : undefined), ...close(under), ...(isSole && at.style.INSERT_CLOSING === 6 ? isRow ? noted : { align: undefined, indent: 0 } : undefined) }); return;
  }
  const open = at.take(box, { gap: opening }), inner = isSpaced ? isTight ? GAPS.ONE : GAPS.CLOSE : isTight ? GAPS.NONE : GAPS.SHUT; if (nodes.length) { at.comments(box, { indent: at.step }); const list = at.open(box, { gap: inner, behind: open }); commaList(at, list, nodes, commas, { wrap, remark: { indent: at.step }, each, hanging, ...gaps, comma, isBase: nodes.length > 1 }); }
  at.until(box, undefined, { indent: at.step }, ')'); at.take(box, { gap: nodes.length ? inner : gap(0, 0), indent: at.step });
}

module.exports = { DENSE, isBeforeBreak, areShort, choiceOf, clause, commaGaps, commaList, commaPlace, cortege, elements, inMode, isBelow, isHung, isKept, isShortList, isUnfolded, lastNote, listGaps, newClauses, notes, openingOf, parens, startsWithComment, inClause, wrapBy, wrapOf };
