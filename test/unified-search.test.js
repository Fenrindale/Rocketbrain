'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { normalizeTerm, matches, searchDatabaseText, textHash } = require('../src/db/unified-search');
const { registerUnifiedSearch, coverageNarrative } = require('../src/db/unified-search-vscode');
const { memberLocation } = require('../src/db/object-source-vscode');

test('literal text folds case while retaining UTF-16 offsets and wildcard characters', () => {
  const source = '🙂 A%_B.*\nsecond a%_b.*\nthird A%_b.*\nextra a%_b.*';
  const result = matches(source, normalizeTerm('a%_b.*'));
  assert.equal(result.extra, true);
  assert.equal(result.found[0].start, '🙂 '.length);
  assert.deepEqual(result.found.map(item => source.slice(item.start, item.end)), ['A%_B.*', 'a%_b.*', 'A%_b.*']);
  assert.throws(() => normalizeTerm('  '), /literal/);
  assert.throws(() => normalizeTerm('a\nb'), /literal/);
});

test('database search separates observed names, exact DDL and a withheld definition', async () => {
  const visible = { schema: 'inventory', name: 'item_%', kind: 'table' };
  const hidden = { schema: 'inventory', name: 'hidden_%', kind: 'view' };
  const sql = 'CREATE TABLE `item_%` (`number` INT) COMMENT="Literal %_"';
  const query = async (statement, params) => {
    if (statement.startsWith('SELECT SCHEMA_NAME FROM')) return { rows: [['inventory']] };
    if (statement.startsWith('SELECT schema_id')) {
      if (statement.includes("LIKE CAST(? AS BINARY)")) assert.ok(params.includes('%=%=_%'));
      return { rows: [visible, hidden].map(item => [item.schema, item.name, item.kind, null, null]) };
    }
    if (statement.startsWith('SELECT TABLE_NAME')) return { rows: [[params[1]]] };
    if (statement.startsWith('SHOW CREATE TABLE')) return { rows: [[visible.name, sql]], columns: ['Table', 'Create Table'] };
    if (statement.startsWith('SHOW CREATE VIEW')) throw Object.assign(Error('private'), { code: 'ER_TABLEACCESS_DENIED_ERROR' });
    assert.fail('Unexpected metadata statement');
  };
  const report = await searchDatabaseText(query, { dialect: 'mysql', database: 'inventory' }, { term: '%_', schemas: ['inventory', 'other'] });
  assert.equal(report.names.length, 2);
  assert.equal(report.ddl.length, 1);
  assert.equal(report.ddl[0].hash, textHash(sql));
  assert.deepEqual(report.coverage.unavailableSchemas, ['other']);
  assert.deepEqual(report.coverage.unreadDefinitions, [{ object: hidden, reason: 'permission' }]);
  assert.equal(report.coverage.inspectedDefinitions, 1);
  assert.ok(!JSON.stringify(report).includes('private'));
  await assert.rejects(searchDatabaseText(query, { database: 'inventory' }, { term: '%_' }, () => { throw Error('cancelled'); }), /cancelled/);
});

test('kind-only search filters the server inventory before its limit and stays in the current schema', async () => {
  const calls = [];
  const query = async (statement, values) => {
    calls.push([statement, values]);
    if (statement.startsWith('SELECT SCHEMA_NAME FROM')) {
      assert.deepEqual(values, ['inventory']);
      return { rows: [['inventory']] };
    }
    assert.match(statement, /information_schema\.TABLES/u);
    assert.doesNotMatch(statement, /information_schema\.(?:ROUTINES|TRIGGERS|EVENTS|COLUMNS|STATISTICS)/u);
    assert.doesNotMatch(statement, /LIKE CAST\(\? AS BINARY\)/u);
    assert.deepEqual(values, ['inventory']);
    return { rows: Array.from({ length: 201 }, (_, index) =>
      ['inventory', 'table_' + String(index).padStart(3, '0'), 'table', null, null]) };
  };
  const report = await searchDatabaseText(query, { dialect: 'mysql', database: 'inventory' },
    { kinds: ['table'], includeDdl: false });
  assert.equal(calls.length, 2, 'kind-only lookup does not read DDL');
  assert.equal(report.names.length, 150);
  assert.ok(report.names.every(item => item.object.kind === 'table' && item.object.schema === 'inventory'));
  assert.equal(report.coverage.namesLimited, true);
  assert.equal(report.coverage.extraResults, 50);
  assert.deepEqual(report.ddl, []);
});

test('kind and name search confines SQL to the requested kind and literal name', async () => {
  const query = async (statement, values) => {
    if (statement.startsWith('SELECT SCHEMA_NAME FROM')) return { rows: [['inventory']] };
    assert.match(statement, /information_schema\.TABLES/u);
    assert.doesNotMatch(statement, /information_schema\.ROUTINES/u);
    assert.match(statement, /LIKE CAST\(\? AS BINARY\)/u);
    assert.deepEqual(values, ['inventory', '%film%', '%film%']);
    return { rows: [['inventory', 'film', 'table', null, null]] };
  };
  const report = await searchDatabaseText(query, { dialect: 'mysql', database: 'inventory' },
    { kinds: ['table'], term: 'film', includeDdl: false });
  assert.deepEqual(report.names.map(item => item.object.name), ['film']);
});

