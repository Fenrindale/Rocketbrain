'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { DatabaseSync } = require('node:sqlite');
const { createSqliteSource, changeSqliteSchema } = require('../src/db/live/sqlite-source');
const { readSqliteObject, objectMigration, submitSqliteObject } = require('../src/db/sqlite-object-migration');
const { registerObjectSources } = require('../src/db/object-source-vscode');
const { sqliteObjectSource } = require('../src/db/sqlite-object-editor-vscode');

const initial = `CREATE TABLE item(id integer primary key, title text);
  INSERT INTO item VALUES (7, 'first');
  CREATE VIEW labels AS SELECT id, title FROM item;
  CREATE TRIGGER edit_title INSTEAD OF UPDATE ON labels BEGIN
    UPDATE item SET title=new.title WHERE id=old.id;
  END;
  CREATE TRIGGER remove_label INSTEAD OF DELETE ON labels BEGIN DELETE FROM item WHERE id=old.id; END;
  CREATE TRIGGER mark AFTER INSERT ON item BEGIN UPDATE item SET title='kept' WHERE id=new.id; END;`;
async function fixture(t) {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'rb-object-migration-'));
  t.after(() => fs.rm(folder, { recursive: true, maxRetries: 4 }));
  const file = path.join(folder, 'one.sqlite');
  function sql(text) {
    const db = new DatabaseSync(file);
    try { return /^select/i.test(text) ? db.prepare(text).all().map(row => ({ ...row })) : db.exec(text); }
    finally { db.close(); }
  }
  sql(initial);
  const run = (statements, options) => changeSqliteSchema(createSqliteSource({ file, existing: true }), statements, options);
  const read = (name = 'labels', kind = 'view') => readSqliteObject(file, name, { kind });
  const submit = (base, draft, edited = objectMigration(base, draft).preview, guard = () => {}, signal = new AbortController().signal) =>
    submitSqliteObject(file, run, base, draft, edited, guard, signal);
  return { sql, read, file, submit };
}

test('Submit recreates a SQLite view and its own triggers in order, and accepts the edited projection in Preview', async t => {
  const { sql, read, submit } = await fixture(t);
  const { base, text } = await read();
  assert.equal((await read('item', 'table')).base, undefined);
  const draft = text.replace('title FROM', 'title, id + 1 AS n FROM');
  const { preview } = objectMigration(base, draft);
  assert.ok(preview.startsWith(`drop view labels;\n\n${draft.trim()}\n\n`));
  assert.ok(preview.indexOf('CREATE TRIGGER edit_title') < preview.indexOf('CREATE TRIGGER remove_label'));
  assert.deepEqual(sql('select * from labels'), [{ id: 7, title: 'first' }]);
  const after = await submit(base, draft, ' ' + preview.replace('+ 1', '+ 2'));
  assert.deepEqual(after, (await read()).base);
  assert.deepEqual(after.triggers, base.triggers);
  assert.deepEqual(sql('select * from labels'), [{ id: 7, title: 'first', n: 9 }]);
  sql("update labels set title='changed' where id=7");
  assert.equal(sql('select title from item')[0].title, 'changed');
});

test('a trigger body stays one statement even with embedded semicolons, comments and quoted object names', async t => {
  const { sql, read, submit } = await fixture(t);
  sql(`CREATE TRIGGER "it's ""quoted""" after update on item begin select 1; end;`);
  const { base, text } = await read(`it's "quoted"`, 'trigger');
  const draft = text.replace('select 1;', "select 'a;b'; /* ; */ select 2;");
  const { preview } = objectMigration(base, draft);
  assert.ok(preview.startsWith(`drop trigger "it's ""quoted""";`));
  assert.equal((await submit(base, draft)).text, draft);
  const mark = await read('mark', 'trigger');
  await submit(mark.base, mark.text.replace("'kept'", "'updated'"));
  sql("insert into item values (8, 'new')");
  assert.equal(sql('select title from item where id=8')[0].title, 'updated');
});

test('Object Migration refuses another object, another owner, temporary DDL, extra statements and edits to generated SQL', async t => {
  const { read, sql, submit } = await fixture(t);
  const { base, text } = await read();
  const { preview, statements } = objectMigration(base, text);
  for (const draft of ['CREATE TEMP VIEW labels AS SELECT 1', 'CREATE VIEW main.labels AS SELECT 1',
    'CREATE VIEW IF NOT EXISTS labels AS SELECT 1', 'CREATE VIEW other AS SELECT 1', 'DROP VIEW labels',
    text + 'commit;', text + '\0', text + 'delete from item;', 'CREATE VIEW labels AS SELECT ('])
    assert.throws(() => objectMigration(base, draft));
  for (const bad of [preview.replace('view labels;', 'table item;'), preview.replace('new.title', 'old.title'),
    preview.replace('FROM item;', 'FROM item; commit;')]) assert.throws(() => statements(bad));
  const mark = await read('mark', 'trigger');
  assert.throws(() => objectMigration(mark.base, mark.text.replace('ON item', 'ON labels')), /original/);
  await assert.rejects(submit(base, text, 'drop table item;'), /DROP/);
  assert.deepEqual(sql('select * from labels'), [{ id: 7, title: 'first' }]);
});

