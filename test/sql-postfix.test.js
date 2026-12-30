'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { registerSqlSuggestions } = require('../src/db/sql-suggest-vscode');
const { postfixTemplates } = require('../src/db/sql-postfix');

const columns = (...names) => names.map(name => ({ name, type: 'text' }));
const crate = { name: 'crate', columns: columns('id', 'label') };
const stock = { name: 'stock_item', columns: columns('id', 'crate_id', 'item name'),
  foreignKeys: [{ columns: ['crate_id'], referencedTable: 'crate', referencedColumns: ['id'] }] };
const other = { name: 'two words', columns: columns('key', 'set') };
const catalog = { dialect: 'sqlite', database: 'main', tables: [crate, stock, other], views: [{ ...crate, name: 'labels', kind: 'view' }] };
const rows = (marked, options = {}) => postfixTemplates(marked.replace('|', ''), marked.indexOf('|'), { dialect: 'sqlite', catalog, ...options });
const expand = (marked, options) => {
  const row = rows(marked, options).find(r => r.key === r.prefix);
  return row && marked.slice(0, row.start) + row.body + marked.slice(marked.indexOf('|') + 1);
};

test('at the dot, SQL postfix keys follow the kind of the expression and the settings', () => {
  assert.deepEqual(rows('select crate.|').map(r => r.key), ['cast', 'from', 'join', 'afrom', 'cfrom']);
  assert.deepEqual(rows('select unknown.|').map(r => r.key), ['cast']);
  assert.deepEqual(rows('select crate.fr|').map(r => r.key), ['from']);
  assert.deepEqual(rows('select crate.|', { disabled: ['from', 'cast'] }).map(r => r.key), ['join', 'afrom', 'cfrom']);
  assert.equal(expand('select crate.fr|'), undefined);
  assert.equal(expand('select crate.from|', { disabled: ['from'] }), undefined);
});

test('the SELECT keeps the spelling of its source, preceding statements and punctuation', () => {
  assert.equal(expand('select crate.from|'), 'select $0\nfrom crate');
  assert.equal(expand('SELECT main.CRATE.cfrom|;'), 'select id, label\nfrom main.CRATE;');
  assert.equal(expand('select 1;\r\n-- test\r\nselect labels.cfrom|;'), 'select 1;\r\n-- test\r\nselect id, label\nfrom labels;');
  assert.equal(expand('select * from (select crate.from|) c'), 'select * from (select $0 from crate) c');
  assert.equal(expand('select stock_item.afrom|'), 'select id as i, crate_id as ci, "item name" as "i n"\nfrom stock_item');
  assert.equal(expand('select "two words".afrom|'), 'select key as k, "set" as s\nfrom "two words"');
});

test('aliases stay distinct, and table and column names cannot add snippet instructions', () => {
  const source = { tables: [{ name: 'd$0', columns: columns('id', 'item', 'i_number', 'v$1', 'a"b') }] };
  const value = expand('select d$0.afrom|', { catalog: source });
  assert.match(value, /id as i, item as i2, i_number as "in"/);
  assert.match(value, /v\\\$1 as v/);
  assert.match(value, /"a""b"/);
  assert.match(value, /from d\\\$0$/);
  assert.equal(expand("select 'a$1}b'.cast|"), "select cast('a\\$1\\}b' as $0)");
});

test('JOIN offers a choice for several links, one complete link or two empty positions', () => {
  assert.equal(expand('select crate.join|'), 'select *\nfrom crate\n         join$0 main.${1|stock_item si on crate.id = si.crate_id,labels l on crate.label = l.label|}');
  assert.equal(expand('select stock_item.join|'), 'select *\nfrom stock_item\n         join$0 main.crate c on c.id = stock_item.crate_id');
  assert.equal(expand('select "two words".join|'), 'select *\nfrom "two words"\n         join $1 on $0');
  assert.equal(expand('select crate.join|', { style: { looseKeys: false, joinAliases: false, schema: 'never' } }),
    'select *\nfrom crate\n         join$0 stock_item on crate.id = stock_item.crate_id');
  const referenced = { ...stock, foreignKeys: [{ table: 'crate', referenced: ['id'], columns: ['crate_id'] }] };
  assert.match(expand('select crate.join|', { catalog: { tables: [crate, referenced] } }), /crate\.id = si\.crate_id/);
});

