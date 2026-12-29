'use strict';

// Full-text Search from the extension's side: what the window starts with, the statements of its preview, the search over a live data
// source and what goes to the Find tool window. The data source here is a stand-in that answers like LiveConsoleService.

const test = require('node:test');
const assert = require('node:assert/strict');
const { registerFullTextSearch, plainDefinition } = require('../src/db/full-text-search-vscode');

function setup({ rows = {}, selected } = {}) {
  const commands = new Map(), ran = [], stored = new Map(), providers = new Map(), opened = [];
  const vscode = {
    commands: {
      registerCommand: (id, run) => { commands.set(id, run); return { dispose: () => commands.delete(id) }; },
      executeCommand: async (id, ...args) => { ran.push([id, ...args]); return commands.get(id)?.(...args) ?? answers[id]?.(...args); },
    },
    window: { activeTextEditor: undefined, withProgress: (_options, work) => work({ report() {} }, { isCancellationRequested: false, onCancellationRequested: () => ({ dispose() {} }) }) },
    workspace: { isTrusted: true, registerTextDocumentContentProvider: (scheme, provider) => { providers.set(scheme, provider); return { dispose() {} }; } },
    ProgressLocation: { Notification: 15 },
    Uri: { parse: text => ({ toString: () => text, path: text.replace(/^[a-z-]+:/u, '') }) },
  };
  const answers = {};
  const queries = [], definitions = [];
  const service = {
    metadata: async () => ({ tables: [
      { name: 'shelf', kind: 'table', columns: [{ name: 'id', type: 'INTEGER', primaryKey: true }, { name: 'code', type: 'TEXT' }, { name: 'who', type: 'INT' }] },
      { name: 'notes', kind: 'table', columns: [{ name: 'title', type: '' }, { name: 'body', type: '' }] },
    ], views: [{ name: 'shown', kind: 'view', columns: [{ name: 'a', type: 'TEXT' }] }] }),
    openSession: async () => {},
    query: async (sql, options) => {
      queries.push([sql, options.maxRows]);
      if (/sqlite_master WHERE type = 'table'/u.test(sql)) return { rows: [['notes']], rowCount: 1 };
      const table = /FROM (\w+) t/u.exec(sql)?.[1];
      const count = rows[table] ?? 0;
      return { rows: Array.from({ length: count }, () => []), rowCount: count, truncated: false };
    },
  };
  const source = { id: 'file-1', name: 'kept.sqlite', engine: 'sqlite', dialect: 'sqlite', kind: 'sqlite-profile', active: () => true, route: () => ({ file: 'kept.sqlite' }) };
  const live = {
    rows: () => [source], find: id => id === source.id ? source : undefined, ofNode: () => source,
    lend: async (_item, work) => work(service),
    openTable: async (item, object, where) => { opened.push([item.id, object, where]); },
  };
  const root = { kind: 'sqlite-profile', label: 'kept.sqlite', profileId: 'file-1' };
  const database = { selectedDatabaseExplorerItems: () => selected ? [selected(root)] : [root], describeEditorFile: () => undefined };
  const context = { globalState: { get: key => stored.get(key), update: async (key, value) => { stored.set(key, value); } } };
  const made = registerFullTextSearch(vscode, { context, database, live: () => live, definition: async about => { definitions.push(about); return undefined; } });
  return { vscode, commands, ran, stored, providers, opened, answers, queries, definitions, made, database, live, source, service };
}

