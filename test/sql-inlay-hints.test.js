'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { insertValueColumnHints } = require('../src/db/sql-inlay-hints');
const { registerSqlInlayHints } = require('../src/db/sql-inlay-hints-vscode');

const catalog = dialect => ({
  database: 'app', dialect, scope: 'database', visibility: 'current-account',
  semanticContextObserved: true, sqlMode: [], tableNameCaseSensitive: false,
  coverage: { tables: 'loaded', columns: 'loaded' }, tables: [{
    name: 'people', columns: [
      { name: 'id', ordinal: 1, extra: '' },
      { name: 'name', ordinal: 2, extra: '' },
      { name: 'hidden', ordinal: 3, extra: 'INVISIBLE' }
    ]
  }]
});

test('MySQL and MariaDB show observed column names for nested and multiple INSERT rows', () => {
  for (const dialect of ['mysql', 'mariadb']) {
    const sql = "SELECT 1;\nINSERT INTO people (id, name) VALUES (1, CONCAT('a,b', 'c')), (2, 'd');";
    const hints = insertValueColumnHints(sql, catalog(dialect));
    assert.deepEqual(hints.map(hint => hint.label), ['id:', 'name:', 'id:', 'name:']);
    assert.deepEqual(hints.map(hint => sql.slice(hint.offset, hint.offset + 1)), ['1', 'C', '2', "'"]);
    assert.deepEqual(insertValueColumnHints('INSERT INTO people VALUES (1, \'Ada\')', catalog(dialect))
      .map(hint => hint.label), ['id:', 'name:']);
  }
});

test('ambiguous syntax or catalog state produces no misleading SQL hints', () => {
  const sql = 'INSERT INTO people (id, name) VALUES (1, \'Ada\')';
  const known = catalog('mysql');
  for (const changed of [
    { ...known, sqlMode: undefined },
    { ...known, semanticContextObserved: false },
    { ...known, coverage: { tables: 'loaded', columns: 'partial' } },
    { ...known, tables: [...known.tables, { ...known.tables[0], name: 'PEOPLE' }] }
  ]) assert.deepEqual(insertValueColumnHints(sql, changed), []);
  for (const source of [
    "INSERT INTO people (id, name) SELECT id, name FROM people",
    "INSERT INTO people (id, name) VALUES (1)",
    "INSERT INTO people (id, name) VALUES (1, 'Ada'), (2)",
    "INSERT INTO people (id, name) VALUES (1, 'unclosed)",
    "/*! INSERT INTO people (id, name) VALUES (1, 'Ada') */",
    "INSERT INTO other.people (id, name) VALUES (1, 'Ada')"
  ]) assert.deepEqual(insertValueColumnHints(source, known), [], source);
});

function host(source, { profile = false, given = catalog('mysql') } = {}) {
  class Emitter {
    constructor() { this.listeners = new Set(); this.event = fn => {
      this.listeners.add(fn); return { dispose: () => this.listeners.delete(fn) };
    }; }
    fire(value) { for (const fn of this.listeners) fn(value); }
    dispose() { this.listeners.clear(); }
  }
  class InlayHint {
    constructor(position, label, kind) { Object.assign(this, { position, label, kind }); }
  }
  const events = { configuration: new Emitter(), database: new Emitter(), sessions: new Emitter(),
    profile: new Emitter(), editor: new Emitter(), close: new Emitter() };
  const settings = { enabled: true, insertValues: true };
  let mode = 'datagrip', captures = 0, frameCurrent = true;
  const uri = { scheme: profile ? 'rocketbrain-profile-sql' : 'untitled', toString: () => 'sql:fixture' };
  const offsetAt = point => source.split('\n').slice(0, point.line).reduce((n, line) => n + line.length + 1, 0) + point.character;
  const positionAt = offset => {
    const parts = source.slice(0, offset).split('\n');
    return { line: parts.length - 1, character: parts.at(-1).length };
  };
  const document = { uri, languageId: 'sql', version: 1, isClosed: false, getText: () => source,
    offsetAt, positionAt };
  const vscode = {
    EventEmitter: Emitter, InlayHint, InlayHintKind: { Parameter: 2 },
    languages: { registerInlayHintsProvider(_selector, value) {
      vscode.provider = value; return { dispose() {} };
    } },
    workspace: { isTrusted: true, getConfiguration: () => ({ get: (key, fallback) => settings[key] ?? fallback }),
      onDidChangeConfiguration: events.configuration.event,
      onDidCloseTextDocument: events.close.event },
    window: { activeTextEditor: { document }, onDidChangeActiveTextEditor: events.editor.event }
  };
  const registration = registerSqlInlayHints(vscode, {
    getMode: () => mode, catalogSnapshot: () => given, isProfileSql: () => profile,
    async captureProfileSqlCatalog() {
      captures++;
      return { catalog: catalog('mariadb'), assertCurrent() {
        if (!frameCurrent) throw Error('Session changed');
      } };
    },
    onDidChangeDatabase: events.database.event,
    onDidChangeProfileSessions: events.sessions.event,
    onDidChangeSqlFileProfile: events.profile.event
  });
  const range = { start: positionAt(0), end: positionAt(source.length) };
  const hints = () => vscode.provider.provideInlayHints(document, range, { isCancellationRequested: false });
  return { vscode, document, events, settings, registration, hints,
    setMode: value => { mode = value; registration.refresh(); },
    setFrameCurrent: value => { frameCurrent = value; },
    captures: () => captures };
}

