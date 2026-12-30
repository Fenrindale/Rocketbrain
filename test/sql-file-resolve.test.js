'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { registerSqlDialects } = require('../src/db/sql-dialects-vscode');
const { registerSqlSuggestions } = require('../src/db/sql-suggest-vscode');
const { suggestFrom } = require('../src/db/sql-suggest');
const { sqlDesk, shop } = require('./helpers/sql-desk');
const resolve = () => require('../src/db/sql-file-resolve');
const command = 'rocketbrain.db.sqlFileToolbar.setResolveMode';
const context = 'rocketbrain.db.sqlFilePlaygrounds';
const first = 'create table crate (serial integer, caption text);';

function host(t, kept = new Map()) {
  const root = path.resolve('reports'), handlers = new Map(), sent = new Map(), files = new Set(), state = { mode: 'datagrip' };
  const uri = name => {
    const fsPath = path.resolve(root, name), resource = fsPath.replace(/\\/g, '/').replace(/^(?!\/)/, '/');
    return { scheme: 'file', fsPath, path: resource, toString: () => `file://${resource}` };
  };
  const folder = { uri: uri('.') };
  const make = name => ({ uri: uri(name), languageId: 'sql', version: 1, getText: () => state.text ?? 'select 1' });
  const a = make('report.sql'), b = make('stock.sql'), editors = [a, b].map(document => ({ document }));
  const vscode = {
    workspace: { isTrusted: true, workspaceFolders: [folder], textDocuments: [a, b], getWorkspaceFolder: value => value.fsPath.startsWith(root + path.sep) ? folder : undefined },
    window: { activeTextEditor: editors[0], visibleTextEditors: editors },
    languages: { registerCompletionItemProvider: () => ({ dispose() {} }) },
    commands: { registerCommand(key, run) { handlers.set(key, run); return { dispose: () => handlers.delete(key) }; },
      async executeCommand(id, key, value) { if (id === 'setContext') sent.set(key, value); else assert.equal(id, 'rocketbrain.desktop.sqlDialects'); } }
  };
  const workspaceState = { get: (key, fallback) => kept.get(key) ?? fallback,
    update: async (key, value) => { if (state.fail) throw Error('storage unavailable'); await state.wait; kept.set(key, value); } };
  const api = registerSqlDialects(vscode, { workspaceState, getMode: () => state.mode, database: { describeEditorFile: value => files.has(value.fsPath) ? { kind: 'query' } : undefined },
    readFile: async () => '<component name="SqlDialectMappings">\n<file url="PROJECT" dialect="SQLite" />\n</component>' });
  t.after(() => api.dispose());
  const change = (doc = a, mode = 'Playground', expectedMode = 'Script') => handlers.get(command)({ resource: doc.uri.toString(), mode, expectedMode });
  return { state, kept, api, vscode, files, sent, a, b, make, change, handlers };
}

test('a resolve choice is private to its file and workspace and survives a new window', async t => {
  const h = host(t); await h.api.reload();
  const changes = []; h.api.onDidChange(() => changes.push(h.api.resolveMode(h.a)));
  assert.equal(h.api.resolveMode(h.a), 'Script');
  assert.equal(await h.change(), 'Playground');
  assert.equal(h.api.resolveMode(h.b), 'Script');
  assert.deepEqual(h.sent.get(context), [h.a.uri.path.toLowerCase()]);
  assert.deepEqual(changes, ['Playground']);
  assert.doesNotMatch(JSON.stringify([...h.kept]), /report\.sql|select 1|file:/i);
  const next = host(t, h.kept); await next.api.reload();
  assert.equal(next.api.resolveMode(next.a), 'Playground');
  assert.equal(await next.change(next.a, 'Script', 'Playground'), 'Script');
  assert.deepEqual(next.sent.get(context), []);
  assert.equal(host(t).api.resolveMode(h.a), 'Script');
});