function disconnected() {
  const env = setup(), { database, live, source, service, made } = env;
  let open = false;
  Object.assign(source, { name: 'warehouse', engine: 'h2', dialect: 'h2', kind: 'h2-profile', server: 'route', revision: 'r1', active: () => open });
  const table = (schema, name, kind = 'TABLE') => ({ catalog: 'store', schema, name, kind });
  const objects = [table('a', 'shelf'), table('b', 'shelf'), table('a', 'old', 'VIEW'), table('a', 'another')];
  const outline = { ticket: 'ticket', connection: { catalog: 'store', schema: 'a' }, objects: structuredClone(objects) };
  outline.objects[0].detail = { columns: [{ name: 'legacy', type: 'VARCHAR' }] };
  const reads = [], loggedIn = [];
  live.jdbcOutline = async () => outline;
  live.jdbcCatalog = () => ({ objects });
  live.lend = async (item, work) => {
    assert.equal(item.id, source.id);
    if (!open) { loggedIn.push(item.id); open = true; }
    return work(service);
  };
  service.metadata = async schema => {
    reads.push(schema);
    return { database: schema, tables: objects.filter(obj => obj.schema === schema && obj.kind === 'TABLE')
      .map(({ name }) => ({ name, columns: [{ name: `current_${schema}`, type: 'VARCHAR' }] })) };
  };
  service.query = async sql => { env.queries.push(sql); return { rowCount: 1 }; };
  const root = { kind: source.kind, label: source.name, profileId: source.id, profileRevision: source.revision };
  const schema = label => ({ kind: 'source-schema', label, lastKnown: true, parent: root });
  const object = index => ({ kind: 'source-object', parent: schema(outline.objects[index].schema), label: outline.objects[index].name,
    diagramTarget: { jdbc: true, profileId: source.id, ticket: outline.ticket, object: outline.objects[index], objectIndex: index } });
  const start = async (...rows) => {
    database.selectedDatabaseExplorerItems = () => rows;
    const facts = await made.start();
    const request = { token: facts.token, picked: facts.chosen, text: 'abc', mode: 'contains', columns: 'all', limit: 10 };
    return { facts, request };
  };
  return { ...env, reads, loggedIn, objects, outline, root, schema, object, start, disconnect() { open = false; } };
}

test('disconnected JDBC selection and preview stay offline; Search reads new columns for the exact tables in both schemas', async () => {
  const { start, object, made, loggedIn, queries, reads, ran, opened, commands, disconnect } = disconnected();
  const { facts, request } = await start(object(0), object(1));
  assert.deepEqual(facts.sources[0].schemas, ['a', 'b'].map(name => ({ name, tables: [{ name: 'shelf', kind: 'table' }] })));
  assert.doesNotMatch(JSON.stringify(facts), /ticket|legacy|route/);
  const { text } = await made.preview(request);
  assert.match(text, /Last known/);
  assert.match(text, /legacy/);
  assert.deepEqual([loggedIn, reads, queries], [[], [], []]);
  assert.deepEqual(await made.search(request), { found: 2 });
  assert.deepEqual(reads, ['a', 'b']);
  assert.equal(queries.length, 2);
  for (const [i, name] of ['a', 'b'].entries()) {
    assert.ok(queries[i].includes(`"${name}"."shelf"`));
    assert.ok(queries[i].includes(`"current_${name}"`));
    assert.doesNotMatch(queries[i], /legacy|another/);
  }
  const [, results] = ran.find(([id]) => id === 'rocketbrain.desktop.findUsagesWindow');
  const { command, args } = results.places[1].table;
  disconnect();
  await commands.get(command)(...args);
  assert.equal(loggedIn.length, 2);
  assert.deepEqual(opened, [['file-1', { schema: 'b', name: 'shelf', kind: 'table' }, '"current_b" LIKE \'%abc%\'']]);
  disconnect();
  assert.deepEqual(await commands.get(results.again)({ id: results.id }), { found: 2 });
  assert.equal(loggedIn.length, 3);
});

test('an unread saved table can be searched and the selected schema never expands to the whole source', async () => {
  const { start, schema, object, made, loggedIn, queries } = disconnected();
  const { request } = await start(schema('b'));
  assert.doesNotMatch((await made.preview(request)).text, /SELECT/);
  assert.equal(loggedIn.length, 0);
  assert.equal((await made.search(request)).found, 1);
  assert.match(queries[0], /"b"\."shelf"/);
  await assert.rejects(start(object(0)), /changed/);
});

