'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { Worker, isMainThread, parentPort, workerData } = require('node:worker_threads');
const { createSourceContents } = require('../src/db/source-contents');

const source = { id: '11111111-aaaa-4aaa-8aaa-111111111111', target: 'a'.repeat(64) }, NAMES = ['shop', 'stock', 'staff'];
/** A catalog whose every part names the read it comes from, so that a mixture of two would show. */
const catalogOf = (database, from, tables = 40) => ({ database, serverVersion: from, tables: Array.from({ length: tables }, (_, index) => ({ name: `table_${index}`, kind: 'table', comment: from, columns: [{ name: 'id', type: from }], indexes: [], foreignKeys: [] })), views: [], routines: [], triggers: [], coverage: {}, warnings: [], complete: true });
const readOf = catalog => { const found = new Set([catalog.serverVersion, ...catalog.tables.flatMap(({ comment, columns }) => [comment, columns[0].type])]); assert.equal(found.size, 1, 'the parts of a file come from one read'); assert.equal(catalog.tables.length, 40); return catalog.serverVersion; };
// Every window needs its own dice, and the same ones in each run.
const dice = seed => () => (seed = seed * 48271 % 2147483647) / 2147483647;

if (!isMainThread) {
  // Another window: it writes what it is told to, some of it with a mark that is older than what the other one has written.
  const { root, name, writes, seed } = workerData, lines = [], store = createSourceContents({ root, log: line => lines.push(line) }), roll = dice(seed), done = [];
  (async () => {
    for (let index = 0; index < writes; index++) {
      const schema = NAMES[Math.floor(roll() * NAMES.length)], started = store.begin(), from = `${name} ${index}`;
      const take = () => { done.push([schema, started, from]); return store.put(source, schema, catalogOf(schema, from), started); };
      if (roll() < 0.4) await take(); else await new Promise(end => setTimeout(end, roll() * 6)).then(() => { void take(); });
      if (roll() < 0.1) void store.putHead(source, { names: [...NAMES, from], dialect: 'mysql' }, store.begin());
      if (roll() < 0.1) await store.check();
    }
    await store.dispose(); parentPort.postMessage({ done, lines });
  })();
} else {
  const place = async t => {
    const root = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'rb-windows-')), open = [];
    t.after(async () => { for (const store of open) await store.dispose(); await fs.promises.rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); });
    const start = options => { const store = createSourceContents({ root, ...options }), events = []; store.onDidChange(({ schema, from }) => events.push([schema, from])); open.push(store); return Object.assign(store, { events }); };
    const names = async () => (await fs.promises.readdir(path.join(root, 'source-contents', 'v1'), { recursive: true })).map(name => path.basename(name));
    return { root, start, names };
  };

  test('two windows write 200 times: every read is whole, and the read that began last stays', { timeout: 120_000 }, async t => {
    const { root, start, names } = await place(t); let isOver = false, whole = 0;
    const windows = ['first', 'second'].map((name, index) => new Promise((done, failed) => new Worker(__filename, { workerData: { root, name, writes: 100, seed: 11 + index } }).once('message', done).once('error', failed)));
    const all = Promise.all(windows).finally(() => { isOver = true; });
    // Somebody who starts in the middle finds a whole file every time, once there is one.
    const seen = new Set(), problems = [];
    while (!isOver) for (const name of NAMES) {
      const reader = createSourceContents({ root, log: line => problems.push(line) }), catalog = await reader.schema(source, name); await reader.dispose();
      if (catalog) { readOf(catalog); seen.add(name); whole++; } else assert.equal(seen.has(name), false, 'what was there is never gone in between');
      // Windows replaces no file that is open: a reader without a pause would hold the head nearly all the time.
      await new Promise(done => setTimeout(done, 10));
    }
    const windowsDone = await all, last = new Map(); assert.ok(whole > 20, String(whole)); assert.deepEqual([problems, ...windowsDone.map(({ lines }) => lines)], [[], [], []]);
    for (const [name, started, from] of windowsDone.flatMap(({ done }) => done)) if (!(last.get(name)?.started > started)) last.set(name, { started, from });
    const store = start(); assert.equal(windowsDone.flatMap(({ done }) => done).length, 200);
    for (const name of NAMES) assert.equal(readOf(await store.schema(source, name)), last.get(name).from, name);
    assert.ok((await store.head(source)).names.length === 4); assert.deepEqual((await names()).filter(name => !/^[0-9a-f]{32}(\.json\.gz)?$|^source\.json$/u.test(name)), [], 'nothing is left lying about');
  });

  test('a read that began later stays, even when the older one is just being put in place', async t => {
    const { start } = await place(t), first = start(), second = start(), { rename } = fs.promises, older = first.begin(), newer = older + 5; let calls = 0, isFirst = true, isHeld;
    const held = new Promise(done => { isHeld = done; });
    // Windows refuses a rename now and then, and it is tried again: only those that were done count.
    t.mock.method(fs.promises, 'rename', async (...paths) => { if (isFirst) { isFirst = false; isHeld(); await new Promise(done => setTimeout(done, 150)); } await rename(...paths); calls++; });
    const slow = first.put(source, 'shop', catalogOf('shop', 'older'), older); await held;
    await Promise.all([slow, second.put(source, 'shop', catalogOf('shop', 'newer'), newer)]);
    assert.equal(readOf(await start().schema(source, 'shop')), 'newer'); assert.equal(calls, 2);

    // The other way round the older one is not written at all, and its window learns of the newer one when it looks.
    const third = start(); await third.put(source, 'shop', catalogOf('shop', 'late'), older + 1); assert.equal(calls, 2); assert.equal(readOf(third.peek(source, 'shop')), 'late');
    await third.check(); assert.equal(readOf(third.peek(source, 'shop')), 'newer'); assert.deepEqual(third.events, [['shop', 'read'], ['shop', 'disk']]);
    // The same for the names of the schemas.
    await second.putHead(source, { names: ['shop', 'stock'] }, newer); await first.putHead(source, { names: ['shop'] }, older); assert.deepEqual((await start().head(source)).names, ['shop', 'stock']);
  });

  test('a read that began later stays, also when its file is found while the older one is still being packed', async t => {
    const { start } = await place(t), first = start(), second = start(), older = second.begin(); await new Promise(done => setTimeout(done, 5));
    await first.put(source, 'shop', catalogOf('shop', 'later'), first.begin());
    const found = second.schema(source, 'shop'), large = Object.assign(catalogOf('shop', 'older'), { tables: catalogOf('shop', 'older', 6000).tables });
    await Promise.all([found, second.put(source, 'shop', large, older)]);
    assert.equal(readOf(second.peek(source, 'shop')), 'later'); assert.equal(readOf(await start().schema(source, 'shop')), 'later');
  });

  test('a busy directory or temporary file retries the entire write and respects a newer catalog from another window', async t => {
    const { start, names } = await place(t), lines = [], first = start({ log: line => lines.push(line) }), second = start();
    const { mkdir, writeFile } = fs.promises;
    let directory = false, temporary = false;
    t.mock.method(fs.promises, 'mkdir', async (dir, options) => {
      if (options?.recursive && !directory) { directory = true; throw Object.assign(Error('held'), { code: 'EPERM' }); }
      return mkdir(dir, options);
    });
    t.mock.method(fs.promises, 'writeFile', async (file, ...args) => {
      if (!temporary && String(file).includes('.json.gz.')) {
        temporary = true;
        throw Object.assign(Error('held'), { code: 'EBUSY' });
      }
      return writeFile(file, ...args);
    });
    await first.put(source, 'shop', catalogOf('shop', 'first'));
    assert.deepEqual([directory, temporary, lines], [true, true, []]);
    assert.equal(readOf(await second.schema(source, 'shop')), 'first');
    const started = first.begin(), { promise, resolve } = Promise.withResolvers();
    t.mock.method(fs.promises, 'writeFile', async (file, ...args) => {
      if (temporary && String(file).includes('.json.gz.')) {
        temporary = false;
        resolve();
        throw Object.assign(Error('held'), { code: 'EPERM' });
      }
      return writeFile(file, ...args);
    });
    const writing = first.put(source, 'shop', catalogOf('shop', 'older'), started);
    await promise;
    await Promise.all([writing, second.put(source, 'shop', catalogOf('shop', 'newer'), started + 1)]);
    assert.equal(readOf(await start().schema(source, 'shop')), 'newer');
    assert.deepEqual(lines, []);
    assert.equal((await names()).length, 3);
  });

  test('a file that another program holds twice is written all the same, and one that stays held is not', async t => {
    const { start, names } = await place(t), lines = [], store = start({ log: line => lines.push(line) }), { rename } = fs.promises; let refused = 0, times = 2;
    t.mock.method(fs.promises, 'rename', async (...paths) => { if (refused < times) { refused++; throw Object.assign(Error('held'), { code: 'EPERM' }); } return rename(...paths); });
    await store.put(source, 'shop', catalogOf('shop', 'one'), store.begin()); assert.equal(refused, 2); assert.equal(readOf(await start().schema(source, 'shop')), 'one'); assert.deepEqual(lines, []);
    refused = 0; times = Infinity; await store.put(source, 'shop', catalogOf('shop', 'two'), store.begin()); assert.deepEqual(lines, ['The contents of a data source could not be kept (EPERM).']);
    assert.equal(readOf(await start().schema(source, 'shop')), 'one'); assert.equal((await names()).length, 3, 'a folder with two files, no part of a third');
  });

  test('a window that comes back to the front sees what the other one has read', async t => {
    const { start } = await place(t), first = start(), second = start();
    await first.putHead(source, { names: ['shop'] }, first.begin()); await first.put(source, 'shop', catalogOf('shop', 'one'), first.begin());
    const kept = await second.schema(source, 'shop'); assert.equal(await second.schema(source, 'stock'), undefined); second.markStale(source, 'shop', 'Refused.'); second.events.length = 0;
    await second.check(); assert.equal(second.peek(source, 'shop'), kept); assert.deepEqual(second.events, [], 'nothing new, nothing to draw');
    await new Promise(done => setTimeout(done, 5)); // the clock goes on, so that the next read begins after the failure
    await first.putHead(source, { names: ['shop', 'stock'] }, first.begin()); await first.put(source, 'shop', catalogOf('shop', 'two'), first.begin()); await first.put(source, 'stock', catalogOf('stock', 'two'), first.begin());
    assert.equal(second.peek(source, 'shop'), kept, 'not before it looks'); await Promise.all([second.check(), second.check()]);
    assert.equal(readOf(second.peek(source, 'shop')), 'two'); assert.equal(readOf(second.peek(source, 'stock')), 'two', 'also what had never been read'); assert.deepEqual(second.peekHead(source).names, ['shop', 'stock']); assert.equal(second.staleReason(source, 'shop'), undefined);
    assert.deepEqual(second.events.sort(), [[undefined, 'disk'], ['shop', 'disk'], ['stock', 'disk']].sort());
    // What the other one forgets is still shown here, and written again by the next read.
    await first.forget(source.id); await second.check(); assert.equal(readOf(second.peek(source, 'shop')), 'two'); await second.put(source, 'shop', catalogOf('shop', 'three'), second.begin()); assert.equal(readOf(await start().schema(source, 'shop')), 'three');
  });

  test('a window that ended in the middle of a write does not hold the others up', async t => {
    const { root, start, names } = await place(t), first = start(); await first.put(source, 'shop', catalogOf('shop', 'one'), first.begin());
    const base = path.join(root, 'source-contents', 'v1'), lock = path.join(base, (await fs.promises.readdir(base))[0], 'lock'), old = Date.now() / 1000 - 60; await fs.promises.mkdir(lock); await fs.promises.utimes(lock, old, old);
    const began = Date.now(); await first.put(source, 'shop', catalogOf('shop', 'two'), first.begin()); assert.ok(Date.now() - began < 5000); assert.equal(readOf(await start().schema(source, 'shop')), 'two'); assert.equal((await names()).includes('lock'), false);
  });
}
