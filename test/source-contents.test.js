'use strict';

const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const zlib = require('node:zlib');
const { normalizeProfile } = require('../src/db/connection-profiles');
const { readMetadata, attachCheckMetadata } = require('../src/db/metadata');
const { targetOf, keepCatalog, createSourceContents } = require('../src/db/source-contents');

const ONE = '11111111-aaaa-4aaa-8aaa-111111111111', TWO = '22222222-bbbb-4bbb-8bbb-222222222222', SCHEMA_FILE = /^[0-9a-f]{32}\.json\.gz$/u, DAY = 24 * 60 * 60 * 1000;
const profileOf = (id, change = {}) => normalizeProfile({ id, name: 'Shop', host: 'db.shop.test', port: 3307, user: 'reader', database: 'shop', ...change });
const sourceOf = profile => ({ id: profile.id, target: targetOf(profile) });
const hash = text => createHash('sha256').update(text).digest('hex');

/** The catalog the reader of the application makes of the rows a server would send. `denied`: an area this account may not read. */
async function catalogOf(database, { tables = ['orders'], denied, dialect = 'mysql' } = {}) {
  const rows = { TABLES: tables.map(name => [name, 'BASE TABLE', 'InnoDB', 'utf8mb4_bin', `about ${name}`]).concat([['open_orders', 'VIEW', null, null, 'VIEW']]),
    COLUMNS: tables.flatMap(name => [[name, 'id', 'bigint', 'NO', null, 'PRI', 'auto_increment', 1, '', null, null], [name, 'state', "enum('new','paid')", 'YES', 'new', '', '', 2, 'how far', 'utf8mb4', 'utf8mb4_bin']]).concat([['open_orders', 'id', 'bigint', 'NO', '0', '', '', 1, '', null, null]]),
    STATISTICS: tables.flatMap(name => [[name, 'PRIMARY', 0, 1, 'id', null, 'BTREE', 'A'], [name, 'by_state', 1, 1, 'state', 3, 'BTREE', 'A']]),
    KEY_COLUMN_USAGE: tables.slice(1).map(name => [name, `${name}_first`, 'id', 1, database, tables[0], 'id']), REFERENTIAL_CONSTRAINTS: tables.slice(1).map(name => [name, `${name}_first`, 'RESTRICT', 'CASCADE']),
    ROUTINES: [['total', 'FUNCTION', 'int', 'YES', 'READS SQL DATA', 'DEFINER', 'adds up']], TRIGGERS: [['stamp', tables[0], 'BEFORE', 'INSERT']], TABLE_CONSTRAINTS: [[tables[0], 'positive', '(`id` > 0)', 'YES']] };
  const query = async sql => { const [, area] = /FROM information_schema\.(\w+)/u.exec(sql); if (area === denied) throw Object.assign(Error("Access denied for user 'reader'@'db.shop.test'"), { code: 'ER_ACCESS_DENIED' }); return { rows: rows[area] }; };
  const catalog = Object.assign(await readMetadata(query, database, 1, undefined, { exactScope: true }), { serverVersion: '8.4.3', dialect, sqlMode: ['ANSI_QUOTES'], tableNameCaseSensitive: true, semanticContextObserved: true });
  return attachCheckMetadata(query, catalog);
}

async function place(t) {
  const root = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'rb-contents-')), base = path.join(root, 'source-contents', 'v1'), open = [], lines = [], events = [];
  t.after(async () => { for (const store of open) await store.dispose(); await fs.promises.rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); });
  const start = options => { const store = createSourceContents({ root, log: line => lines.push(line), ...options }); store.onDidChange(({ schema, from }) => events.push([schema, from])); open.push(store); return store; };
  const files = async () => (await fs.promises.readdir(base, { recursive: true }).catch(() => [])).filter(name => /\./u.test(name)).map(name => path.join(base, name)).sort();
  const schemas = async () => (await files()).filter(file => SCHEMA_FILE.test(path.basename(file)));
  const textOf = async file => { const bytes = await fs.promises.readFile(file); return (file.endsWith('.gz') ? zlib.gunzipSync(bytes) : bytes).toString('utf8'); };
  return { root, base, start, files, schemas, textOf, lines, events };
}

