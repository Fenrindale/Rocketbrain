'use strict';

// The completion of SQL (src/db/sql-suggest.js, docs/desktop-04890-sql-completion.md). What stands at each place was observed in a SQLite
// console of DataGrip 2026.3 with our own small tables.

const assert = require('node:assert/strict');
const test = require('node:test');
const { initials, suggestSql } = require('../src/db/sql-suggest');
const { keptStructures, registerSqlSuggestions } = require('../src/db/sql-suggest-vscode');

const column = (name, type, primaryKey = false) => ({ name, type, primaryKey });
const catalog = { database: 'main', tables: [{ name: 'crate', columns: [column('id', 'INTEGER', true), column('label', 'text')] }, { name: 'shelf', columns: [column('id', 'integer', true), column('width', 'int')] }, { name: 'rel_box', columns: [column('id', 'integer', true), column('label', 'text')] },
  { name: 'part', columns: [column('id', 'integer', true), column('crate_id', 'integer')], foreignKeys: [{ columns: ['crate_id'], referencedTable: 'crate', referencedColumns: ['id'] }] }], views: [{ name: 'wide view', kind: 'view', columns: [column('w', 'int')] }] };
const at = (marked, more = {}) => suggestSql(marked.replace('|', ''), marked.indexOf('|'), { dialect: 'sqlite', catalog, source: 'second.sqlite', ...more });
const labels = (marked, more) => at(marked, more).items.map(item => item.label + (item.tail ?? '')), plain = (marked, more) => at(marked, more).items.map(item => item.label);
/** The text after the suggestion was taken with Enter; the caret stands at |. */
const taken = (marked, name, mode = 'insert', more) => { const text = marked.replace('|', ''), caret = marked.indexOf('|'), found = at(marked, more), item = found.items.find(other => other.label === name); assert.ok(item, `${name} at ${marked}: ${plain(marked, more).slice(0, 12)}`); return text.slice(0, found.start) + (item.insert.includes('$0') ? item.insert.replace('$0', '|') : `${item.insert}|`) + text.slice((mode === 'insert' ? caret : found.end) + (item.swallow ?? 0)); };

test('only the keywords that can follow are offered', () => {
  const after = marked => plain(marked).join(', ');
  assert.equal(after('create |'), 'INDEX, TABLE, VIEW, TRIGGER, UNIQUE INDEX, TEMP, TEMPORARY, VIRTUAL TABLE'); assert.equal(after('drop |'), 'INDEX, TABLE, VIEW, TRIGGER'); assert.equal(after('alter table crate |'), 'DROP, ADD, RENAME, RENAME TO'); assert.equal(after('insert |'), 'INTO, OR'); assert.equal(after('insert into crate |'), 'SELECT, VALUES, WITH, DEFAULT VALUES'); assert.equal(after('delete |'), 'FROM'); assert.equal(after('update crate |'), 'SET');
  assert.equal(after('select * from crate |'), 'c, WHERE, LEFT JOIN, AS, RIGHT JOIN, CROSS JOIN, EXCEPT, FULL JOIN, FULL OUTER JOIN, GROUP BY, INNER JOIN, INTERSECT, JOIN, LEFT OUTER JOIN, LIMIT, NATURAL, ORDER BY, RIGHT OUTER JOIN, UNION, INDEXED BY, NOT INDEXED, WINDOW'); assert.ok(!plain('select * from crate c |').includes('AS')); assert.deepEqual(plain('select * from crate c join shelf s |').slice(0, 2), ['ON', 'USING']);
  assert.match(after('select * from crate where label |'), /^IS, AND, IN, OR, NOT NULL, NOT, BETWEEN, .*, ->, ->>, GLOB, ISNULL, MATCH, NOTNULL, REGEXP, WINDOW$/u); assert.match(after('select * from crate order by id |'), /^ASC, DESC, .*NULLS FIRST, NULLS LAST/u); assert.equal(plain('select label from crate group by label |')[0], 'HAVING'); assert.equal(after('select * from crate where id is |'), 'NOT, NULL, NOT NULL, DISTINCT FROM, NOT DISTINCT FROM'); assert.equal(after('select * from crate order |'), 'BY');
  assert.equal(after('select case when 1 |'), 'THEN'); assert.equal(after('select case when 1 then 2 |'), 'WHEN, ELSE, END'); assert.equal(after('select case when 1 then 2 else 3 |'), 'END'); assert.equal(after('select cast(id as |) from crate'), 'ANY, BLOB, INT, INTEGER, REAL, TEXT'); assert.match(after('create table x (id |)'), /^ANY, BLOB, .*, NOT NULL, UNIQUE, .*, REFERENCES$/u); assert.match(after('create table x (id integer |)'), /^NOT NULL, /u); assert.equal(after('create table x (|)'), ''); assert.ok(plain('pragma |').includes('table_info')); assert.equal(after('select * from crate limit |'), '');
  assert.equal(plain('|')[0], 'SELECT'); assert.ok(plain('|').includes('VACUUM')); assert.ok(!plain('|', { dialect: 'mysql' }).includes('VACUUM')); assert.ok(plain('|', { dialect: 'mysql' }).includes('SHOW')); assert.equal(at('|').isWhole, false); assert.equal(at('s|').isWhole, true); assert.equal(plain('s|')[0], 'select', 'a small letter brings small keywords');
});