test('a late choice, a different tab, untrusted files, other modes and attached sources cannot change a file', async t => {
  const h = host(t); await h.api.reload();
  assert.equal(await h.change(h.b), undefined);
  assert.equal(await h.change(h.a, 'Run'), undefined);
  assert.equal(await h.change(h.a, 'Playground', 'Playground'), undefined);
  h.files.add(h.a.uri.fsPath); assert.equal(await h.change(), undefined); h.files.clear();
  h.vscode.workspace.isTrusted = false; assert.equal(await h.change(), undefined); h.vscode.workspace.isTrusted = true;
  h.state.mode = 'intellij'; assert.equal(await h.change(), undefined); h.state.mode = 'datagrip';
  for (const name of ['../other.sql', 'not.txt']) {
    const doc = h.make(name); h.vscode.window.activeTextEditor = { document: doc };
    assert.equal(await h.change(doc), undefined);
  }
  assert.equal(h.kept.size, 0); assert.equal(h.api.resolveMode(h.a), 'Script');
  h.vscode.window.activeTextEditor = h.vscode.window.visibleTextEditors[0];
  h.state.fail = true; await assert.rejects(h.change(), /storage unavailable/);
  assert.equal(h.api.resolveMode(h.a), 'Script');
});

test('a pending write cannot change the mode after switching tabs or losing trust', async t => {
  for (const cause of ['tab', 'trust', 'attached']) {
    const h = host(t); await h.api.reload();
    const wait = Promise.withResolvers(); h.state.wait = wait.promise;
    const answer = h.change();
    assert.equal(await h.change(), undefined);
    if (cause === 'tab') h.vscode.window.activeTextEditor = h.vscode.window.visibleTextEditors[1];
    if (cause === 'trust') h.vscode.workspace.isTrusted = false;
    if (cause === 'attached') h.files.add(h.a.uri.fsPath);
    wait.resolve(); assert.equal(await answer, undefined);
    const reopened = host(t, h.kept); await reopened.api.reload();
    assert.equal(reopened.api.resolveMode(reopened.a), 'Script');
  }
});

const rows = (marked, dialect = 'sqlite', mode = 'Script', known = []) => {
  const text = marked.replace('|', ''), offset = marked.indexOf('|');
  return suggestFrom(resolve().fileCatalogs(text, offset, { dialect, mode, known, source: 'query.sql' }), text, offset, { dialect }).items;
};
const names = (...args) => rows(...args).filter(item => item.kind === 'column').map(item => item.label);
const declaration = (marked, dialect = 'sqlite') => resolve().fileDeclaration(marked.replace('|', ''), marked.indexOf('|'), dialect);

for (const mode of ['Script', 'Playground']) test(`${mode} completes local columns across statements, including later definitions and ALTER TABLE`, () => {
  for (const sql of [`${first}\nselect s.| from crate s;`, `select s.| from crate s;\n${first}`, `${first} drop table crate; select s.| from crate s;`]) {
    const list = rows(sql, 'sqlite', mode);
    assert.deepEqual(list.filter(x => x.kind === 'column' && x.tail).map(x => [x.label, x.type]), [['serial', 'integer'], ['caption', 'text']]);
    assert.equal(list.find(x => x.kind === 'columns').label, 'serial, caption');
  }
  assert.equal(rows(`${first} select * from |;`, 'sqlite', mode).find(x => x.label === 'crate').type, 'query.sql');
  assert.ok(names(`${first}\nalter table crate add column spare text; select s.| from crate s;`, 'sqlite', mode).includes('spare'));
  assert.ok(names(`${first} select s.| from crate s;`, 'generic', mode).includes('caption'));
});

test('MySQL schema names in the file use the last USE at the caret in either mode and an explicit qualifier wins', () => {
  const ddl = `create table one.crate (id int, title text);\ncreate table two.crate (id int, label text);`;
  for (const mode of ['Playground', 'Script']) {
    const col = text => names(`${ddl}\n${text}`, 'mysql', mode);
    assert.deepEqual(col('select c.| from crate c;'), []);
    assert.deepEqual(col('use one; use two; select c.| from crate c; use one;'), ['id', 'label']);
    assert.deepEqual(col('use two; select c.| from one.crate c;'), ['id', 'title']);
    assert.deepEqual(col("select 'use one;'; /* use two; */ select c.| from crate c;"), []);
  }
});

test('USE narrows the external catalogs without changing them or hiding explicitly qualified names', () => {
  const known = ['one', 'two'].map(database => ({ source: 'Local', catalog: {
    database, dialect: 'mysql', tables: [{ name: 'crate', columns: [{ name: `${database}Only`, type: 'INT' }] }]
  } }));
  const copy = structuredClone(known);
  for (const mode of ['Script', 'Playground']) {
    const col = sql => names(sql, 'mysql', mode, known);
    assert.deepEqual(col('use two; select c.| from crate c;'), ['twoOnly']);
    assert.deepEqual(col('use two; select c.| from one.crate c;'), ['oneOnly']);
    assert.deepEqual(col('use missing; select c.| from crate c;'), []);
    assert.deepEqual(col('use two; select c.| from missing.crate c;'), []);
    assert.deepEqual(col('use two; select c.| from crate c; use one;'), ['twoOnly']);
  }
  assert.deepEqual(known, copy);
});

