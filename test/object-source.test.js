'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { contextOf, listNames, loadSource } = require('../src/db/object-source');
const { registerObjectSources } = require('../src/db/object-source-vscode');

const metadata = version => contextOf(async sql => {
  assert.equal(sql, 'SELECT VERSION(), DATABASE()');
  return { rows: [[version, 'current_db']] };
});

test('object source lists account-visible kinds and paginates a literal name prefix', async () => {
  const mysql = await metadata('8.4.13'), maria = await metadata('5.5.5-11.4.8-MariaDB');
  assert.deepEqual(mysql.kinds.map(row => row.kind), ['schema', 'table', 'view', 'procedure', 'function', 'trigger', 'event']);
  assert.deepEqual(maria.kinds.map(row => row.kind).slice(-3), ['sequence', 'package', 'package-body']);
  assert.deepEqual((await metadata('10.2.10-MariaDB')).kinds, mysql.kinds);
  const page = await listNames(async (sql, values) => {
    assert.match(sql, /information_schema\.TABLES .*TABLE_TYPE = 'VIEW'.*LIMIT 101$/);
    assert.match(sql, /ORDER BY CAST\(TABLE_NAME AS BINARY\)/);
    assert.deepEqual(values, ['other_db', 'audit=_=%==%', 'audit_resume']);
    return { rows: Array.from({ length: 101 }, (_, index) => ['other_db', 'audit_' + String(index).padStart(3, '0')]) };
  }, mysql, { schema: 'other_db', kind: 'view', prefix: 'audit_%=', after: 'audit_resume' });
  assert.equal(page.items.length, 100);
  assert.deepEqual(page.items[0], { schema: 'other_db', name: 'audit_000', kind: 'view' });
  assert.equal(page.next, 'audit_099');
  await assert.rejects(listNames(assert.fail, mysql, { kind: 'package', schema: 'current_db' }), /supported by/);
  await assert.rejects(listNames(assert.fail, mysql, { kind: 'view', schema: 'current_db', prefix: 'a\n' }), /prefix/);
});

test('object source returns the exact SHOW CREATE text and observed creation settings', async () => {
  const context = await metadata('8.4.13'), calls = [];
  const object = { schema: 'a`db', name: 'r`tag', kind: 'trigger' };
  const source = "CREATE DEFINER=`owner`@`localhost` TRIGGER `r``tag` BEFORE INSERT ON t FOR EACH ROW\nBEGIN\n SET NEW.c='same text';\nEND";
  const result = await loadSource(async (sql, args) => {
    calls.push(sql);
    if (calls.length === 1) {
      assert.match(sql, /information_schema\.TRIGGERS .*CAST\(TRIGGER_SCHEMA AS BINARY\).*CAST\(TRIGGER_NAME AS BINARY\)/);
      assert.deepEqual(args, ['a`db', 'r`tag']);
      return { rows: [['r`tag']] };
    }
    assert.equal(sql, 'SHOW CREATE TRIGGER `a``db`.`r``tag`');
    return { columns: ['Trigger', 'sql_mode', 'SQL Original Statement', 'character_set_client', 'Database Collation'],
      rows: [['r`tag', '', source, 'utf8mb4', 'utf8mb4_0900_ai_ci']] };
  }, context, object);
  assert.deepEqual(result, { scope: 'account-visible', object, dialect: 'mysql', version: '8.4.13', source,
    settings: { sql_mode: '', character_set_client: 'utf8mb4', 'database collation': 'utf8mb4_0900_ai_ci' }, rowDataIncluded: false });
  assert.equal(calls.length, 2);
});

