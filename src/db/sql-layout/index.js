'use strict';

const { parseScript } = require('../syntax');
const { tokenize } = require('../syntax/tokens');
const { Block, GAPS, arrange, insets } = require('./engine');
const { Cursor, finish, isVersion, leavesOf } = require('./builder');
const { moveClauses } = require('./clause-columns');
const { styleOf } = require('./options');
const { outerMode } = require('./queries');
const { CHANGES, queryIn } = require('./routines-blocks');
const { COST, broken, repaired, statementsOf } = require('./broken');
const { settled } = require('./doubts');
const { betweenStatements, breaksOf, keptParts } = require('./script');
const { changeWords, changesWords } = require('./words');

// Reformat Code for SQL in every dialect. The reader of src/db/syntax gives the trees, the rules make blocks of them, and the engine puts these into lines. guide: docs/desktop-05020-sql-layout.md

const RULES = Object.assign({}, require('./queries').rules, require('./sources').rules, require('./expressions').rules, require('./calls').rules, require('./changes').rules, require('./definitions').rules, require('./definitions-alter').rules, require('./definitions-views').rules, require('./clauses').rules, require('./statements').rules, require('./routines-heads').rules, require('./definitions-types').rules, require('./routines-blocks').rules, require('./script').rules);
/** The routines of these dialects have rules of their own. */
const OWN = { postgresql: { ...RULES, ...require('./routines-statements').rules, ...require('./routines-postgres').rules }, oracle: { ...RULES, ...require('./routines-statements').rules, ...require('./routines-oracle').rules }, mysql: { ...RULES, ...require('./routines-mysql').rules } }; OWN.mariadb = OWN.mysql; OWN.sqlserver = { ...RULES, ...require('./routines-server').rules }; OWN.h2 = { ...RULES, ...require('./routines-h2').rules }; const rulesOf = dialect => OWN[dialect] ?? RULES;
/** The width of a line. The original has no setting that changes it for SQL. */
const MARGIN = 120;

/** The first number of a sorted list whose place is not before `place`. */
function firstFrom(list, place) { let low = 0, high = list.length; while (low < high) { const middle = low + high >> 1; if (list[middle].start < place) low = middle + 1; else high = middle; } return low; }

/** The tokens in the bodies of PostgreSQL, which are texts between dollar signs. */
function bodiesOf(script, { tree }) {
  const found = new Map(), { token, kind } = tree?.body ?? {}; if (token?.inside && kind === 'block' && (tree.kind === 'do' || tree.language || !tree.body.isBare)) { const [from, to] = token.inside; found.set(token, tokenize(script.text, script.dialect, { from, to }).tokens); } return found;
}
/** What stands between the parts of a statement may change, and nothing else: the same words, texts and comments one after the other. */
function isSame(leaves, text, { dialect, modes }) {
  // Of a dump a statement may begin or end in the middle of a /*!50003 … */.
  let depth = 0, missing = 0; for (const leaf of leaves) if (leaf.isComment) if (leaf.text === '*/') { if (--depth < 0) { missing++; depth = 0; } } else if (isVersion(leaf.text)) depth++;
  if (missing || depth) { const sign = { text: '/*!00000' }, end = { text: '*/' }; leaves = [...Array(missing).fill(sign), ...leaves, ...Array(depth).fill(end)]; text = `${'/*!00000 '.repeat(missing)}${text}${' */'.repeat(depth)}`; }
  let at = 0; const { tokens, comments, open } = tokenize(text, dialect, modes), all = [...tokens, ...comments].sort((a, b) => a.start - b.start); if (open) return false;
  for (const item of all) {
    if (item.inside && leaves[at]?.token?.kind === 'quote') { const [from, to] = item.inside, inner = tokenize(text, dialect, { from, to }); for (const part of [{ start: item.start, end: from }, ...[...inner.tokens, ...inner.comments].sort((a, b) => a.start - b.start), { start: to, end: item.end }]) if (leaves[at++]?.text !== text.slice(part.start, part.end)) return false; } else if (leaves[at++]?.text !== text.slice(item.start, item.end)) return false;
  }
  return at === leaves.length;
}