test('registered DataGrip provider obeys Settings toggles, mode and catalog refresh', async () => {
  const h = host('INSERT INTO people (id, name) VALUES (1, \'Ada\')');
  try {
    assert.deepEqual((await h.hints()).map(item => item.label), ['id:', 'name:']);
    h.settings.insertValues = false;
    h.events.configuration.fire({ affectsConfiguration: key => key === 'rocketbrain.sql.inlayHints' });
    assert.deepEqual(await h.hints(), []);
    h.settings.insertValues = true;
    h.settings.enabled = false;
    assert.deepEqual(await h.hints(), []);
    h.settings.enabled = true;
    h.setMode('intellij');
    assert.deepEqual(await h.hints(), []);
    h.setMode('datagrip');
    h.events.database.fire();
    assert.equal((await h.hints()).length, 2);
  } finally { h.registration.dispose(); }
});

test('a console of another engine has the hints of its statements, each kind under its own setting', async () => {
  const column = (name, nullable = true) => ({ name, type: 'int', nullable }), given = { database: 'public', dialect: 'postgresql', complete: true, coverage: { tables: 'loaded', columns: 'loaded', foreignKeys: 'loaded' }, views: [], triggers: [], routines: [{ name: 'price_of', type: 'FUNCTION', parameters: ['book_id'] }],
    tables: [{ name: 'shelf', kind: 'table', columns: [column('id', false)], foreignKeys: [], uniqueKeys: [['id']] }, { name: 'book', kind: 'table', columns: [column('id', false), column('shelf_id')], uniqueKeys: [['id']], foreignKeys: [{ referencedTable: 'shelf', columns: [{ name: 'shelf_id', referencedColumn: 'id' }] }] }] };
  const h = host('insert into book values (1, 2);\ninsert into book (id) select price_of(3);\nselect 1 from book b left join shelf s on s.id = b.shelf_id;', { given }), labels = async () => (await h.hints()).map(item => item.label);
  try {
    assert.deepEqual(await labels(), ['id:', 'shelf_id:', 'id:', 'book_id:', '1..n<->0..1:']); h.settings.joinInner = false; assert.equal((await labels()).length, 5); h.settings.joinLeft = false; assert.deepEqual(await labels(), ['id:', 'shelf_id:', 'id:', 'book_id:']);
    h.settings.insertValues = false; h.settings.arguments = false; assert.deepEqual(await labels(), ['id:']); h.settings.enabled = false; assert.deepEqual(await labels(), []);
  } finally { h.registration.dispose(); }
  // The schema may stand before the names. The same table in a schema that nobody read is another one.
  const own = host('select 1 from garden.book b join garden.shelf s on s.id = b.shelf_id;\nselect 1 from other.book b join garden.shelf s on s.id = b.shelf_id;\ninsert into garden.book values (1, 2);', { given: { ...given, database: 'garden' } });
  try { assert.deepEqual((await own.hints()).map(item => [item.position.line, item.label]), [[0, '1..n<->1:'], [2, 'id:'], [2, 'shelf_id:']]); } finally { own.registration.dispose(); }
});

test('profile console uses its own checked catalog and recaptures a changed session', async () => {
  const h = host('INSERT INTO people (id, name) VALUES (1, \'Ada\')', { profile: true });
  try {
    assert.equal((await h.hints()).length, 2);
    assert.equal(h.captures(), 1);
    assert.equal((await h.hints()).length, 2);
    assert.equal(h.captures(), 1);
    h.setFrameCurrent(false);
    assert.deepEqual(await h.hints(), []);
    h.setFrameCurrent(true);
    h.events.sessions.fire();
    assert.equal((await h.hints()).length, 2);
    assert.equal(h.captures(), 3);
  } finally { h.registration.dispose(); }
});
