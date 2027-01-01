'use strict';

// Rename of an object of a PostgreSQL or MySQL server with what names it (docs/desktop-05800-rename-usages.md): what the Refactoring Preview lists, what Refactor changes in files and in the tabs of definitions,
// and what it leaves alone. Stand-ins are the editor, the server and the tabs; the names of the texts are read by the modules of the application.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { createRenamePreview, renameScopes, scheme } = require('../src/db/rename-preview-vscode');
const { serverRename } = require('../src/db/server-rename-vscode');
const { catalogLookup } = require('../src/db/sql-usages');
const { objectLookup } = require('../src/db/sql-object-usages');
const { namesOf } = require('../src/db/tree-objects');

const ROUTINE = "create function shelf_name(wanted integer) returns setof shelf\n    language sql\nas\n$$ select label from shelf where id = wanted /* the shelf */ $$;\n";
const VIEW = 'create view shelf_labels as\nSELECT id, label FROM shelf;\n', TRIGGER = 'create trigger added after insert on shelf for each row execute function note();\n';

/**
 * A project with a data source. `stored` are the definitions of the server: [{ kind, name, text, table, after, isFixed, isUnsent }], where `after` is what it gives once the object has its new name.
 * `files`: { name: [text, owner] } with 'console', 'query', 'file' (read with the source though it belongs to none), 'other' or nothing.
 */