/** The column of a place in the text. */
function columnOf(text, place, size) { let column = 0; for (let at = text.lastIndexOf('\n', place - 1) + 1; at < place; at++) column += text[at] === '\t' ? size - column % size : 1; return column; }
/** A tab before a leaf that stays where it is counts for as many blanks as the editor shows. */
function widen(leaf, text, size) {
  const { start, blanks } = leaf, from = start - blanks; if (!text.slice(from, start).includes('\t')) return;
  leaf.inset = columnOf(text, start, size); if (!leaf.lines) leaf.blanks = leaf.inset - columnOf(text, from, size);
}
/** Whether a statement is the only one of its script, or of its batch. */
function isOnlyOne(tokens, { from, to }) { from--; while (tokens[from]?.value === ';') from--; while (tokens[to]?.value === ';') to++; return [tokens[from], tokens[to]].every(token => !token || token.kind === 'end'); }
/** How much of the line behind a statement goes with it: its semicolon and the comments beside it. The semicolon that MERGE of SQL Server cannot do without is a part of it, and does not count. */
function tailOf({ text, tokens, comments }, { tree, to, end }, dialect) {
  let width = 0, at = end, note = firstFrom(comments, end), sign = tokens[to]?.value === ';' ? tokens[to] : undefined; if (sign && dialect === 'sqlserver' && tree?.kind === 'merge') return 0;
  for (;;) {
    const next = comments[note] && !(sign && sign.start < comments[note].start) ? comments[note++] : sign; if (!next || /[^ \t]/u.test(text.slice(at, next.start)) || text.slice(next.start, next.end).includes('\n')) return width;
    width += next.end - next.start + (next === sign ? 0 : 1); if (next === sign) sign = undefined; at = next.end;
  }
}
/** Whether a condition or a join has no end: its AND or OR stays on the line, and so does the clause that stands beside the word FROM or JOIN. */
function isCutOff(leaves, { index, token, lines }) { const before = leaves[index - 1]?.token?.upper, next = leaves[index + 1]; return token?.upper === 'AND' || token?.upper === 'OR' ? !next || ENDS.has(next.token?.upper) : (before === 'FROM' || before === 'JOIN' && !lines) && ENDS.has(token?.upper); }
const ENDS = new Set(['WHERE', 'GROUP', 'HAVING', 'ORDER', 'LIMIT', 'UNION']);
/** A fault in a rule leaves its statement as it is, and the others are laid out. */
function safely(script, statement, props) { try { return layoutStatement(script, statement, props); } catch (error) { if (props.debug) throw error; return { reason: 'rule' }; } }
/** The leaves of a statement with their breaks and blanks, or the reason why there are none. base: the column where its lines begin. */
function layoutStatement(script, statement, { from, to, isKept, isIndent, style, debug, isOnly, mode, budget, start, base }) {
  const guess = statement.tree ? undefined : repaired(script, statement, budget); if (!statement.tree && !guess) return { reason: 'unknown' }; const { text, dialect } = script, comments = script.comments.slice(firstFrom(script.comments, statement.start), firstFrom(script.comments, statement.end));
  const bodies = bodiesOf(script, statement), leaves = leavesOf(script, statement.from, statement.to, comments, bodies), root = new Block(); for (const leaf of leaves) { leaf.isFixed = leaf.start < from || leaf.start - leaf.blanks >= to && to < text.length || isKept(leaf.start - leaf.blanks); if (leaf.isFixed) widen(leaf, text, style['indent.TAB_SIZE']); leaf.isOutside = leaf.end <= from || leaf.start >= to && to < text.length || isKept(leaf.start); }
  const { IMP_COMMON_KEEP_BLANK_LINES_IN_CODE: most } = style; if (most !== 2) for (const leaf of leaves) leaf.maxLines = most; if (guess) { for (const leaf of leaves) if (guess.odd.has(leaf.token)) leaf.isOdd = leaf.isComment = true; } if (!isIndent && changesWords(style)) for (const { tree, from: first, to: last, isClient } of guess?.parts ?? [{ tree: statement.tree }]) if (!isClient) changeWords(tree, leaves, dialect, style, first, last); const at = new Cursor(leaves, { text, dialect, style, step: style.step, rules: rulesOf(dialect), common: RULES, inner: queryIn, mode: 'lines', isOnly });
  if (guess) { broken(at, root, guess.parts); at.comments(root); } else { if (CHANGES.has(statement.tree.kind)) at.mode = mode ?? outerMode(at, statement.tree); at.node(statement.tree, root); } at.rest(root);
  debug?.(root); if (guess) for (const leaf of leaves) if (leaf.isInset) widen(leaf, text, style['indent.TAB_SIZE']); const done = finish(root, leaves, style, dialect); if (!done) return { reason: 'rule' }; moveClauses(done, style.QUERY_SECTION_1ST_WORD_ALIGN, style.step); if (guess) for (const leaf of done) if (leaf.text === ',' && done[leaf.index - 1]?.text === ',' && !leaf.gap.lines) leaf.gap = GAPS.SPACE; else if (isCutOff(done, leaf)) { leaf.gap = leaves[leaf.index - 1]?.token?.upper === 'FROM' ? GAPS.ONE : GAPS.SPACE; leaf.wraps = []; } else if (leaf.isOdd) { leaf.gap = GAPS.ASIS; leaf.isPinned = true; } if (dialect === 'postgresql') touching(done); arrange(done, { margin: MARGIN - base, start, tail: tailOf(script, statement, dialect), isIndent }); if (style['indent.USE_TAB_CHARACTER']) insets(done);
  // On one line only where it fits.
  if (at.mode === 'glued' && !mode && done.some(leaf => leaf.breaks && !leaf.isFixed || leaf.to > MARGIN - base)) return layoutStatement(script, statement, { from, to, isKept, isIndent, style, debug, isOnly, mode: 'lines', budget, start, base });
  if (base) for (const leaf of done) if (!leaf.isFixed) { leaf.at += base; if (leaf.breaks) { leaf.space += base; leaf.inset += base; } }
  let own = ''; for (const leaf of done) own += (leaf.index ? '\n'.repeat(leaf.breaks) + ' '.repeat(leaf.space) : '') + leaf.text; return isSame(leaves, own, script) ? { leaves: done } : { reason: 'tokens' };
}