test('Find settings retain the scope of that search when the disconnected rows have disappeared', async () => {
  const { start, object, made, commands, ran, answers, loggedIn, source } = disconnected();
  const { facts, request } = await start(object(1));
  await made.search(request);
  const [, results] = ran.find(([id]) => id === 'rocketbrain.desktop.findUsagesWindow');
  await start({ kind: 'source-schema', label: 'a', parent: object(0).parent.parent });
  answers['rocketbrain.desktop.fullTextSearchWindow'] = shown => {
    assert.deepEqual(shown.sources, facts.sources);
    assert.equal(shown.text, 'abc');
  };
  await commands.get(results.settings)({ id: results.id });
  assert.equal(loggedIn.length, 1);
  source.revision = 'next';
  await assert.rejects(commands.get(results.settings)({ id: results.id }), /changed/);
});

test('a JDBC list missing from disk or a stale schema row cannot cause a login while opening the window', async () => {
  const { start, schema, root, loggedIn, live, source } = disconnected();
  source.revision = 'other';
  await assert.rejects(start(schema('b')), /changed/);
  source.revision = root.profileRevision;
  live.jdbcOutline = async () => undefined;
  await assert.rejects(start(root), /not connected/);
  assert.deepEqual(loggedIn, []);
});

test('connected JDBC rows from two schemas are rechecked when the search has to reconnect', async () => {
  const { start, root, made, live, source, queries, disconnect, loggedIn, service } = disconnected();
  await live.lend(source, async () => {});
  const row = schema => ({ kind: 'h2-object', objectTarget: { object: { schema, name: 'shelf', kind: 'TABLE' } },
    parent: { kind: 'source-schema', label: schema, parent: root } });
  const { facts, request } = await start(row('a'), row('b'));
  assert.deepEqual(facts.sources[0].schemas.map(({ name, tables }) => [name, tables.map(t => t.name)]), [['a', ['shelf']], ['b', ['shelf']]]);
  disconnect();
  assert.deepEqual(await made.search(request), { found: 2 });
  assert.equal(loggedIn.length, 2);
  service.metadata = async database => ({ database, tables: [] });
  await assert.rejects(made.search(request), /changed/);
  assert.equal(queries.length, 2);
});

test('cancelling while reading metadata does not open a query session or read the next schema', async () => {
  const { start, root, made, service, vscode, reads, ran } = disconnected();
  const { request } = await start(root);
  const token = { isCancellationRequested: false };
  vscode.window.withProgress = (_options, work) => work({}, token);
  const metadata = service.metadata;
  service.metadata = async schema => { token.isCancellationRequested = true; return metadata(schema); };
  service.openSession = async () => assert.fail('opened a session after cancellation');
  await assert.rejects(made.search(request), { code: 'ROCKETBRAIN_CANCELLED' });
  assert.deepEqual(reads, ['a']);
  assert.deepEqual(ran, []);
});

test('ambiguous JDBC catalogs and a source replaced while reading columns fail before any statement', async () => {
  for (const change of ['ambiguous', 'revision', 'lost trust', 'catalog during read', 'duplicate table']) {
    const { start, object, objects, made, source, service, queries, vscode } = disconnected();
    const { request } = await start(object(0));
    if (change === 'ambiguous') objects.push({ ...objects[0], catalog: 'other' });
    const metadata = service.metadata;
    service.metadata = async schema => {
      if (change === 'revision') source.revision = 'r2';
      if (change === 'lost trust') vscode.workspace.isTrusted = false;
      const answer = await metadata(schema);
      if (change === 'catalog during read') objects[0].catalog = 'other';
      if (change === 'duplicate table') answer.tables.push({ ...answer.tables[0] });
      return answer;
    };
    await assert.rejects(made.search(request), /changed/);
    assert.deepEqual(queries, []);
  }
});