test('a view rejected after CREATE, a late source change and cancellation all roll back DROP and its triggers', async t => {
  const { read, submit, sql } = await fixture(t);
  const { base, text } = await read();
  await assert.rejects(submit(base, text.replace('FROM item', 'FROM missing')), /missing/);
  assert.deepEqual((await read()).base, base);
  let checks = 0;
  await assert.rejects(submit(base, text, undefined, () => { if (++checks === 7) throw Error('profile changed'); }), /profile changed/);
  assert.deepEqual((await read()).base, base);
  const controller = new AbortController();
  checks = 0;
  await assert.rejects(submit(base, text, undefined, () => { if (++checks === 4) controller.abort(); }, controller.signal), /abort/i);
  assert.deepEqual((await read()).base, base);
  assert.deepEqual(sql('select * from labels'), [{ id: 7, title: 'first' }]);
});

test('the writer detects a changed schema, altered SQL under the same schema version and replacement of a same-named file', async t => {
  const { file, sql, read, submit } = await fixture(t);
  const { base, text } = await read();
  sql('create table extra(n)');
  await assert.rejects(submit(base, text), /changed/);
  sql(`drop view labels; create view labels as select id from item; pragma schema_version=${base.version}`);
  await assert.rejects(submit(base, text), /changed/);
  assert.deepEqual(sql('select * from labels'), [{ id: 7 }]);
  await fs.rename(file, file + '.previous');
  await assert.rejects(submit(base, text));
  await assert.rejects(fs.stat(file), { code: 'ENOENT' });
  sql(initial);
  await assert.rejects(submit(base, text), /changed/);
  assert.deepEqual(sql('select * from labels'), [{ id: 7, title: 'first' }]);
});

test('SQLite itself must consume the entire statement before a migration step can run', async t => {
  const { file, sql } = await fixture(t);
  const connection = await createSqliteSource({ file, existing: true }).connect();
  try { await assert.rejects(connection.run('DROP VIEW labels; SELECT 1;', { single: true }), /one complete/); }
  finally { await connection.close(); }
  assert.deepEqual(sql('select * from labels'), [{ id: 7, title: 'first' }]);
});

test('an oversized definition remains readable without becoming a partial migration', async t => {
  const { sql, read } = await fixture(t);
  sql(`CREATE VIEW huge AS SELECT '${'a'.repeat(210000)}' AS n`);
  const result = await read('huge');
  assert.equal(result.base, undefined);
  assert.ok(result.text.length > 210000);
});

async function host(t) {
  const { sql, file } = await fixture(t);
  const commands = new Map(), providers = new Map(), models = new Map(), errors = [], state = {};
  const noop = () => ({ dispose() {} });
  class Event {
    listeners = new Set();
    event = listener => { this.listeners.add(listener); return { dispose: () => this.listeners.delete(listener) }; };
    fire(value) { for (const listener of this.listeners) listener(value); }
    dispose() { this.listeners.clear(); }
  }
  const changed = new Event(), active = new Event(), closed = new Event();
  const uri = value => ({ ...value, with: other => uri({ ...value, ...other }),
    toString: () => `${value.scheme}:${value.path}?${value.query}#${value.fragment}` });
  const register = (key, provider) => { providers.set(key, provider); return noop(); };
  const workspace = { isTrusted: true, registerTextDocumentContentProvider: register, registerFileSystemProvider: register,
    onDidCloseTextDocument: closed.event, onDidChangeTextDocument: changed.event,
    async openTextDocument(target) {
      if (models.has(String(target))) return models.get(String(target));
      const provider = providers.get(target.scheme);
      let text = provider.readFile ? provider.readFile(target).toString() : provider.provideTextDocumentContent(target);
      const document = { uri: target, languageId: 'sql', version: 1, isClosed: false, isDirty: false, getText: () => text, positionAt: offset => offset,
        change(next) { text = next; document.version++; document.isDirty = true; changed.fire({ document }); },
        async save() { provider.writeFile(target, Buffer.from(text), { overwrite: true }); document.isDirty = false; return true; },
        close() { document.isClosed = true; models.delete(String(target)); closed.fire(document); }
      };
      models.set(String(target), document);
      return document;
    } };
  const window = { onDidChangeActiveTextEditor: active.event, showErrorMessage: message => errors.push(message), showWarningMessage: message => errors.push(message),
    withProgress: (_, work) => work({}, { onCancellationRequested: noop }),
    async showTextDocument(document) {
      window.activeTextEditor = { document, async edit(work) { work({ replace: (_, text) => document.change(text) }); return true; } };
      active.fire(window.activeTextEditor);
      return window.activeTextEditor;
    } };
  const vscode = { workspace, window, Uri: { from: uri }, EventEmitter: Event, Range: class {}, CancellationError: class extends Error {},
    FileSystemError: { FileNotFound: () => Error('missing'), NoPermissions: () => Error('denied') }, FileChangeType: { Changed: 1 },
    FileType: { File: 1 }, ProgressLocation: { Notification: 1 },
    commands: { registerCommand(id, action) { commands.set(id, action); return noop(); },
      async executeCommand(id, ...args) {
        if (id === 'setContext') state.enabled = args[1];
        else if (id === 'rocketbrain.desktop.objectMigration') return state.review?.(args[0]);
        else if (id === 'rocketbrain.desktop.question') return state.refresh;
        else if (id === 'vscode.diff') state.diff = args;
        else assert.fail(id);
      } } };
  const app = registerObjectSources(vscode, { desktop: true, database: { onDidChangeDatabase: noop } });
  t.after(() => app.dispose());
  const item = { engine: 'sqlite', revision: 1, route: () => ({ file }) };
  const live = { find: () => item, run: (_, statements, options) => changeSqliteSchema(createSqliteSource({ file, existing: true }), statements, options) };
  async function open(name = 'labels') {
    await app.openSourceDefinition({ key: 'sqlite:p', source: 'one', object: { kind: 'table', schema: 'main', name },
      ...sqliteObjectSource(live, 'p', 1, file, name), alive: () => item.revision === 1, openData: () => 'data' });
    return window.activeTextEditor.document;
  }
  return { open, state, item, errors, providers, sql, run: verb => commands.get(`rocketbrain.db.${verb}ObjectSource`)() };
}