/**
 * Lays out a script. options: settings that differ from the usual ones, see options.js. indent: { size, tabSize, useTabs } of the editor. from, to: only this part of the text is changed. modes: { ansiQuotes, plainBackslash } of a server of MySQL. isIndent: only the
 * blanks at the beginning of each line are changed. eol: '\r\n' for a text without a break of its own that stands in a document with these. doubts: the dialects that the text may be written in instead, whose words, texts and comments stay in one piece as well. debug: is given the blocks of every statement, and a fault in a rule is thrown.
 * Gives { text, edits: [{ start, end, text }], skipped: [{ start, end, reason }] }: a statement that nobody understands stays as it is.
 */
function layout(text, { from = 0, to = text.length, eol, ...props } = {}) {
  if (!text.includes('\r')) { const done = layoutPlain(text, { ...props, from, to }); if (eol !== '\r\n') return done; const edits = done.edits.map(edit => ({ ...edit, text: edit.text.replaceAll('\n', eol) })); return { ...done, text: apply(text, edits), edits }; }
  // The ends of the lines are put aside, and the places in the text are counted again.
  const places = []; let plain = '', last = 0; for (let at = text.indexOf('\r\n'); at >= 0; at = text.indexOf('\r\n', at + 1)) { plain += text.slice(last, at); places.push(plain.length); last = at + 1; } plain += text.slice(last);
  const before = place => { let low = 0, high = places.length; while (low < high) { const middle = low + high >> 1; if (places[middle] < place) low = middle + 1; else high = middle; } return low; };
  const outer = place => place + before(place), inner = place => { let low = 0, high = places.length; while (low < high) { const middle = low + high >> 1; if (places[middle] + middle < place) low = middle + 1; else high = middle; } return place - low; };
  const done = layoutPlain(plain, { ...props, from: inner(from), to: inner(to) }), moved = item => ({ ...item, start: outer(item.start), end: outer(item.end) });
  const edits = done.edits.map(edit => ({ ...moved(edit), text: edit.text.replaceAll('\n', '\r\n') })); return { text: apply(text, edits), edits, skipped: done.skipped.map(moved) };
}
function apply(text, edits) { let out = '', last = 0; for (const edit of edits) { out += text.slice(last, edit.start) + edit.text; last = edit.end; } return out + text.slice(last); }