test('selections in two windows cannot replace a peer update from the same full read', async t => {
  const { start, lines } = await place(t), source = sourceOf(profileOf(ONE)), now = () => 1000;
  const first = start({ now }), second = start({ now });
  const original = await catalogOf('shop'), started = first.begin();
  await first.put(source, 'shop', original, started);
  const shared = await second.schema(source, 'shop');
  const change = (before, name) => ({ ...before, tables: [{ ...before.tables[0], name }], refresh: { mode: 'object' } });
  const changed = change(original, 'updated');
  await first.put(source, 'shop', changed, started, original);
  const late = change(shared, 'obsolete');
  await second.put(source, 'shop', late, started, shared);
  assert.equal((await start().schema(source, 'shop')).tables[0].name, 'updated');
  await second.check();
  assert.equal(second.peek(source, 'shop').tables[0].name, 'updated');
  await second.put(source, 'shop', change(late, 'also_obsolete'), started, late);
  assert.equal(second.peek(source, 'shop').tables[0].name, 'updated');
  await first.put(source, 'shop', change(changed, 'newer'), started, changed);
  assert.equal((await start().schema(source, 'shop')).tables[0].name, 'newer');
  assert.deepEqual(lines, []);
});

test('what was read is there after a restart, the same for every reader', async t => {
  const { base, start, files, textOf, events, lines } = await place(t), source = sourceOf(profileOf(ONE)), catalog = await catalogOf('shop', { tables: ['orders', 'items'] });
  const server = hash('one server'), head = { server, dialect: 'mysql', serverVersion: '8.4.3', sqlMode: ['ANSI_QUOTES'], tableNameCaseSensitive: true, names: ['shop', 'stock'], truncated: false, kinds: [{ kind: 'procedure', label: 'Procedures' }, 'view'] };
  let store = start(); const started = store.begin();
  assert.equal(await store.head(source), undefined); assert.equal(await store.schema(source, 'shop'), undefined); assert.equal(await store.has(source, 'shop'), false); assert.deepEqual(events, []);
  const heading = store.putHead(source, head, started), putting = store.put(source, 'shop', catalog, started);
  assert.equal(store.peek(source, 'shop'), catalog, 'it is handed out at once, not after the writing'); assert.deepEqual(events.splice(0), [[undefined, 'read'], ['shop', 'read']]);
  await Promise.all([heading, putting]); await store.dispose();

  const folder = path.join(base, hash(`${source.id}\0${source.target}`).slice(0, 32));
  assert.deepEqual(await files(), [path.join(folder, `${hash('shop').slice(0, 32)}.json.gz`), path.join(folder, 'source.json')].sort());
  const { catalog: written, ...frame } = JSON.parse(await textOf(path.join(folder, `${hash('shop').slice(0, 32)}.json.gz`)));
  assert.deepEqual({ ...frame, readAt: 0 }, { format: 'rocketbrain-schema', version: 1, source: hash(source.id), target: source.target, server, schema: 'shop', started, readAt: 0 });
  assert.deepEqual(written, keepCatalog(catalog));

  store = start(); assert.equal(store.peek(source, 'shop'), undefined, 'nothing is read before somebody asks'); assert.equal(await store.has(source, 'shop'), true); assert.equal(await store.has(source, 'stock'), false);
  assert.ok(Math.abs(await store.readAt(source, 'shop') - Date.now()) < 60_000, 'the time is known without loading it'); assert.equal(store.peek(source, 'shop'), undefined);
  const { open } = fs.promises; let reads = 0; t.mock.method(fs.promises, 'open', (file, ...rest) => { if (SCHEMA_FILE.test(path.basename(file))) reads++; return open(file, ...rest); });
  const [kept, again] = await Promise.all([store.schema(source, 'shop'), store.schema(source, 'shop')]);
  assert.equal(kept, again); assert.equal(await store.schema(source, 'shop'), kept); assert.equal(store.peek(source, 'shop'), kept); assert.equal(reads, 1, 'one read for all who ask at once');
  for (const key of ['tables', 'views', 'routines', 'triggers', 'coverage']) assert.equal(JSON.stringify(kept[key]), JSON.stringify(catalog[key]), `${key}: rows are compared by this text`);
  assert.deepEqual([kept.database, kept.dialect, kept.serverVersion, kept.sqlMode, kept.complete, kept.loadedAt], ['shop', 'mysql', '8.4.3', ['ANSI_QUOTES'], true, catalog.loadedAt]);
  assert.deepEqual({ ...await store.head(source), readAt: 0 }, { ...head, kinds: ['procedure', 'view'], readAt: 0 }); assert.equal(store.peekHead(source), await store.head(source));
  assert.deepEqual(events.sort(), [[undefined, 'disk'], ['shop', 'disk']].sort()); assert.deepEqual(lines, []);
});