test('kind search API stores only current-schema objects and invalidates opening after a connection change', async () => {
  let changed;
  const calls = [], opened = [];
  const noop = { dispose() {} };
  const vscode = {
    workspace: { isTrusted: true },
    commands: { registerCommand: () => noop }
  };
  const context = { subscriptions: [] };
  const database = {
    liveCatalogSnapshot: () => ({ dialect: 'mysql', database: 'inventory' }),
    onDidChangeDatabase(callback) { changed = callback; return noop; }
  };
  const objectSources = {
    async search(request) {
      calls.push(request);
      return { names: [
        { type: 'database-name', object: { kind: 'table', schema: 'inventory', name: 'film' } },
        { type: 'database-name', object: { kind: 'view', schema: 'inventory', name: 'film_view' } },
        { type: 'database-name', object: { kind: 'table', schema: 'other', name: 'other_film' } }
      ], coverage: { dialect: 'mysql', activeSchema: 'inventory', scopes: ['inventory'] } };
    },
    async openSearchResult(result) { opened.push(result.object); },
    async sourceText(object) { return `create table ${object.name}`; }
  };
  const search = registerUnifiedSearch(context, vscode, { database, objectSources });
  const report = await search.searchKind({ kind: 'table' });
  // The Preview of Search Everywhere reads the text of a row of the current report only.
  assert.deepEqual([await search.previewText(report.id, 0), await search.previewText('gone', 0)], ['create table film', '-- Search again to see the definition.']);
  assert.deepEqual(calls, [{ term: undefined, schemas: ['inventory'], kinds: ['table'], includeDdl: false }]);
  assert.equal(report.results.length, 1);
  assert.equal(report.results[0].object.name, 'film');
  assert.deepEqual(search.currentScope(), { dialect: 'mysql', database: 'inventory' });
  await search.open(report.id, 0);
  assert.deepEqual(opened.map(item => item.name), ['film']);
  changed();
  await assert.rejects(search.open(report.id, 0), /active database changed/);
  await assert.rejects(search.previewText(report.id, 0), /active database changed/);
});

test('database scope list and searches retain only selected visible schemas on one connection', async () => {
  const noop = { dispose() {} }, requests = [];
  let changed, visible = ['inventory', 'reporting'];
  const vscode = { workspace: { isTrusted: true, workspaceFolders: [] },
    commands: { registerCommand: () => noop } };
  const database = { liveCatalogSnapshot: () => ({ dialect: 'mysql', database: 'inventory' }),
    onDidChangeDatabase(callback) { changed = callback; return noop; } };
  const objectSources = {
    async listSchemas({ after }) {
      if (!after) return { items: [{ name: 'inventory', schema: 'inventory', kind: 'schema' }], next: 'inventory' };
      return { items: [{ name: 'reporting', schema: 'reporting', kind: 'schema' }], next: null };
    },
    async search(request) {
      requests.push(request);
      return { names: request.schemas.map(schema => ({ type: 'database-name',
        object: { kind: 'table', schema, name: 'film' } })), ddl: [],
      coverage: { activeSchema: 'inventory', scopes: visible, unavailableSchemas: [] } };
    },
    async openSearchResult(result) { return result.object; }
  };
  const api = registerUnifiedSearch({ subscriptions: [] }, vscode, { database, objectSources });
  const catalog = await api.listVisibleSchemas();
  assert.deepEqual(catalog, { revision: 0, dialect: 'mysql', current: 'inventory',
    schemas: ['inventory', 'reporting'], limited: false });
  const scoped = { schemas: ['inventory', 'reporting'], expectedScopeRevision: catalog.revision,
    requireAllSchemas: true };
  const names = await api.search({ term: 'film', roots: [], includeDdl: false, ...scoped });
  assert.deepEqual(names.results.map(item => item.object.schema), scoped.schemas);
  const kinds = await api.searchKind({ kind: 'table', ...scoped });
  assert.deepEqual(kinds.results.map(item => item.object.schema), scoped.schemas);
  assert.ok(requests.every(request => request.schemas.length === 2 && request.includeDdl === false));
  assert.deepEqual(await api.open(kinds.id, 1), { kind: 'table', schema: 'reporting', name: 'film' });
  visible = ['inventory'];
  await assert.rejects(api.searchKind({ kind: 'table', ...scoped }), /selected schemas changed|no longer visible/);
  await assert.rejects(api.search({ term: 'film', roots: [], includeDdl: false, ...scoped }),
    /selected schemas changed|no longer visible/);
  changed();
  await assert.rejects(api.searchKind({ kind: 'table', ...scoped }), /connection changed/);
  await assert.rejects(api.open(kinds.id, 1), /active database changed/);
});

