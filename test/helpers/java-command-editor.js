'use strict';

// A Java editor for command completion: the real providers of the commands and of the postfix templates over a text, with the caret where
// the text has a "|". A row is taken as the suggestController.ts of Code OSS takes it: how much its text overwrites is counted first, then
// come the edits of the row, then its text at the caret, and its command last.

const { registerJavaCommandCompletion } = require('../../src/java/command-completion-vscode');
const { registerJavaPostfixTemplates } = require('../../src/java/postfix-templates');
const { Position, Range, fakeDocument } = require('./fake-document');

/** Like in Code OSS, its ends are in order and it knows where the caret is. */
class Selection extends Range {
  constructor(anchor, active) { const isBack = active.isBefore(anchor); super(isBack ? active : anchor, isBack ? anchor : active); this.anchor = anchor; this.active = active; }
  get isEmpty() { return this.start.isEqual(this.end); }
}
/** What a snippet writes, and where the caret is: in the first field, else at $0. */
function expanded(snippet) {
  const found = {}; let text = ''; for (let at = 0; at < snippet.length;) { const field = /^\$(\d)|^\$\{(\d):([^}]*)\}/u.exec(snippet.slice(at)); if (field) { const index = Number(field[1] ?? field[2]); found[index] ??= [text.length, text.length + (field[3] ?? '').length]; text += field[3] ?? ''; at += field[0].length; } else { if (snippet[at] === '\\') at++; text += snippet[at++]; } }
  return { text, place: found[1] ?? found[0] ?? [text.length, text.length] };
}

/** What the host answers for the settings of the editor that are read here, where nobody set them. */
const DEFAULTS = { 'editor.autoClosingBrackets': 'languageDefined', 'editor.autoClosingQuotes': 'languageDefined' };

/**
 * Where the expressions end that the engine finds for a place (Types.at in runtime/java-inspections/Types.java). Behind a name and a closing
 * bracket it looks at the sign before the place, everywhere else at the one behind it: at size++| that is the semicolon, and nothing is found.
 */