test('only the named fields reach the disk, at every level', async t => {
  const { root, start, files, textOf } = await place(t), profile = profileOf(ONE, { host: 'marker-host.test', user: 'marker-user', comment: 'marker-comment', ssh: { host: 'marker-tunnel.test', port: 22, user: 'marker-hop', knownHostsPath: path.resolve('/marker-hosts') } }), source = sourceOf(profile);
  const catalog = await catalogOf('shop', { tables: ['orders', 'items'], denied: 'STATISTICS' }); assert.match(catalog.warnings[0].message, /Access denied/u);
  catalog.refresh = { mode: 'object', checkedAt: '2026-01-05T09:00:00.000Z', staleObjects: [{ name: 'items', reason: 'marker: the text of a failure' }], stableCoverage: { ...catalog.coverage } };
  // Whatever a reader may add one day, in every object of the catalog, and in the lists that hold plain values.
  let marked = 0; const mark = value => { if (Array.isArray(value)) value.forEach(mark); else if (value && typeof value === 'object') { Object.values(value).forEach(mark); marked++; value.password = 'marker-password'; value.url = { host: 'marker-host.test' }; value.constructor = 'marker-made'; } };
  mark(catalog); catalog.sqlMode.push({ user: 'marker-user' }); catalog.tables[0].comment = { text: 'marker-inside' }; catalog.tables[0].columns[1].defaultValue = ['marker-list']; catalog.warnings.push({ area: 'marker: a sentence', code: 'marker: another one' });
  assert.ok(marked > 15, String(marked));
  const store = start(), started = store.begin();
  await store.putHead(source, { ...profile, server: 'marker-host.test:3307', dialect: 'mysql', serverVersion: '8.4.3', sqlMode: [], names: ['shop', { host: 'marker-host.test' }], kinds: ['view', 'marker: a sentence'], error: 'marker: a failure' }, started);
  await store.put(source, 'shop', catalog, started);
  store.markStale(source, 'shop', 'marker: refused'); await store.dispose();

  const written = await files(); assert.equal(written.length, 2);
  for (const file of written) { const text = await textOf(file); assert.doesNotMatch(text, /marker|Access denied|reader|constructor/u); assert.doesNotMatch(path.relative(root, file), /marker|shop|1111/u); }
  const kept = await start().schema(source, 'shop');
  assert.deepEqual(kept.warnings, [{ area: 'indexes', code: 'ER_ACCESS_DENIED' }, {}]); assert.equal(kept.coverage.indexes, 'unavailable'); assert.equal(kept.complete, false);
  assert.deepEqual(kept.refresh.staleObjects, [{ name: 'items' }]); assert.deepEqual(kept.tables.map(({ name }) => name), ['orders', 'items']);
});

test('only checked arithmetic and known table options survive a restart with the schema defaults', async t => {
  const { start, schemas, textOf } = await place(t), source = sourceOf(profileOf(ONE));
  const catalog = await catalogOf('shop', { tables: ['orders', 'other'] });
  Object.assign(catalog, { engine: 'InnoDB', collation: 'utf8mb4_bin', sqlMode: [] });
  const [orders, other] = catalog.tables;
  orders.options = 'row_format=COMPRESSED key_block_size=8';
  orders.columns.push({ name: 'cost', type: 'int', extra: '' },
    { name: 'twice', type: 'int', extra: 'STORED GENERATED', generationExpression: '(`cost` * 2)' });
  other.options = "DATA DIRECTORY='/marker/data'";
  other.columns.push({ name: 'label', type: 'varchar(80)', extra: 'VIRTUAL GENERATED', generationExpression: "concat('marker', `state`)" });
  const store = start();
  await store.put(source, 'shop', catalog, store.begin());
  await store.dispose();
  assert.doesNotMatch(await textOf((await schemas())[0]), /marker|DATA DIRECTORY|concat/u);
  const read = await start().schema(source, 'shop');
  assert.deepEqual([read.engine, read.collation], ['InnoDB', 'utf8mb4_bin']);
  assert.deepEqual(read.tables[0], orders);
  assert.equal(read.tables[1].columns.at(-1).generationExpression, undefined);
  assert.equal(read.tables[1].incompleteDefinition, true);
  assert.equal(read.tables[1].options, undefined);
  assert.ok(other.columns.at(-1).generationExpression.includes('marker'), 'the catalog in memory was not mutated');
  assert.deepEqual(keepCatalog(read), read);
  // Older files with no login identity must go through the same filter.
  const [file] = await schemas(), frame = JSON.parse(await textOf(file));
  assert.equal(frame.stamp, undefined);
  frame.catalog.tables[0].options = 'tablespace=marker';
  frame.catalog.tables[0].columns.at(-1).generationExpression = "length('marker')";
  await fs.promises.writeFile(file, zlib.gzipSync(JSON.stringify(frame)));
  const checked = await start().schema(source, 'shop');
  assert.equal(checked.tables[0].incompleteDefinition, true);
  assert.doesNotMatch(JSON.stringify(checked), /marker/u);
});

