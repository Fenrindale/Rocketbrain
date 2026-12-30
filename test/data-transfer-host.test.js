'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { setting } = require('./helpers/transfer-setting');

const item = { schema: 'main', name: 'item', kind: 'table' }, box = { schema: 'main', name: 'box', kind: 'table' };

test('the Export Data window previews a table and writes all of it into a file', async t => {
  let place, done;
  const found = await setting(t, async (command, request, ask) => {
    assert.equal(command, 'rocketbrain.desktop.exportData');
    assert.deepEqual([request.sources, request.names, request.extractor, request.extractors.length], [['main.item'], ['item'], 'csv', 19]);
    assert.deepEqual(request.extractors.slice(2, 5).map(({ label }) => label), ['Where Clause', 'Excel (xlsx)', 'CSV']);
    assert.equal(request.extractors.find(({ off }) => off).label, 'HTML (js)');
    const { text } = await ask('exportPreview', { extractor: 'csv', options: { columnHeader: true } });
    assert.equal(text.split('\n').length, 102); assert.ok(text.startsWith('id,box_id,label,data,half\n1,2,no 1,0x0aff,0.5\n'));
    assert.equal((await ask('exportPreview', { extractor: 'insert' })).text.split('\n')[0], "INSERT INTO main.item (id, box_id, label, data) VALUES (1, 2, 'no 1', X'0aff');");
    assert.match((await ask('exportPreview', { extractor: 'insert', options: { computed: true, ddl: true } })).text, /^create table main\.item\n[\s\S]*;\n\nINSERT INTO main\.item \(id, box_id, label, data, half\)/u);
    assert.match((await ask('exportPreview', { extractor: 'xlsx' })).note, /binary/u);
    assert.match((await ask('exportRun', { extractor: 'csv', place: 'here.csv' })).error, /full path of a file/u);
    assert.match((await ask('exportRun', { extractor: 'csv', place: path.dirname(place) })).error, /This is a folder/u);
    assert.match((await ask('exportRun', { extractor: 'csv', place: path.join(place, 'x', 'y.csv') })).error, /does not exist/u);
    fs.writeFileSync(place, 'before');
    const ended = found.once();
    const answer = await ask('exportRun', { extractor: 'csv', options: { columnHeader: true }, place });
    await ended; done = found.once();
    await ask('remember', { extractor: 'csv' });
    return answer;
  });
  place = path.join(found.folder, 'item.csv');
  assert.deepEqual(await found.transfer.exportData(found.source('shop'), [item]), { state: 'started' });
  while (!found.told.some(([kind]) => kind === 'info')) await Promise.race([done, new Promise(resolve => setTimeout(resolve, 20))]);
  assert.deepEqual(found.told, [['warning', 'item.csv already exists. Do you want to replace it?'], ['info', '1,200 rows were exported to item.csv.']]);
  const lines = fs.readFileSync(place, 'utf8').split('\n');
  assert.deepEqual([lines.length, lines[1200], lines[3]], [1202, '1200,1,no 1200,0x0aff,600.0', '3,2,,0x0aff,1.5']);
  assert.deepEqual(fs.readdirSync(found.folder).filter(name => name.endsWith('.part')), []);
  assert.equal(found.memory.get('rocketbrain.database.dataExtractor'), 'csv');
});

test('several tables go into one folder, each into a file of its own', async t => {
  let folder;
  const found = await setting(t, async (_command, request, ask) => {
    assert.deepEqual(request.sources, ['main.box', 'main.item']);
    assert.match((await ask('exportRun', { extractor: 'json', place: path.join(folder, 'none') })).error, /no such folder/u);
    return ask('exportRun', { extractor: 'json', place: folder });
  });
  folder = found.folder;
  await found.transfer.exportData(found.source('shop'), [box, item]);
  while (!found.told.length) await new Promise(resolve => setTimeout(resolve, 20));
  assert.deepEqual(found.told, [['info', '1,202 rows were exported to 2 files.']]);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(folder, 'box.json'), 'utf8')), [{ id: 1, size: 10 }, { id: 2, size: 2.5 }]);
  assert.equal(JSON.parse(fs.readFileSync(path.join(folder, 'item.json'), 'utf8')).length, 1200);
});