test('a name that begins with a sign is found by it', () => {
  // The row has no filter of its own: with one it would go with the next letter, and stand before a column with the name _id until then.
  for (const letters of ['_', '_r', '_ROW']) { const row = at(`select c.${letters}| from crate c`).items.find(({ label }) => label === '_ROWID_'); assert.ok(row, letters); assert.equal(row.filter, undefined, letters); }
  // Between two words it stands as before.
  assert.equal(at('select c.i| from crate c').items.find(({ label }) => label === '_ROWID_')?.filter, '_ROWI');
});

test('columns, tables and aliases of the statement', () => {
  assert.deepEqual(labels('select | from crate;').slice(0, 5), ['id (main.crate)', 'label (main.crate)', 'crate (main)', 'id, label (main.crate)', 'main']); assert.deepEqual(labels('select | from crate c;').slice(0, 4), ['c', 'id (c)', 'label (c)', 'id, label (main.crate)']); assert.deepEqual(at('select | from crate;').items[0].type, 'integer');
  assert.deepEqual(labels('select |').slice(0, 3), ['id (main.crate)', 'label (main.crate)', 'id (main.shelf)'], 'without a table all columns'); assert.deepEqual(labels('select * from |').slice(0, 7), ['crate (main)', 'shelf (main)', 'rel_box (main)', 'part (main)', 'sqlite_master (main)', 'wide view (main)', 'main']); assert.deepEqual(labels('select * from main.|'), ['crate (main)', 'shelf (main)', 'rel_box (main)', 'part (main)', 'sqlite_master (main)', 'wide view (main)']);
  assert.deepEqual(labels('select c.| from crate c'), ['id (c)', 'label (c)', 'id, label (main.crate)', '_ROWID_', 'OID', 'ROWID']); assert.deepEqual(labels('select x.| from (select id, 1 as one from shelf) x'), ['id (x)', 'one (x)', 'id, one']); assert.deepEqual(labels('with a as (select 1 b) select | from a').slice(0, 2), ['b (a)', 'a']); assert.deepEqual(plain('with a (p, q) as (select 1, 2) select * from |').slice(0, 2), ['a', 'crate']);
  assert.deepEqual(plain('update crate set |'), ['id', 'label']); assert.deepEqual(plain('insert into crate (|)').slice(0, 3), ['id, label', 'id', 'label']); assert.deepEqual(plain('select * from crate c where exists (select 1 from shelf s where |)').slice(0, 5), ['s', 'id', 'width', 'id', 'label'], 'the query around it is known too'); assert.deepEqual(plain('drop table |').slice(0, 2), ['crate', 'shelf']);
  assert.equal(taken('select * from |', 'wide view'), 'select * from "wide view"|'); assert.equal(taken('select * from |', 'wide view', 'insert', { dialect: 'mysql' }), 'select * from `wide view`|'); assert.deepEqual(at("select 'a |' from crate").items, []); assert.deepEqual(at('-- a |').items, []); assert.deepEqual(at('select 12| from crate').items, []);
});