test('a failure is one line in the log, without the path, and the contents stay for this run', async t => {
  const { start, files, lines } = await place(t), source = sourceOf(profileOf(ONE)), catalog = await catalogOf('shop'), store = start();
  const mock = t.mock.method(fs.promises, 'rename', async part => { throw Object.assign(Error(`no space for ${part}`), { code: 'ENOSPC' }); });
  await store.put(source, 'shop', catalog, store.begin());
  assert.deepEqual(lines, ['The contents of a data source could not be kept (ENOSPC).']); assert.equal(store.peek(source, 'shop'), catalog); assert.deepEqual((await files()).map(file => path.basename(file)), ['source.json'], 'no half file is left');
  mock.mock.restore(); await store.put(source, 'shop', catalog, store.begin()); assert.equal((await files()).length, 2);
});

test('a full disk that cuts every file off leaves no parts of them', async t => {
  const { start, files, lines } = await place(t), source = sourceOf(profileOf(ONE)), catalog = await catalogOf('shop'), store = start(), { writeFile } = fs.promises;
  t.mock.method(fs.promises, 'writeFile', async (file, content, ...rest) => { if (!/\.json\.gz\.[0-9a-f]{8}$/u.test(file)) return writeFile(file, content, ...rest); await writeFile(file, content.subarray(0, 40)); throw Object.assign(Error('no space left'), { code: 'ENOSPC' }); });
  for (let read = 0; read < 3; read++) await store.put(source, 'shop', catalog, store.begin());
  assert.equal(lines.length, 3); assert.deepEqual((await files()).map(file => path.basename(file)), ['source.json']);
});

test('whether the store has a schema is answered by its file, once what waits is written', async t => {
  const { start, schemas } = await place(t), source = sourceOf(profileOf(ONE)), store = start({ limits: { schema: 8000 } }), many = Array.from({ length: 60 }, (_, index) => `table_${index}`);
  const large = store.put(source, 'shop', await catalogOf('shop', { tables: many }), store.begin()); assert.equal(await store.has(source, 'shop'), false, 'too large to be written, though it is in the memory'); await large;
  void store.put(source, 'shop', await catalogOf('shop'), store.begin()); assert.equal(await store.has(source, 'shop'), true); assert.equal((await schemas()).length, 1, 'the file is there by then');
  const held = t.mock.method(fs.promises, 'rename', async () => { throw Object.assign(Error('no space left'), { code: 'ENOSPC' }); });
  void store.put(source, 'stock', await catalogOf('stock'), store.begin()); assert.equal(await store.has(source, 'stock'), false, 'the disk is full'); held.mock.restore();
});

test('a file from a clock that was ahead does not take the place of what is read now, and one of now takes the place of what that clock left', async t => {
  const { start, textOf, schemas } = await place(t), source = sourceOf(profileOf(ONE)), old = await catalogOf('shop'), fresh = await catalogOf('shop', { tables: ['orders', 'items'] }); let time = Date.now() + 3_600_000; const now = () => time;
  const ahead = start({ now }); await ahead.put(source, 'shop', old, ahead.begin()); time -= 3_600_000;
  // The file is still being loaded when the read of the server ends.
  const store = start({ now }), loading = store.schema(source, 'shop'), writing = store.put(source, 'shop', fresh, store.begin()); await Promise.all([loading, writing]);
  assert.equal(store.peek(source, 'shop'), fresh); assert.equal(JSON.parse(await textOf((await schemas())[0])).catalog.tables.length, 2);
  await ahead.check(); assert.equal(ahead.peek(source, 'shop').tables.length, 2, 'the window that had the clock ahead learns of it');
});

