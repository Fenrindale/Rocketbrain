'use strict';

const { CHOICES, SECTION, byField } = require('./code-style');
const { codeStyleOf, configOf, layoutStyleOf } = require('./code-style-vscode');
const { noteAnswer, noteFailure } = require('./engine-client');
const { JavaLayout, applyEdits } = require('./java-layout');

// Reformat Code for Java as the editor and the rest of the program ask for it: the settings that count for a file, the changes as small as they can be, and the formatter of the Java engine
// where the layout of our own cannot answer. docs/desktop-05030-java-layout.md

const PREVIEW = `${SECTION}.preview`, DROP = 'rocketbrain.java.dropLineBreaks', MOST = 2500 * 1024, METHODS = { all: 'textDocument/formatting', part: 'textDocument/rangeFormatting' };
/**
 * An option of the editor's commands for formatting, for whoever only wants to know how far the lines are indented (src/desktop-reindent-lines.js): no line comes, goes or is taken apart, no
 * word changes, and the indents that come with it count for a whole file as well.
 */
const INDENT_ONLY = 'isIndentOnly', STILL = Object.freeze({ ...Object.fromEntries([...byField].filter(([, row]) => [CHOICES.wrap, CHOICES.wrapKeyword, CHOICES.force].includes(row.choices)).map(([field]) => [field, 0])),
  KEEP_LINE_BREAKS: true, RIGHT_MARGIN: 1000, ENABLE_JAVADOC_FORMATTING: false, LINE_COMMENT_ADD_SPACE_ON_REFORMAT: false });

/** The most signs of the code before that a change may take away to be laid out: one that takes more writes a whole class or file anew, with code in it that nobody asked about. */
const REPLACED = 4000;
/** Stands in the empty line of the caret while the lines around it are laid out, which would take the blanks of that line away. */
const HOLD = '/**/';
/** Whether a place in a text has blanks before it and nothing else in its line. */
function isWaiting(text, place) {
  const start = text.lastIndexOf('\n', place - 1) + 1, end = text.indexOf('\n', place);
  return place > start && /^[ \t]+\r?$/u.test(text.slice(start, end < 0 ? text.length : end));
}

/** Lay out the blank line as a line of code. Only edits strictly outside the temporary comment can go back to the editor. */
async function layAtCaret(lay, text, { style, ranges, signal }, caret) {
  if (!ranges.some(([from, to]) => from <= caret && caret <= to) || !isWaiting(text, caret)) {
    return lay(text, { style, ranges, signal });
  }
  const behind = caret + HOLD.length, marked = text.slice(0, caret) + HOLD + text.slice(caret);
  const shifted = ranges.map(([from, to]) => [from > caret ? from + HOLD.length : from, to >= caret ? to + HOLD.length : to]);
  const edits = await lay(marked, { style, ranges: shifted, signal });
  let at = caret;
  const found = [];
  for (const edit of edits) {
    if (edit.end <= caret) {
      at += edit.text.length - (edit.end - edit.start);
      found.push(edit);
    } else if (edit.start >= behind) {
      found.push({ ...edit, start: edit.start - HOLD.length, end: edit.end - HOLD.length });
    } else return [];
  }
  // If a style joins the line to its neighbours, keep the original insertion and its caret.
  return isWaiting(applyEdits(text, found), at) ? found : [];
}
/** Behind this time code is written as it was made. */
const PATIENCE = 3000;

/** A change without what stays as it is at its beginning and its end. A line end of two signs is never taken apart. */
function smallest(text, { start, end, text: own }) {
  const old = text.slice(start, end), most = Math.min(old.length, own.length); let head = 0, tail = 0;
  while (head < most && old[head] === own[head]) head++; if (head && old[head - 1] === '\r') head--;
  while (tail < most - head && old.at(-1 - tail) === own.at(-1 - tail)) tail++; if (tail && old.at(-tail) === '\n' && (old.at(-1 - tail) === '\r' || own.at(-1 - tail) === '\r')) tail--;
  return { start: start + head, end: end - tail, text: own.slice(head, own.length - tail) };
}

/**
 * The layout of Java for the window. engine: () => that of the desktop app; storage: a folder for the compiled classes; today: (document, range, options, token) => the edits of the Java engine,
 * asked when the layout fails; create: the process.
 */