test('the completion list can show historical columns that cannot be used for a postfix edit', () => {
  const after = `${first} alter table crate drop column serial;`;
  const again = `${first} drop table crate; create table crate(serial integer, weight numeric);`;
  const combined = sql => rows(`${sql} select c.| from crate c;`).find(item => item.kind === 'columns')?.label;
  assert.equal(combined(after), 'caption, serial');
  assert.equal(combined(again), 'serial, caption, serial, weight');
  const catalog = sql => resolve().filePostfixCatalog(sql.replace('|', ''), sql.indexOf('|'));
  for (const head of [after, again, `${first} alter table crate rename column caption to name;`, `${first} drop table crate;`,
    `${first} ${first}`, 'create table crate(id integer, ID text);']) assert.equal(catalog(`${head} select crate.cfrom|;`), undefined, head);
  assert.equal(catalog(`select crate.cfrom|; ${first}`), undefined);
  assert.equal(catalog(`${first} select crate.cfrom|; alter table crate add weight numeric;`), undefined);
  assert.equal(catalog(`${first} select crate.|;`).tables[0].name, 'crate');
});

test('declaration lookup follows a column or its table within the same file and refuses ambiguity', () => {
  const sql = `${first}\r\nselect c.cap|tion from crate c;`;
  assert.deepEqual(declaration(sql), { start: first.indexOf('caption'), end: first.indexOf('caption') + 7 });
  assert.deepEqual(declaration(`${first}\nselect * from cr|ate;`), { start: first.indexOf('crate'), end: first.indexOf('crate') + 5 });
  for (const text of [`${first} select c|.caption from crate c;`, `${first} select 'cap|tion';`, `${first} -- cap|tion`, `${first} ${first} select cap|tion from crate;`,
    `${first} create table main.crate (caption text); select cap|tion from crate;`,
    `${first} with crate(caption) as (select 2) select cap|tion from crate;`, `${first} select cap|tion from crate a join crate b on a.serial = b.serial;`]) assert.equal(declaration(text), undefined, text);
});

test('declarations in comments, strings, bad syntax, routines and oversized files stay out of completion', () => {
  for (const head of [`-- ${first}\n`, `select '${first}';`, `/* ${first} */`, 'create table crate (serial integer, );', `/*${' '.repeat(131072)}*/${first}`]) {
    assert.equal(names(`${head} select s.| from crate s;`).includes('serial'), false);
  }
  assert.deepEqual(names(`create procedure p() begin ${first} end; select s.| from crate s;`, 'mysql'), []);
  for (const head of ['select 1;'.repeat(99), `select ${'1,'.repeat(2050)}1;`]) {
    const known = [];
    assert.equal(resolve().fileCatalogs(head + first + ' select 1;', 0, { dialect: 'sqlite', known }), known);
  }
});

test('the registered definition provider follows file declarations before asking any data source', async t => {
  const desk = await sqlDesk(t, { mode: 'datagrip', dialects: '<component name="SqlDialectMappings">\n<file url="PROJECT" dialect="SQLite" />\n</component>',
    sourceDefinition: async () => assert.fail('must not query a server') });
  const sql = `${first}\nselect s.caption from crate s;`, doc = desk.open('/project/resolve.sql', sql);
  desk.show(doc);
  const at = doc.positionAt(sql.lastIndexOf('caption') + 2);
  const go = token => desk.state.definition.provideDefinition(doc, at, token);
  const [found] = await go();
  assert.equal(found.uri, doc.uri); assert.equal(doc.offsetAt(found.range.start), first.indexOf('caption'));
  assert.deepEqual(await go({ isCancellationRequested: true }), []);
  desk.vscode.workspace.isTrusted = false; assert.deepEqual(await go(), []);
});

