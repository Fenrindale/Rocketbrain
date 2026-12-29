'use strict';

const { followSign, selectIn, writeStep } = require('../one-step-edit');
const { ownImports } = require('./optimize-imports-vscode');
const { FILL } = require('./anonymous-class');

const jdtCommand = 'rocketbrain.java.afterJdtCompletion';
const completionContexts = new WeakMap();

function isMarked(item) {
  return item?.command?.command === jdtCommand;
}

function markItem(vscode, document, position, item) {
  if (!item || isMarked(item)) return item;
  const range = item.range;
  if (document && position) completionContexts.set(item, { document, position, originalRange: range });
  const word = document?.getWordRangeAtPosition?.(position);
  // JDT may provide a single edit range. Preserve its starting point and
  // expose a distinct replacement end only for the same Java identifier.
  if (range?.start && range?.end && word?.start && word?.end &&
      range.start.line === position.line && range.end.line === position.line &&
      range.start.character === word.start.character &&
      range.start.character <= position.character &&
      range.end.character >= position.character &&
      word.end.line === position.line && word.end.character >= position.character) {
    const replaceEnd = range.end.character > position.character ? range.end :
      word.end.character > position.character ? word.end : range.end;
    item.range = {
      inserting: new vscode.Range(range.start, position),
      replacing: new vscode.Range(range.start, replaceEnd)
    };
  }
  item.command = {
    title: item.command?.title || 'Complete Java symbol',
    command: jdtCommand,
    arguments: [item.command || null]
  };
  return item;
}

function markJdtCompletions(vscode, document, position, result) {
  if (Array.isArray(result)) result.forEach(item => markItem(vscode, document, position, item));
  else result?.items?.forEach(item => markItem(vscode, document, position, item));
  return result;
}

async function resolveJdtCompletion(vscode, item, token, resolve) {
  // A keyword of ours: the engine knows nothing of it.
  if (item.isOwn) return item; if (!isMarked(item)) return resolve(item, token);
  const context = completionContexts.get(item);
  const original = item.command.arguments?.[0] || undefined, about = item.command.arguments?.[1];
  // The engine is asked about a copy that has its own command and range. The next letter can ask about the same row while this answer is
  // still out, and it must not find the row without its mark: the text of the engine would come back for it.
  const implement = original?.command === FILL && Array.isArray(original.arguments), engineCommand = implement ? original.arguments[0] ?? undefined : original;
  const asked = Object.assign(Object.create(Object.getPrototypeOf(item)), item, { command: engineCommand }, context && { range: context.originalRange });
  const resolved = await resolve(asked, token);
  if (resolved) {
    // The resolved LSP item can be a different object. It still belongs to
    // this JDT provider, so mark it without changing unrelated providers.
    if (implement) {
      // Keep our range (it can include existing arguments) and run the engine's
      // resolved command only after writing the missing methods.
      resolved.range = item.range;
      resolved.command = { ...original, arguments: [resolved.command ?? engineCommand ?? null, ...original.arguments.slice(1)] };
    } else if (!resolved.command && original) resolved.command = original;
    markItem(vscode, context?.document, context?.position, resolved);
    // The engine has an order of its own for the import of a class. In the wrong place it is still better than none.
    const { additionalTextEdits: imports } = resolved; if (context && imports?.length) resolved.additionalTextEdits = await ownImports(vscode, context.document, imports).catch(() => imports);
    // The list was shaped (completion-list.js): the engine knows nothing of that, and its own text would come back here.
    if (about) {
      resolved.command.arguments[1] = about; for (const key of ['insertText', 'sortText', 'filterText']) resolved[key] = item[key];
      if (about.blankAt !== undefined && !resolved.additionalTextEdits?.some(edit => edit.isBlankBelow)) resolved.additionalTextEdits = [...resolved.additionalTextEdits || [], Object.assign(vscode.TextEdit.insert(new vscode.Position(about.blankAt, 0), '\n'), { isBlankBelow: true })];
    }
  }
  return resolved;
}

async function runOriginalCompletionCommand(vscode, original) {
  if (typeof original?.command !== 'string') return;
  return vscode.commands.executeCommand(original.command, ...(Array.isArray(original.arguments) ? original.arguments : []));
}

/** The places of the brackets that a piece of code closes without having opened them. Those in quotes and behind // are none. */
function closersIn(code) {
  const found = []; let open = 0; for (const { 0: sign, index } of code.matchAll(/\/\/.*|"(?:[^"\\]|\\.)*"?|'(?:[^'\\]|\\.)*'?|[()]/gu)) if (sign === '(') open++; else if (sign === ')' && --open < 0) { found.push(index); open = 0; } return found;
}
/** The new objects of a document whose brackets wait for the constructors. */
const waiting = new WeakMap();
/**
 * The engine has one row for a class and writes the brackets of any of its constructors: `RuntimeException()` for one letter and
 * `RuntimeException(|)` for the next. The caret goes into empty brackets where another constructor takes something. A class that is not imported
 * yet has no constructors for the engine until its import is there, which takes up to a second for the first class of a package. An argument
 * that is typed until then is taken into the brackets, wherever the caret goes on. An object in the argument that waits as well comes first: the
 * next bracket that somebody types is its own.
 */