const endAt = (text, at) => /[\p{L}\p{N}_$)\]]/u.test(text[at - 1] ?? '') && !/[\p{L}\p{N}_$"']/u.test(text[at] ?? '') ? at : at + 1;

/**
 * settings: by their whole names, those for one language under its name: { '[java]': { … } }. offers: what Alt+Enter has, or a function
 * of the text without dots. types: the expressions that end at a place, by the text before it. run: { command: what it does } for the
 * commands of others. It answers the lists and what was run.
 */
function commandEditor(marked, { path = '/p/A.java', settings = {}, offers = [], isVoid = false, types = () => [], run = {}, isActive, options = { tabSize: 4, insertSpaces: true } } = {}) {
  const at = marked.indexOf('|'), text = marked.slice(0, at) + marked.slice(at + 1), document = fakeDocument(text, { path }), commands = new Map(), providers = [], ran = [], undo = [], none = { dispose() {} };
  // As in the host, a value for one language is answered only to who asks for a document of that language.
  const setting = (name, scope) => settings[`[${scope?.languageId}]`]?.[name] ?? settings[name] ?? DEFAULTS[name];
  document.getWordRangeAtPosition = position => { const line = document.getText().split('\n')[position.line], word = [...line.matchAll(/[\p{L}\p{N}_$]+/gu)].find(item => item.index <= position.character && position.character <= item.index + item[0].length); return word && new Range(new Position(position.line, word.index), new Position(position.line, word.index + word[0].length)); };
  const caret = offset => { const point = document.positionAt(offset); return new Selection(point, point); }, change = (edits, isSameStep = false) => {
    const list = edits.map(({ range, newText }) => ({ start: document.offsetAt(range.start), end: document.offsetAt(range.end), newText })).sort((a, b) => b.start - a.start || b.end - a.end); let next = document.getText();
    list.forEach((edit, index) => { if (index && edit.end > list[index - 1].start) throw Error('Edits overlap.'); next = next.slice(0, edit.start) + edit.newText + next.slice(edit.end); }); if (!isSameStep) undo.push(document.getText()); document.set(next);
  };
  const editor = { document, options, selection: caret(at), get selections() { return [this.selection]; }, revealRange() {}, edit: async make => { const edits = []; make({ replace: (range, newText) => edits.push({ range, newText }) }); change(edits); return true; },
    /** A snippet over a range, as Tab writes a template without the list. */
    insertSnippet: async ({ value }, range) => { const { text: words, place } = expanded(value), from = document.offsetAt(range.start), fit = part => part.replaceAll('\n', `\n${/^[ \t]*/u.exec(document.lineAt(range.start.line).text)[0]}`).replaceAll('\t', '    '), grown = fit(words.slice(0, place[0])).length; change([{ range, newText: fit(words) }]); editor.selection = new Selection(document.positionAt(from + grown), document.positionAt(from + grown + place[1] - place[0])); return true; } };
  const vscode = { Position, Range, Selection, SnippetString: class { constructor(value) { this.value = value; } }, CompletionItem: class { constructor(label, kind) { this.label = label; this.kind = kind; } }, CompletionList: class { constructor(items, isIncomplete) { this.items = items; this.isIncomplete = isIncomplete; } },
    CompletionItemKind: { Event: 22, Snippet: 26, Keyword: 13 }, TextEdit: class { constructor(range, newText) { this.range = range; this.newText = newText; } }, MarkdownString: class { constructor() { this.value = ''; } appendCodeblock(code, language) { this.value += `\n\`\`\`${language}\n${code}\n\`\`\`\n`; return this; } appendText(words) { this.value += words; return this; } },
    workspace: { isTrusted: true, getConfiguration: (section, scope) => ({ get: (key, fallback) => setting(`${section}.${key}`, scope) ?? fallback }) }, window: { activeTextEditor: editor }, env: {},
    languages: { registerCompletionItemProvider: (selector, provider, ...signs) => { providers.push({ selector, provider, signs }); return none; } },
    commands: { registerCommand: (id, command) => { commands.set(id, command); return none; }, executeCommand: async (id, ...args) => {
      if (id === 'rocketbrain.java.placeOffers') { asked.push(args[1]); return { offers: typeof offers === 'function' ? await offers(args[1], args[2]) : offers, isVoid }; }
      if (id === 'rocketbrain.java.expressionTypes') { const end = endAt(args[1], args[2]); return types(args[1].slice(0, end), end); }
      if (commands.has(id)) return commands.get(id)(...args); const { start, end } = editor.selection; ran.push([id, document.getText().slice(document.offsetAt(start), document.offsetAt(end)), ...args]); return run[id]?.(...args); } } };
  const asked = [], java = { generateMember: async kind => { ran.push(['generateMember', kind]); } }, part = registerJavaCommandCompletion(vscode, { java, isActive }), templates = registerJavaPostfixTemplates(vscode, { commands: part });
  const name = item => item.label?.label ?? item.label, marks = () => { const { start, end } = editor.selection, from = document.offsetAt(start), to = document.offsetAt(end), now = document.getText(); return from === to ? `${now.slice(0, from)}|${now.slice(from)}` : `${now.slice(0, from)}[${now.slice(from, to)}]${now.slice(to)}`; };
  const page = { asked, commands, document, editor, java, part, providers, ran, settings, templates, undo, vscode, name, marks,
    /** The answers of both providers at the caret, in the order of their sort texts. */
    async list() { const lists = await Promise.all(providers.map(({ provider }) => provider.provideCompletionItems(document, editor.selection.active, {}))); page.lists = lists; return lists.flatMap(list => list?.items ?? list ?? []).sort((a, b) => a.sortText < b.sortText ? -1 : 1); },
    labels: async () => (await page.list()).map(name),
    /** Types letters behind the caret. */
    type(letters) { const offset = document.offsetAt(editor.selection.active); document.set(document.getText().slice(0, offset) + letters + document.getText().slice(offset)); editor.selection = caret(offset + letters.length); return page; },
    /** later: what is typed between the list and the choice, while the list is not asked again. A closing sign is typed over the one that is there. */
    async take(label, later = '') {
      const item = (await page.list()).find(row => name(row) === label); if (!item) throw Error(`There is no row ${label}`);
      const listed = document.offsetAt(editor.selection.active), start = document.offsetAt(item.range.start), end = document.offsetAt(item.range.end); let suffix = listed;
      for (const sign of later) if (/['"})\]]/u.test(sign) && document.getText()[document.offsetAt(editor.selection.active)] === sign) editor.selection = caret(document.offsetAt(editor.selection.active) + 1); else { page.type(sign); suffix++; }
      const now = document.offsetAt(editor.selection.active), overwritten = [now - start, end - listed + suffix - now];
      const { text: words, place } = typeof item.insertText === 'string' ? { text: item.insertText, place: [item.insertText.length, item.insertText.length] } : expanded(item.insertText.value), indent = /^[ \t]*/u.exec(document.lineAt(item.range.start.line).text)[0], written = words.replaceAll('\n', `\n${indent}`).replaceAll('\t', '    ');
      // An edit behind the place of the list moves on with the letters that were typed since then.
      const moved = (item.additionalTextEdits ?? []).map(({ range, newText }) => { const [from, to] = [document.offsetAt(range.start), document.offsetAt(range.end)], more = from > listed && range.start.line === item.range.start.line ? now - listed : 0; return { range: new Range(document.positionAt(from + more), document.positionAt(to + more)), newText }; });
      const at = moved.reduce((sum, { range, newText }) => { const [from, to] = [document.offsetAt(range.start), document.offsetAt(range.end)]; return to <= now ? sum + newText.length - (to - from) : from < now ? sum + from + newText.length - now : sum; }, now), from = at - overwritten[0];
      const grown = words.slice(0, place[0]).replaceAll('\n', `\n${indent}`).replaceAll('\t', '    ').length; change(moved);
      change([{ range: new Range(document.positionAt(from), document.positionAt(at + overwritten[1])), newText: written }], true); editor.selection = new Selection(document.positionAt(from + grown), document.positionAt(from + grown + place[1] - place[0])); undo.push('taken');
      if (item.command) await vscode.commands.executeCommand(item.command.command, ...item.command.arguments); return marks();
    } };
  return page;
}

module.exports = { Selection, commandEditor };