test('a file that cannot be understood counts as never read, stays, and gives way to the next read', async t => {
  const { start, schemas, textOf, lines } = await place(t), source = sourceOf(profileOf(ONE)), catalog = await catalogOf('shop');
  let store = start(); await store.put(source, 'shop', catalog, store.begin()); await store.dispose();
  const [file] = await schemas(), whole = JSON.parse(await textOf(file)), good = await fs.promises.readFile(file), pack = change => zlib.gzipSync(JSON.stringify({ ...whole, ...change }));
  const cases = { 'cut off': good.subarray(0, good.length - 20), 'no gzip': Buffer.from('{"format":'), empty: Buffer.alloc(0), 'another version': pack({ version: 2 }), 'another format': pack({ format: 'rocketbrain-outline' }), 'another schema': pack({ schema: 'stock' }),
    'the catalog of another schema': pack({ catalog: { ...whole.catalog, database: 'stock' } }), 'another source': pack({ source: hash(TWO) }), 'another server': pack({ target: hash('else') }), 'no tables': pack({ catalog: { database: 'shop' } }), 'no mark': pack({ started: undefined }) };
  // In the right frame, but not what the rows of Database Explorer count on.
  const [table] = whole.catalog.tables, inCatalog = change => pack({ catalog: { ...whole.catalog, ...change } }), inTable = change => inCatalog({ tables: [{ ...table, ...change }] });
  Object.assign(cases, { 'no table': inCatalog({ tables: [null] }), 'a table without a name': inTable({ name: 7 }), 'an index without columns': inTable({ indexes: [{ name: 'i' }] }), 'a foreign key without columns': inTable({ foreignKeys: [{ name: 'f' }] }), 'columns that are words': inTable({ columns: ['id'] }),
    'no list of triggers': inCatalog({ triggers: null }), 'no list of routines': inCatalog({ routines: null }), 'a word for the objects that are gone': inCatalog({ refresh: { staleObjects: 'all' } }) });
  for (const [name, bytes] of Object.entries(cases)) {
    await fs.promises.writeFile(file, bytes); store = start();
    assert.equal(await store.schema(source, 'shop'), undefined, name); assert.equal(await store.has(source, 'shop'), false, `${name}: known after the look`); assert.equal(store.peek(source, 'shop'), undefined, name);
    await store.check(); assert.deepEqual(await fs.promises.readFile(file), bytes, `${name}: it stays`);
    await store.put(source, 'shop', catalog, store.begin()); await store.dispose();
    assert.deepEqual(await start().schema(source, 'shop'), whole.catalog, `${name}: the next read takes its place`);
  }
  assert.deepEqual(lines, []);
});