test('generated JOIN aliases are SQLite identifiers even when the initials form a keyword', () => {
  const { DatabaseSync } = require('node:sqlite'), db = new DatabaseSync(':memory:');
  try {
    db.exec('create table crate(id integer primary key); create table thing_one(crate_id int references crate);');
    const sql = expand('select crate.join|', { catalog: { tables: [crate, { ...stock, name: 'thing_one' }] } }).replace('$0', '');
    assert.doesNotThrow(() => db.prepare(sql).all(), sql);
    const names = expand('select crate.afrom|', { catalog: { tables: [{ ...crate, columns: columns('𐐀name', '𐐀type') }] } });
    assert.equal(names, 'select 𐐀name as 𐐨, 𐐀type as 𐐨2\nfrom crate');
  } finally { db.close(); }
});

for (const [marked, wanted] of [
  ["select 'foo'.cast|", "select cast('foo' as $0)"],
  ['SELECT c.label.cast| FROM crate c', 'SELECT cast(c.label as $0) FROM crate c'],
  ['select 1 + 2 + 3.cast|', 'select cast(1 + 2 + 3 as $0)'],
  ['select 1, -10.cast|', 'select 1, cast(-10 as $0)'],
  ['select (1 + 2).cast|', 'select cast((1 + 2) as $0)'],
  ['select count(*).cast| from crate', 'select cast(count(*) as $0) from crate'],
  ['select abs(id + 4.cast|) from crate', 'select abs(cast(id + 4 as $0)) from crate'],
  ['select 1 from crate where id = 2 and label.cast|', 'select 1 from crate where cast(id = 2 and label as $0)'],
  ['update crate set label = label.cast|', 'update crate set label = cast(label as $0)'],
  ['select ?.cast|', 'select cast(? as $0)'],
  ['select (select id from crate).cast|', 'select cast((select id from crate) as $0)']
]) test(`cast at ${marked}`, () => assert.equal(expand(marked), wanted));

test('ordinary Tab survives unrelated, ambiguous or destructive contexts', () => {
  for (const text of ['crate.from|', '"crate".afrom|', 'select * from crate.from|', 'values (42.cast|)', "'foo'.cast|", 'select crate .from|',
    'select missing.from|', 'select db.crate.from|', 'select *.cast|', 'select 1, crate.cfrom|', 'select crate.join| from crate',
    'select 1 + crate.from|', 'select crate.FROM|', 'select 42.CAST|', 'select id.cast| + 1 from crate', 'select id.cast|xx from crate',
    "select 'crate.from|'", '-- select crate.from|', '/* select crate.from| */', 'select /*important*/ crate.from|', 'select 1 as n.cast|',
    'select label.cast| from', 'select [id.cast|] from crate', 'update crate set label.cast| = 2', 'select "crate.from|"', 'select 1 where 1 -- id.cast|']) {
    assert.equal(expand(text), undefined, text);
  }
  assert.deepEqual(rows('select crate.|', { dialect: 'mysql' }), []);
  assert.equal(expand('select crate.from|', { catalog: { tables: [crate, crate] } }), undefined);
  assert.equal(expand('select crate.cfrom|', { catalog: { tables: [{ ...crate, columnsTruncated: true }] } }), undefined);
  assert.equal(expand('select crate.cfrom|', { catalog: { tables: [{ ...crate, columns: columns('one\nline') }] } }), undefined);
});

function editor(marked, settings = {}, options = {}) {
  const text = marked.replace('|', ''), commands = new Map(), edits = [], disposed = [];
  class Position {
    constructor(offset) { this.offset = offset; this.line = text.slice(0, offset).split('\n').length - 1; this.character = offset - text.lastIndexOf('\n', offset - 1) - 1; }
    translate(_, by) { return new Position(this.offset + by); }
    isEqual(other) { return this.offset === other.offset; }
  }
  const position = new Position(marked.indexOf('|'));
  const document = { getText: () => text, positionAt: at => new Position(at), offsetAt: p => p.offset, languageId: 'sql', version: 1, uri: { toString: () => 'file:///query.sql' } };
  const selection = { active: position, isEmpty: true };
  const active = { document, selection, selections: [selection], async insertSnippet(snippet, range) { edits.push({ snippet, range }); return true; } };
  const vscode = {
    window: { activeTextEditor: active }, workspace: { getConfiguration: section => ({ get: key => settings[`${section}.${key}`] }) },
    commands: { registerCommand(id, run) { commands.set(id, run); return { dispose: () => commands.delete(id) }; } },
    languages: { registerCompletionItemProvider: () => ({ dispose: () => disposed.push(true) }) },
    CompletionItemKind: { Snippet: 3 }, Range: class { constructor(start, end) { Object.assign(this, { start, end }); } },
    CompletionItem: class { constructor(label, kind) { Object.assign(this, { label, kind }); } },
    SnippetString: class { constructor(value) { this.value = value; } }, TextEdit: class { constructor(range, newText) { Object.assign(this, { range, newText }); } },
    CompletionList: class { constructor(items) { this.items = items; } }
  };
  const service = registerSqlSuggestions(vscode, { catalogOf: () => catalog, dialectOf: () => 'sqlite', ...options });
  return { active, edits, commands, disposed, service, settings, document, position, vscode,
    tab: () => commands.get('rocketbrain.sql.postfix.expand')(), list: async () => (await service.provideCompletionItems(document, position)).items };
}