function layoutPlain(text, { dialect, options, indent, modes, isIndent = false, doubts, from, to, debug }) {
  const script = parseScript(text, { dialect, ...modes }), style = styleOf(options, indent), skipped = [], budget = { left: COST }; if (style.DISABLE_FORMATTING) return { text, edits: [], skipped }; if (script.open) return beforeOpen(text, script, { dialect, options, indent, modes, isIndent, doubts, from, to, debug }); script.modes = modes;
  const kept = keptParts(text, script.comments), isKept = place => kept.some(([first, last]) => place >= first && place < last);
  let edits = [];
  /** isNew: the blank behind a new word goes with it, wherever the chosen part ends. */
  const change = (start, end, breaks, blanks, indent, isNew = false) => { if (!isNew && (end < from || start >= to && to < text.length) || isKept(start)) return; const own = '\n'.repeat(breaks) + (breaks || !start ? style.inset(blanks, indent) : ' '.repeat(blanks)); if (text.slice(start, end) !== own) edits.push({ start, end, text: own }); };
  /** The blanks before the first word of a line. */
  const indentLine = (start, end, blanks, indent) => { const line = text.lastIndexOf('\n', end - 1) + 1; if (line >= start && line >= from && end <= to && !isKept(start) && text.slice(line, end) !== style.inset(blanks, indent)) edits.push({ start: line, end, text: style.inset(blanks, indent) }); };
  const { tokens, comments } = script, statements = statementsOf(script, budget), parts = []; let token = 0, comment = 0, first = 0;
  /** The changes within a statement. Its leaves are not kept: those of a long script would need a lot of memory. */
  const changesIn = leaves => {
    edits = []; for (const [at, leaf] of leaves.entries()) {
      if (isIndent) { if (at && leaf.breaks && !leaf.isFixed) indentLine(leaves[at - 1].end, leaf.start, leaf.space, leaf.inset); continue; } if (at) { const { start, end } = leaves[at - 1]; change(end, leaf.start, leaf.breaks, leaf.space, leaf.inset, start === end); } if (leaf.isChanged && !isKept(leaf.start)) edits.push({ start: leaf.start, end: leaf.end, text: leaf.text });
    }
    return edits;
  };
  /** The tokens and comments up to a place, which belong to no statement. */
  const outside = place => {
    for (;;) {
      const next = tokens[token]?.start < place ? tokens[token] : undefined, note = comments[comment]?.start < place ? comments[comment] : undefined; if (!next && !note) return;
      if (note && !(next && next.start < note.start)) { parts.push({ start: note.start, end: note.end, kind: 'comment' }); comment++; } else { parts.push({ start: next.start, end: next.kind === 'end' ? next.start + text.slice(next.start, next.end).trimEnd().length : next.end, kind: next.kind === 'end' ? 'end' : next.kind === 'symbol' && next.value === ';' ? 'semicolon' : 'other' }); if (next.batch) first = parts.length; token++; }
    }
  };
  for (const statement of statements) {
    if (statement.end <= statement.start) continue; outside(statement.start); const last = tokens[statement.to - 1], end = last ? Math.max(last.end, statement.start) : statement.end, part = { start: statement.start, end, kind: 'statement', isRead: Boolean(statement.tree), isSure: Boolean(statement.tree?.body?.token?.inside), isView: statement.tree?.kind === 'create-view' && !statement.tree.isAlter, isChange: CHANGES.has(statement.tree?.kind), isRoutine: /^create-(?:routine|trigger|event|view)$/u.test(statement.tree?.kind), isOwner: isOwner(statement.tree) || isAltered(tokens, statement.from), isMerge: dialect === 'sqlserver' && statement.tree?.kind === 'merge', isOpen: dialect === 'sqlserver' && (statement.tree?.kind === 'if' || statement.tree?.kind === 'loop'), isDeclare: dialect === 'sqlserver' && (statement.tree?.kind === 'declare' || statement.tree?.kind === 'cursor-definition') }; parts.push(part);
    token = Math.max(token, statement.to); comment = firstFrom(comments, end); if (isCommand(statement, tokens[statement.from], dialect) || part.end <= from || part.start >= to || kept.some(([first, last]) => part.start >= first && part.end < last)) { part.isLong = text.slice(part.start, end).includes('\n'); continue; }
    // Behind a part that is not chosen: the column in which the script or the batch begins.
    const start = startOf(text, parts) || (parts.at(-2)?.kind === 'comment' && !text.startsWith('/*!', parts.at(-2).start) && breaksOf(text, parts.at(-2).end, part.start) === 1 && isAltered(tokens, statement.from) ? style.step : 0), { leaves, reason } = safely(script, statement, { from, to, isKept, isIndent, style, debug, isOnly: isOnlyOne(tokens, statement), budget, start, base: start || part.start < from || parts[first] === part || parts[first].start >= from ? 0 : columnOf(text, parts[first].start, style['indent.TAB_SIZE']) }); if (leaves) { part.at = leaves[0].at; part.to = leaves.at(-1).to; part.edits = changesIn(leaves); } part.isLong = leaves ? leaves.some(leaf => leaf.breaks > 0) || dialect === 'sqlserver' && statement.tree?.kind === 'declare' : text.slice(part.start, end).includes('\n'); statement.tree = undefined; if (reason) skipped.push({ start: part.start, end, reason });
  }
  outside(text.length + 1);
  const gaps = betweenStatements(text, parts, style, dialect); edits = []; parts.forEach((part, index) => {
    const inset = part.at ?? 0; if (isIndent) { if (part.edits || part.kind !== 'statement') indentLine(index ? parts[index - 1].end : 0, part.start, gaps[index]?.breaks ? gaps[index].inset ?? inset : inset); } else if (index) change(parts[index - 1].end, part.start, gaps[index].breaks, gaps[index].breaks ? gaps[index].inset ?? inset : gaps[index].blanks); else if (part.start || inset) change(0, part.start, 0, inset);
    for (const edit of part.edits ?? []) edits.push(edit);
  });
  // A new word goes to the place of the blanks beside it: one change and not several that touch each other.
  const joined = []; for (const edit of edits) { const last = joined.at(-1); if (last && last.end === edit.start && (edit.start === edit.end || last.isNew)) { last.end = edit.end; last.text += edit.text; last.isNew = true; } else joined.push({ ...edit, isNew: edit.start === edit.end }); }
  let done = joined.map(({ start, end, text: own }) => ({ start, end, text: own })); if (doubts?.length && done.length) { const own = parts.filter(part => part.kind === 'statement'), { edits: left, doubted } = settled(text, done, own, doubts.filter(item => item !== dialect), modes); done = left; for (const at of doubted) skipped.push({ start: own[at].start, end: own[at].end, reason: 'doubt' }); skipped.sort((a, b) => a.start - b.start); }
  return { text: apply(text, done), edits: done, skipped };
}