test('Playground keeps the database catalog independent from earlier DDL without altering the text', async t => {
  const desk = await sqlDesk(t, { mode: 'datagrip', metadata: shop('mysql'), dialects: '<component name="SqlDialectMappings">\n<file url="PROJECT" dialect="MySQL" />\n</component>' });
  const sql = 'alter table customer add birthday date;\nselect birthday from customer;', doc = desk.open('/project/resolve.sql', sql);
  desk.show(doc); desk.vscode.window.activeTextEditor = { document: doc };
  const check = () => desk.sql.analyzeDocument(doc);
  assert.equal(check().scriptCatalog, true);
  const set = (expectedMode, mode) => desk.commands.get(command)({ resource: doc.uri.toString(), mode, expectedMode });
  assert.equal(await set('Script', 'Playground'), 'Playground');
  assert.equal(check().scriptCatalog, undefined); assert.equal(check().executedSql, false);
  assert.ok(desk.sql.scriptContextAt(doc, sql.lastIndexOf('birthday')), 'prior DDL still guards live edits');
  assert.equal(await set('Playground', 'Script'), 'Script');
  assert.equal(check().scriptCatalog, true); assert.equal(doc.getText(), sql);
});

test('completion discards a late catalog after mode, trust, text, tab or attachment changes', async t => {
  for (const change of ['mode', 'back', 'trust', 'text', 'tab', 'attach']) {
    const h = host(t); await h.api.reload();
    const pending = Promise.withResolvers();
    h.a.offsetAt = () => 1; h.state.text = 's';
    const service = registerSqlSuggestions(h.vscode, { catalogOf: () => undefined, knownOf: () => pending.promise });
    t.after(() => service.dispose());
    const result = service.provideCompletionItems(h.a, {});
    if (change === 'mode' || change === 'back') await h.change();
    if (change === 'back') await h.change(h.a, 'Script', 'Playground');
    if (change === 'trust') h.vscode.workspace.isTrusted = false;
    if (change === 'text') h.a.version++;
    if (change === 'tab') h.vscode.window.activeTextEditor = h.vscode.window.visibleTextEditors[1];
    if (change === 'attach') h.files.add(h.a.uri.fsPath);
    pending.resolve({ dialect: 'sqlite', known: [] });
    assert.equal(await result, undefined, change);
  }
});

test('the editor offers and expands a file-local SQLite postfix with CRLF and no database', async t => {
  const h = host(t); await h.api.reload();
  const edits = [], { vscode, a: doc } = h;
  class Position {
    constructor(offset) { this.offset = offset; }
    translate(_, by) { return new Position(this.offset + by); }
    isEqual(p) { return this.offset === p.offset; }
  }
  const prefix = `${first}\r\nselect crate.`;
  const active = new Position(prefix.length + 5), selection = { active, isEmpty: true };
  h.state.text = `${prefix}cfrom;`;
  Object.assign(doc, { positionAt: offset => new Position(offset), offsetAt: p => p.offset });
  Object.assign(vscode.window.activeTextEditor, { selection, selections: [selection],
    async insertSnippet(snippet, range) { edits.push([snippet.value, range.start.offset, range.end.offset]); return true; } });
  Object.assign(vscode, {
    Range: class { constructor(start, end) { Object.assign(this, { start, end }); } },
    CompletionItemKind: { Snippet: 1 }, CompletionItem: class { constructor(label, kind) { Object.assign(this, { label, kind }); } },
    TextEdit: class { constructor(range) { this.range = range; } }, SnippetString: class { constructor(value) { this.value = value; } },
    CompletionList: class { constructor(items) { this.items = items; } }
  });
  const front = shop('mysql');
  const service = registerSqlSuggestions(vscode, { catalogOf: () => front, knownOf: () => ({ dialect: 'sqlite', known: [] }) });
  t.after(() => service.dispose());
  const expand = () => h.handlers.get('rocketbrain.sql.postfix.expand')();
  for (const mode of ['Script', 'Playground']) {
    if (mode === 'Playground') await h.change();
    const result = await service.provideCompletionItems(doc, active);
    const found = result.items.find(item => item.kind === 1 && item.label.label === 'cfrom');
    assert.equal(found.insertText.value, 'select serial, caption\nfrom crate');
    assert.equal(await expand(), true);
    assert.deepEqual(edits.at(-1), [found.insertText.value, first.length + 2, active.offset]);
  }
  h.state.text = `${first}\r\nselect c. from crate c;`;
  active.offset = h.state.text.indexOf('. ') + 1; doc.version++;
  const { items } = await service.provideCompletionItems(doc, active);
  assert.deepEqual(items.filter(item => item.label.detail === ' (c)').map(item => item.label.label), ['serial', 'caption']);
  assert.equal(items.find(item => item.label.label === 'caption').range.inserting.start.offset, active.offset);
});