function createJavaLayouts(vscode, { engine, storage, output, today, create = options => new JavaLayout(options) }) {
  let layout, dropping, isDisposed = false; const process = () => layout ??= create({ engine, storage }), note = text => output?.appendLine?.(text);

  const signalOf = token => { if (!token) return undefined; const stop = new AbortController(); if (token.isCancellationRequested) stop.abort(Error('Nobody waits for the layout any more.')); token.onCancellationRequested?.(() => stop.abort(Error('Nobody waits for the layout any more.'))); return stop.signal; };
  /** The changes [{ start, end, text }] that lay out a text. */
  async function lay(text, { style, ranges, keepsLines, signal } = {}) {
    if (isDisposed) throw Error('The layout was closed.'); if (text.length > MOST) throw Error('The text is too long to be laid out.');
    return (await process().layout(text, { style, ranges, keepsLines, signal })).map(edit => smallest(text, edit)).filter(edit => edit.end > edit.start || edit.text);
  }
  /** The changes that lay out a document, or the parts [start, end] of it. text: what it will be, when it isn't yet. */
  async function changesOf(document, { ranges, options, text = document.getText(), signal } = {}) {
    // Somebody who chose everything means the file.
    const isWhole = !ranges || ranges.length === 1 && ranges[0][0] === 0 && ranges[0][1] === text.length, isStill = options?.[INDENT_ONLY] === true, style = layoutStyleOf(vscode, document, { options, isWhole: isWhole && !isStill, config: configOf(vscode, document, note) });
    // The box of the window Reformat File counts for one layout of the text that was there.
    const isDropped = !isStill && dropping?.document === document && dropping.version === document.version; if (isDropped) dropping = undefined;
    return lay(text, { style: isStill ? { ...style, ...STILL } : isDropped ? { ...style, KEEP_LINE_BREAKS: false } : style, ranges: isWhole ? undefined : ranges, keepsLines: isStill || undefined, signal });
  }

  async function provide(document, ranges, options, token) {
    const method = ranges ? METHODS.part : METHODS.all, { version } = document;
    try {
      const parts = ranges?.map(range => [document.offsetAt(range.start), document.offsetAt(range.end)]).sort((a, b) => a[0] - b[0]), found = await changesOf(document, { ranges: parts, options, signal: signalOf(token) });
      if (token?.isCancellationRequested || document.isClosed || document.version !== version) return undefined; noteAnswer(method, document.uri);
      const edits = found.map(({ start, end, text }) => new vscode.TextEdit(new vscode.Range(document.positionAt(start), document.positionAt(end)), text));
      // The editor counts places with the line ends that there are, so others come in a step of their own.
      const ends = !ranges && !edits.length && { lf: vscode.EndOfLine.LF, crlf: vscode.EndOfLine.CRLF }[configOf(vscode, document)?.settings.end_of_line]; if (ends && ends !== document.eol) edits.push(vscode.TextEdit.setEndOfLine(ends));
      return edits;
    } catch (error) {
      if (isDisposed || token?.isCancellationRequested || document.isClosed || document.version !== version) return undefined;
      note(`Layout of Java: ${error.message}`); const all = []; let isDone = false;
      for (const range of ranges ?? [undefined]) { const edits = await today?.(document, range, options, token); if (edits) { all.push(...edits); isDone = true; } }
      // Nobody else is there to lay it out, and the editor says nothing where it gets no answer.
      if (!isDone && !noteFailure(method, document.uri, error.message)) void vscode.window.showErrorMessage?.(error.message); return all;
    }
  }

  /**
   * Changes [{ start, end, text }] of a document that bring new code, with that code laid out as Reformat Code would do it: what stands around it stays as it is. document: one, or { uri, languageId };
   * before: its text; isOwn: the code comes from makers of our own, which write as the usual settings want it. Answers { changes, placeOf }: placeOf(offset) moves a place in the text that the
   * changes as they were given make. caret: such a place, for somebody who goes on writing there: its line gets the depth of code when it is empty. Where nothing can be laid out, now or in time,
   * they stay as they are.
   */
  async function withLayout(document, given, { before = document.getText(), isOwn = false, caret } = {}) {
    const same = { changes: given, placeOf: offset => offset }, list = given.map(change => ({ ...change, inner: [] })), sorted = [...list].sort((a, b) => a.start - b.start || a.end - b.end); let moved = 0;
    for (const [index, change] of sorted.entries()) { if (index && sorted[index - 1].end > change.start) return same; change.at = change.start + moved; moved += change.text.length - (change.end - change.start); }
    const ranges = sorted.flatMap(change => { const { start, end, text } = smallest(before, change), from = change.at + start - change.start; return /[^\w$.\s]|\S\s+\S/u.test(text) && end - start <= REPLACED ? [[from, from + text.length]] : []; });
    if (!ranges.length || isDisposed || document.languageId !== 'java' || vscode.workspace.isTrusted === false) return same;
    try {
      if (isOwn && !Object.keys(codeStyleOf(vscode, document)).length) return same;
      const style = layoutStyleOf(vscode, document, { isWhole: false, config: configOf(vscode, document, note) });
      const found = await layAtCaret(lay, applyEdits(before, sorted), { style, ranges, signal: AbortSignal.timeout(PATIENCE) }, caret);
      for (const edit of found) if (ranges.some(([start, end]) => edit.start >= start && edit.end <= end)) sorted.find(({ at, text }) => edit.start >= at && edit.end <= at + text.length).inner.push(edit);
      return { changes: list.map(({ start, end, text, at, inner }) => ({ start, end, text: applyEdits(text, inner.map(edit => ({ ...edit, start: edit.start - at, end: edit.end - at }))) })),
        placeOf(offset) { let place = offset; for (const { inner } of sorted) for (const { start, end, text } of inner) if (end <= offset) place += text.length - (end - start); else if (start < offset) place += Math.min(0, text.length - (offset - start)); return place; } };
    } catch (error) { note(`Layout of Java: ${error.message}`); return same; }
  }
  /** An action of the engine with what it writes into open files laid out. */
  async function laidAction(action) {
    for (const [uri, edits] of action?.edit?.entries?.() ?? []) {
      const document = vscode.workspace.textDocuments.find(item => !item.isClosed && String(item.uri) === String(uri)), isText = edits.every(edit => edit.range && typeof edit.newText === 'string'); if (!document || !isText) continue;
      const text = document.getText(), given = edits.map(edit => ({ start: document.offsetAt(edit.range.start), end: document.offsetAt(edit.range.end), text: edit.newText })), { changes } = await withLayout(document, given);
      // Setting edits adds them to those that are there.
      if (changes === given || document.getText() !== text) continue; action.edit.set(uri, undefined); action.edit.set(uri, edits.map((edit, index) => changes[index].text === edit.newText ? edit : new vscode.TextEdit(edit.range, changes[index].text)));
    }
    return action;
  }
  /** The next layout of the document takes no notice of the line breaks that it has. Without a document: none does. */
  const dropLineBreaks = document => { dropping = document && { document, version: document.version }; };
  return { changesOf, dropLineBreaks, laidAction, lay, provide, withLayout, dispose() { isDisposed = true; layout?.dispose(); } };
}

