'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { watchSourceContents } = require('../src/db/contents-focus');
const { createSourceContents } = require('../src/db/source-contents');
const { createJdbcSearch } = require('../src/db/jdbc-search');
const { jdbcTarget } = require('../src/db/kept-outline');
const { fakeSources } = require('./helpers/mysql-sources-fake');

async function windows(t, rows = []) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'rb-focus-'));
  let now = 1000, trusted = true, listener, paints = 0;
  const store = () => createSourceContents({ root, now: () => ++now });
  const reader = store(), writer = store(), { sources, ids, sessions, servers, rows: mysqlRows } = fakeSources({ contents: reader });
  const live = { rows: () => rows, find: id => rows.find(row => row.id === id) };
  const vscode = { window: { onDidChangeWindowState(fn) { listener = fn; return { dispose() { listener = undefined; } }; } } };
  const database = { sources, refreshDatabaseExplorer: () => ++paints };
  const busy = new Set();
  const watch = watchSourceContents(vscode, { contents: reader, database, live, inUse: id => busy.has(id), trusted: () => trusted });
  t.after(async () => {
    watch.dispose(); await sources.dispose(); await reader.dispose(); await writer.dispose();
    await fs.rm(root, { recursive: true, force: true, maxRetries: 6 });
  });
  return { reader, writer, live, sources, ids, sessions, servers, mysqlRows, watch, busy, trust: value => { trusted = value; },
    paints: () => paints, focus: (focused = true) => listener?.({ focused }) };
}

test('focus updates an offline MySQL schema only when trusted, with no open session and no login', async t => {
  const { focus, trust, writer, sources, ids, sessions, servers } = await windows(t);
  const id = ids.a, source = { id, target: sources.record(id).target };
  const save = name => writer.put(source, 'shop', { database: 'shop', tables: [{ name, columns: [] }], views: [] });
  assert.equal(await sources.load(id, 'shop'), undefined);
  await save('one');
  await focus(false); trust(false); await focus();
  assert.equal(sources.peek(id, 'shop'), undefined);
  trust(true); await focus();
  assert.equal(sources.peek(id, 'shop').tables[0].name, 'one');
  sessions.push({ sourceId: id, connected: true });
  await save('two'); await focus();
  assert.equal(sources.peek(id, 'shop').tables[0].name, 'one');
  sessions.pop(); await focus();
  assert.equal(sources.peek(id, 'shop').tables[0].name, 'two');
  assert.equal(servers.a.logins, 0);
  await sources.connect(id);
  assert.equal(sources.canReadSaved(source), false);
});

const profile = id => ({ id, kind: 'jdbc-profile', engine: 'postgresql', revision: '1', server: 'test', name: id, active: () => false });
const outline = name => ({ jdbc: true, loadedAt: new Date().toISOString(), connection: { schema: 'main' }, objects: [{ name, schema: 'main', kind: 'TABLE' }] });

test('a different saved MySQL server cannot pick up the last address’s files', async t => {
  const { focus, reader, writer, sources, ids, mysqlRows } = await windows(t);
  const source = { id: ids.a, target: sources.record(ids.a).target };
  await sources.load(ids.a, 'shop');
  await writer.put(source, 'shop', { database: 'shop', tables: [{ name: 'old' }], views: [] });
  mysqlRows[0].revision = '2'; mysqlRows[0].profile.host = 'different.test';
  await focus();
  assert.equal(reader.peek(source, 'shop'), undefined);
  assert.equal(sources.peek(ids.a, 'shop'), undefined);
});

test('one redraw brings in two disconnected JDBC sources and invalidates old search tickets before another search', async t => {
  const rows = [profile('a'), profile('b')];
  const { focus, reader, writer, live, paints, busy } = await windows(t, rows);
  let logins = 0;
  const search = createJdbcSearch({ live, contents: reader, trusted: () => true, execute: () => ++logins });
  const save = async name => { for (const row of rows) await writer.putOutline(jdbcTarget(row), outline(name)); };
  await save('old_table');
  const old = await search.searchAll('table');
  assert.equal(old.length, 2);
  await save('new_table');
  busy.add('a');
  rows[1].adapter = { connectionPending: id => id === 'b' };
  await focus();
  assert.equal(paints(), 0);
  assert.equal(reader.peekOutline(jdbcTarget(rows[0])).objects[0].name, 'old_table');
  busy.clear();
  delete rows[1].adapter;
  await focus(); await focus();
  assert.equal(paints(), 1);
  await assert.rejects(search.open(old[0].target), /connection changed/u);
  const found = await search.searchAll('table');
  assert.deepEqual(found.map(hit => hit.name), ['new_table', 'new_table']);
  assert.notEqual(found[1].target.ticket, old[1].target.ticket);
  rows[0].active = () => true; rows[1].revision = '2';
  await save('other_table'); await focus();
  assert.equal(paints(), 1);
  assert.equal(reader.peekOutline(jdbcTarget(rows[0])).objects[0].name, 'new_table');
  assert.equal(logins, 0);
});

test('focus during a read schedules one more check, and disposal prevents a late update', async t => {
  const row = profile('a'), source = jdbcTarget(row), { focus, watch, reader, writer, paints } = await windows(t, [row]);
  assert.equal(await reader.outline(source), undefined);
  await writer.putOutline(source, outline('first'));
  const check = reader.check, started = Promise.withResolvers(), resume = Promise.withResolvers();
  let calls = 0;
  reader.check = async eligible => {
    const result = await check(eligible);
    if (++calls === 1) { started.resolve(); await resume.promise; }
    return result;
  };
  const first = focus();
  await started.promise;
  await writer.putOutline(source, outline('second'));
  focus(); focus(); resume.resolve(); await first;
  assert.equal(calls, 2);
  assert.equal(reader.peekOutline(source).objects[0].name, 'second');
  const before = paints();
  await writer.putOutline(source, outline('late'));
  const late = focus(); watch.dispose(); await late;
  assert.equal(reader.peekOutline(source).objects[0].name, 'second');
  assert.equal(paints(), before);
});