test('object source distinguishes missing and withheld definitions and does not return incomplete DDL', async () => {
  const context = await metadata('11.4.8-MariaDB'), object = { schema: 'current_db', name: 'visible_name', kind: 'procedure' };
  const observe = load => (sql, args) => {
    if (args) return { rows: [[object.name]] };
    return load();
  };
  const createProcedure = (source, name = object.name) => ({ columns: ['Procedure', 'Create Procedure'], rows: [[name, source]] });
  const unavailable = { code: 'ROCKETBRAIN_OBJECT_SOURCE_UNAVAILABLE' };
  await assert.rejects(loadSource(async () => ({ rows: [] }), context, object), unavailable);
  await assert.rejects(loadSource(observe(() => createProcedure('CREATE PROCEDURE different()', 'different')), context, object), unavailable);
  await assert.rejects(loadSource(observe(() => createProcedure(null)), context, object), { code: 'ROCKETBRAIN_OBJECT_SOURCE_PERMISSION' });
  await assert.rejects(loadSource(observe(() => { throw Object.assign(Error('private error'), { code: 'ER_TABLEACCESS_DENIED_ERROR' }); }),
    context, object), error => error.code === 'ROCKETBRAIN_OBJECT_SOURCE_PERMISSION' && !error.message.includes('private'));
  await assert.rejects(loadSource(observe(() => createProcedure('INSERT INTO u VALUES (1)')), context, object), { code: 'ROCKETBRAIN_OBJECT_SOURCE_DEFINITION' });
  await assert.rejects(loadSource(observe(() => createProcedure('CREATE PROCEDURE ' + 'a'.repeat(1024 * 1024))), context, object),
    { code: 'ROCKETBRAIN_OBJECT_SOURCE_SIZE' });
});

test('retained routine usages require the same live definition before and after the project scan', async () => {
  const object = { schema: 'current_db', name: 'tracked', kind: 'procedure' };
  let definition = 'CREATE PROCEDURE tracked() SELECT 1', captureCount = 0, changeDuringCapture = false;
  let references, document;
  const providers = new Map(), messages = [];
  const noop = () => ({ dispose() {} });
  const uri = (scheme, path) => ({ scheme, path, toString: () => scheme + ':' + path });
  const vscode = {
    EventEmitter: class { event = noop; fire() {} dispose() {} },
    Uri: { from: value => uri(value.scheme, value.path), parse: value => uri('file', value.slice(5)) },
    Range: class { constructor(start, end) { Object.assign(this, { start, end }); } },
    Location: class { constructor(value, range) { Object.assign(this, { uri: value, range }); } },
    window: { setStatusBarMessage: message => messages.push(message) }, commands: { registerCommand: noop },
    workspace: { isTrusted: true, onDidCloseTextDocument: noop,
      registerTextDocumentContentProvider(scheme, provider) { providers.set(scheme, provider); return noop(); },
      async openTextDocument(value) {
        const text = providers.get(value.scheme).provideTextDocumentContent(value);
        document = { uri: value, version: 1, isClosed: false, getText: () => text,
          positionAt: character => ({ line: 0, character }), offsetAt: position => position.character };
        return document;
      }
    }, languages: { registerReferenceProvider(_selector, provider) { references = provider; return noop(); } }
  };
  const db = { _metadataSession: { connection: {} }, _metadataQuery(sql) {
    if (sql.startsWith('SELECT VERSION()')) return { rows: [['8.4.13', object.schema]] };
    if (sql.startsWith('SELECT ROUTINE_NAME')) return { rows: [[object.name]] };
    assert.match(sql, /^SHOW CREATE PROCEDURE /);
    return { rows: [[object.name, definition]], columns: ['Procedure', 'Create Procedure'] };
  } };
  let active = false, reservations = 0;
  const database = { onDidChangeDatabase: noop, async withDatabaseAdmin(action) {
    assert(!active, 'A concurrent source inspection collided with the metadata reservation');
    active = true;
    reservations++;
    try { return await action({ db, guard: () => active, epoch: 1 }); }
    finally { active = false; }
  } };
  const app = registerObjectSources(vscode, { database, async captureFileUsages(target, _token, options) {
    captureCount++;
    assert.deepEqual(target, { kind: 'routine', database: object.schema, routine: object.name, routineKind: 'procedure' });
    assert.equal(options.retainedRoutine, true);
    if (changeDuringCapture) definition = 'CREATE PROCEDURE tracked() SELECT 2';
    return { report: { coverage: { complete: true }, references: [{ uri: 'file:/query.sql',
      range: { start: { line: 1, character: 5 }, end: { line: 1, character: 12 } } }] } };
  } });
  try {
    const [location, parallel] = await Promise.all([app.definition({ object }), app.definition({ object })]);
    assert.equal(location.uri.toString(), parallel.uri.toString());
    assert.equal(reservations, 2);
    const usage = () => references.provideReferences(document, location.range.start, {});
    assert.equal((await usage()).length, 1);
    changeDuringCapture = true;
    assert.deepEqual(await usage(), []);
    assert.match(messages.at(-1), /changed during usage search/);
    assert.deepEqual(await usage(), []);
    assert.equal(captureCount, 2);
  } finally { app.dispose(); }
});

