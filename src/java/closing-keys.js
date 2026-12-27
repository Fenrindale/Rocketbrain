'use strict';

// A typed } lays out the block that it closes, as IntelliJ IDEA 2026.3 does with "Reformat block on typing '}'" of Settings | Editor |
// General | Smart Keys. The editor has put the brace under the line that the head of the block begins on
// (desktop/workbench/rocketbrainSmartKeys.ts); here the formatter of Java lays out what stands between the braces, with the
// code style of the project, and nothing outside them changes. The comments between them keep their words and lines. Without the
// engine, or when it takes too long, the block stays as it was typed.

const COMMAND = 'rocketbrain.java.reformatClosedBlock', SETTING = 'reformatBlockOnBrace', LONGEST = 1024 * 1024, PATIENCE = 1500;

/** Whether a backslash takes the sign at a place for itself: one that is itself behind a backslash does not. */
const isEscaped = (text, at) => { let from = at; while (text[from - 1] === '\\') from--; return (at - from) % 2 === 1; };

/**
 * Whether a comment runs into the next one, so that it was never closed. The slash and star of a path begin none, and none begins
 * between lines that all have their star. A comment with nothing on its first line may just have been begun above some code: there one
 * right behind a word counts as well, when it is closed on its own line.
 */
const runsOn = comment => (/(?<![\p{L}\p{N}*/.])\/\*/u.test(comment.slice(2)) || /^\/\*+[^\S\n]*\n[\s\S]*\/\*[^\n]*$/u.test(comment)) && !/^[^\n]*(?:\n[^\S\n]*\*[^\n]*)+$/u.test(comment);

/**
 * The comment, string or text block that begins at a place: its kind, where it ends, and whether a caret at that end still stands in it, as
 * behind a line comment and behind what was never closed. A comment that was never closed ends with its line, and so does a string, so that
 * half-typed code stays readable. Nothing when something else begins there.
 */