test('the popup filters only the postfix key; the prefix edit and the Tab edit cover the same CRLF text', async () => {
  const page = editor('select 1;\r\nselect crate.cfrom|;');
  const row = (await page.list()).find(item => item.kind === 3 && item.label.label === 'cfrom');
  assert.equal(row.range.start.offset, 24);
  assert.equal(row.range.end.offset, 29);
  assert.equal(row.additionalTextEdits[0].range.start.offset, 11);
  assert.equal(row.additionalTextEdits[0].range.end.offset, 24);
  assert.equal(row.additionalTextEdits[0].newText, '');
  assert.equal(row.insertText.value, 'select id, label\nfrom crate');
  assert.equal(await page.tab(), true);
  assert.equal(page.edits[0].range.start.offset, 11); assert.equal(page.edits[0].range.end.offset, 29);
  assert.equal(page.edits[0].snippet.value, row.insertText.value);
  page.service.dispose(); assert.equal(page.commands.size, 0); assert.equal(page.disposed.length, 1);
});

test('both entry points honor the SQL settings and do not change the Java settings or ordinary columns', async () => {
  const page = editor('select crate.from|', { 'rocketbrain.java.postfixDisabled': ['from'] });
  assert.ok((await page.list()).some(item => item.kind === 3));
  page.settings['rocketbrain.sql.postfixDisabled'] = ['from'];
  assert.ok(!(await page.list()).some(item => item.kind === 3));
  assert.equal(await page.tab(), false);
  const disabled = editor('select crate.| from crate', { 'rocketbrain.sql.postfixCompletion': false });
  assert.ok((await disabled.list()).some(item => item.label.label === 'id'));
  assert.ok(!(await disabled.list()).some(item => item.kind === 3));
  assert.equal(await editor('select crate.cfrom|', disabled.settings).tab(), false);
  const selected = editor('select crate.from|');
  selected.active.selection.isEmpty = false; assert.equal(await selected.tab(), false);
  assert.ok(!(await selected.list()).some(item => item.kind === 3));
  selected.active.selection.isEmpty = true; selected.active.selections.push(selected.active.selection);
  assert.ok(!(await selected.list()).some(item => item.kind === 3));
  assert.equal(await selected.tab(), false);
  assert.equal(selected.edits.length, 0);
});

test('a JOIN without a matching key requests table completion at its first stop', async () => {
  const page = editor('select "two words".join|'), calls = [];
  page.vscode.commands.executeCommand = async id => calls.push(id);
  const found = (await page.list()).find(item => item.kind === 3);
  assert.equal(found.command.command, 'editor.action.triggerSuggest');
  assert.equal(await page.tab(), true);
  assert.deepEqual(calls, ['editor.action.triggerSuggest']);
  const linked = editor('select stock_item.join|');
  assert.equal((await linked.list()).find(item => item.kind === 3).command, undefined);
});

test('a popup does not remove a prefix after switching sources, reconnecting or moving away', async () => {
  for (const change of ['new source', 'refreshed', 'another editor', 'caret', 'closed']) {
    let id = 'one', current = catalog;
    const page = editor('select crate.cfr|', {}, { idOf: () => id, catalogOf: () => current, knownOf: async () => {
      if (change === 'new source') id = 'two';
      if (change === 'refreshed') current = { ...catalog, tables: [] };
      if (change === 'another editor') page.vscode.window.activeTextEditor = undefined;
      if (change === 'caret') page.active.selection.active = page.document.positionAt(2);
      if (change === 'closed') page.document.isClosed = true;
    } });
    assert.ok(!(await page.list()).some(item => item.kind === 3), change);
  }
});