test('the same object is handed out until a newer read replaces it', async t => {
  const { start, events, lines } = await place(t), source = sourceOf(profileOf(ONE)), first = await catalogOf('shop'), second = await catalogOf('shop', { tables: ['orders', 'items'] }); let time = Date.now();
  const store = start({ now: () => time }), early = store.begin(), late = store.begin(); assert.ok(late > early, 'two reads of one moment have an order');
  await store.put(source, 'shop', second, late); events.length = 0;
  await store.put(source, 'shop', first, early); assert.equal(store.peek(source, 'shop'), second, 'a read that began earlier and ended later says nothing new'); assert.deepEqual(events, []);
  await store.check(); await store.clean(); assert.equal(await store.schema(source, 'shop'), second); assert.deepEqual(events, [], 'its own file is no news');
  await store.put(source, 'shop', second, late); assert.deepEqual(events, [], 'the same read told twice');

  store.markStale(source, 'shop', 'Refused.'); assert.equal(store.staleReason(source, 'shop'), 'Refused.'); assert.equal(store.peek(source, 'shop'), second); assert.deepEqual(events.splice(0), [['shop', 'stale']]);
  await store.put(source, 'shop', first, store.begin()); assert.equal(store.staleReason(source, 'shop'), undefined); assert.equal(store.peek(source, 'shop'), first); assert.deepEqual(events.splice(0), [['shop', 'read']]);
  assert.deepEqual((await start().schema(source, 'shop')).tables.length, 1); events.length = 0;

  // The mark is known before the contents: what is loaded afterwards is still the last known.
  time += 10; const other = start({ now: () => time }); other.markStale(source, 'shop', 'Refused.'); await other.schema(source, 'shop'); assert.equal(other.staleReason(source, 'shop'), 'Refused.'); assert.equal(other.staleReason(source, 'stock'), undefined);
  // A clock that went wrong and was set right: nothing that is read from now on may lose against it.
  time -= 400 * DAY; const right = start({ now: () => time }); await right.schema(source, 'shop'); await right.put(source, 'shop', second, right.begin()); assert.equal(right.peek(source, 'shop'), second);
  assert.equal((await start().schema(source, 'shop')).tables.length, 2);

  await store.put(source, 'stock', second, store.begin()); await store.put(source, 'shop', { ...second, scope: 'table' }, store.begin()); await store.put(source, '', second); await store.put(undefined, 'shop', second);
  assert.equal(store.peek(source, 'stock'), undefined, 'a schema never gets the tables of another one'); assert.equal(store.peek(source, 'shop'), first); assert.equal(store.peek(undefined, 'shop'), undefined); assert.equal(lines.length, 3);
});

test('a listener that fails keeps nothing from the others, and one that is disposed hears nothing', async t => {
  const { start, lines } = await place(t), source = sourceOf(profileOf(ONE)), store = start(), heard = [], catalog = await catalogOf('shop');
  store.onDidChange(() => { throw Error('marker'); }); const second = store.onDidChange(event => heard.push(event));
  await store.put(source, 'shop', catalog, store.begin()); second.dispose(); await store.put(source, 'shop', catalog, store.begin());
  assert.deepEqual(heard, [{ sourceId: ONE, schema: 'shop', from: 'read' }]); assert.equal(lines.length, 2); assert.doesNotMatch(lines.join(), /marker/u);
});

test('a schema over the limit is shown in this run and not written', async t => {
  const { start, schemas, textOf, lines } = await place(t), source = sourceOf(profileOf(ONE)), small = await catalogOf('shop'), large = await catalogOf('shop', { tables: Array.from({ length: 60 }, (_, index) => `table_${index}`) });
  let store = start(); await store.put(source, 'shop', small, store.begin()); const [file] = await schemas(), before = await textOf(file), limits = { schema: Buffer.byteLength(before) + 1000 };
  store = start({ limits }); await store.schema(source, 'shop'); await store.put(source, 'shop', large, store.begin());
  assert.equal(store.peek(source, 'shop'), large); assert.equal(await textOf(file), before); assert.deepEqual(lines, ['A schema is too large to be kept. It is read again after a restart.']);
  await start().put(source, 'shop', large); assert.equal(await start({ limits }).schema(source, 'shop'), undefined, 'and one that is unpacked to more is not read');
});