test('the functions of SQLite stand there with their arguments, once for each number of them', () => {
  const named = name => at('select | from crate').items.filter(item => item.kind === 'function' && item.label === name).map(item => [item.tail, item.type, item.insert]);
  assert.deepEqual(named('count'), [['()', 'any', 'count()'], ['(any)', 'any', 'count($0)']]); assert.deepEqual(named('substr'), [['(any, any)', 'any', 'substr($0)'], ['(any, any, any)', 'any', 'substr($0)']]);
  assert.deepEqual(named('coalesce'), [['()', 'any', 'coalesce()']], 'one that takes any number'); assert.deepEqual(at('select su|(label) from crate').items.find(item => item.label === 'sum').insert, 'sum');
  assert.equal(at('select | from crate', { dialect: 'mysql' }).items.find(item => item.label === 'abs').tail, '(…)', 'nothing is told of the others');
});

test('sqlite_master is a table of every database, and the modules of virtual tables are known', () => {
  const master = ['type (main.sqlite_master)', 'name (main.sqlite_master)', 'tbl_name (main.sqlite_master)', 'rootpage (main.sqlite_master)', 'sql (main.sqlite_master)'];
  assert.deepEqual(labels('select | from sqlite_master').slice(0, 5), master); assert.deepEqual(plain('select * from sqlite_master where tb|').filter(label => label.startsWith('tb')), ['tbl_name']);
  const seen = { ...catalog, tables: [...catalog.tables, { name: 'sqlite_master', columns: [column('type', 'text')] }] }; assert.equal(plain('select * from |', { catalog: seen }).filter(label => label === 'sqlite_master').length, 1, 'read from the data source it is there once');
  const modules = (marked, more) => at(marked, more).items.filter(item => item.kind === 'module').map(item => item.insert); assert.ok(modules('select * from |').includes('dbstat')); assert.ok(modules('select * from crate join |').includes('fts5vocab'));
  assert.ok(modules('create virtual table notes using |').includes('fts5($0)')); assert.ok(modules('create virtual table notes using ft|(body)').includes('fts5')); assert.deepEqual(at('create virtual table notes using |').items.filter(item => item.kind !== 'module'), []);
  assert.deepEqual(modules('drop table |'), []); assert.ok(modules('create view v as select * from |').includes('rtree')); assert.deepEqual(modules('select * from |', { dialect: 'mysql' }), []);
  // Enter takes the first row. Where nobody knows the tables, that must not be a module for the f of a table with the name files.
  assert.deepEqual(modules('select * from f|', { catalog: undefined }), []);
});

test('a join brings its condition', () => {
  // The finished joins stand before the tables, and behind ON the condition of a foreign key stands first.
  const first = (text, more) => at(text, more).items[0].label; assert.equal(first('select * from part p join |'), 'main.crate c on p.crate_id = c.id'); assert.equal(first('select * from part p join crate c on |'), 'p.crate_id = c.id'); assert.equal(first('select * from crate join part on |'), 'crate.id = part.crate_id');
  assert.equal(at('select * from part p join crate c on |').items.filter(item => item.kind === 'join').length, 1); assert.equal(at('select * from part p join crate c on p.id = |').items.filter(item => item.kind === 'join').length, 0); assert.equal(at('select * from part p join crate c on p.crate_id = c.id where |').items.filter(item => item.kind === 'join').length, 0);
  assert.equal(first('select * from part p join crate c on | join shelf s on 1'), 'p.crate_id = c.id', 'the joined table is the one before the caret');
  const joins = marked => at(marked).items.filter(item => item.kind === 'join').map(item => item.label); assert.deepEqual(joins('select * from crate c join |'), ['main.part p on c.id = p.crate_id', 'main.rel_box rb on c.label = rb.label'], 'the one over a key first'); assert.ok(at('select * from crate c join |').items.findIndex(item => item.label === 'crate') < at('select * from crate c join |').items.findIndex(item => /rel_box rb on/u.test(item.label)), 'columns of one name stand behind the tables'); assert.equal(taken('select * from crate c join |', 'main.part p on c.id = p.crate_id'), 'select * from crate c join main.part p on c.id = p.crate_id|'); assert.deepEqual([initials('rel_box'), initials('crate'), initials('orderItem')], ['rb', 'c', 'oi']);
  assert.deepEqual(joins('select * from part p join |'), ['main.crate c on p.crate_id = c.id'], 'from the other side too'); const people = { database: 'staff', tables: [{ name: 'departments', columns: [column('id', 'int', true)] }, { name: 'people', columns: [column('id', 'int', true), column('department_id', 'int')], foreignKeys: [{ columns: [{ name: 'department_id', referencedColumn: 'id', ordinal: 1 }], referencedTable: 'departments' }] }] };
  assert.deepEqual(at('select * from departments d join |', { catalog: people, dialect: 'mariadb' }).items.filter(item => item.kind === 'join').map(item => item.insert), ['staff.people p on d.id = p.department_id'], 'as MariaDB tells its keys');
  assert.equal(plain('select * from crate c join crate |')[0], 'c2', 'an alias that is taken gets a number');
});