/** A text or a comment without its end: what stands before that statement is laid out, as long as nobody can take a text for words because its quote is missing further above. From a statement on that cannot be read, or whose quoted texts have several lines or touch a word, nothing is changed. */
function beforeOpen(text, { tokens, comments }, { dialect, modes, from, to, ...more }) {
  const open = Math.max(tokens.at(-1)?.start ?? 0, comments.at(-1)?.start ?? 0), { statements, tokens: signs } = parseScript(text.slice(0, open), { dialect, ...modes }); let end = 0;
  const isDoubtful = ({ kind, start, end }) => (kind === 'string' || kind === 'name') && (text.slice(start, end).includes('\n') || /\w/u.test(text[start - 1] ?? '') || /\w/u.test(text[end] ?? ''));
  for (const [index, statement] of statements.entries()) {
    const sign = signs[statement.to], isEnded = sign?.kind === 'end' || sign?.value === ';'; if (!statement.tree || statement.tree.kind === 'unknown' || !isEnded && index === statements.length - 1) break;
    if (signs.slice(statement.from, statement.to).some(isDoubtful)) break; end = isEnded ? sign.start + text.slice(sign.start, sign.end).trimEnd().length : signs[statement.to - 1].end;
  }
  const skipped = { start: end + /^\s*/u.exec(text.slice(end))[0].length, end: text.length, reason: 'open' }; if (!end || from >= end) return { text, edits: [], skipped: [skipped] };
  const done = layoutPlain(text.slice(0, end), { ...more, dialect, modes, from, to: Math.min(to, end) }); return { text: done.text + text.slice(end), edits: done.edits, skipped: [...done.skipped, skipped] };
}