test('what was used longest ago goes first, and nothing this run works with', async t => {
  const { base, start, files, schemas } = await place(t), ids = [3, 4, 5, 6].map(number => ONE.replaceAll('1', String(number))), sources = ids.map(id => sourceOf(profileOf(id))), folder = source => path.join(base, hash(`${source.id}\0${source.target}`).slice(0, 32));
  const catalog = await catalogOf('shop'), stock = await catalogOf('stock'), age = async (source, days) => { for (const file of await files()) if (file.startsWith(folder(source))) { const time = (Date.now() - days * DAY) / 1000; await fs.promises.utimes(file, time, time); } };
  const first = start(); for (const source of sources) { await first.put(source, 'shop', catalog); await first.put(source, 'stock', stock); } await first.dispose();
  await fs.promises.mkdir(path.join(base, 'something else')); await fs.promises.writeFile(path.join(base, 'something else', 'note.txt'), 'x'); const part = path.join(folder(sources[1]), 'source.json.0a1b2c3d'); await fs.promises.writeFile(part, '{');
  for (const [index, days] of [181, 90, 30, 200].entries()) await age(sources[index], days);
  const size = (await fs.promises.stat((await schemas())[0])).size, own = (await fs.promises.stat(path.join(folder(sources[0]), 'source.json'))).size;

  // One source is over age, one more is but this run asked for it, and there is room for about four schemas.
  const store = start({ limits: { total: size * 4.5 + own * 3 } }); assert.equal((await store.schema(sources[3], 'shop')).database, 'shop'); await store.clean();
  const left = await files(), of = source => left.filter(file => file.startsWith(folder(source))).map(file => path.basename(file)).filter(name => name !== 'source.json').length;
  assert.deepEqual(sources.map(of), [0, 0, 2, 2], 'over age; used longest ago; younger; at work'); assert.equal(fs.existsSync(folder(sources[0])), false); assert.equal(fs.existsSync(path.join(folder(sources[1]), 'source.json')), true, 'the names of the schemas stay');
  assert.equal(fs.existsSync(part), false, 'what a window left behind in the middle of a write'); assert.equal(fs.existsSync(path.join(base, 'something else', 'note.txt')), true);

  // The first write of a run cleans by itself. A source this window does not know is no reason to delete it.
  await age(sources[2], 190); const next = start(); await next.put(sources[3], 'shop', catalog); await next.dispose();
  assert.equal(fs.existsSync(folder(sources[2])), false); assert.equal(fs.existsSync(folder(sources[1])), true); assert.equal((await schemas()).length, 2);

  // Asking for the head is a use of the source.
  await age(sources[1], 170); const reader = start(); await reader.head(sources[1]); await reader.dispose();
  for (let wait = 0; wait < 100 && (await fs.promises.stat(path.join(folder(sources[1]), 'source.json'))).mtimeMs < Date.now() - DAY; wait++) await new Promise(done => setTimeout(done, 20));
  const later = start({ now: () => Date.now() + 20 * DAY }); await later.clean(); assert.equal(fs.existsSync(folder(sources[1])), true);

  // What is at work stays, however little room there is.
  await store.put(sources[1], 'shop', catalog); const tight = start({ limits: { total: 1 } }); await tight.schema(sources[3], 'shop'); await tight.clean();
  assert.deepEqual((await schemas()).map(path.dirname), [folder(sources[3]), folder(sources[3])]);
});

test('forget takes a source with every server it led to, and no other one', async t => {
  const { start, files, schemas, events } = await place(t), here = sourceOf(profileOf(ONE)), there = sourceOf(profileOf(ONE, { host: 'other.shop.test' })), other = sourceOf(profileOf(TWO)), catalog = await catalogOf('shop'); assert.notEqual(here.target, there.target);
  const first = start(); for (const source of [here, there, other]) await first.put(source, 'shop', catalog); await first.dispose(); assert.equal((await schemas()).length, 3);
  const store = start(); assert.ok(await store.schema(here, 'shop')); assert.ok(await store.schema(other, 'shop')); events.length = 0;
  // The head of one folder was cut off: its schema still says whose it is.
  for (const file of await files()) if (file.endsWith('source.json') && JSON.parse(await fs.promises.readFile(file, 'utf8')).target === there.target) await fs.promises.writeFile(file, '{"format"');
  const done = store.forget(ONE.toUpperCase()); assert.equal(store.peek(here, 'shop'), undefined); assert.equal(await store.schema(there, 'shop'), undefined, 'gone at once, not only when the files are'); assert.deepEqual(events, [[undefined, 'read']]);
  await done; assert.equal((await files()).length, 2); assert.equal((await start().schema(other, 'shop')).database, 'shop');
  void store.forget(ONE); await store.put(here, 'shop', catalog); assert.equal((await start().schema(here, 'shop')).database, 'shop', 'what is read afterwards is kept again');
});

test('a dropped schema is gone, and one of that name that is read afterwards stays', async t => {
  const { start, schemas, events } = await place(t), source = sourceOf(profileOf(ONE)), store = start();
  await store.put(source, 'shop', await catalogOf('shop')); await store.put(source, 'stock', await catalogOf('stock')); events.length = 0;
  await store.drop(source, ['shop']); assert.equal((await schemas()).length, 1); assert.equal(await store.schema(source, 'shop'), undefined); assert.equal((await store.schema(source, 'stock')).database, 'stock'); assert.deepEqual(events, [['shop', 'read']]);
  // A write that still waits does not bring it back, and the deletion does not take the next one along.
  const old = await catalogOf('stock'), next = await catalogOf('stock', { tables: ['made', 'again'] }); void store.put(source, 'stock', old); void store.drop(source, ['stock']); assert.equal(await store.has(source, 'stock'), false); await store.put(source, 'stock', next);
  assert.deepEqual((await start().schema(source, 'stock')).tables.map(({ name }) => name), ['made', 'again']); void store.put(source, 'stock', old); await store.drop(source, 'stock'); assert.deepEqual(await schemas(), []);
});

