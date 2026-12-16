'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { LiveConsoleService } = require('../src/db/live/console-service');
const { createSqliteSource } = require('../src/db/live/sqlite-source');

async function file(t, sql) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-parts-')), name = path.join(folder, 'parts.sqlite'), db = new DatabaseSync(name);
  db.exec(sql); db.close();
  const service = new LiveConsoleService(createSqliteSource({ file: name }));
  t.after(async () => { await service.dispose(); fs.rmSync(folder, { recursive: true, force: true }); });
  await service.openSession('reader', { readOnly: true });
  return service;
}

test('a SQLite statement gives all its rows in parts and waits for each', async t => {
  const service = await file(t, `create table item (id integer primary key, size real, note text, data blob, loose);
    with recursive n(i) as (select 1 union all select i + 1 from n where i < 2345) insert into item select i, i / 2.0, 'note ' || i, x'0aff', case i % 2 when 0 then x'01' else 'text' end from n;
    insert into item values (9999, 3, null, null, null)`);
  const parts = [];
  let open = 0;
  const { rowCount } = await service.readRows('select * from item order by id', { sessionId: 'reader', size: 500 }, async part => {
    assert.equal(++open, 1, 'the next part waits for this one');
    await new Promise(resolve => setTimeout(resolve, 2));
    parts.push(part); open--;
  });
  assert.equal(rowCount, 2346);
  assert.deepEqual(parts.map(({ rows }) => rows.length), [500, 500, 500, 500, 346]);
  assert.deepEqual(parts[0].columns, ['id', 'size', 'note', 'data', 'loose']);
  assert.deepEqual(parts[0].fields.map(field => [field.type, field.originalTable]), [['INTEGER', 'item'], ['REAL', 'item'], ['TEXT', 'item'], ['BLOB', 'item'], ['', 'item']]);
  assert.deepEqual(parts[0].rows.slice(0, 2), [['1', '0.5', 'note 1', { hex: '0aff' }, 'text'], ['2', '1.0', 'note 2', { hex: '0aff' }, { hex: '01' }]]);
  assert.deepEqual(parts.at(-1).rows.at(-1), ['9999', '3.0', null, null, null]);
});

test('a part is never larger than one mebibyte and its values are whole', async t => {
  const service = await file(t, `create table page (id integer, body text); with recursive n(i) as (select 1 union all select i + 1 from n where i < 6) insert into page select i, printf('%.*c', 700000, 'x') from n`), sizes = [];
  await service.readRows('select * from page', { sessionId: 'reader' }, ({ rows }) => { sizes.push(rows.length); assert.ok(rows.every(row => row[1].length === 700000)); });
  assert.deepEqual(sizes, [2, 2, 2]);
});

test('an empty table gives its columns once, and a failed or cancelled reading leaves the connection usable', async t => {
  const service = await file(t, `create table empty_one (a int); create table many (a int); with recursive n(i) as (select 1 union all select i + 1 from n where i < 50000) insert into many select i from n`);
  const seen = [];
  assert.deepEqual(await service.readRows('select * from empty_one', { sessionId: 'reader' }, part => { seen.push(part); }), { rowCount: 0 });
  assert.deepEqual(seen.map(({ columns, rows }) => ({ columns, rows })), [{ columns: ['a'], rows: [] }]);
  // An expression has no type; its first value tells whether a file writes it as a number.
  await service.readRows("select 10 c, 'x' b, 1.5 d, null e", { sessionId: 'reader' }, ({ fields, rows }) => { seen.push(fields.map(field => [field.type, field.numeric]), rows); });
  assert.deepEqual(seen.splice(-2), [[['', true], ['', false], ['', true], ['', false]], [['10', 'x', '1.5', null]]]);
  await assert.rejects(service.readRows('select * from many', { sessionId: 'reader' }, () => { throw Error('The disk is full.'); }), /The disk is full/u);
  const stop = new AbortController();
  let parts = 0;
  await assert.rejects(service.readRows('select * from many', { sessionId: 'reader', size: 10, signal: stop.signal }, () => { if (++parts === 3) stop.abort(); }), { code: 'ROCKETBRAIN_CANCELLED' });
  assert.equal(parts, 3);
  await assert.rejects(service.readRows('select * from missing', { sessionId: 'reader' }, () => {}), /no such table/u);
  assert.equal((await service.query('select count(*) from many', { sessionId: 'reader' })).rows[0][0], '50000');
});