async function project(t, { dialect = 'postgresql', target = { kind: 'table', name: 'shelf' }, stored = [], files = {}, notes = [], unattached = true } = {}) {
  const folder = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'rb-rename-'))); t.after(() => fs.rm(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 }));
  const documents = [], owners = new Map(), providers = new Map(), seen = { previews: [], warnings: [], told: [], ran: 0, consoles: 0, kept: [], shown: 0, answers: {} }, stateful = { isRenamed: false };
  const uriOf = file => { const own = pathToFileURL(file); return { scheme: 'file', authority: '', query: '', fragment: '', path: own.pathname, fsPath: file, toString: () => own.href }; };
  for (const [name, [text, owner]] of Object.entries(files)) {
    const file = path.join(folder, name), uri = uriOf(file); await fs.writeFile(file, text); let now = text; owners.set(String(uri), owner);
    documents.push({ uri, languageId: name.endsWith('.sql') ? 'sql' : 'plaintext', version: 1, isClosed: false, getText: () => now, positionAt: offset => offset, change(next) { now = next; this.version++; } });
  }
  const parse = value => { const [, own, place, query] = /^([\w-]+):([^?]*)\??(.*)$/u.exec(value); return { scheme: own, path: place, query, toString: () => value }; };
  const vscode = {
    Uri: { file: uriOf, parse: value => documents.find(item => String(item.uri) === value)?.uri ?? parse(value), from: ({ scheme: own, path: place, query }) => parse(`${own}:${place}?${query}`) },
    WorkspaceEdit: class { edits = []; replace(uri, range, text) { this.edits.push({ uri, range, text }); } }, Range: class { constructor(start, end) { Object.assign(this, { start, end }); } },
    workspace: { isTrusted: true, textDocuments: [], getWorkspaceFolder: () => ({}), registerTextDocumentContentProvider(own, provider) { providers.set(own, provider); return { dispose() {} }; },
      findFiles: async mask => documents.map(item => item.uri).filter(uri => mask.includes('txt') || uri.path.endsWith('.sql')),
      openTextDocument: async uri => documents.find(item => String(item.uri) === String(uri)) ?? { getText: () => providers.get(uri.scheme).provideTextDocumentContent(uri) },
      async applyEdit({ edits }) { for (const { uri, range, text } of edits.toReversed()) { const own = documents.find(item => item.uri === uri), before = own.getText(); own.change(before.slice(0, range.start) + text + before.slice(range.end)); } return true; } },
    window: { tabGroups: { all: [] }, visibleTextEditors: [], showWarningMessage: text => { seen.warnings.push(text); }, showInformationMessage: text => { seen.told.push(text); } }
  };
  const database = { describeEditorFile: uri => { const own = owners.get(String(uri)); return ['console', 'query', 'other'].includes(own) ? { kind: own === 'other' ? 'console' : own, profileId: own === 'other' ? 'another' : 'live' } : undefined; }, consoleFilesOf: async () => documents.filter(item => owners.get(String(item.uri)) === 'console').map(item => item.uri.fsPath) };
  const catalog = { dialect, database: 'inventory', tables: [{ name: 'shelf', columns: ['id', 'label'] }, { name: 'book', columns: ['id', 'shelf_id'] }], views: [{ name: 'shelf_labels', columns: ['id', 'label'] }] };
  const options = { dialect, lookup: catalogLookup(catalog), objects: objectLookup([catalog, { dialect, database: 'inventory', routines: stored.filter(item => item.kind === 'function').map(({ name }) => ({ name, type: 'function' })) }], 'inventory') };
  const whole = { schema: 'inventory', ...target, key: target.kind === 'column' ? `column:inventory\0${target.table}\0${target.name}` : ['function', 'procedure'].includes(target.kind) ? `${target.kind}:inventory\0${target.name}` : `table:inventory\0${target.name}` };
  const source = { id: 'live', name: 'live.db', names: namesOf({ family: 'jdbc', dialect, current: 'inventory' }), assertCurrent() {} }, asked = [];
  const usages = { optionsOf: () => options, storedOf: async () => { asked.push('stored'); return { found: stored.map(({ kind, name, text, table }) => ({ kind, schema: 'inventory', name, text, table })), notes }; } };
  const definitions = {
    of: ({ kind, name }) => { const own = stored.find(item => item.kind === kind && item.name === name); return { own, async read() { const text = stateful.isRenamed && own.after !== undefined ? own.after : own.text; return { text, base: own.isFixed ? undefined : { text } }; } }; },
    isChanged: ({ own }) => own.isUnsent === true, keep: ({ own }, { base, draft }) => { seen.kept.push([own.name, draft]); assert.equal(typeof base.text, 'string'); }, show: () => { seen.shown++; }
  };
  const execute = async (id, request) => { if (id === 'rocketbrain.desktop.findUsagesWindow') { seen.previews.push(request); return undefined; } if (id === 'rocketbrain.desktop.renameChanges') return seen.answers.changes; assert.fail(id); };
  const preview = createRenamePreview(vscode, database, { execute, withProgress: (_title, work) => work(new AbortController().signal), subscriptions: [] });
  const engine = serverRename(database, { source, subject: { source: { id: 'live', dialect, catalog }, target: whole }, usages, definitions, speaks: uri => unattached && owners.get(String(uri)) === 'file' });
  return { seen, asked, preview, documents, stateful, text: name => documents.find(item => item.uri.path.endsWith(`/${name}`)).getText(), document: name => documents.find(item => item.uri.path.endsWith(`/${name}`)),
    snapshot: uri => providers.get(scheme).provideTextDocumentContent(parse(uri)),
    start: (name, answer = {}) => preview.start({ engine, source, target: whole, scope: { id: 'project', label: 'Project Files' }, answer: { name, ...answer }, rename: async () => { seen.ran++; stateful.isRenamed = true; return { state: seen.answers.rename ?? 'applied' }; }, toConsole: () => { seen.consoles++; } }),
    refactor: (left = [], checks) => preview.renameUsagesApply(seen.previews.at(-1).id, left, checks) };
}
const STORED = [{ kind: 'view', name: 'shelf_labels', text: VIEW, after: VIEW.replace('FROM shelf', 'FROM rack') }, { kind: 'function', name: 'shelf_name', text: ROUTINE, after: ROUTINE.replace('setof shelf', 'setof rack') }, { kind: 'trigger', name: 'added', table: 'shelf', text: TRIGGER }];
const listed = preview => preview.places.map(({ type, note }) => [type, note === undefined ? 'changes' : note.split(/[. ]/u, 2).join(' ')]);

test('the statement stands beside the usages, with a box and a console of its own', async t => {
  const { seen, start, refactor, preview } = await project(t, { files: { 'one.sql': ['select * from shelf;', 'console'] } });
  await start('rack', { preview: true });
  const [shown] = seen.previews; assert.equal(shown.caption, 'Table to be renamed to rack'); assert.equal(shown.detail, 'inventory [live.db]');
  assert.deepEqual(shown.actions.map(({ label, check, checked, side, clears, keep }) => ({ label, check, checked, side, clears, keep })), [
    { label: 'Execute SQL Script', check: 'run', checked: true, side: undefined, clears: undefined, keep: undefined }, { label: 'Open in Console', check: undefined, checked: undefined, side: true, clears: 'run', keep: true },
    { label: 'Refactor', check: undefined, checked: undefined, side: undefined, clears: undefined, keep: undefined }, { label: 'Cancel', check: undefined, checked: undefined, side: undefined, clears: undefined, keep: undefined }]);
  // The console takes the statement and the preview stays.
  await preview.renameUsagesConsole(shown.id); assert.equal(seen.consoles, 1); assert.equal(seen.ran, 0);
  assert.deepEqual(await refactor([], { run: true }), { state: 'applied' }); assert.equal(seen.ran, 1);
  await assert.rejects(preview.renameUsagesConsole(shown.id), /out of date/u);
});