test('Ctrl+S retains a local draft across tab closes, Compare shows its original, Cancel and Roll back leave SQLite unchanged', async t => {
  const { open, run, state, providers, sql, errors } = await host(t);
  assert.equal((await open('item')).uri.scheme, 'rocketbrain-object-source');
  const doc = await open(), before = doc.getText(), draft = before.replace('id, title', 'id');
  assert.equal(doc.uri.scheme, 'rocketbrain-object-edit');
  const files = providers.get(doc.uri.scheme);
  assert.throws(() => files.readFile(doc.uri.with({ fragment: 'unknown' })), /missing/);
  assert.throws(() => files.delete(doc.uri), /denied/);
  doc.change(draft);
  assert.equal(state.enabled, true);
  await doc.save();
  assert.equal(state.enabled, true);
  doc.close();
  const again = await open();
  assert.equal(again.getText(), draft);
  await run('compare');
  const [left, right] = state.diff;
  assert.equal(providers.get(left.scheme).provideTextDocumentContent(left), before);
  assert.equal(right, again.uri);
  await run('submit');
  assert.equal(again.getText(), draft);
  await run('rollback');
  assert.equal(again.getText(), before);
  assert.equal(state.enabled, false);
  assert.deepEqual(sql('select * from labels'), [{ id: 7, title: 'first' }]);
  assert.deepEqual(errors, []);
});

test('an edited preview changes the database and editor together, a rejected migration leaves the draft in place', async t => {
  const { open, run, state, errors, sql } = await host(t);
  const doc = await open(), bad = doc.getText().replace('title FROM', 'missing FROM');
  doc.change(bad);
  state.review = ({ preview }) => ({ text: preview });
  await run('submit');
  assert.match(errors.pop(), /missing/);
  assert.equal(doc.getText(), bad);
  assert.equal(state.enabled, true);
  state.review = ({ preview }) => ({ text: preview.replace('missing FROM', 'title, 3 AS n FROM') });
  await run('submit');
  assert.deepEqual(errors, []);
  assert.equal(state.enabled, false);
  assert.equal(doc.getText(), bad.replace('missing FROM', 'title, 3 AS n FROM'));
  assert.equal(sql('select n from labels')[0].n, 3);
});

test('Refresh requires confirmation for local edits; a new draft or source revision during review blocks Submit', async t => {
  const { open, run, state, errors, sql, item } = await host(t);
  const doc = await open(), draft = doc.getText().replace('title FROM', 'title, 4 AS n FROM');
  doc.change(draft);
  sql('drop view labels; create view labels as select id from item');
  await run('refresh');
  assert.equal(doc.getText(), draft);
  state.refresh = true;
  await run('refresh');
  assert.match(doc.getText(), /as select id from item/i);
  doc.change(draft);
  state.review = ({ preview }) => { doc.change(draft.replace('4', '5')); return { text: preview }; };
  await run('submit');
  assert.match(errors.pop(), /changed/);
  assert.equal(doc.getText(), draft.replace('4', '5'));
  state.review = ({ preview }) => { item.revision++; return { text: preview }; };
  await run('submit');
  assert.match(errors.pop(), /changed/);
  assert.deepEqual(sql('select * from labels'), [{ id: 7 }]);
});