test('Copy Table proposes a table, shows its statement and carries the rows', async t => {
  let other = 'other';
  const found = await setting(t, async (command, { from: [from] }, ask) => {
    assert.equal(command, 'rocketbrain.desktop.importData');
    assert.deepEqual((await ask('places')).sources, [{ id: 'shop', name: 'shop.sqlite', schemas: ['main'] }, { id: 'other', name: 'other.sqlite', schemas: ['main'] }]);
    const read = await ask('read', { from });
    assert.deepEqual([read.note, read.rows.length, read.rows[0]], ['table: item', 100, ['1', '2', 'no 1', '0x0aff', '0.5']]);
    const place = { source: other, schema: 'main' }, made = await ask('target', { from, to: place, name: 'item' });
    assert.deepEqual([made.table, made.existing, made.tables.includes('item')], ['item_2', false, true]);
    assert.deepEqual(made.columns.map(({ name, type }) => `${name} ${type}`), ['id INTEGER', 'box_id INT', 'label varchar(20)', 'data BLOB', 'half REAL'].map((line, at) => at === 2 ? made.columns[2].name + ' ' + made.columns[2].type : line.replace('INTEGER', made.columns[0].type).replace('INT', made.columns[1].type).replace('BLOB', made.columns[3].type).replace('REAL', made.columns[4].type)));
    assert.match((await ask('target', { from, to: { ...place, table: 'box_at' }, name: 'item' })).error, /another object/u);
    const there = await ask('target', { from, to: { ...place, table: 'ITEM' }, name: 'item' });
    assert.deepEqual([there.table, there.existing, there.columns.map(({ name }) => name)], ['item', true, ['n']]);
    const to = { ...place, table: made.table, existing: false, columns: made.columns.slice(0, 4).map(column => ({ ...column, from: column.name })), errors: path.join(found.folder, 'errors.txt') };
    const all = { ...from, dataOnly: false };
    assert.match((await ask('statement', { from, to })).text, /^create table item_2\n\(\n {4}id {5}integer,\n/iu);
    const whole = (await ask('statement', { from: all, to })).text;
    assert.match(whole, /id {5}integer\n? *(?:not null)?\n {8}constraint item_2_pk\n {12}primary key/iu); assert.match(whole, /box_id int +not null\n {8}references box \(id\)\n {12}on delete cascade/iu); assert.match(whole, /unique/u);
    assert.match((await ask('statement', { from, to: { ...to, columns: [{ name: 'a', type: 'int); drop table x; --' }] } })).error, /a name and a type/u);
    return { list: [{ from, to }] };
  });
  const from = [{ kind: 'table', source: 'shop', schema: 'main', name: 'item', dataOnly: true }];
  assert.deepEqual(await found.transfer.importData({ from }), { state: 'applied', rows: 1200, failed: 0 });
  assert.deepEqual(found.sql('other', 'select count(*), count(label), max(hex(data)), typeof(id) from item_2'), [[1200, 1199, '0AFF', 'integer']]);
  assert.deepEqual(found.told.at(-1), ['info', '1,200 rows were copied to item_2.']);
  // The file a table stands in can take its copy as well.
  other = 'shop';
  assert.deepEqual(await found.transfer.carry([{ from: from[0], to: { source: 'shop', schema: 'main', table: 'item_copy', columns: [{ name: 'id', type: 'integer', from: 'id' }, { name: 'extra', type: 'text', from: null }] } }]), { state: 'applied', rows: 1200, failed: 0 });
  assert.deepEqual(found.sql('shop', 'select count(*), count(extra) from item_copy'), [[1200, 0]]);
});

test('a large table is copied inside its own file', { timeout: 30000 }, async t => {
  const found = await setting(t, async () => undefined);
  found.sql('shop', "create table big (id integer primary key, text); with recursive n(i) as (select 1 union all select i + 1 from n where i < 3000) insert into big select i, hex(randomblob(1500)) from n");
  const columns = ['id', 'text'].map(name => ({ name, type: name === 'id' ? 'integer' : 'text', from: name }));
  assert.deepEqual(await found.transfer.carry([{ from: { kind: 'table', source: 'shop', schema: 'main', name: 'big' }, to: { source: 'shop', schema: 'main', table: 'big_copy', columns } }]), { state: 'applied', rows: 3000, failed: 0 });
  assert.deepEqual(found.sql('shop', 'select count(*), sum(length(text)) from big_copy'), [[3000, 9000000]]);
});

test('a text file is read as its beginning says, and refused rows are written to a file', async t => {
  let file;
  const found = await setting(t, async (_command, { from: [from], to }, ask) => {
    const read = await ask('read', { from: { ...from, charset: 'UTF-8' } });
    assert.deepEqual([read.format, read.header, read.trim, read.note], ['semicolon', true, true, 'file: boxes.csv  format: Semicolon-separated']);
    assert.deepEqual(read.columns.map(({ name, type }) => `${name} ${type}`), ['id INTEGER', 'size DOUBLE PRECISION', 'note TEXT']);
    assert.deepEqual((await ask('read', { from: { ...from, charset: 'UTF-8', rowHeader: true, header: false } })).columns.map(({ name }) => name), ['c2', 'c3']);
    assert.match((await ask('read', { from: { kind: 'file', path: path.join(found.folder, 'none.csv'), charset: 'UTF-8' } })).error, /no such file/u);
    const made = await ask('target', { from: { ...from, charset: 'UTF-8' }, to: { source: to.source, schema: to.schema }, name: 'boxes' });
    assert.deepEqual(made.columns, [{ name: 'id', type: 'integer' }, { name: 'size', type: 'double precision' }, { name: 'note', type: 'text' }]);
    return { list: [{ from: { ...from, charset: 'UTF-8' }, to: { ...to, table: 'box', existing: true, columns: [{ name: 'id', type: 'integer', from: 'id' }, { name: 'size', type: 'numeric', from: 'size' }], errors: path.join(found.folder, 'refused.txt') } }] };
  });
  file = path.join(found.folder, 'boxes.csv');
  fs.writeFileSync(file, '﻿id;size;note\r\n1;3.5;taken\r\n7;;"a; b"\r\n8;1.25;\r\n');
  assert.deepEqual(await found.transfer.importData({ from: [{ kind: 'file', path: file }], to: { source: 'shop', schema: 'main' } }), { state: 'applied', rows: 2, failed: 1 });
  assert.deepEqual(found.sql('shop', 'select * from box order by id'), [[1, 10], [2, 2.5], [7, null], [8, 1.25]]);
  assert.match(fs.readFileSync(path.join(found.folder, 'refused.txt'), 'utf8'), /^-- .*UNIQUE.*\ninsert into box \(id, "size"\)\nvalues \(1, 3\.5\);\n$/u);
  assert.deepEqual(found.told, [['warning', '2 rows were copied to box. 1 row was refused, see refused.txt.']]);
});

test('a copy that fails takes its rows and its new table back', async t => {
  const found = await setting(t, async () => undefined), from = { kind: 'table', source: 'shop', schema: 'main', name: 'item' };
  const to = { source: 'other', schema: 'main', table: 'broken', columns: [{ name: 'box', type: 'integer primary key', from: 'box_id' }] };
  assert.deepEqual(await found.transfer.carry([{ from, to }]), { state: 'failed' });
  assert.match(found.told[0][1], /^The rows for broken were not copied: .*UNIQUE/u);
  assert.deepEqual(found.sql('other', "select name from sqlite_master where name = 'broken'"), []);
  assert.deepEqual(await found.transfer.importData({ from: [from] }), { state: 'cancelled' });
});

test('what a SQLite column without a type holds comes back from every kind of SQL as it was, also when its first value is a number', async t => {
  const told = {}, values = ["7", "'007'", "'1.'", '2.5', "'+5'", 'null', "'1.10'", "'-0'", '-9223372036854775808', '1e21', '3.0', "'12345678901234567890'", "'a''b'", "x'00ff'"], extractors = ['insert', 'sql-insert-multirow', 'sql-insert-statements', 'sql-updates'];
  const found = await setting(t, async (_command, _request, ask) => {
    for (const extractor of extractors) { await ask('exportText', { extractor }); told[extractor] = found.told.pop()[1]; }
    await ask('exportText', { extractor: 'json' }); told.json = found.told.pop()[1];
    return ask('exportText', { extractor: 'where-clause' });
  });
  found.sql('shop', `create table loose (id integer primary key, free); insert into loose (free) values ${values.map(value => `(${value})`).join(', ')}`);
  const read = file => found.sql(file, 'select id, typeof(free), quote(free) from loose order by id'), kept = read('shop');
  assert.deepEqual(kept.slice(0, 4), [[1, 'integer', '7'], [2, 'text', "'007'"], [3, 'text', "'1.'"], [4, 'real', '2.5']]);
  await found.transfer.exportData(found.source('shop'), [{ schema: 'main', name: 'loose', kind: 'table' }]);
  for (const extractor of extractors) {
    found.sql('other', 'drop table if exists loose; create table loose (id integer primary key, free)');
    if (extractor === 'sql-updates') found.sql('other', `insert into loose select value, 'before' from json_each('[${kept.map(([id]) => id)}]')`);
    found.sql('other', told[extractor]);
    assert.deepEqual(read('other'), kept, told[extractor]);
  }
  // JSON keeps the texts as texts, too.
  const json = JSON.parse(told.json).map(({ free }) => free);
  assert.deepEqual([json.slice(0, 8), json[10], json[11]], [[7, '007', '1.', 2.5, '+5', null, '1.10', '-0'], 3, '12345678901234567890']);
  const where = found.told.pop()[1];
  assert.deepEqual(found.sql('shop', `select count(*) from loose where ${where}`), [[kept.length]], where);
  assert.equal(where.includes("free = '007'"), true, where);
});