function textFrom(text, at) {
  const lineEnd = () => { const end = text.indexOf('\n', at); return end < 0 ? text.length : end; }, char = text[at];
  if (text.startsWith('//', at)) return { kind: 'comment', end: lineEnd(), isOpen: true };
  if (text.startsWith('/*', at)) { const end = text.indexOf('*/', at + 2), isOpen = end < 0 || runsOn(text.slice(at, end + 2)); return { kind: 'comment', end: isOpen ? lineEnd() : end + 2, isOpen }; }
  if (text.startsWith('"""', at)) { let end = text.indexOf('"""', at + 3); while (end > 0 && isEscaped(text, end)) end = text.indexOf('"""', end + 1); return { kind: 'text', end: end < 0 ? text.length : end + 3, isOpen: end < 0 }; }
  if (char !== '"' && char !== '\'') return undefined;
  let end = at + 1; while (end < text.length && text[end] !== char && text[end] !== '\n') end += text[end] === '\\' ? 2 : 1;
  const isOpen = text[end] !== char; return { kind: 'string', end: Math.min(text.length, isOpen ? end : end + 1), isOpen };
}
const BEGINS = /\/[/*]|["']/gu;
/** What a place stands in: 'doc' for a documentation comment, 'comment', 'string', 'text' for a text block, or nothing in code. */
function textAround(text, offset) {
  BEGINS.lastIndex = 0;
  for (let found; (found = BEGINS.exec(text)) && found.index < offset;) {
    const { kind, end, isOpen } = textFrom(text, found.index); if (offset < end || isOpen && offset === end) return /^\/\*\*(?!\/)/u.test(text.slice(found.index, found.index + 4)) ? 'doc' : kind;
    BEGINS.lastIndex = end;
  }
  return undefined;
}

/** The words, signs and comments of a text. */
function partsOf(text) {
  const found = [];
  for (let at = 0; at < text.length;) {
    const start = at, char = text[at], own = '/"\''.includes(char) ? textFrom(text, at) : undefined; let kind = own?.kind ?? 'sign';
    if (/\s/u.test(char)) { at++; continue; }
    if (own) at = own.end;
    else if (/[\p{L}\p{N}_$]/u.test(char)) { kind = 'word'; while (/[\p{L}\p{N}_$]/u.test(text[at] ?? '')) at++; }
    else at++;
    // The blanks at the end of its line are no part of a comment.
    const value = kind === 'comment' ? text.slice(start, at).trimEnd() : text.slice(start, at); found.push({ kind, start, end: start + value.length, value });
  }
  return found;
}
/** The words and signs of a text without its comments. */
const codeOf = text => partsOf(text).filter(part => part.kind !== 'comment');

/** The partner of every bracket. One that was never closed doesn't keep the braces around it from theirs. */
function partners(code) {
  const pairs = new Map(), open = [];
  code.forEach((token, index) => {
    if (token.kind !== 'sign') return;
    if ('([{'.includes(token.value)) { open.push(index); return; }
    if (!')]}'.includes(token.value)) return;
    const wanted = '([{'[')]}'.indexOf(token.value)];
    while (open.length && code[open.at(-1)].value !== wanted && (token.value === '}' || code[open.at(-1)].value !== '{')) open.pop();
    if (open.length && code[open.at(-1)].value === wanted) { const from = open.pop(); pairs.set(from, index); pairs.set(index, from); }
  });
  return pairs;
}

/** Whether a brace holds the values of an array or of an annotation. */
function holdsValues(code, pairs, brace) {
  const is = (index, value) => code[index]?.kind === 'sign' && code[index].value === value;
  if (is(brace - 1, '=') || is(brace - 1, ']')) return true;
  if (!is(brace - 1, ',') && !is(brace - 1, '{') && !is(brace - 1, '(')) return false;
  let up = brace - 1;
  for (; up >= 0; up--) { const { kind, value } = code[up]; if (kind !== 'sign') continue; if (')]}'.includes(value)) up = pairs.get(up) ?? up; else if ('([{'.includes(value)) break; }
  return up >= 0 && (is(up, '{') && holdsValues(code, pairs, up) || is(up, '(') && is(up - 2, '@'));
}

/**
 * The blocks that the braces before some places close: each from behind what stands before its { to behind its }. A brace counts when it
 * begins its line and closes statements or members, not the values of an array. A block inside another one is laid out with it.
 */
function closedBlocks(text, offsets) {
  const code = codeOf(text), pairs = partners(code), closing = new Map(), found = [];
  code.forEach((token, index) => { if (token.kind === 'sign' && token.value === '}') closing.set(token.end, index); });
  for (const offset of new Set(offsets)) {
    const open = pairs.get(closing.get(offset)); if (open === undefined || holdsValues(code, pairs, open)) continue;
    if (text.slice(text.lastIndexOf('\n', offset - 2) + 1, offset - 1).trim()) continue;
    found.push({ from: open ? code[open - 1].end : code[open].start, to: offset });
  }
  let end = -1;
  return found.sort((a, b) => a.from - b.from || b.to - a.to).filter(block => { const isOuter = block.to > end; if (isOuter) end = block.to; return isOuter; });
}

/** The one piece of a text that a change replaces. The two signs of a Windows line end stay together. */
function changedPiece(before, after) {
  let head = 0, tail = 0; while (head < before.length && head < after.length && before[head] === after[head]) head++;
  while (tail < before.length - head && tail < after.length - head && before.at(-1 - tail) === after.at(-1 - tail)) tail++;
  if (head && before[head - 1] === '\r') head--; if (tail && before.at(-1 - tail) === '\r') tail--;
  return { start: head, end: before.length - tail, text: after.slice(head, after.length - tail) };
}

/** What the parts of a text say apart from its blanks and line ends: its words, its signs and the lines of its comments. */
const saidIn = parts => parts.map(part => part.value.split(/\r?\n/u).map(line => part.kind === 'comment' ? line.trim() : line).join('\n')).join('\n');
/**
 * The parts of a laid out text that were there before: all but the braces that the settings of "Force braces" put around a statement. Nothing when the code says something else. They are looked
 * for from the end, where the last of several braces is the old one, and a comment tells on which side of it a brace stands.
 */
function keptParts(before, made) {
  const own = piece => piece.value.replace(/\r\n/gu, '\n'), was = partsOf(before), now = partsOf(made), kept = []; let at = was.length - 1, hasComment = false, open = 0;
  for (const part of now.reverse()) {
    if (part.kind === 'comment') { kept.push(part); hasComment = true; continue; }
    if (hasComment) while (was[at]?.kind === 'comment') at--;
    if (was[at] && was[at].kind === part.kind && own(was[at]) === own(part)) { kept.push(part); at--; hasComment = false; } else if (part.kind !== 'sign' || part.value !== '{' && part.value !== '}') return undefined; else open += part.value === '{' ? 1 : -1;
  }
  while (was[at]?.kind === 'comment') at--; return at < 0 && !open ? kept.reverse() : undefined;
}
/** How many letters stand before each of some comments and behind the last, without the stars and slashes that a formatter puts in. */
const lettersBefore = comments => { let sum = 0; return [0, ...comments.map(comment => sum += comment.value.replace(/[\s/*]+/gu, '').length)]; };

/**
 * A laid out text with its comments as they were: a formatter breaks the long lines of a comment and joins the short ones. A comment
 * goes where the formatter put it, and its later lines keep their distance to the first one. Nothing when the formatter left one out
 * or wrote one of its own. lead: what stands before the text on its line; widthOf: how wide a piece of a line is; moved: a line that
 * goes some columns to the right.
 */
function withComments(before, made, { lead, widthOf, moved, eol }) {
  const was = partsOf(before), now = keptParts(before, made), lastLine = (line, piece) => { const from = piece.lastIndexOf('\n') + 1; return from ? piece.slice(from) : line + piece; };
  // Only the line that is being written is looked at again: a long text would be read once for every comment.
  let text = '', written = lead, at = 0, next = 0; const write = piece => { text += piece; written = lastLine(written, piece); };
  for (let from = 0; from < was.length; from++, next++) {
    const old = [], there = []; while (was[from]?.kind === 'comment') old.push(was[from++]); while (now[next]?.kind === 'comment') there.push(now[next++]);
    const wanted = lettersBefore(old), given = lettersBefore(there), isSame = wanted.at(-1) === given.at(-1); if (isSame ? !old.length !== !there.length : old.length !== there.length) return undefined;
    given.pop(); let last = -1, move = 0, above;
    old.forEach((comment, index) => {
      // It begins where as many letters stand before it. One that was joined to the comment before it goes under that when both have a
      // line of their own; else it keeps its distance to it.
      const own = isSame && index ? given.indexOf(wanted[index], last + 1) : index, gap = index ? before.slice(old[index - 1].end, comment.start) : '', from = gap.lastIndexOf('\n') + 1, blanks = gap.slice(from); if (own >= 0) last = own;
      write(own >= 0 ? made.slice(own ? there[own - 1].end : at, there[own].start) : from ? gap.slice(0, from) + moved(blanks, above === undefined ? move : above - widthOf(blanks)) : gap);
      const column = widthOf(written); above = written.trim() ? undefined : column; move = column - widthOf(lastLine(lead, before.slice(0, comment.start)));
      write(comment.value.split(/\r?\n/u).map((line, row) => row && move && line.trim() ? moved(line, move) : line).join(eol));
    });
    const end = now[next]?.end ?? made.length; write(made.slice(there.at(-1)?.end ?? at, end)); at = end;
  }
  return text;
}

/**
 * A closed block as the formatter made it, as one change of the text, or nothing when it is as it should be. Only the blanks and line
 * ends between the braces may differ, and the braces that the settings force around a statement, but no comment. The engine counts the depth of a line from the top of the file, while the brace
 * stands under the line that the head of the block begins on: so the lines move together to where the brace is. The lines of a text
 * block stay as they are.
 */
function laidOut(text, block, edits, { tabSize = 4, insertSpaces = true } = {}) {
  const inside = edits.filter(edit => edit.start >= block.from && edit.start <= edit.end && edit.end <= block.to && edit.start < block.to).sort((a, b) => a.start - b.start || a.end - b.end);
  if (!inside.length || inside.some((edit, index) => index && edit.start < inside[index - 1].end)) return undefined;
  const eol = text.includes('\r\n') ? '\r\n' : '\n', before = text.slice(block.from, block.to), lead = text.slice(text.lastIndexOf('\n', block.from - 1) + 1, block.from);
  const blanksOf = line => /^[ \t]*/u.exec(line)[0], widthOf = piece => { let width = 0; for (const char of piece) width += char === '\t' ? tabSize - width % tabSize : 1; return width; };
  // A line keeps tabs when it has them; one that began at the margin takes what the editor writes.
  const moved = (line, move) => { const blanks = blanksOf(line), width = Math.max(0, widthOf(blanks) + move), withTabs = blanks.includes('\t') || !insertSpaces && widthOf(blanks) < tabSize; return (withTabs ? '\t'.repeat(Math.floor(width / tabSize)) + ' '.repeat(width % tabSize) : ' '.repeat(width)) + line.slice(blanks.length); };
  let made = '', at = block.from; for (const edit of inside) { made += text.slice(at, edit.start) + edit.text; at = edit.end; }
  made = (made + text.slice(at, block.to)).replace(/\r?\n/gu, eol); if (!made.endsWith('}') || !keptParts(before, made)) return undefined;
  made = withComments(before, made, { lead, widthOf, moved, eol }); const kept = made && keptParts(before, made); if (!kept || saidIn(kept) !== saidIn(partsOf(before))) return undefined;
  const lines = made.split(eol), last = lines.length - 1;
  if (last > 0 && lines[last].trim() === '}') {
    const own = blanksOf(text.slice(text.lastIndexOf('\n', block.to - 1) + 1, block.to)), move = widthOf(own) - widthOf(blanksOf(lines[last])), texts = move ? codeOf(made).filter(token => token.kind === 'text') : [];
    let start = 0;
    lines.forEach((line, index) => {
      const from = start; start += line.length + eol.length; if (move && index && line.trim() && !texts.some(token => token.start < from && from < token.end)) lines[index] = moved(line, move);
    });
    lines[last] = `${own}}`; made = lines.join(eol);
  }
  if (made === before) return undefined;
  const piece = changedPiece(before, made); return { start: block.from + piece.start, end: block.from + piece.end, text: piece.text };
}

/** What comes of some work within a time, or nothing: after a failure too. */
const inTime = (work, limit) => new Promise(resolve => {
  const timer = setTimeout(resolve, limit), done = value => { clearTimeout(timer); resolve(value); };
  Promise.resolve(work).then(done, () => done(undefined));
});

/**
 * The command that the editor runs behind a typed }: the closed block of every caret is laid out. format: asks the formatter for the
 * changes of a range (the engine's, through the range formatting of the editor); patience: how long it may take.
 */
function registerClosingKeys(vscode, { format, patience = PATIENCE } = {}) {
  const ask = format ?? ((document, range, options) => vscode.commands.executeCommand('vscode.executeFormatRangeProvider', document.uri, range, options));
  async function layOut() {
    const editor = vscode.window.activeTextEditor, document = editor?.document;
    if (document?.languageId !== 'java' || editor.selections.some(item => !item.isEmpty) || vscode.workspace.getConfiguration('rocketbrain.java', document).get(SETTING, true) === false) return false;
    const text = document.getText(), blocks = text.length > LONGEST ? [] : closedBlocks(text, editor.selections.map(item => document.offsetAt(item.active))); if (!blocks.length) return false;
    const size = [editor.options.indentSize, editor.options.tabSize].find(value => typeof value === 'number') ?? 4, options = { tabSize: size, insertSpaces: editor.options.insertSpaces !== false };
    const range = (start, end) => new vscode.Range(document.positionAt(start), document.positionAt(end));
    const answers = await Promise.all(blocks.map(block => inTime(ask(document, range(block.from, block.to), options), patience)));
    // What was typed behind the last brace in the meantime doesn't matter; a change before it does.
    const end = blocks.at(-1).to; if (vscode.window.activeTextEditor !== editor || document.getText().slice(0, end) !== text.slice(0, end)) return false;
    const changes = blocks.map((block, index) => laidOut(text, block, (answers[index] ?? []).map(edit => ({ start: document.offsetAt(edit.range.start), end: document.offsetAt(edit.range.end), text: edit.newText })), options)).filter(Boolean);
    if (!changes.length) return false;
    // A step of its own: undo takes the layout back and leaves the brace.
    return editor.edit(builder => { for (const change of changes) builder.replace(range(change.start, change.end), change.text); }, { undoStopBefore: true, undoStopAfter: true });
  }
  return vscode.commands.registerCommand(COMMAND, () => layOut().catch(() => false));
}

module.exports = { COMMAND, changedPiece, closedBlocks, codeOf, laidOut, partners, registerClosingKeys, textAround };