// The parts of VS Code that the definition editors use.
function definitionHost() {
  const providers = new Map(), events = {}, routes = new Map(), closeListeners = new Set();
  const languageSelections = [];
  const noop = () => ({ dispose() {} });
  class Emitter {
    listeners = new Set();
    event = listener => { this.listeners.add(listener); return { dispose: () => this.listeners.delete(listener) }; };
    fire(value) { for (const listener of this.listeners) listener(value); }
    dispose() {}
  }
  const uri = (scheme, path, query, fragment) => ({ scheme, path, query, fragment,
    toString: () => scheme + ':' + path + (query ? '?' + query : '') + (fragment ? '#' + fragment : '') });
  const vscode = {
    EventEmitter: Emitter, Uri: { from: value => uri(value.scheme, value.path, value.query, value.fragment) },
    Range: class { constructor(start, end) { Object.assign(this, { start, end }); } },
    Location: class { constructor(value, range) { Object.assign(this, { uri: value, range }); } },
    window: {}, commands: { registerCommand(id, action) { routes.set(id, action); return noop(); } }, languages: { registerReferenceProvider: noop,
      async setTextDocumentLanguage(document, languageId) {
        languageSelections.push(languageId);
        document.isClosed = true;
        for (const listener of closeListeners) listener(document);
        // A language switch replaces the TextDocument; VS Code may return a URI
        // whose string form is canonicalized independently of the original URI.
        return { ...document, isClosed: false, languageId,
          uri: { ...document.uri, toString: () => document.uri.toString().replaceAll(' ', '%20') } };
      } },
    workspace: { isTrusted: true, onDidCloseTextDocument(listener) {
      closeListeners.add(listener);
      return { dispose: () => closeListeners.delete(listener) };
    },
      registerTextDocumentContentProvider(scheme, provider) { providers.set(scheme, provider); return noop(); },
      async openTextDocument(target) {
        const source = providers.get(target.scheme).provideTextDocumentContent(target);
        return { uri: target, languageId: 'plaintext', getText: () => source, positionAt(offset) {
          const lines = source.slice(0, offset).split('\n');
          return { line: lines.length - 1, character: lines.at(-1).length };
        } };
      } }
  };
  events.database = new Emitter(); events.profiles = new Emitter(); events.mode = new Emitter();
  return { vscode, providers, events, routes, languageSelections };
}

