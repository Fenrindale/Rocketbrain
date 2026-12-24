'use strict';

// A MySQL or MariaDB schema whose columns do not fit into one answer: its catalog is whole. The real MysqlService and reader over a stand-in
// driver, which counts how often the server had to wait for the parts to be taken.

const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const test = require('node:test');
const { MysqlService } = require('../src/db/mysql');

const TABLES = 1300, WIDTH = 10, nameOf = at => `mt_${String(at).padStart(4, '0')}`;
/** `width`: how long the comment of each column is. */
function driver({ width = 0 } = {}) {
  const seen = { pauses: 0, resumes: 0, columns: 0 }, note = 'x'.repeat(width);
  const rowsOf = sql => {
    if (/information_schema\.COLUMNS/u.test(sql)) { seen.columns++; return Array.from({ length: TABLES * WIDTH }, (_, at) => /IS_NULLABLE/u.test(sql) ? [nameOf(Math.floor(at / WIDTH)), `c${at % WIDTH}`, 'int', 'YES', null, at % WIDTH ? '' : 'PRI', '', at % WIDTH + 1, note, null, null] : [nameOf(Math.floor(at / WIDTH)), `c${at % WIDTH}`, 'int', at % WIDTH ? '' : 'PRI']); }
    if (/information_schema\.TABLES/u.test(sql)) return Array.from({ length: TABLES }, (_, at) => [nameOf(at), 'BASE TABLE', 'InnoDB', 'utf8mb4_bin', '']);
    if (/information_schema\.STATISTICS/u.test(sql)) return Array.from({ length: TABLES * 5 }, (_, at) => [nameOf(Math.floor(at / 5)), at % 5 ? `by_${at % 5}` : 'PRIMARY', at % 5 ? 1 : 0, 1, `c${at % 5}`, null, 'BTREE', 'A']);
    if (/information_schema/u.test(sql)) return [];
    return /VERSION\(\), @@sql_mode/u.test(sql) ? [['11.4.8-MariaDB', 'STRICT_TRANS_TABLES', 0]] : [[1, 'app', 2, '', 'REPEATABLE-READ', 0]];
  };
  return { seen, createConnection(options) {
    const connection = new EventEmitter(), control = answer => queueMicrotask(() => answer(null, { affectedRows: 0, serverStatus: 2 }));
    return Object.assign(connection, { options, threadId: 7, connect: done => queueMicrotask(() => done()), destroy() {}, end(done) { done?.(); }, pause() { seen.pauses++; }, resume() { seen.resumes++; }, execute: request => connection.query(request),
      query(request, answer) {
        if (typeof request === 'string') return control(answer);
        const query = new EventEmitter(), rows = rowsOf(request.sql);
        queueMicrotask(() => { query.emit('fields', (rows[0] ?? ['none']).map((_, at) => ({ name: `f${at}` }))); for (const row of rows) query.emit('result', row); query.emit('end'); });
        return query;
      } });
  } };
}
const serviceOn = (t, made) => { const service = new MysqlService({ host: '127.0.0.1', port: 3306, user: 'tester', password: 'test-only', database: 'app' }, made); t.after(() => service.dispose()); return service; };

test('a schema of 13,000 columns is read whole, in parts', async t => {
  const made = driver(), catalog = await serviceOn(t, made).metadata();
  assert.deepEqual([catalog.tables.length, catalog.tables.at(-1).name, catalog.tables.at(-1).columns.length, catalog.tables.at(-1).indexes.length], [TABLES, nameOf(TABLES - 1), WIDTH, 5]);
  assert.ok(catalog.tables.every(table => table.columns.length === WIDTH && table.columns[0].primaryKey)); assert.deepEqual([catalog.coverage.columns, catalog.coverage.indexes, catalog.dialect], ['loaded', 'loaded', 'mariadb']);
  assert.ok(made.seen.pauses >= 3); assert.equal(made.seen.pauses, made.seen.resumes); assert.equal(made.seen.columns, 1, 'the server is asked once');
  assert.equal((await serviceOn(t, driver()).schema()).length, TABLES);
});

test('long comments may take more than 4 MiB together', async t => {
  const catalog = await serviceOn(t, driver({ width: 600 })).metadata(); assert.equal(catalog.tables.at(-1).columns.at(-1).comment.length, 600);
});

test('other questions about the server keep their limit', async t => {
  await assert.rejects(serviceOn(t, driver())._metadataQuery('SELECT TABLE_NAME FROM information_schema.COLUMNS'), /5000-row or 4 MiB limit/u);
});