test('without the mark at Execute SQL Script only the texts change', async t => {
  const { seen, start, refactor, text } = await project(t, { files: { 'one.sql': ['select * from shelf;', 'console'] }, stored: [STORED[1]] });
  await start('rack', { preview: true, loaded: true }); await refactor([], { run: false });
  assert.equal(seen.ran, 0); assert.equal(text('one.sql'), 'select * from rack;'); assert.deepEqual(seen.kept, [['shelf_name', ROUTINE.replace('setof shelf', 'setof rack').replace('from shelf', 'from rack')]]);
});

test('code of consoles, attached files and files of the same dialect changes, and that of others does not', async t => {
  const sql = "select shelf.id from shelf; -- the shelf\nselect 'shelf';\n", files = { 'console.sql': [sql, 'console'], 'attached.sql': [sql, 'query'], 'project.sql': [sql, 'file'], 'other.sql': [sql, 'other'], 'notes.txt': ['the shelf', undefined] };
  const { seen, start, refactor, text } = await project(t, { files });
  assert.equal((await start('rack', { comments: true, text: true })).state, 'preview', 'text that only looks like the name is reviewed first');
  const types = seen.previews[0].places.map(({ uri, type }) => `${uri.split('/').at(-1)} ${type}`);
  assert.deepEqual([...new Set(types)].sort(), ['attached.sql Unclassified', 'attached.sql Usage in comments', 'console.sql Usage in Database Consoles', 'console.sql Usage in comments', 'notes.txt Unclassified', 'project.sql Unclassified', 'project.sql Usage in comments']);
  await refactor([], { run: true });
  for (const name of ['console.sql', 'attached.sql', 'project.sql']) assert.equal(text(name), sql.replace('shelf.id from shelf', 'rack.id from rack'), name);
  assert.equal(text('other.sql'), sql); assert.equal(text('notes.txt'), 'the shelf');
});

test('a file whose data source nobody can tell is only searched for text', async t => {
  const { seen, start, text } = await project(t, { files: { 'project.sql': ['select * from shelf;', 'file'] }, unattached: false });
  await start('rack', { text: true, preview: true });
  assert.deepEqual(listed(seen.previews[0]), [['Unclassified', 'Text occurrence']]); assert.equal(text('project.sql'), 'select * from shelf;');
});

test('PostgreSQL follows in its views and triggers, and a routine waits for Submit with what is left', async t => {
  const { seen, start, refactor, snapshot } = await project(t, { stored: STORED });
  await start('rack', { loaded: true, preview: true });
  const [shown] = seen.previews;
  assert.deepEqual(listed(shown), [['Usage in Views', 'The server'], ['Usage in Routines', 'changes'], ['Usage in Routines', 'changes'], ['Usage in Triggers', 'The server']]);
  assert.deepEqual([...new Set(shown.places.map(({ unit }) => unit.title))], ['shelf_labels', 'shelf_name', 'added']);
  assert.equal(snapshot(shown.places[0].uri), VIEW);
  assert.deepEqual(await refactor([], { run: true }), { state: 'applied', definitions: ['shelf_name'] });
  assert.deepEqual(seen.kept, [['shelf_name', ROUTINE.replace('setof shelf', 'setof rack').replace('from shelf', 'from rack')]]); assert.equal(seen.shown, 1);
  assert.deepEqual(seen.told, ['Changed here and not submitted yet: shelf_name.']); assert.deepEqual(seen.warnings, []);
});

test('MySQL follows nowhere: a view and a trigger wait for Submit too', async t => {
  const stored = [{ kind: 'view', name: 'shelf_labels', text: 'create definer = root@localhost view shelf_labels as\nselect `inventory`.`shelf`.`id` AS `id` from `inventory`.`shelf`;' },
    { kind: 'trigger', name: 'added', table: 'shelf', text: 'create trigger added after insert on shelf for each row update shelf set label = NEW.label;', after: 'create trigger added after insert on rack for each row update shelf set label = NEW.label;' }];
  const { seen, start, refactor } = await project(t, { dialect: 'mysql', stored });
  await start('rack', { loaded: true, preview: true }); await refactor([], { run: true });
  assert.deepEqual(seen.kept, [['shelf_labels', 'create definer = root@localhost view shelf_labels as\nselect `inventory`.rack.`id` AS `id` from `inventory`.rack;'], ['added', 'create trigger added after insert on rack for each row update rack set label = NEW.label;']]);
});