test('the SQLite console supplies composite and implicit foreign keys to the same completion catalog', async t => {
  const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
  const { DatabaseSync } = require('node:sqlite');
  const { LiveConsoleService } = require('../src/db/live/console-service');
  const { createSqliteSource } = require('../src/db/live/sqlite-source');
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-sql-postfix-')), file = path.join(folder, 'fixture.sqlite');
  const service = new LiveConsoleService(createSqliteSource({ file, existing: true }));
  t.after(async () => { await service.dispose(); fs.rmSync(folder, { recursive: true, force: true, maxRetries: 5 }); });
  const db = new DatabaseSync(file);
  try {
    db.exec(`create table crate (id integer primary key, label text);
      create table stock_item (id integer primary key, crate_id integer references crate, "item name" text);
      create table parent (a int, b int, primary key(a,b));
      create table child (x int, y int, foreign key (x,y) references parent(a,b));
      create view labels as select id, label from crate;`);
    const actual = { catalog: await service.metadata() };
    assert.equal(expand('select crate.join|', actual), expand('select crate.join|'));
    assert.equal(expand('select parent.join|', actual), 'select *\nfrom parent\n         join$0 main.child c on parent.a = c.x and parent.b = c.y');
    for (const key of ['stock_item.cfrom', 'stock_item.afrom', 'labels.cfrom', 'parent.join', 'stock_item.join']) {
      const sql = expand(`select ${key}|`, actual).replace('$0', '');
      assert.doesNotThrow(() => db.prepare(sql).all(), sql);
    }
  } finally { db.close(); }
});

test('a late answer for the cached source cannot apply to another document, selection, version or source', async () => {
  for (const change of ['version', 'source', 'editor', 'caret', 'connected', 'disabled', 'same']) {
    let id = 'A', current;
    const page = editor('select crate.cfrom|', {}, { folder: 'stored', idOf: () => id, catalogOf: () => current });
    page.vscode.Uri = { joinPath: (_, name) => name };
    page.vscode.workspace.fs = { async readFile() {
      if (change === 'version') page.document.version++;
      if (change === 'source') id = 'B';
      if (change === 'editor') page.vscode.window.activeTextEditor = undefined;
      if (change === 'caret') page.active.selection.active = page.document.positionAt(0);
      if (change === 'connected') current = { ...catalog, tables: [] };
      if (change === 'disabled') page.settings['rocketbrain.sql.postfixCompletion'] = false;
      return Buffer.from(JSON.stringify(catalog));
    } };
    assert.equal(await page.tab(), change === 'same', change);
    assert.equal(page.edits.length, Number(change === 'same'));
    page.service.dispose();
  }
});

test('no postfix edit in a stale completion, an incomplete projection or a shadowed query', async () => {
  let page;
  page = editor('select crate.fr|', {}, { knownOf: async () => { page.document.version++; } });
  assert.ok(!(await page.list()).some(item => item.kind === 3));
  const another = editor('select crate.fr|');
  assert.ok(!(await another.service.provideCompletionItems(another.document, another.position, { isCancellationRequested: true })).items.some(item => item.kind === 3));
  assert.equal(expand('with crate as (select 2) select crate.from|'), undefined);
  assert.equal(expand('with crate as (select 2) select * from (select crate.cfrom|)'), undefined);
  assert.equal(expand('select crate.cfrom|', { catalog: { tables: [{ ...crate, unread: true }] } }), undefined);
  assert.equal(expand('select crate.cfrom|', { catalog: { ...catalog, dialect: 'mysql' } }), undefined);
  assert.equal(expand('select crate.cfrom|', { catalog: { tables: [{ ...crate, columns: Array(2001).fill({ name: 'id' }) }] } }), undefined);
  assert.equal(expand('select ' + 'x+'.repeat(8000) + 'x.cast|'), undefined);
});

test('Code OSS reads punctuation in choices and treats snippet-looking identifiers as text',
  { skip: !process.env.ROCKETBRAIN_CODEOSS_SOURCE }, () => {
    const file = require('node:path').resolve(process.env.ROCKETBRAIN_CODEOSS_SOURCE, 'src/vs/editor/contrib/snippet/browser/snippetParser.ts');
    const { outputFiles } = require('esbuild').buildSync({ entryPoints: [file], bundle: true, write: false, platform: 'node', format: 'cjs' });
    const module = { exports: {} };
    Function('module', 'exports', 'require', outputFiles[0].text)(module, module.exports, require);
    const parse = marked => new module.exports.SnippetParser().parse(marked);
    const from = parse(expand('select crate.from|'));
    assert.equal(from.toString(), 'select \nfrom crate'); assert.equal(from.offset(from.placeholders[0]), 7);
    const cast = parse(expand("select '}$1'.cast|"));
    assert.equal(cast.toString(), "select cast('}$1' as )"); assert.equal(cast.placeholders.length, 1);
    const item = { ...stock, name: 'it,em|$2' };
    const join = parse(expand('select crate.join|', { catalog: { tables: [crate, item], views: catalog.views } }));
    assert.equal(join.placeholders.length, 2);
    assert.deepEqual(join.placeholders.find(p => p.index === 1).choice.options.map(o => o.toString()),
      ['"it,em|$2" i on crate.id = i.crate_id', 'labels l on crate.label = l.label']);
    assert.equal(join.offset(join.placeholders.find(p => p.index === 0)), 33);
  });