/** What the engine offers to the editor without its own layouts of a file and of parts of it. What it does while somebody types stays. */
const withoutLayouts = params => ({ ...params, registrations: params.registrations.filter(item => !Object.values(METHODS).includes(item.method) && item.method !== 'textDocument/rangesFormatting') });

/** Lays out Java instead of the engine as soon as the folder is trusted. Without a folder of the engine in the app nothing is registered and everything goes on as the engine does it. */
function registerJavaLayout(vscode, options) {
  const layouts = createJavaLayouts(vscode, options), drops = []; let isOn = false, isOver = false;
  function begin() {
    if (isOn || isOver || vscode.workspace.isTrusted === false) return; isOn = true;
    const selector = [{ language: 'java', scheme: 'file' }, { language: 'java', scheme: 'untitled' }];
    drops.push(vscode.languages.registerDocumentFormattingEditProvider(selector, { provideDocumentFormattingEdits: (document, how, token) => layouts.provide(document, undefined, how, token) }),
      vscode.languages.registerDocumentRangeFormattingEditProvider(selector, { provideDocumentRangeFormattingEdits: (document, range, how, token) => layouts.provide(document, [range], how, token),
        provideDocumentRangesFormattingEdits: (document, ranges, how, token) => layouts.provide(document, ranges, how, token) }));
  }
  drops.push(vscode.commands.registerCommand(DROP, (isWanted = true) => layouts.dropLineBreaks(isWanted ? vscode.window.activeTextEditor?.document : undefined)));
  // The page of the settings shows how a text of its own would look with what is chosen there.
  drops.push(vscode.commands.registerCommand(PREVIEW, async (text, style) => typeof text === 'string' && text.length < 100_000 ? applyEdits(text, await layouts.lay(text, { style })) : undefined));
  const trusted = vscode.workspace.onDidGrantWorkspaceTrust?.(begin); begin();
  return { ...layouts, get isOn() { return isOn; }, dispose() { isOver = true; trusted?.dispose(); for (const drop of drops) drop?.dispose?.(); layouts.dispose(); } };
}

module.exports = { DROP, INDENT_ONLY, PREVIEW, createJavaLayouts, registerJavaLayout, smallest, withoutLayouts };