test('without loaded sources the definitions are only searched for words, and without comments not at all', async t => {
  const { seen, asked, start } = await project(t, { stored: STORED });
  assert.deepEqual(await start('rack', {}), { state: 'applied' }); assert.deepEqual(asked, []);
  await start('crate', { comments: true });
  assert.deepEqual(seen.previews[0].places.map(({ type }) => type), ['Usage in comments']); assert.deepEqual(asked, ['stored']);
});

test('only what is in doubt is reviewed first: code that changes is not', async t => {
  const { seen, start, text } = await project(t, { stored: [STORED[0], { ...STORED[1], text: ROUTINE.replace(' /* the shelf */', ''), after: undefined }], files: { 'one.sql': ['select * from shelf;', 'console'] } });
  const answer = await start('rack', { loaded: true, comments: true, text: true });
  assert.deepEqual(answer, { state: 'applied', definitions: ['shelf_name'] }); assert.equal(seen.previews.length, 0); assert.equal(text('one.sql'), 'select * from rack;');
});

test("a definition with somebody's own changes, or one that cannot be changed, is listed and left alone", async t => {
  const { seen, start, refactor } = await project(t, { stored: [{ ...STORED[1], isUnsent: true }, { ...STORED[1], name: 'other_name', isFixed: true }] });
  assert.equal((await start('rack', { loaded: true })).state, 'preview');
  assert.deepEqual(listed(seen.previews[0]), [['Usage in Routines', 'This definition'], ['Usage in Routines', 'This definition'], ['Usage in Routines', 'This definition'], ['Usage in Routines', 'This definition']]);
  assert.match(seen.previews[0].places[0].note, /not submitted/u); assert.match(seen.previews[0].places[2].note, /cannot be changed here/u);
  await refactor([], { run: true }); assert.equal(seen.ran, 1); assert.deepEqual(seen.kept, []); assert.equal(seen.shown, 0);
});

test('a usage that was left out stays as it is', async t => {
  const { seen, start, refactor, text } = await project(t, { stored: [{ ...STORED[1], after: undefined }], files: { 'one.sql': ['select * from shelf; select * from shelf;', 'console'] } });
  await start('rack', { loaded: true, preview: true });
  const { places } = seen.previews[0], of = type => places.filter(place => place.type === type);
  await refactor([of('Usage in Routines')[1], of('Usage in Database Consoles')[0]].map(({ uri, line, column, endLine, endColumn }) => ({ uri, line, column, endLine, endColumn })), { run: true });
  assert.equal(text('one.sql'), 'select * from shelf; select * from rack;'); assert.deepEqual(seen.kept, [['shelf_name', ROUTINE.replace('setof shelf', 'setof rack')]]);
});

test('a definition that is another one after the rename is told of and not touched', async t => {
  const { seen, start } = await project(t, { stored: [{ ...STORED[1], text: ROUTINE.replace(' /* the shelf */', ''), after: 'create function shelf_name() returns integer language sql as $$ select 1 $$;' }] });
  await start('rack', { loaded: true });
  assert.deepEqual(seen.kept, []); assert.deepEqual(seen.warnings, ['These definitions could not be changed: shelf_name. Review them in their tabs.']); assert.deepEqual(seen.told, []);
});

test('nothing changes when the server refuses the new name', async t => {
  const { seen, start, text } = await project(t, { stored: [{ ...STORED[1], text: ROUTINE.replace(' /* the shelf */', '') }], files: { 'one.sql': ['select * from shelf;', 'console'] } });
  seen.answers.rename = 'rejected'; assert.deepEqual(await start('rack', { loaded: true }), { state: 'rejected' });
  assert.equal(text('one.sql'), 'select * from shelf;'); assert.deepEqual(seen.kept, []);
});

test('a file that was changed after the search is asked about', async t => {
  const { seen, start, refactor, document, text } = await project(t, { files: { 'one.sql': ['select * from shelf;', 'console'], 'two.sql': ['select id from shelf;', 'console'] } });
  await start('rack', { preview: true }); document('one.sql').change('-- new\nselect * from shelf;'); seen.answers.changes = 'cancel';
  assert.deepEqual(await refactor([], { run: true }), { state: 'cancelled' }); assert.equal(seen.ran, 0);
  await start('rack', { preview: true }); document('one.sql').change('-- newer\nselect * from shelf;'); seen.answers.changes = 'continue'; await refactor([], { run: true });
  assert.equal(text('one.sql'), '-- newer\nselect * from shelf;'); assert.equal(text('two.sql'), 'select id from rack;');
});