test('an in-place driver refresh cannot change the connected table identity captured by the search window', async () => {
  const { start, source, live, made, objects, queries, root } = disconnected();
  await live.lend(source, async () => {});
  const { request } = await start({ kind: 'h2-object', objectTarget: { object: { ...objects[0] } },
    parent: { kind: 'source-schema', label: 'a', parent: root } });
  objects[0].catalog = 'another';
  await assert.rejects(made.search(request), /changed/);
  assert.deepEqual(queries, []);
});

test('a failed JDBC statement is identified by table without exposing a driver message in Find', async () => {
  const { start, object, service, made, ran } = disconnected();
  const { request } = await start(object(0));
  service.query = async () => { throw Error('private connection details'); };
  assert.deepEqual(await made.search(request), { found: 0 });
  const [, { notes }] = ran.find(([id]) => id === 'rocketbrain.desktop.findNothing');
  assert.deepEqual(notes, ['warehouse: could not search "shelf" in "a".']);
});

test('a stale JDBC ticket, changed source, lost trust or a replacement with the same name cannot redirect a search', async () => {
  for (const change of ['ticket', 'revision', 'server', 'trust', 'schema', 'kind', 'catalog', 'name']) {
    const { start, object, made, outline, source, vscode, objects, queries, loggedIn } = disconnected();
    const row = object(0);
    if (change === 'ticket') { outline.ticket = 'newer'; await assert.rejects(start(row), /changed/); continue; }
    const { request } = await start(row);
    if (change === 'trust') vscode.workspace.isTrusted = false;
    else if (change === 'revision' || change === 'server') source[change] = 'new';
    else objects[0][change] = 'different';
    await assert.rejects(made.search(request), /changed|Trust/);
    assert.deepEqual(queries, []);
    if (['revision', 'server', 'trust'].includes(change)) assert.equal(loggedIn.length, 0);
  }
});

test('closing the connection or changing metadata cannot redirect a saved full-text result', async () => {
  const { start, object, made, objects, opened, commands, ran, service, disconnect, source } = disconnected();
  const { request } = await start(object(0));
  await made.search(request);
  const [, results] = ran.find(([id]) => id === 'rocketbrain.desktop.findUsagesWindow');
  const { command, args } = results.places[0].table;
  disconnect();
  service.metadata = async () => ({ database: 'a', tables: [{ name: 'shelf', columns: [{ name: 'changed', type: 'VARCHAR' }] }] });
  await assert.rejects(commands.get(command)(...args), /changed/);
  objects[0].kind = 'VIEW';
  await assert.rejects(commands.get(results.again)({ id: results.id }), /changed/);
  source.revision = 'new';
  await assert.rejects(commands.get(command)(...args), /changed/);
  assert.deepEqual(opened, []);
});

test('cancelling JDBC Full-text Search stops its own session and never reports a partial result as complete', async () => {
  const { start, root, made, service, vscode, ran } = disconnected();
  const { request } = await start(root);
  let cancel, disposed = false;
  const stopped = [], token = { isCancellationRequested: false, onCancellationRequested(fn) { cancel = fn; return { dispose() { disposed = true; } }; } };
  vscode.window.withProgress = (_options, work) => work({}, token);
  service.cancel = async id => { stopped.push(id); };
  service.query = async () => { token.isCancellationRequested = true; cancel(); throw Error('stopped'); };
  await assert.rejects(made.search(request), { code: 'ROCKETBRAIN_CANCELLED' });
  assert.deepEqual(stopped, ['full-text']);
  assert.equal(disposed, true);
  assert.deepEqual(ran, []);
});

test('the window starts with the source chosen in Database Explorer and its tables', async () => {
  const { made } = setup();
  const facts = await made.start();
  assert.equal(facts.text, ''); assert.equal(facts.mode, 'contains'); assert.equal(facts.columns, 'all'); assert.equal(facts.limit, 10);
  assert.deepEqual(facts.chosen, [{ source: 'file-1' }]);
  assert.deepEqual(facts.sources.map(item => [item.name, item.schemas.map(schema => [schema.name, schema.tables.map(table => table.name)])]),
    [['kept.sqlite', [['main', ['sqlite_master', 'shelf']]]]]);
});