test('another server at the same address does not show what the one before held', async t => {
  const { start } = await place(t), source = sourceOf(profileOf(ONE)), headOf = server => ({ server: hash(server), dialect: 'mysql', names: ['shop', 'stock'] }), store = start();
  await store.putHead(source, headOf('old'), store.begin()); await store.put(source, 'shop', await catalogOf('shop'), store.begin()); await store.put(source, 'stock', await catalogOf('stock'), store.begin());
  await store.putHead(source, headOf('new'), store.begin()); await store.put(source, 'shop', await catalogOf('shop'), store.begin());
  const next = start(); assert.equal((await next.schema(source, 'shop')).database, 'shop'); assert.equal(await next.schema(source, 'stock'), undefined, 'it was not read again from the new one');
});

test('without a folder, or for a source without a saved server, everything stays in memory', async t => {
  const { start, files } = await place(t), catalog = await catalogOf('shop'), unsaved = { id: 'unsaved:1', target: undefined }, source = sourceOf(profileOf(ONE));
  for (const [store, given] of [[start(), unsaved], [start({ root: undefined }), source]]) {
    await store.put(given, 'shop', catalog, store.begin()); await store.putHead(given, { names: ['shop'] }, store.begin()); store.markStale(given, 'shop', 'Refused.');
    assert.equal(await store.schema(given, 'shop'), catalog); assert.deepEqual((await store.head(given)).names, ['shop']); assert.equal(await store.has(given, 'shop'), true); assert.equal(await store.has(given, 'stock'), false); assert.ok(await store.readAt(given, 'shop') > 0);
    await store.check(); await store.clean(); await store.drop(given, ['shop']); assert.equal(await store.schema(given, 'shop'), undefined); await store.forget(given.id); assert.equal(store.peekHead(given), undefined); await store.dispose();
  }
  assert.deepEqual(await files(), []);
});

test('the target changes with the server and the account, and with nothing else', () => {
  const base = targetOf(profileOf(ONE)), same = change => targetOf(profileOf(ONE, change)) === base; assert.match(base, /^[0-9a-f]{64}$/u);
  const tls = serverName => ({ mode: 'verify', serverName }), ssh = change => ({ host: 'hop.test', port: 22, user: 'me', knownHostsPath: path.resolve('/hosts'), ...change });
  for (const change of [{ name: 'Else' }, { group: 'Work' }, { color: 'red' }, { comment: 'mine' }, { database: 'stock' }, { host: 'DB.Shop.Test' }, { provider: 'mariadb' }, { provider: 'mysql' }]) assert.equal(same(change), true, JSON.stringify(change));
  const others = [{ host: 'db2.shop.test' }, { port: 3306 }, { user: 'writer' }, { user: 'Reader' }, { tls: tls('db.shop.test') }, { tls: tls('else.test') }, { ssh: ssh() }, { ssh: ssh({ host: 'hop2.test' }) }, { ssh: ssh({ port: 2222 }) }, { ssh: ssh({ user: 'you' }) },
    ...['MySQL', 'Other'].map(address => ({ host: undefined, port: undefined, transport: { kind: 'named-pipe', address } })), { host: undefined, port: undefined, transport: { kind: 'unix-socket', address: '/run/mysql.sock' } }].map(change => targetOf(profileOf(ONE, change)));
  assert.equal(new Set([base, ...others]).size, others.length + 1); assert.ok(others.every(value => /^[0-9a-f]{64}$/u.test(value)));
  assert.equal(targetOf(normalizeProfile({ id: ONE, name: 'Shop', transport: { kind: 'unix-socket' }, database: 'shop' }, { allowUnconfigured: true })), undefined, 'a socket that is not chosen yet leads nowhere'); assert.equal(targetOf(undefined), undefined);
  assert.notEqual(targetOf({ host: 'db.shop.test', port: 3307, user: 'reader', provider: 'postgresql' }), base);
});
