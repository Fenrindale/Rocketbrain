'use strict';

// A typed } lays out the block that it closes, as IntelliJ IDEA 2026.3 does with "Reformat block on typing '}'" of Settings | Editor |
// General | Smart Keys. The editor has put the brace under the line that opened the block (desktop/workbench/rocketbrainSmartKeys.ts);
// here the formatter of the Java engine lays out what stands between the braces, with the code style of the project, and nothing
// outside them changes. Without the engine, or when it takes too long, the block stays as it was typed.

const COMMAND = 'rocketbrain.java.reformatClosedBlock', SETTING = 'reformatBlockOnBrace', LONGEST = 1024 * 1024, PATIENCE = 1500;

/** The words and signs of a text without its comments. A string ends with its line at the latest, so that half-typed code stays readable. */
function codeOf(text) {
  const found = [];
  for (let at = 0; at < text.length;) {
    const start = at, char = text[at]; let kind = 'sign';
    if (/\s/u.test(char)) { at++; continue; }
    if (text.startsWith('//', at)) { const end = text.indexOf('\n', at); at = end < 0 ? text.length : end; continue; }
    if (text.startsWith('/*', at)) {
      // A comment that runs into the next one was never closed: it ends with its line.
      const end = text.indexOf('*/', at + 2), again = text.indexOf('/*', at + 2), line = text.indexOf('\n', at);
      at = end < 0 || again >= 0 && again < end ? line < 0 ? text.length : line : end + 2; continue;
    }
    if (text.startsWith('"""', at)) { kind = 'text'; let end = text.indexOf('"""', at + 3); while (end > 0 && text[end - 1] === '\\') end = text.indexOf('"""', end + 1); at = end < 0 ? text.length : end + 3; }
    else if (char === '"' || char === '\'') { kind = 'string'; at++; while (at < text.length && text[at] !== char && text[at] !== '\n') at += text[at] === '\\' ? 2 : 1; at = Math.min(text.length, text[at] === char ? at + 1 : at); }
    else if (/[\p{L}\p{N}_$]/u.test(char)) { kind = 'word'; while (/[\p{L}\p{N}_$]/u.test(text[at] ?? '')) at++; }
    else at++;
    found.push({ kind, start, end: at, value: text.slice(start, at) });
  }
  return found;
}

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

/**
 * A closed block as the formatter made it, as one change of the text, or nothing when it is as it should be. Only the blanks and line
 * ends between the braces may differ. The engine counts the depth of a line from the top of the file, while the brace stands under the
 * line that opened the block: so the lines move together to where the brace is. The lines of a text block stay as they are.
 */
function laidOut(text, block, edits, { tabSize = 4, insertSpaces = true } = {}) {
  const inside = edits.filter(edit => edit.start >= block.from && edit.start <= edit.end && edit.end <= block.to && edit.start < block.to).sort((a, b) => a.start - b.start || a.end - b.end);
  if (!inside.length || inside.some((edit, index) => index && edit.start < inside[index - 1].end)) return undefined;
  const eol = text.includes('\r\n') ? '\r\n' : '\n', before = text.slice(block.from, block.to), values = piece => codeOf(piece).map(token => token.value.replace(/\r\n/gu, '\n')).join('\n');
  let made = '', at = block.from; for (const edit of inside) { made += text.slice(at, edit.start) + edit.text; at = edit.end; }
  made = (made + text.slice(at, block.to)).replace(/\r?\n/gu, eol); if (!made.endsWith('}') || values(made) !== values(before)) return undefined;
  const lines = made.split(eol), last = lines.length - 1, blanksOf = line => /^[ \t]*/u.exec(line)[0], widthOf = blanks => { let width = 0; for (const char of blanks) width += char === '\t' ? tabSize - width % tabSize : 1; return width; };
  if (last > 0 && lines[last].trim() === '}') {
    const own = blanksOf(text.slice(text.lastIndexOf('\n', block.to - 1) + 1, block.to)), move = widthOf(own) - widthOf(blanksOf(lines[last])), texts = move ? codeOf(made).filter(token => token.kind === 'text') : [];
    let start = 0;
    lines.forEach((line, index) => {
      const from = start; start += line.length + eol.length; if (!move || !index || !line.trim() || texts.some(token => token.start < from && from < token.end)) return;
      // A line keeps tabs when it has them; one that began at the margin takes what the editor writes.
      const blanks = blanksOf(line), width = Math.max(0, widthOf(blanks) + move), withTabs = blanks.includes('\t') || !blanks && !insertSpaces;
      lines[index] = (withTabs ? '\t'.repeat(Math.floor(width / tabSize)) + ' '.repeat(width % tabSize) : ' '.repeat(width)) + line.slice(blanks.length);
    });
    lines[last] = `${own}}`; made = lines.join(eol);
  }
  if (made === before) return undefined;
  let head = 0, tail = 0; while (head < before.length && head < made.length && before[head] === made[head]) head++;
  while (tail < before.length - head && tail < made.length - head && before.at(-1 - tail) === made.at(-1 - tail)) tail++;
  // The two signs of a Windows line end stay together.
  if (head && before[head - 1] === '\r') head--; if (tail && before.at(-1 - tail) === '\r') tail--;
  return { start: block.from + head, end: block.to - tail, text: made.slice(head, made.length - tail) };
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

module.exports = { COMMAND, closedBlocks, codeOf, laidOut, partners, registerClosingKeys };
