'use strict';

// Letters out of the middle of a name: DataGrip lists the names that have them behind those that begin with them. Our provider answers
// both; whether the list shows them is up to the filter of Code OSS, which runs here with the defaults of the application.
// ROCKETBRAIN_CODEOSS_SOURCE names a checkout of the pinned Code OSS.

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { applyDesktopExtensionProfile } = require('../desktop/extension-profile.cjs');
const { registerSqlSuggestions } = require('../src/db/sql-suggest-vscode');
const { loadList, smallPage } = require('./helpers/suggest-list-page');

const checkout = process.env.ROCKETBRAIN_CODEOSS_SOURCE, real = { skip: checkout ? false : 'set ROCKETBRAIN_CODEOSS_SOURCE to a checkout of the pinned Code OSS' };
const defaults = applyDesktopExtensionProfile(require('../package.json')).contributes.configurationDefaults;
const given = (key, language) => defaults[`[${language}]`]?.[key] ?? defaults[key];

const place = offset => ({ offset, translate: (_lines, by) => place(offset + by), isEqual: other => other.offset === offset });
const vscode = { commands: { registerCommand: () => ({ dispose() {} }) }, languages: { registerCompletionItemProvider: () => ({ dispose() {} }) }, CompletionItemKind: {}, SnippetString: class { constructor(value) { this.value = value; } },
  CompletionItem: class { constructor(label) { this.label = label; } }, CompletionList: class { constructor(items) { this.items = items; } }, Range: class { constructor(start, end) { Object.assign(this, { start, end }); } } };
const column = name => ({ name, type: 'text' });
const catalog = { dialect: 'sqlite', database: 'main', views: [], tables: [{ name: 'people', columns: ['id', 'name', 'city', 'capacity'].map(column) }, { name: 'city', columns: [column('id')] }, { name: 'capacity_plan', columns: [column('id')] }] };

test('a name is listed for letters out of its middle, behind the names that begin with them', real, async () => {
  smallPage(); const code = await loadList(checkout, true), option = code.editorOptionsRegistry.find(one => one?.name === 'suggest');
  const suggestions = registerSqlSuggestions(vscode, { catalogOf: () => catalog });
  // As the editor does it: the list is asked for at the first letter of the word, and the next letters only take rows from it. An empty one is asked for again.
  const listed = async (sql, language = 'sql') => {
    const word = /\w*$/u.exec(sql)[0].length; let list, first = 0;
    for (let letters = Math.min(1, word); letters <= word; letters++) { const text = sql.slice(0, sql.length - word + letters); if (list?.items.length) list.lineContext = { leadingLineContent: text, characterCountDelta: letters - first }; else { list = await asked(text, language); first = letters; } }
    return list.items.map(item => item.textLabel);
  };
  const asked = async (sql, language) => {
    const { items } = await suggestions.provideCompletionItems({ getText: () => sql, offsetAt: position => position.offset, uri: {} }, place(sql.length)), at = { lineNumber: 1, column: sql.length + 1 }, range = ({ start, end }) => ({ startLineNumber: 1, endLineNumber: 1, startColumn: start.offset + 1, endColumn: end.offset + 1 });
    const rows = items.map(item => new code.CompletionItem(at, { ...item, insertText: item.insertText.value ?? item.insertText, range: { insert: range(item.range.inserting), replace: range(item.range.replacing) } }, { suggestions: [] }, { _debugDisplayName: 'sql' }));
    // The options of the editor, and what the suggest model of Code OSS makes of them for its filter.
    const suggest = option.validate({ matchOnWordStartOnly: given('editor.suggest.matchOnWordStartOnly', language) }), filter = { boostFullMatch: true, firstMatchCanBeWeak: !suggest.matchOnWordStartOnly };
    return new code.CompletionModel(rows, at.column, { leadingLineContent: sql, characterCountDelta: 0 }, code.WordDistance.None, suggest, 'inline', filter);
  };
  assert.deepEqual(await listed('select * from eopl'), ['people']);
  assert.deepEqual(await listed('select * from people where ity'), ['city', 'capacity']);
  assert.deepEqual((await listed('select * from ci')).slice(0, 2), ['city', 'capacity_plan'], 'what begins with the letters comes first');
  // Enter takes the first row, so there is none for the letters of a new alias.
  assert.deepEqual([await listed('select * from people t'), await listed('select * from people x'), await listed('select * from people join city x'), await listed('select id k'), await listed('select * from (select 1) x'), await listed('update people x')], [[], [], [], [], [], []]);
  assert.deepEqual(await listed('select * from people w'), ['where', 'window']); assert.ok((await listed('select * from people b')).includes('order by'));
  // A word of SQL counts for the letter in its middle at first, as DataGrip shows it for the c, and is gone at the next letter.
  const letter = await listed('c'); assert.equal(letter[0], 'create'); for (const word of ['attach', 'backup', 'detach']) assert.ok(letter.indexOf(word) > letter.indexOf('commit'), word); assert.deepEqual(await listed('ck'), []);
  // Enter wrote NOT NULL, WINDOW, a function or all the columns over these: a finished word of SQL, a parameter, names that nobody knows yet.
  for (const sql of ['insert into people (id) values (1) on', 'insert into people (id) values (1) on conflict (id) do', 'create table a (b int references people (id) on', 'select * from people where id = pid', 'insert into people (id, name) select id, title', 'select x', 'savepoint x', 'alter table people rename column name to x']) assert.deepEqual(await listed(sql), [], sql);
  assert.deepEqual(await listed('select * from eopl', 'markdown'), [], 'elsewhere the filter is the one of Code OSS');
  suggestions.dispose();
});