test('managed SQL definitions use their own profile source and invalidate after that session closes', async () => {
  const { vscode, providers, events, routes, languageSelections } = definitionHost();
  const alive = { first: true, second: true }, labels = {
    first: 'RB Maria Page 01566', second: 'RB Maria Page 01566'
  }, sources = {
    first: 'CREATE TABLE `app`.`people` (`id` bigint)',
    second: 'CREATE TABLE `app`.`people` (`id` int)'
  };
  let globalReads = 0, savedSources = 1, inactiveReads = 0, openedTable;
  const database = {
    onDidChangeDatabase: events.database.event,
    onDidChangeProfileSessions: events.profiles.event,
    onDidChangeManagedSqlSource: events.mode.event,
    withDatabaseAdmin: async () => { globalReads++; throw Error('The active database must not be used.'); },
    async withManagedSqlObjectSource(document, action, _assertSelection, options) {
      if (options?.allowInactive) inactiveReads++;
      const key = document.key, source = sources[key];
      const query = async sql => {
        if (sql.startsWith('SELECT VERSION()')) return { rows: [['8.4.13', 'app']] };
        if (sql.startsWith('SELECT TABLE_NAME')) return { rows: [['people']] };
        if (sql.startsWith('SELECT @@session.default_storage_engine')) return { rows: [['InnoDB', 'utf8mb4_unicode_ci', '']] };
        if (/^SELECT (?:CHARACTER_SET_NAME|CREATE_OPTIONS)/.test(sql)) return { rows: [] };
        assert.match(sql, /^SHOW CREATE TABLE /);
        return { rows: [['people', source]], columns: ['Table', 'Create Table'] };
      };
      return { result: await action({ query, assertActive() { assert(alive[key]); } }),
        sourceKey: 'profile:' + key, sourceLabel: labels[key], sourceAlive: () => alive[key] };
    },
    openManagedSqlObjectTableData(request) { openedTable = request; return 'owned-table-grid'; }
  };
  const app = registerObjectSources(vscode, { database, savedSourceCount: () => savedSources });
  const object = { schema: 'app', name: 'people', kind: 'table' };
  const shown = (...columns) => `-- auto-generated definition\ncreate table people\n(\n${columns.map(column => '    ' + column).join(',\n')}\n);\n\n`;
  try {
    const first = await app.definitionForManagedConsole({ key: 'first' }, { object });
    const second = await app.definitionForManagedConsole({ key: 'second' }, { object });
    assert.notEqual(first.uri.toString(), second.uri.toString());
    assert.equal(first.uri.path, '/Database/RB Maria Page 01566/app/tables/people');
    assert.equal(second.uri.path, first.uri.path);
    assert.equal(first.uri.query, 'rbDdlProfile=RB Maria Page 01566');
    assert.equal(second.uri.query, first.uri.query);
    assert.match(first.uri.fragment, /^[0-9a-f-]{36}\.plain$/);
    assert.match(second.uri.fragment, /^[0-9a-f-]{36}\.plain$/);
    assert.notEqual(first.uri.fragment, second.uri.fragment);
    assert.deepEqual(languageSelections, ['sql', 'sql']);
    assert.equal(providers.get(first.uri.scheme).provideTextDocumentContent(first.uri),
      shown('id bigint null'));
    assert.equal(providers.get(second.uri.scheme).provideTextDocumentContent(second.uri),
      shown('id int null'));
    // Server-form table names are unqualified. A refresh must format the new contents
    // and resolve a column in its displayed position while still returning SHOW CREATE.
    sources.first = 'CREATE TABLE `people` (`id` int(11) NOT NULL, `label` varchar(20) NOT NULL, PRIMARY KEY (`id`))';
    vscode.window.activeTextEditor = { document: { uri: first.uri } };
    const refreshed = await app.refresh(first.uri);
    assert.equal(refreshed.source, sources.first);
    const body = providers.get(first.uri.scheme).provideTextDocumentContent(first.uri);
    assert.match(body, /\n    label varchar\(20\) not null\n\);/);
    const member = await app.definitionForManagedConsole({ key: 'first' }, { object, member: { kind: 'column', name: 'label' } });
    assert.deepEqual(member.range.start, { line: 5, character: 4 });
    assert.deepEqual(member.range.end, { line: 5, character: 9 });
    sources.first = 'CREATE TABLE `app`.`people` (`id` bigint)';
    assert.deepEqual([first.range.start, first.range.end], [{ line: 1, character: 13 }, { line: 1, character: 19 }], 'the name in "create table people"');
    assert.equal(globalReads, 0);
    savedSources = 0;
    const unknownCount = await app.definitionForManagedConsole({ key: 'first' }, { object });
    assert.notEqual(unknownCount.uri.toString(), first.uri.toString());
    assert.match(unknownCount.uri.fragment, /^[0-9a-f-]{36}$/,
      'zero saved sources conservatively keeps the qualified title');
    savedSources = 2;
    const multiple = await app.definitionForManagedConsole({ key: 'second' }, { object });
    assert.notEqual(multiple.uri.toString(), second.uri.toString());
    assert.match(multiple.uri.fragment, /^[0-9a-f-]{36}$/,
      'multiple saved sources keep distinct session identities and qualified titles');
    vscode.window.activeTextEditor = { document: { uri: first.uri } };
    sources.first = 'CREATE TABLE `app`.`people` (`id` bigint, `name` varchar(80))';
    assert.equal((await app.refresh(first.uri)).documentUri, first.uri.toString());
    assert.equal(inactiveReads, 2);
    assert.equal(providers.get(first.uri.scheme).provideTextDocumentContent(first.uri),
      shown('id   bigint      null', 'name varchar(80) null'));
    assert.equal(providers.get(second.uri.scheme).provideTextDocumentContent(second.uri),
      shown('id int null'), 'refresh cannot read another profile source');
    assert.equal(await routes.get('rocketbrain.db.openDdlTableData')(first.uri), 'owned-table-grid');
    assert.deepEqual(openedTable.object, object);
    assert.equal(openedTable.origin.key, 'first');
    assert.equal(openedTable.sourceKey, 'profile:first');
    assert.equal(openedTable.assertCurrent(), true);
    assert.equal(globalReads, 0);
    sources.first = 'CREATE TABLE `app`.`people` (`id` smallint)';
    await app.refresh(first.uri);
    assert.equal(openedTable.assertCurrent(), false, 'a refreshed, different DDL invalidates the earlier grid request');
    labels.first = 'Renamed Maria';
    const renamed = await app.definitionForManagedConsole({ key: 'first' }, { object });
    assert.notEqual(renamed.uri.toString(), first.uri.toString(),
      'the same live session must not reuse the old tab title after a profile rename');
    assert.equal(renamed.uri.path, '/Database/Renamed Maria/app/tables/people');
    assert.equal(renamed.uri.query, 'rbDdlProfile=Renamed Maria');
    // A source that is read in another way gives its own text, its place of the name and its own rows.
    let text = 'create view latest as select 1;', saved = true;
    const places = [];
    vscode.window.showTextDocument = async (document, options) => { places.push([document.uri.path, options.selection.start]); vscode.window.activeTextEditor = { document }; };
    const given = { key: 'sqlite:one', object: { schema: 'main', name: 'LATEST', kind: 'table' }, source: 'Local', alive: () => saved,
      read: async () => ({ text, at: 12, kind: 'view', name: 'latest', dialect: 'sqlite' }), openData: () => 'own-rows' };
    const outside = await app.openSourceDefinition(given), outsideUri = vscode.window.activeTextEditor.document.uri;
    assert.deepEqual(places, [['/Database/Local/main/views/latest', { line: 0, character: 12 }]]);
    assert.equal((await app.openSourceDefinition(given)).documentUri, outside.documentUri, 'the same definition keeps its tab');
    text = 'create view latest as select 2;';
    await app.refresh(outsideUri);
    const outsideText = () => providers.get(outsideUri.scheme).provideTextDocumentContent(outsideUri);
    assert.equal(outsideText(), text);
    assert.equal(await routes.get('rocketbrain.db.openDdlTableData')(outsideUri), 'own-rows');
    assert.equal(app.captureNavigationTarget(vscode.window.activeTextEditor.document), undefined);
    saved = false; events.profiles.fire();
    assert.match(outsideText(), /no longer available/);
    assert.equal(providers.get(renamed.uri.scheme).provideTextDocumentContent(renamed.uri),
      shown('id smallint null'));
    events.database.fire({ mysql: false, epoch: 2 });
    assert.equal(providers.get(first.uri.scheme).provideTextDocumentContent(first.uri),
      shown('id smallint null'));
    alive.first = false;
    events.profiles.fire();
    assert.match(providers.get(first.uri.scheme).provideTextDocumentContent(first.uri), /no longer available/);
    assert.match(providers.get(renamed.uri.scheme).provideTextDocumentContent(renamed.uri), /no longer available/);
    assert.equal(providers.get(second.uri.scheme).provideTextDocumentContent(second.uri),
      shown('id int null'));
    alive.second = false;
    events.mode.fire();
    assert.match(providers.get(second.uri.scheme).provideTextDocumentContent(second.uri), /no longer available/);
  } finally { app.dispose(); }
});