test('a table chosen in Database Explorer is all the window shows of its source', async () => {
  const { made } = setup({ selected: root => ({ kind: 'sqlite-object', parent: root, objectTarget: { object: { name: 'shelf', kind: 'table' } } }) });
  const facts = await made.start();
  assert.deepEqual(facts.sources[0].schemas, [{ name: 'main', tables: [{ name: 'shelf', kind: 'table' }] }]);
});

test('the preview holds one statement for each table that is chosen', async () => {
  const { made, commands } = setup();
  const facts = await made.start();
  const shown = await commands.get('rocketbrain.db.fullText.preview')({ token: facts.token, picked: [{ source: 'file-1' }], text: '12', mode: 'contains', columns: 'all', limit: 10 });
  assert.equal(shown.title, 'Preview (kept.sqlite)');
  assert.equal(shown.text.split('\n\n')[0], "SELECT t.*\nFROM sqlite_master t\nWHERE type LIKE '%12%'\nOR name LIKE '%12%'\nOR tbl_name LIKE '%12%'\nOR rootpage = 12\nOR sql LIKE '%12%'\nLIMIT 10;");
  assert.equal(shown.text.split('\n\n')[1], "SELECT t.*\nFROM shelf t\nWHERE id = 12\nOR code LIKE '%12%'\nOR who = 12\nLIMIT 10;");
  assert.equal(shown.text.split('\n\n').length, 3);
  const index = await commands.get('rocketbrain.db.fullText.preview')({ token: facts.token, picked: [{ source: 'file-1' }], text: 'ab', mode: 'contains', columns: 'index', limit: 10 });
  assert.equal(index.text, "SELECT t.*\nFROM notes t\nWHERE title MATCH 'ab'\nOR body MATCH 'ab'\nLIMIT 10;");
});

test('the tables with matches go to the Find tool window, and one of them opens with the search as its filter', async () => {
  const { made, commands, ran, stored, providers, opened, queries, definitions } = setup({ rows: { shelf: 10, notes: 2 } });
  const facts = await made.start();
  const answer = await made.search({ token: facts.token, picked: [{ source: 'file-1' }], text: '12', mode: 'contains', columns: 'all', limit: 10 });
  assert.deepEqual(answer, { found: 2 });
  assert.ok(queries.filter(([sql]) => sql.startsWith('SELECT t.*')).every(([sql, max]) => !sql.endsWith(';') && max === 10));
  assert.deepEqual(stored.get('rocketbrain.db.fullText.last'), { text: '12', mode: 'contains', columns: 'all', limit: 10 });
  const [, usages, newTab] = ran.find(([id]) => id === 'rocketbrain.desktop.findUsagesWindow');
  assert.equal(newTab, false);
  assert.equal(usages.title, "Occurrences of '12'"); assert.equal(usages.name, "Occurrences of '12' in database"); assert.equal(usages.heading, 'Usage in Database Schema');
  assert.equal(usages.again, 'rocketbrain.db.fullText.again'); assert.equal(usages.closed, 'rocketbrain.db.fullText.closed');
  assert.deepEqual(usages.places.map(place => [place.table.source, place.table.schema, place.table.name, place.table.count]), [['kept.sqlite', 'main', 'shelf', '10+'], ['kept.sqlite', 'main', 'notes', '2']]);
  assert.ok(queries.some(([sql]) => sql.startsWith('SELECT t.*\nFROM sqlite_master t')));
  assert.deepEqual(definitions.map(({ id, schema, name }) => [id, schema, name]), [['file-1', 'main', 'shelf'], ['file-1', 'main', 'notes']], 'asked of the source that was searched, whichever is connected by now');
  const text = providers.get('rocketbrain-fulltext').provideTextDocumentContent({ toString: () => usages.places[0].uri });
  assert.match(text, /^-- auto-generated definition\ncreate table shelf\n/u);
  assert.equal(text.split('\n')[usages.places[0].line - 1].slice(usages.places[0].column - 1, usages.places[0].endColumn - 1), 'shelf');
  await commands.get(usages.places[0].table.command)(...usages.places[0].table.args);
  assert.deepEqual(opened, [['file-1', { name: 'shelf', schema: 'main', kind: 'table' }, "id = 12 OR code LIKE '%12%' OR who = 12"]]);
  // Closing the tab forgets the definitions.
  await commands.get('rocketbrain.db.fullText.closed')({ id: usages.id });
  assert.equal(providers.get('rocketbrain-fulltext').provideTextDocumentContent({ toString: () => usages.places[0].uri }), '');
});