test('the tables of a large schema are not searched again for every column or table', () => {
  let reads = 0; const count = 600, tables = Array.from({ length: count }, (_, at) => ({ get name() { reads++; return `bin_${at}`; }, columns: ['id', 'label', 'bin_id'].map(name => column(`${name}`, 'integer', name === 'id')), ...at % 2 ? { foreignKeys: [{ columns: ['bin_id'], referencedTable: 'BIN_4', referencedColumns: ['id'] }] } : {} }));
  for (const [marked, first, more] of [['select id|', 'id (main.bin_0)', count * 3], ['select * from bin_4 b join |', 'main.bin_1 b2 on b.id = b2.bin_id', count], ['select | from bin_4, bin_5', 'id (main.bin_4)', 6], ['select * from |', 'bin_0 (main)', count]]) {
    reads = 0; const found = labels(marked, { catalog: { database: 'main', tables, views: [] } }); assert.equal(found[0], first); assert.ok(found.length > more, marked); assert.ok(reads < count * 20, `${marked}: ${reads} looks at ${count} names`);
  }
});

test('what a suggestion writes', () => {
  assert.equal(taken('select * fro| crate', 'from'), 'select * from |crate', 'the blank that is there is used'); assert.equal(taken('select * from crate wh|', 'where'), 'select * from crate where |'); assert.equal(taken('SELECT * FRO|', 'FROM'), 'SELECT * FROM |'); assert.equal(taken('select * from crate where id is nu|', 'null'), 'select * from crate where id is null|');
  assert.equal(taken('select up| from crate', 'upper'), 'select upper(|) from crate'); assert.equal(taken('select uppe|(label) from crate', 'upper'), 'select upper|(label) from crate'); assert.equal(taken('select change| from crate', 'changes'), 'select changes()| from crate'); assert.equal(taken('select * from crate where exis|', 'exists'), 'select * from crate where exists(|)');
  assert.equal(taken('insert into crate (|)', 'id, label'), 'insert into crate (id, label) |'); assert.equal(taken('select la|bel from crate', 'label', 'replace'), 'select label| from crate'); assert.equal(taken('select * from crate |', 'c'), 'select * from crate c |');
});