/** In PostgreSQL a question mark can be a part of an operator, so a sign that touches one stays as it is written: a=? */
function touching(leaves) {
  for (let at = 2; at < leaves.length; at++) { const leaf = leaves[at], sign = leaves[at - 1]; if (leaf.text !== '?' || leaf.start > sign.end || sign.token?.kind !== 'symbol' || !/^[^\s\w(),;.:[\]{}]+$/u.test(sign.text)) continue; leaf.gap = GAPS.NONE; if (sign.start === leaves[at - 2].end) sign.gap = GAPS.NONE; }
}

/** Whether a statement is a line for SQL*Plus: what is behind PROMPT is printed as it stands. */
const isCommand = ({ tree }, first, dialect) => tree?.isLine && tree.word !== 'SET' && tree.word !== 'SHOW' || dialect === 'oracle' && tree?.kind === 'call-statement' && first.upper.startsWith('EXEC');

/** Views, routines, triggers and packages: the comment before one belongs to it. */
const isOwner = tree => tree?.kind === 'create-view' && !tree.materialized || tree?.kind === 'create-routine' && tree.what !== 'EVENT' || tree?.kind === 'create-trigger' || tree?.kind === 'package';
/** ALTER VIEW and the like, whose first line the original puts one step to the right of the comment before it. */
const isAltered = (tokens, from) => tokens[from]?.upper === 'ALTER' && /^(?:VIEW|FUNCTION|TRIGGER|PACKAGE)$/u.test(tokens[tokens[from + 1]?.upper === 'EVENT' ? from + 2 : from + 1]?.upper);
/** The column where the last part begins if it is a statement behind a comment on the same line. */
function startOf(text, parts) {
  const at = parts.length - 1, part = parts[at], note = parts[at - 1]; if (note?.kind !== 'comment' || !text.startsWith('/*', note.start) || breaksOf(text, note.end, part.start) || parts[at - 2]?.kind === 'comment') return 0; const own = text.slice(note.start, note.end), line = own.lastIndexOf('\n'), blanks = Math.min(1, part.start - note.end); if (line >= 0) return own.length - line - 1 + blanks;
  const last = parts[at - 2], end = last?.kind === 'semicolon' ? parts[at - 3] : last, before = !last || breaksOf(text, last.end, note.start) || !end?.edits ? 0 : end.to + (end === last ? 0 : 1) + Math.min(1, note.start - last.end); return before + own.length + blanks;
}

module.exports = { layout };
