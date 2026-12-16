'use strict';

// Editor | General | Postfix Completion governs the postfix items the Java engine (JDT LS) offers after an expression and a dot,
// as it governs Rocketbrain's own Java templates (postfix-templates.js). The engine names some templates differently from the
// originals' list; each is matched to the row of the page that does the same thing. Rocketbrain's own templates already cover
// if, nn, null, for, var and not, so the engine's copies of those are left out and each template shows once.

const engineTemplates = new Map([
  ['assert', 'assert'], ['cast', 'cast'], ['else', 'else'], ['for', 'for'], ['fori', 'fori'], ['forr', 'forr'],
  ['format', 'format'], ['if', 'if'], ['nnull', 'nn'], ['null', 'null'], ['not', 'not'], ['opt', 'opt'], ['par', 'par'],
  ['sysout', 'sout'], ['sysouf', 'souf'], ['sysoutv', 'soutv'], ['syserr', 'serr'], ['throw', 'throw'], ['var', 'var'],
  ['while', 'while'],
]);
const ownTemplates = new Set(['if', 'nn', 'null', 'for', 'var', 'not']);
// The page rows the engine's templates turn into, besides Rocketbrain's own.
const engineRows = [...new Set([...engineTemplates.values()].filter(key => !ownTemplates.has(key)))];

const labelOf = item => typeof item?.label === 'string' ? item.label : item?.label?.label;

// The page row of an engine postfix item, or undefined for any other item: a snippet named after an engine template where the
// caret follows an expression, a dot and at most the word being typed.
function engineRow(vscode, document, position, item) {
  if (item?.kind !== vscode.CompletionItemKind.Snippet) return undefined;
  const key = engineTemplates.get(labelOf(item));
  if (!key) return undefined;
  const before = document.lineAt(position.line).text.slice(0, position.character);
  return /[\p{L}\p{N}_$)\]"'>]\s*\.[\p{L}\p{N}_$]*$/u.test(before) ? key : undefined;
}

// What the engine offers besides at a statement or among the members of a class. Rocketbrain's live templates (src/live-templates) and the
// keywords stand for these, so that a word shows once and Tab writes what the page Live Templates says.
const engineStatements = new Set(['sysout', 'syserr', 'systrace', 'foreach', 'fori', 'while', 'dowhile', 'if', 'ifelse', 'ifnull', 'ifnotnull', 'switch', 'try_catch',
  'try_resources', 'ctor', 'method', 'static_method', 'field', 'main', 'new', 'sout', 'serr', 'soutm', 'iter', 'psvm', 'System.out.println()', 'System.err.println()',
  'public static void main(String[] args)', 'io_println', 'io_print', 'void main()', 'iop', 'iopl']);

// settings: { enabled: boolean, disabled: string[] } from rocketbrain.java.postfixCompletion and postfixDisabled.
function filterJdtPostfix(vscode, document, position, result, settings) {
  const disabled = new Set(Array.isArray(settings?.disabled) ? settings.disabled : []);
  const keep = item => {
    const key = engineRow(vscode, document, position, item);
    if (!key) return item?.kind !== vscode.CompletionItemKind.Snippet || !engineStatements.has(labelOf(item));
    return settings?.enabled !== false && !ownTemplates.has(key) && !disabled.has(key);
  };
  if (Array.isArray(result)) return result.filter(keep);
  if (result && Array.isArray(result.items)) {
    const items = result.items.filter(keep);
    if (items.length !== result.items.length) result.items = items;
  }
  return result;
}

function postfixSettings(vscode) {
  const settings = vscode.workspace.getConfiguration?.('rocketbrain.java');
  return { enabled: settings?.get?.('postfixCompletion', true) !== false, disabled: settings?.get?.('postfixDisabled', []) || [] };
}

module.exports = { engineStatements, engineTemplates, engineRows, ownTemplates, engineRow, filterJdtPostfix, postfixSettings };