async function intoBrackets(vscode, editor, pause) {
  const { document } = editor, others = waiting.get(document) ?? []; waiting.set(document, others); for (const other of [...others]) await other.writing;
  const lineFrom = (text, offset) => /^[^\r\n]*/u.exec(text.slice(offset))[0], begun = document.getText(), start = document.offsetAt(editor.selection.active); if (begun.slice(start - 2, start) !== '()') return;
  const tail = lineFrom(begun, start), wanted = closersIn(tail).length, bracket = followSign(vscode, document, start - 1), own = { get at() { return bracket.at; }, writing: undefined }, wait = time => new Promise(done => { setTimeout(done, time); });
  /** What stands behind the brackets now, or undefined when that is no argument and what follows it. */
  const typed = () => {
    const place = bracket.at; if (place === undefined || vscode.window.activeTextEditor !== editor || document.isClosed || editor.selections.length !== 1) return undefined;
    const now = document.getText(), rest = lineFrom(now, place + 1), caret = document.offsetAt(editor.selection.active), closers = closersIn(rest), words = rest.endsWith(tail) ? rest.slice(0, rest.length - tail.length) : tail.startsWith(')') && closers.length ? rest.slice(0, closers[0]) : undefined;
    if (now.slice(place - 1, place + 1) !== '()' || words === undefined) return undefined; const found = { now, rest, words, place, caret, end: place + 1 + words.length, isClosed: closers.length > wanted };
    if (!words && !found.isClosed) return editor.selection.isEmpty && caret === place + 1 ? found : undefined;
    // In the line below the argument can go on.
    return /^(?:[\p{L}\p{N}_$"'(~)-]|!(?!=))/u.test(rest) && (found.isClosed || caret <= place + 1 + rest.length || /[\p{L}\p{N}_$"')\]]$/u.test(words)) ? found : undefined;
  };
  others.push(own);
  try {
    let takes = false, last = '';
    // Each letter that comes first makes another round, and so does a list that stands open.
    for (let left = 15, found; left && (found = typed()); left--) {
      if (!takes) {
        const help = await vscode.commands.executeCommand('vscode.executeSignatureHelpProvider', document.uri, document.positionAt(found.place)); if (!help?.signatures?.length) { await wait(pause); continue; }
        if (!help.signatures.some(one => one.parameters?.length)) return; takes = true; left = 2000; if (!(found = typed())) return;
      }
      const { now, rest, words, place, caret, end, isClosed } = found, isSame = rest === last || !words && !isClosed; last = rest;
      // Behind a ! the next sign tells whether an argument begins there. A list for the last letter opens a moment after it.
      if (isSame && words !== '!' && !others.some(other => other.at > place && other.at < end)) {
        const quiet = { text: now, stopBefore: false, stopAfter: false, isAfterList: true }, closing = { start: place, end: place + 1, text: '' };
        // Who has closed the brackets wrote the closing one. Otherwise it goes behind the letters, so they and a quote that the editor closed stay as they are. The next bracket was typed over for it then.
        const isTypedOver = caret > end && /^\)+$/u.test(now.slice(end, caret));
        own.writing = isClosed ? writeStep(vscode, editor, [closing], undefined, quiet) : words ? writeStep(vscode, editor, [closing, { start: end, end, text: ')' }], isTypedOver ? [caret - 1, caret - 1] : undefined, quiet) : selectIn(vscode, editor, now, [place, place]); if (await own.writing) return;
      }
      await wait(Math.min(pause, 15));
    }
  } finally { others.splice(others.indexOf(own), 1); bracket.dispose(); }
}

/** A call that was completed in front of brackets or letters gets the caret, or brackets, where the original has them. */
async function bracketsLater(vscode, about, bracketsAfter, { pause = 100 } = {}) {
  const editor = vscode.window.activeTextEditor; if (!about || editor?.document.languageId !== 'java' || editor.selections.length !== 1 || !editor.selection.isEmpty) return;
  if (about.isNew) return intoBrackets(vscode, editor, pause); if (!('call' in about)) return;
  const { active } = editor.selection, text = editor.document.lineAt(active.line).text; if (!/[\p{L}\p{N}_$]/u.test(text[active.character - 1] ?? '')) return;
  const fix = bracketsAfter(text, active.character, about.call); if (!fix) return;
  const from = editor.document.offsetAt(active), to = from + fix.move; await writeStep(vscode, editor, [{ start: from, end: from, text: fix.insert ?? '' }], [to, to], { within: [from, from], stopBefore: false, stopAfter: false });
}

/** Open Parameter Info only if the caret still waits at the completed call. */
function showParametersLater(vscode, { delay, later = setTimeout } = {}) {
  const editor = vscode.window.activeTextEditor, document = editor?.document;
  const enabled = () => vscode.workspace.getConfiguration('editor', document).get('parameterHints.enabled', true) !== false;
  if (document?.languageId !== 'java' || editor.selections.length !== 1 || !editor.selection.isEmpty || !enabled()) return;
  const { line, character } = editor.selection.active, version = document.version;
  if (document.lineAt(line).text.slice(Math.max(0, character - 1), character + 1) !== '()') return;
  const ms = delay ?? vscode.workspace.getConfiguration('rocketbrain.java', document).get('parameterInfoDelay', 1000);
  later(() => {
    if (vscode.window.activeTextEditor !== editor || document.isClosed || document.version !== version ||
        editor.selections.length !== 1 || !editor.selection.isEmpty || !enabled()) return;
    const at = editor.selection.active;
    if (at.line === line && at.character === character) void vscode.commands.executeCommand('editor.action.triggerParameterHints');
  }, Number.isInteger(ms) && ms >= 0 && ms <= 60000 ? ms : 1000);
}

module.exports = { bracketsLater, jdtCommand, showParametersLater, isMarked, markJdtCompletions, resolveJdtCompletion,
  runOriginalCompletionCommand };
