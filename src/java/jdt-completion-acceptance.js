'use strict';

const { selectIn, writeStep } = require('../one-step-edit');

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
  const asked = Object.assign(Object.create(Object.getPrototypeOf(item)), item, { command: original }, context && { range: context.originalRange });
  const resolved = await resolve(asked, token);
  if (resolved) {
    // The resolved LSP item can be a different object. It still belongs to
    // this JDT provider, so mark it without changing unrelated providers.
    if (!resolved.command && original) resolved.command = original;
    markItem(vscode, context?.document, context?.position, resolved);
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

/**
 * The engine has one row for a class and writes the brackets of any of its constructors: `RuntimeException()` for one letter and
 * `RuntimeException(|)` for the next. The caret goes into empty brackets where another constructor takes something. A class that is not imported
 * yet has no constructors for the engine until its import is there, which takes up to a second for the first class of a package.
 */
async function intoBrackets(vscode, editor, pause) {
  const { document, selection: { active: { line, character } } } = editor, text = document.lineAt(line).text; if (text.slice(character - 2, character) !== '()') return;
  // What was typed behind the brackets since then, when it can only be an argument; undefined when something else happened. The line goes down when the import comes.
  const typed = () => {
    const { active, isEmpty } = editor.selection; if (vscode.window.activeTextEditor !== editor || document.isClosed || editor.selections.length !== 1 || !isEmpty) return undefined;
    const now = document.lineAt(active.line).text, end = character + now.length - text.length, words = now.slice(character, end);
    return end >= character && now === text.slice(0, character) + words + text.slice(character) && active.character >= character && active.character <= end && /^(?:$|[\p{L}\p{N}_$"'(!~-])/u.test(words) ? words : undefined;
  };
  for (let left = 15; left && typed() !== undefined; left--) {
    const inside = new vscode.Position(editor.selection.active.line, character - 1), help = await vscode.commands.executeCommand('vscode.executeSignatureHelpProvider', document.uri, inside), words = typed(); if (words === undefined) return;
    if (help?.signatures?.length) {
      if (!help.signatures.some(one => one.parameters?.length)) return; const now = document.getText(), place = document.offsetAt(new vscode.Position(editor.selection.active.line, character - 1)), end = place + 1 + words.length;
      // The bracket goes behind the letters, so they and a quote that the editor closed stay as they are. A letter that comes first makes another round.
      const written = words ? writeStep(vscode, editor, [{ start: place, end: place + 1, text: '' }, { start: end, end, text: ')' }], undefined, { text: now, stopBefore: false, stopAfter: false }) : selectIn(vscode, editor, now, [place, place]); if (await written) return;
    }
    await new Promise(done => { setTimeout(done, pause); });
  }
}

/** A call that was completed in front of brackets or letters gets the caret, or brackets, where the original has them. */
async function bracketsLater(vscode, about, bracketsAfter, { pause = 100 } = {}) {
  const editor = vscode.window.activeTextEditor; if (!about || editor?.document.languageId !== 'java' || editor.selections.length !== 1 || !editor.selection.isEmpty) return;
  if (about.isNew) return intoBrackets(vscode, editor, pause); if (!('call' in about)) return;
  const { active } = editor.selection, text = editor.document.lineAt(active.line).text; if (!/[\p{L}\p{N}_$]/u.test(text[active.character - 1] ?? '')) return;
  const fix = bracketsAfter(text, active.character, about.call); if (!fix) return;
  const from = editor.document.offsetAt(active), to = from + fix.move; await writeStep(vscode, editor, [{ start: from, end: from, text: fix.insert ?? '' }], [to, to], { within: [from, from], stopBefore: false, stopAfter: false });
}

/** Parameter Info opens a second after a call was completed and the caret still waits in its empty brackets, as in IntelliJ IDEA. */
function showParametersLater(vscode, { delay = 1000, later = setTimeout } = {}) {
  const document = vscode.window.activeTextEditor?.document;
  if (document?.languageId !== 'java' || vscode.workspace.getConfiguration('editor', document).get('parameterHints.enabled', true) === false) return;
  later(() => {
    const editor = vscode.window.activeTextEditor;
    if (editor?.document !== document || document.isClosed || editor.selections.length !== 1 || !editor.selection.isEmpty) return;
    const { line, character } = editor.selection.active;
    if (/^\(\)$/u.test(document.lineAt(line).text.slice(Math.max(0, character - 1), character + 1))) void vscode.commands.executeCommand('editor.action.triggerParameterHints');
  }, delay);
}

module.exports = { bracketsLater, jdtCommand, showParametersLater, isMarked, markJdtCompletions, resolveJdtCompletion,
  runOriginalCompletionCommand };