test('Database Explorer opens a table of its MySQL source in the same definition editor', async () => {
  const { vscode, providers, events, routes } = definitionHost(), ran = [], shown = [];
  let profile = { id: 'one', name: 'Orders' }, source = 'CREATE TABLE `people` (`id` int(11) NOT NULL, `label` varchar(20) NOT NULL, PRIMARY KEY (`id`))', reconnect = true;
  vscode.commands.executeCommand = async (...command) => {
    ran.push(command);
    if (command[0] === 'rocketbrain.connections.connect' && reconnect) { profile = { id: command[1], name: 'Orders' }; events.database.fire({ mysql: true, epoch: 9 }); }
    return 'ran';
  };
  vscode.window.showTextDocument = async (document, options) => { shown.push([document.uri.path, options.selection.start.line, options.selection.start.character]); vscode.window.activeTextEditor = { document }; };
  const connection = {}, db = { _metadataSession: { connection }, _metadataQuery: async sql => sql.startsWith('SELECT VERSION()') ? { rows: [['8.4.13', 'app']] }
    : sql.startsWith('SELECT TABLE_NAME') ? { rows: [['people']] }
      : sql.startsWith('SELECT @@session.default_storage_engine') ? { rows: [['InnoDB', 'utf8mb4_unicode_ci', '']] } : /^SELECT (?:CHARACTER_SET_NAME|CREATE_OPTIONS)/.test(sql) ? { rows: [] }
        : { rows: [['people', source]], columns: ['Table', 'Create Table'] } };
  const app = registerObjectSources(vscode, { desktop: true, savedSourceCount: () => 2, database: {
    onDidChangeDatabase: events.database.event, activeConnectionProfile: () => profile, catalogSnapshot: () => ({ database: 'app' }), openMysqlObjectData: async (object, _where, { sourceId }) => { ran.push(['data', object, sourceId]); return 'ran'; },
    withDatabaseAdmin: async action => action({ guard: () => true, epoch: 1, db }) } });
  try {
    const browse = routes.get('rocketbrain.db.openObjectSource'), table = { name: 'people', kind: 'table' };
    await browse({ table });
    const uri = vscode.window.activeTextEditor.document.uri, text = () => providers.get(uri.scheme).provideTextDocumentContent(uri);
    assert.match(text(), /^-- auto-generated definition\ncreate table people\n\(/u);
    await browse({ table, column: { name: 'label' } });
    assert.deepEqual(shown, [['/Database/Orders/app/tables/people', 1, 13], ['/Database/Orders/app/tables/people', 5, 4]], 'a column opens the same tab with the caret on its name');
    assert.deepEqual(app.captureNavigationTarget(vscode.window.activeTextEditor.document).object, { schema: 'app', name: 'people', kind: 'table' });
    assert.equal(await routes.get('rocketbrain.db.openDdlTableData')(uri), 'ran');
    assert.deepEqual(ran, [['data', { schema: 'app', name: 'people', kind: 'table' }, 'one']]);
    // Another source in the tree leaves the text. Refresh connects the own one again.
    profile = { id: 'two', name: 'Other' }; events.database.fire({ mysql: true, epoch: 8 });
    assert.match(text(), /create table people/u);
    assert.equal(app.captureNavigationTarget(vscode.window.activeTextEditor.document), undefined);
    source = source.replace('varchar(20)', 'varchar(40)');
    await app.refresh(uri);
    assert.match(text(), /varchar\(40\)/u);
    assert.deepEqual(ran.at(-1), ['rocketbrain.connections.connect', 'one']);
    profile = null; reconnect = false;
    await assert.rejects(app.refresh(uri), /Connect Orders in Database Explorer/u);
  } finally { app.dispose(); }
});
