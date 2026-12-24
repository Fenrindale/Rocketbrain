'use strict';

// The suggestion list of a Java file as a whole: the editor and the list of Code OSS (suggest-list-page.js), the providers of the commands and
// of the postfix templates over a document that follows the text (java-command-editor.js), and a stand-in for the Java engine. The engine is
// asked at a blank too, and behind two dots it has nothing to say, as src/java/index.js answers for it. An answer comes as late as the test
// wants it, which is what decides whether the list goes on while somebody types.

const { asksForCommands } = require('../../src/java/command-completion-vscode');
const { Selection, commandEditor } = require('./java-command-editor');
const { openEditor } = require('./suggest-list-page');

/** The signs at which the Java engine wants to be asked. */
const ENGINE_SIGNS = ['.', '@', '#', '*', ' '];
const KINDS = ['by hand', 'at a sign', 'again'];

/**
 * late: how long every answer takes to reach the list, in milliseconds. offers: what Alt+Enter has at the place, or a function that says so
 * later. members: what the engine answers where no commands are asked for, or a function that has the line before the caret. snippets: rows
 * of somebody who is asked once and not again at the next letter. language, editorOptions, inline: those of openEditor. It answers
 * the page of openEditor; asked has every question ({ who, at: the line before the caret, how }) and states what the list showed after each
 * key and in between.
 */
function javaSuggestEditor(list, frame, tick, marked, { late = 0, offers = [], members = [], snippets = [], settings = {}, language, editorOptions, inline } = {}) {
  const java = commandEditor(marked, { offers, settings }), asked = [], states = [], pause = time => new Promise(done => { setTimeout(done, time); });
  const follow = () => { java.document.set(page.model.getValue()); const { lineNumber, column } = page.editor.getPosition(), caret = java.document.positionAt(page.model.getOffsetAt({ lineNumber, column })); java.editor.selection = new Selection(caret, caret); return caret; };
  const range = ({ start, end }) => ({ startLineNumber: start.line + 1, startColumn: start.character + 1, endLineNumber: end.line + 1, endColumn: end.character + 1 });
  const provider = (who, triggerCharacters, answer) => ({ _debugDisplayName: who, triggerCharacters, async provideCompletionItems(model, position, { triggerKind, triggerCharacter }, token) {
    asked.push({ who, at: model.getLineContent(position.lineNumber).slice(0, position.column - 1).trim(), how: `${KINDS[triggerKind]}${triggerCharacter === undefined ? '' : ` ${triggerCharacter}`}` });
    follow(); const caret = java.document.positionAt(model.getOffsetAt(position)), found = await answer(caret, token); if (late) await pause(late);
    return found && { incomplete: found.isIncomplete === true, suggestions: (found.items ?? found).map(item => item.completion ?? { label: item.label, kind: item.kind === java.vscode.CompletionItemKind.Snippet ? 28 : 10, sortText: item.sortText, filterText: item.filterText, range: range(item.range), insertText: item.insertText.value ?? item.insertText, insertTextRules: item.insertText.value === undefined ? 0 : 4,
      additionalTextEdits: item.additionalTextEdits?.map(edit => ({ range: range(edit.range), text: edit.newText })), command: item.command && { id: item.command.command, title: item.command.title, arguments: item.command.arguments } }) };
  } });
  const [commands, templates] = java.providers.map(({ provider: own, signs }, index) => provider(['commands', 'templates'][index], signs, (caret, token) => own.provideCompletionItems(java.document, caret, token)));
  const engine = provider('engine', ENGINE_SIGNS, caret => {
    if (asksForCommands(java.vscode, java.document, caret)) return []; const before = java.document.lineAt(caret.line).text.slice(0, caret.character), start = caret.character - /[\p{L}\p{N}_$]*$/u.exec(before)[0].length;
    return (typeof members === 'function' ? members(before.trim()) : members).map(label => ({ completion: { label, kind: 0, insertText: label, range: range({ start: { line: caret.line, character: start }, end: caret }) } }));
  });
  const once = provider('snippets', [], caret => snippets.map(label => ({ completion: { label, kind: 28, insertText: label, range: range({ start: caret, end: caret }) } })));
  const page = openEditor(list, frame, marked, [commands, templates, engine, ...snippets.length ? [once] : []], tick, { settings, language, editorOptions, inline }), note = () => { const now = `${page.line().trim()} ${page.state()}`; if (states.at(-1) !== now) states.push(now); }; page.model.onDidChangeContent(() => { java.document.set(page.model.getValue()); });
  return Object.assign(page, { asked, java, states,
    /** Lets time pass and notes every change of the list. */
    async watch(time) { for (; time > 0; time -= 5) { await page.pass(5); note(); } },
    /** Keys with so much time behind each; "<" is Backspace. */
    async keys(signs, gap = 140) { for (const sign of signs) { if (sign === '<') page.backspace(); else page.type(sign); note(); await page.watch(gap); } }
  });
}

module.exports = { ENGINE_SIGNS, javaSuggestEditor };