test('nothing found shows the hint of the Find tool window, and an empty text is refused', async () => {
  const { made, ran } = setup();
  const facts = await made.start();
  assert.deepEqual(await made.search({ token: facts.token, picked: [{ source: 'file-1' }], text: 'zz', mode: 'contains', columns: 'all', limit: 10 }), { found: 0 });
  const [, hint] = ran.find(([id]) => id === 'rocketbrain.desktop.findNothing');
  assert.deepEqual(hint, { heading: "Occurrences of 'zz'", where: 'Project', options: { command: 'rocketbrain.db.searchRows', args: [{ again: true }] } });
  await assert.rejects(made.search({ token: facts.token, picked: [{ source: 'file-1' }], text: '', mode: 'contains', columns: 'all', limit: 10 }), /Enter the text/u);
  await assert.rejects(made.search({ token: 'old', picked: [], text: 'a', mode: 'contains', columns: 'all', limit: 10 }), /Open Full-text Search again/u);
});

test('the command asks the window and searches what it answers, or nothing after Cancel', async () => {
  const { commands, answers, ran } = setup({ rows: { notes: 1 } });
  answers['rocketbrain.desktop.fullTextSearchWindow'] = facts => ({ token: facts.token, picked: [{ source: 'file-1', schema: 'main', table: 'notes' }], text: 'x', mode: 'startsWith', columns: 'text', limit: 5 });
  assert.deepEqual(await commands.get('rocketbrain.db.searchRows')(), { found: 1 });
  answers['rocketbrain.desktop.fullTextSearchWindow'] = () => undefined;
  assert.equal(await commands.get('rocketbrain.db.searchRows')(), undefined);
  assert.equal(ran.filter(([id]) => id === 'rocketbrain.desktop.fullTextSearchWindow').at(-1)[1].text, 'x');
});

test('a definition from the columns alone, for engines without one of their own', () => {
  assert.equal(plainDefinition({ name: 'items', columns: [{ name: 'id', type: 'integer', primaryKey: true }, { name: 'label', type: 'varchar(20)', nullable: false }] }),
    '-- auto-generated definition\ncreate table items\n(\n    id    integer\n        primary key,\n    label varchar(20) not null\n);\n');
});

test('every Full-Text Search… row of the recorded DataGrip menus opens the window', () => {
  // The installed 0.338.0 showed the row of the data source menu (Tools) dimmed: it had no command.
  const source = require('node:fs').readFileSync(require('node:path').join(__dirname, '../desktop/workbench/rocketbrainTitlebarMenu.ts'), 'utf8'), found = [];
  for (const name of ['datagripMainMenuSpec', 'datagripContextMenuSpec']) {
    const start = source.indexOf(`export const ${name}`), at = source.indexOf('= [', start);
    const walk = (items, where) => { for (const item of items ?? []) if (item && typeof item === 'object') {
      if (item.t === 'Full-Text Search…') found.push([`${where} > ${item.t}`, item.c]);
      walk(item.s, `${where} > ${item.t}`);
    } };
    for (const top of JSON.parse(source.slice(at + 2, source.indexOf('];\n', at) + 1))) walk(top.items, top.title ?? top.place);
  }
  assert.deepEqual(found, [['Run > Full-Text Search…', 'rocketbrain.db.searchRows'], ['database-data-source > Tools > Full-Text Search…', 'rocketbrain.db.searchRows']]);
});