test('child targets select exact column, index and constraint tokens in their owning DDL', () => {
  const source = 'CREATE TABLE `owner` (\n  `column name` VARCHAR(20), KEY `token` (`column name`),\n' +
    'CONSTRAINT `valid` CHECK (`column name` IS NOT NULL))';
  for (const [kind, name] of [['column', 'column name'], ['index', 'token'], ['constraint', 'valid']]) {
    const found = memberLocation({ source, dialect: 'mysql', object: { kind: 'table' } }, { kind, name });
    assert.equal(source.slice(found.start, found.end), '`' + name + '`');
  }
});

test('unified file and database handles reject stale content and keep available local matches', async t => {
  const root = await fs.mkdtemp(path.join(await fs.realpath(os.tmpdir()), 'rb-search-unit-'));
  const file = path.join(root, 'token.sql');
  await fs.writeFile(file, '-- first\r\nSELECT \'TOKEN\';\r\n');
  t.after(async () => { await fs.unlink(file); await fs.rmdir(root); });
  const uri = fsPath => ({ fsPath, scheme: 'file', toString: () => fsPath });
  const disposables = { dispose() {} };
  const shown = [];
  let databaseChanged, databaseFail = false;
  const vscode = {
    Uri: { file: uri, parse: uri }, RelativePattern: class {},
    Position: class { constructor(line, character) { this.line = line; this.character = character; } },
    Range: class { constructor(start, end) { this.start = start; this.end = end; } },
    workspace: { isTrusted: true, workspaceFolders: [{ uri: uri(root) }], textDocuments: [],
      findFiles: async () => [uri(file)], asRelativePath: doc => path.basename(doc.fsPath),
      async openTextDocument(doc) { const source = await fs.readFile(doc.fsPath, 'utf8'); return { getText: () => source }; } },
    commands: { registerCommand: () => disposables }, window: { async showTextDocument(_document, options) { shown.push(options); } }
  };
  const context = { subscriptions: [] };
  const owned = { schema: 'inventory', name: 'token', kind: 'table' };
  const api = registerUnifiedSearch(context, vscode, { database: { liveCatalogSnapshot: () => ({ database: 'inventory' }),
    onDidChangeDatabase(callback) { databaseChanged = callback; return disposables; } }, objectSources: {
    async search() {
      if (databaseFail) throw Error('engine unavailable');
      return { names: [{ type: 'database-name', object: owned }], ddl: [],
        coverage: { dialect: 'mysql', scopes: ['inventory'], unreadDefinitions: [], unavailableSchemas: [] } };
    },
    async openSearchResult(result) { return result.object; }
  } });
  const result = await api.search({ term: 'token' });
  assert.deepEqual(result.results.map(item => item.type), ['file-name', 'file-content', 'database-name']);
  const opened = await api.open(result.id, 1);
  assert.equal(opened.selection.start.line, 1);
  assert.equal(opened.selection.start.character, 8);
  assert.equal(shown[0].selection.end.character, 13);
  assert.deepEqual(await api.open(result.id, 2), owned);
  await fs.writeFile(file, '-- changed\n\nSELECT \'TOKEN\';');
  await assert.rejects(api.open(result.id, 1), /file changed/);
  databaseChanged();
  await assert.rejects(api.open(result.id, 2), /active database changed/);
  await api.open(result.id, 0);
  databaseFail = true;
  const local = await api.search({ term: 'token' });
  assert.deepEqual(local.results.map(item => item.type), ['file-name', 'file-content']);
  assert.match(coverageNarrative(local), /Live database search did not finish/);
});

test('the files are found by every name that is SQL, and by the type somebody gave them', async t => {
  const { searchWorkspaceFiles } = require('../src/db/unified-search-vscode'), { keepContext } = require('../src/inspections/sql-files'), { KEY } = require('../src/file-type-overrides-vscode');
  const root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'rb-unified-names-'))); t.after(() => fs.rm(root, { recursive: true, force: true }));
  const names = ['a.sql', 'b.pks', 'c.trg', 'notes.txt', 'other.txt']; for (const name of names) await fs.writeFile(path.join(root, name), 'select needle from box;\n');
  const file = fsPath => ({ scheme: 'file', fsPath, toString: () => `file:///${fsPath.replaceAll('\\', '/')}` });
  const vscode = { Uri: { file }, RelativePattern: class { constructor(base, pattern) { Object.assign(this, { base, pattern }); } }, workspace: { isTrusted: true, textDocuments: [], workspaceFolders: [{ uri: file(root) }], getConfiguration: () => ({ get: () => ({ '*.trg': 'plaintext' }) }),
    asRelativePath: uri => path.basename(uri.fsPath), findFiles: async ({ pattern }) => { const ends = /\{(.+)\}$/u.exec(pattern)[1].split(','); return names.filter(name => ends.includes(name.split('.').at(-1))).map(name => file(path.join(root, name))); }, openTextDocument: async uri => ({ uri, getText: () => 'select needle from box;\n', version: 1 }) } };
  keepContext({ workspaceState: { get: key => key === KEY ? [[path.join(root, 'notes.txt'), 'sql']] : undefined } }, vscode);
  const found = await searchWorkspaceFiles(vscode, [{ input: root, real: root }], normalizeTerm('needle'), () => {}); assert.deepEqual(found.content.map(item => item.label).sort(), ['a.sql', 'b.pks', 'notes.txt']);
});