test('the calls of a routine follow its new name, and its own text is told of', async t => {
  const own = 'create function shelf_name(n int) returns int\nbegin\n    return shelf_name(n - 1);\nend;', caller = 'create function first_name() returns int\nreturn shelf_name(1);';
  const { seen, start, refactor } = await project(t, { dialect: 'mysql', target: { kind: 'function', name: 'shelf_name' }, stored: [{ kind: 'function', name: 'shelf_name', text: own }, { kind: 'function', name: 'first_name', text: caller }] });
  await start('rack_name', { loaded: true }); const [shown] = seen.previews;
  assert.equal(shown.caption, 'Routine to be renamed to rack_name'); assert.ok(shown.places.some(({ note }) => /keeps the old name in its own text/u.test(note ?? '')));
  await refactor([], { run: true }); assert.deepEqual(seen.kept, [['first_name', caller.replace('shelf_name(1)', 'rack_name(1)')]]);
});

test('PostgreSQL writes the new name around the body of a routine that calls itself, and not into the body', async t => {
  const own = 'create function shelf_name(n integer) returns integer\n    language sql\nas\n$$ select inventory.shelf_name(n - 1) $$;\n\nalter function shelf_name(integer) owner to keeper;\n';
  const { seen, start, refactor } = await project(t, { target: { kind: 'function', name: 'shelf_name' }, stored: [{ kind: 'function', name: 'shelf_name', text: own }] });
  await start('rack_name', { loaded: true, preview: true }); assert.deepEqual(listed(seen.previews[0]), [['Usage in Routines', 'The renamed'], ['Usage in Routines', 'The server']]);
  await refactor([], { run: true }); assert.deepEqual([seen.ran, seen.kept], [1, []]);
});

test('the definitions of the other engines are shown before the statement runs, and only the files change', async t => {
  const stored = [{ kind: 'view', name: 'shelf_labels', text: 'create view shelf_labels as\nselect id, label from shelf;' }, { kind: 'procedure', name: 'fill', text: 'create procedure fill() modifies sql data begin atomic insert into shelf (id) values (1); end;' },
    { kind: 'trigger', name: 'added', table: 'shelf', text: 'create trigger added after insert on shelf referencing new row as n for each row update shelf set label = n.label where id = n.id;' }, { kind: 'function', name: 'free', text: 'create function free(n int) returns int return n;' }];
  for (const dialect of ['h2', 'hsqldb', 'derby', 'firebird', 'duckdb', 'oracle', 'sqlserver']) {
    const { seen, start, refactor, text } = await project(t, { dialect, stored, files: { 'one.sql': ['select shelf.id from shelf;', 'console'] } });
    assert.equal((await start('rack', { loaded: true })).state, 'preview', dialect); const [shown] = seen.previews;
    const units = shown.places.filter(({ note }) => note).map(({ unit, note }) => { assert.match(note, /does not change definitions of this engine/u); return unit.title; });
    assert.deepEqual([...new Set(units)], ['shelf_labels', 'fill', 'added'], dialect); assert.equal(seen.ran, 0);
    assert.deepEqual(await refactor([], { run: true }), { state: 'applied' }); assert.deepEqual([seen.ran, seen.kept, seen.shown, text('one.sql')], [1, [], 0, dialect === 'duckdb' || dialect === 'sqlserver' ? 'select rack.id from rack;' : 'select "rack".id from "rack";'], dialect);
  }
});

test('what could not be searched is told', async t => {
  const { seen, start } = await project(t, { notes: ['live.db is not connected, so its views, routines and triggers were not searched.'], stored: [{ kind: 'function', name: 'broken', text: "create function broken() returns shelf as 'x" }] });
  await start('rack', { loaded: true }); assert.equal(seen.previews[0].notes.length, 2); assert.match(seen.previews[0].notes[0], /^Skipped 1 /u); assert.match(seen.previews[0].notes[1], /not connected/u);
});

test('the scopes are those of the window', () => {
  const scopes = renameScopes(undefined, [{ name: 'live.db' }]); assert.ok(scopes.some(({ id, off }) => id === 'project' && !off)); assert.ok(scopes.some(({ label, off }) => label === 'live.db' && off));
});
