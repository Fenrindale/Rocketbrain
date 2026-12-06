'use strict';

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
  if (!isMarked(item)) return resolve(item, token);
  const context = completionContexts.get(item);
  const original = item.command.arguments?.[0] || undefined;
  const markedRange = item.range;
  item.command = original;
  if (context) item.range = context.originalRange;
  try {
    const resolved = await resolve(item, token);
    if (resolved) {
      // The resolved LSP item can be a different object. It still belongs to
      // this JDT provider, so mark it without changing unrelated providers.
      if (!resolved.command && original) resolved.command = original;
      markItem(vscode, context?.document, context?.position, resolved);
    }
    return resolved;
  } finally {
    item.range = markedRange;
    if (!isMarked(item)) {
      item.command = { title: original?.title || 'Complete Java symbol', command: jdtCommand, arguments: [original || null] };
    }
  }
}

async function runOriginalCompletionCommand(vscode, original) {
  if (typeof original?.command !== 'string') return;
  return vscode.commands.executeCommand(original.command, ...(Array.isArray(original.arguments) ? original.arguments : []));
}

module.exports = { jdtCommand, isMarked, markJdtCompletions, resolveJdtCompletion,
  runOriginalCompletionCommand };