test('the editor gets the order, the ranges and what was chosen lately', async () => {
  class Position { constructor(line, character) { Object.assign(this, { line, character }); } translate(_, by) { return new Position(this.line, this.character + by); } isEqual(other) { return this.line === other.line && this.character === other.character; } } class Range { constructor(start, end) { Object.assign(this, { start, end }); } } class Item { constructor(label, kind) { Object.assign(this, { label, kind }); } }
  const kept = new Map(), commands = new Map(), vscode = { Range, CompletionItem: Item, CompletionList: class { constructor(items, isIncomplete) { Object.assign(this, { items, isIncomplete }); } }, SnippetString: class { constructor(value) { this.value = value; } }, CompletionItemKind: { Field: 'Field', Struct: 'Struct', Keyword: 'Keyword', Function: 'Function', Reference: 'Reference', Module: 'Module', Interface: 'Interface' }, languages: { registerCompletionItemProvider: () => ({ dispose() {} }) }, commands: { registerCommand: (id, run) => { commands.set(id, run); return { dispose() {} }; } } };
  const list = registerSqlSuggestions(vscode, { dialectOf: () => 'sqlite', sourceOf: () => 'second.sqlite', catalogOf: () => catalog, globalState: { get: (key, value) => kept.get(key) ?? value, update: (key, value) => { kept.set(key, value); } } }), text = 'select 1;\r\nselect la| from crate;', caret = text.indexOf('|'), document = { getText: () => text.replace('|', ''), offsetAt: () => caret };
  const sorted = async () => { const found = await list.provideCompletionItems(document, new Position(1, 9)); return [...found.items].sort((a, b) => a.sortText < b.sortText ? -1 : 1); }, first = await sorted();
  assert.deepEqual(first.slice(0, 2).map(item => [item.label.label, item.label.detail, item.label.description, item.kind]), [['id', ' (main.crate)', 'integer', 'Field'], ['label', ' (main.crate)', 'text', 'Field']]); assert.deepEqual([first[1].range.inserting.start.character, first[1].range.inserting.end.character], [7, 9]);
  const upper = first.find(item => item.label.label === 'upper'); assert.equal(upper.insertText.value, 'upper($0)'); commands.get(upper.command.command)(...upper.command.arguments); assert.equal((await sorted())[0].label.label, 'upper');
  const special = { tables: [{ name: 'cost$0', columns: [] }], routines: [{ name: 'due$1$x$0', type: 'FUNCTION' }] };
  const jdbc = registerSqlSuggestions(vscode, { dialectOf: () => 'postgresql', catalogOf: () => special });
  const offered = async sql => (await jdbc.provideCompletionItems({ getText: () => sql, offsetAt: () => sql.length }, new Position(0, sql.length))).items;
  assert.equal((await offered('select * from ')).find(row => row.label.label === 'cost$0').insertText, '"cost$0"');
  assert.equal((await offered('select ')).find(row => row.label.label === 'due$1$x$0').insertText.value, '"due\\$1\\$x\\$0"($0)');
});

test('the structure of a data source is kept for the time before it is connected', async () => {
  const files = new Map(), writes = [], vscode = { Uri: { joinPath: (folder, name) => `${folder}/${name}` }, workspace: { fs: { readFile: async file => { if (!files.has(file)) throw Error('none'); return files.get(file); }, writeFile: async (file, bytes) => { writes.push(file); files.set(file, bytes); }, createDirectory: async () => {} } } };
  const first = keptStructures(vscode, 'structures'); assert.equal(await first.read('a'), undefined); await first.keep('a', { ...catalog, dialect: 'sqlite', password: 'secret' }); await first.keep('a', { ...catalog, dialect: 'sqlite' }); assert.equal(writes.length, 1, 'the same structure is written once'); assert.doesNotMatch(files.get(writes[0]).toString(), /secret/u);
  const second = keptStructures(vscode, 'structures'), read = await second.read('a'); assert.deepEqual([read.database, read.dialect, read.tables.map(item => item.name), read.tables[3].foreignKeys], ['main', 'sqlite', ['crate', 'shelf', 'rel_box', 'part'], [{ columns: ['crate_id'], referencedTable: 'crate', referencedColumns: ['id'] }]]); assert.deepEqual(suggestSql('select * from ', 14, { dialect: 'sqlite', catalog: read }).items.slice(0, 2).map(item => item.label), ['crate', 'shelf']); assert.equal(await second.read('b'), undefined);
  await first.keep('jdbc', { dialect: 'h2', naming: { fold: 'lower', mark: '"', user: 'private' }, tables: [{ name: 'items' }],
    routines: [{ name: 'price', type: 'FUNCTION', definition: 'private' }, { name: 'refresh_all', type: 'PROCEDURE', specific: 'private' }] });
  const saved = await second.read('jdbc');
  assert.doesNotMatch(JSON.stringify(saved), /private/u);
  assert.equal(suggestSql('select * from ', 14, { dialect: 'h2', catalog: saved }).items[0].insert, 'items');
  assert.deepEqual(suggestSql('call ', 5, { dialect: 'h2', catalog: saved }).items.map(item => item.insert), ['refresh_all($0)']);
});
