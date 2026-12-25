'use strict';

// SQL is typed into the list of Code OSS as this build has it, with the rows of our own completion (src/db/sql-suggest-vscode.js), at any speed
// and however long the answers take: the list is there for the word that is typed, and Enter writes that word.

const assert = require('node:assert/strict');
const test = require('node:test');
const { registerSqlSuggestions } = require('../src/db/sql-suggest-vscode');
const { heldClock, loadList, openEditor, smallPage } = require('./helpers/suggest-list-page');

const checkout = process.env.ROCKETBRAIN_CODEOSS_SOURCE, real = { skip: checkout ? false : 'set ROCKETBRAIN_CODEOSS_SOURCE to a checkout of the pinned Code OSS' };
let made; const sources = () => made ??= (async () => { const frame = smallPage(); return { frame, list: await loadList(checkout, true) }; })();

class Position { constructor(line, character) { Object.assign(this, { line, character }); } translate(lines, by) { return new Position(this.line + lines, this.character + by); } isEqual(other) { return this.line === other.line && this.character === other.character; } }
class Range { constructor(start, end) { Object.assign(this, { start, end }); } }
class Item { constructor(label, kind) { Object.assign(this, { label, kind }); } }
class List { constructor(items, isIncomplete) { Object.assign(this, { items, isIncomplete }); } }
class SnippetString { constructor(value) { this.value = value; } }
const vscode = { Range, CompletionItem: Item, CompletionList: List, SnippetString, CompletionItemKind: { Field: 3, Struct: 6, Keyword: 17, Function: 1, Reference: 21, Module: 8, Interface: 7 }, languages: { registerCompletionItemProvider: () => ({ dispose() {} }) }, commands: { registerCommand: () => ({ dispose() {} }) } };
const column = (name, type = 'integer') => ({ name, type }), catalog = { dialect: 'sqlite', database: 'main', views: [], tables: [{ name: 'person', columns: ['id', 'label', 'weight'].map(name => column(name)) }, { name: 'crate', columns: [column('id')] }] };

/** Our rows as they reach the window. late: how long an answer takes, by its number. asked: the text before the caret at each question. */
function rowsOfSql(late) {
  const { provideCompletionItems } = registerSqlSuggestions(vscode, { dialectOf: () => 'sqlite', catalogOf: () => catalog, globalState: { get: (_, value) => value, update() {} } }), asked = [], place = ({ start, end }) => ({ startLineNumber: start.line + 1, startColumn: start.character + 1, endLineNumber: end.line + 1, endColumn: end.character + 1 });
  return { asked, _debugDisplayName: 'sql', triggerCharacters: ['.'], async provideCompletionItems(model, { lineNumber, column: at }, _, token) {
    const position = new Position(lineNumber - 1, at - 1), text = model.getValue(), document = { getText: () => text, offsetAt: () => model.getOffsetAt({ lineNumber, column: at }) }; asked.push(model.getLineContent(lineNumber).slice(0, at - 1));
    const found = await provideCompletionItems(document, position); await new Promise(done => { setTimeout(done, late(asked.length)); }); if (token.isCancellationRequested) return undefined;
    return { incomplete: found.isIncomplete, suggestions: found.items.map(({ label, kind, filterText, sortText, insertText, range }) => ({ label, kind, filterText, sortText, insertText: insertText.value ?? insertText, insertTextRules: insertText.value === undefined ? 0 : 4, range: { insert: place(range.inserting), replace: place(range.replacing) } })) };
  } };
}
async function typed(signs, { gap = 60, pause = 600, late = () => 5, before = '', options }, run) {
  const { frame, list } = await sources(), clock = heldClock();
  try { const provider = rowsOfSql(late), page = openEditor(list, frame, `${before}|`, [provider], clock.tick, { language: 'sql', editorOptions: options }); for (const sign of signs) { page.type(sign); await page.pass(gap); } await page.pass(pause); await run(page, provider); await page.pass(1000); } finally { clock.release(); }
}
const NAMES = page => page.rows().map(row => row.replace(/ \(.*$/u, ''));

test('the list of a word is there, however late the answer for the word before it comes', real, async () => {
  const missing = [];
  for (const gap of [20, 40, 80, 140]) for (const slow of [0, 100, 300, 700, 1200]) for (const which of [1, 2, 3, 4]) await typed('select * from per', { gap, pause: 3000, late: count => count === which ? slow : 5 }, page => {
    if (page.state() !== 'open' || NAMES(page)[0] !== 'person') return missing.push([gap, slow, which, page.state()]); page.accept(); if (page.line() !== 'select * from person|') missing.push([gap, slow, which, page.line()]);
  });
  assert.deepEqual(missing, []);
});

test('a row of several words stays while its words are typed', real, async () => {
  for (const gap of [40, 140]) for (const [before, signs, line] of [['select * from person ', 'order b', 'select * from person order by |'], ['', 'insert in', 'insert into |'], ['select * from person ', 'left jo', 'select * from person left join |']]) await typed(signs, { gap, before }, page => { assert.equal(page.state(), 'open', signs); page.accept(); assert.equal(page.line(), line); });
  // The next word is none of the row's, so it has a list of its own from its first letter on.
  await typed('insert v', { gap: 140 }, (page, { asked }) => assert.equal(asked.at(-1), 'insert v'));
});

test('behind the comma each column has its own list, and Enter writes no others', real, async () => {
  for (const gap of [40, 140]) {
    await typed('id, la', { gap, before: 'select ' }, page => { assert.equal(NAMES(page)[0], 'label'); page.accept(); assert.equal(page.line(), 'select id, label|'); });
    await typed('insert into person (id, la', { gap }, page => { assert.equal(NAMES(page)[0], 'label'); page.accept(); assert.match(page.line(), /^insert into person \(id, label\|/u); });
  }
  // All of them at once are still there for the letters of any of them, in front of the statement's table and in the brackets of an INSERT.
  await typed('insert into person (we', {}, page => { const rows = NAMES(page); assert.deepEqual(rows.slice(0, 2).sort(), ['id, label, weight', 'weight']); });
});

test('no list stays or opens behind a bracket, a comma or a blank', real, async () => {
  for (const gap of [40, 140]) for (const signs of ['select upper(', 'select id,', 'select id, ', 'select upper(label)', 'select count(id), ', 'insert into person (', 'insert into person (id,', 'select * from person ']) await typed(signs, { gap, pause: 1500 }, page => assert.equal(page.state(), 'hidden', `${signs}: ${page.rows().slice(0, 4)}`));
  // With suggestions as you type switched off only the dot asks, also where its answer comes when the next word has begun.
  for (const slow of [5, 400]) await typed('select p.id fro', { gap: 40, pause: 1500, late: () => slow, options: { quickSuggestions: false } }, (page, provider) => { assert.equal(page.state(), 'hidden'); assert.deepEqual(provider.asked, ['select p.']); });
});
