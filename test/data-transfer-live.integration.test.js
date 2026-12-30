'use strict';

// Copy Table and Export Data between throwaway servers and a SQLite file.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { DatabaseSync } = require('node:sqlite');
const { MysqlService } = require('../src/db/mysql');
const { LiveConsoleService } = require('../src/db/live/console-service');
const { createSqliteSource } = require('../src/db/live/sqlite-source');
const { createDataTransfer } = require('../src/db/data-transfer-vscode');
const { contextOf, loadSource } = require('../src/db/object-source');
const { readMysqlTable } = require('../src/db/mysql-table-model');
const { sqliteTableModel } = require('../src/db/table-editor-vscode');
const { readTable, readScript } = require('../src/db/sqlite-profile-tree');
const { dropSql, namesOf } = require('../src/db/tree-objects');

for (const engine of ['mariadb', 'mysql']) {
  test(`${engine} tables go to a SQLite file and back`, { skip: process.env.ROCKETBRAIN_DDL_DISPLAY_LIVE !== '1', timeout: 360000 }, async t => {
    const fixture = await (engine === 'mysql' ? require('../scripts/integration-mysql').startMysqlFixture() : require('../scripts/integration-db').startFixture());
    const connection = await require('mysql2/promise').createConnection({ ...fixture.config, rowsAsArray: true, dateStrings: true, supportBigNumbers: true, bigNumberStrings: true, multipleStatements: true }), service = new MysqlService(fixture.config);
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-transfer-live-')), file = path.join(folder, 'shelf.sqlite');
    const sql = text => { const db = new DatabaseSync(file); try { return /^\s*select/iu.test(text) ? db.prepare(text).all().map(row => Object.values(row)) : db.exec(text); } finally { db.close(); } };
    try {
      const query = async (text, values) => { const [rows, fields] = await connection.query(text, values); return { rows, columns: fields?.map(field => field.name) }; };
      const context = await contextOf(query), { dialect, database: schema } = context, load = object => loadSource(query, context, object);
      await connection.query(`drop table if exists tr_item, tr_box, tr_back, tr_again; create table tr_box (id int primary key, name varchar(80) unique);
        create table tr_item (id bigint unsigned primary key, box_id int not null, price decimal(12,3), half float, long_text text, taken datetime(3), day date, hour time, data varbinary(8), flag bit(1), kind enum('a','b'), doc json,
          double_price decimal(13,3) generated always as (price * 2) virtual, constraint tr_item_box foreign key (box_id) references tr_box (id) on delete cascade);
        insert into tr_box values (1, 'one'), (2, 'it''s 한글');
        insert into tr_item (id, box_id, price, half, long_text, taken, day, hour, data, flag, kind, doc) values (9223372036854775807, 1, 123456789.125, 0.5, 'a\\\\b', '2026-12-16 01:02:03.456', '2026-12-16', '-01:02:03', x'00ff', b'1', 'a', '{"a": 1}'), (2, 2, null, null, null, null, null, null, x'', b'0', null, null)`);
      sql('create table other (id integer primary key)');
      const sources = { server: { family: 'mysql', id: 'server', name: 'server', names: namesOf({ family: 'mysql', dialect, current: schema }), script: async target => [(await load({ ...target, schema })).sql],
        tableModel: async ({ name }) => ({ tables: (await query("select TABLE_NAME from information_schema.TABLES where TABLE_SCHEMA = database() and TABLE_TYPE = 'BASE TABLE'")).rows.map(([table]) => ({ name: table })), model: name && (await readMysqlTable(query, load, { schema, name, dialect })).model }), lend: work => work(service) },
      file: { family: 'sqlite', id: 'file', name: 'shelf.sqlite', names: namesOf({ family: 'sqlite', dialect: 'sqlite', current: 'main' }), script: target => readScript(file, target, {}), tableModel: async ({ name }) => sqliteTableModel(await readTable(file, name)),
        lend: async work => { const own = new LiveConsoleService(createSqliteSource({ file })); try { return await work(own); } finally { await own.dispose(); } } } };
      const told = [], say = async text => { told.push(text); }; let window;
      const transfer = createDataTransfer({ Uri: { file: fsPath => ({ fsPath }) }, window: { showInformationMessage: say, showWarningMessage: say, showErrorMessage: say } }, { execute: (_command, request) => window((action, more) => transfer.answer({ id: request.id, action, ...more }), request),
        sources: { ofId: id => sources[id], list: () => [] }, withProgress: (_title, work) => work(undefined, () => {}) });
      const copy = async (from, to, more = {}) => {
        window = async ask => { const read = await ask('read', { from }); assert.equal(read.error, undefined); const made = await ask('target', { from, to, name: from.name }); assert.equal(made.error, undefined);
          return { list: [{ from, to: { ...to, table: made.table, existing: made.existing, columns: made.columns.map((column, at) => ({ ...column, from: column.generated ? null : read.columns[at]?.name ?? null })), ...more } }] }; };
        return transfer.importData({ from: [from] });
      };
      const server = (name, more) => ({ kind: 'table', source: 'server', schema, name, dataOnly: true, ...more });

      // To SQLite, with the keys.
      assert.deepEqual(await copy(server('tr_box', { dataOnly: false }), { source: 'file', schema: 'main' }), { state: 'applied', rows: 2, failed: 0 }, told.join('\n'));
      assert.deepEqual(await copy(server('tr_item', { dataOnly: false }), { source: 'file', schema: 'main' }), { state: 'applied', rows: 2, failed: 0 }, told.join('\n'));
      assert.deepEqual(sql('select id, name from tr_box order by id'), [[1, 'one'], [2, "it's 한글"]]);
      assert.deepEqual(sql('select cast(id as text), box_id, cast(price as text), half, long_text, taken, day, hour, hex(data), kind, double_price from tr_item order by box_id'), [
        [sql('select cast(id as text) from tr_item where box_id = 1')[0][0], 1, '123456789.125', 0.5, 'a\\b', '2026-12-16 01:02:03.456', '2026-12-16', '-01:02:03', '00FF', 'a', 246913578.25], ['2', 2, null, null, null, null, null, null, '', null, null]]);
      assert.match(sql("select sql from sqlite_master where name = 'tr_item'")[0][0], /references tr_box \(id\)\s+on delete cascade/u);

      // And back, into a table of the server's own types.
      assert.deepEqual(await copy({ kind: 'table', source: 'file', schema: 'main', name: 'tr_item', dataOnly: true }, { source: 'server', schema, table: 'tr_back' }), { state: 'applied', rows: 2, failed: 0 }, told.join('\n'));
      assert.deepEqual((await query('select box_id, price + 0, half, long_text, hex(data), kind from tr_back order by box_id')).rows.map(row => row.map(value => typeof value === 'string' && /^\d+\.\d+$/u.test(value) ? Number(value) : value)), [[1, 123456789.125, 0.5, 'a\\b', '00FF', 'a'], [2, null, null, null, '', null]]);

      // The rows of a result: those that it holds, and those of its statement. A type holds all that the column does.
      const names = 'id, price, half, long_text, taken, day, hour, data, flag, kind, doc, box_id + 1 as next, count(*) as many', asked = `select ${names} from tr_item group by id order by id`, held = await service.openSession('held', { readOnly: true }).then(() => service.query(asked, { sessionId: 'held', maxRows: 100 })).finally(() => service.closeSession('held'));
      const copyResult = async (more, to) => {
        window = async (ask, { from: [from] }) => { const read = await ask('read', { from }); assert.equal(read.error, undefined); const made = await ask('target', { from, to, name: from.name }); assert.equal(made.error, undefined); made.types = made.columns.map(({ name, type }) => `${name} ${type}`); assert.deepEqual([made.table, made.types], ['Result_1', types]);
          return { list: [{ from, to: { ...to, table: made.table, columns: made.columns.map(column => ({ ...column, from: column.name })) } }] }; };
        return transfer.importData(transfer.gridRequest({ ...held, dialect, title: 'Result 1', sql: asked, place: 'x', source: 'server', schema, all: true, ...more }));
      };
      const types = ['id bigint unsigned', 'price decimal(12,3)', 'half float', 'long_text text', 'taken datetime(3)', 'day date', 'hour time', 'data varbinary(8)', 'flag bit(1)', 'kind varchar(1)', `doc ${engine === 'mysql' ? 'json' : 'longtext'}`, 'next bigint', 'many bigint'];
      const values = table => query(`select id, price, half, long_text, taken, day, hour, hex(data), flag + 0, kind, cast(doc as char), concat(next), concat(many) from ${table} order by id`).then(({ rows }) => rows), wanted = (await query(`select id, price, half, long_text, taken, day, hour, hex(data), flag + 0, kind, cast(doc as char), concat(box_id + 1), '1' from tr_item order by id`)).rows;
      assert.deepEqual(await copyResult({}, { source: 'server', schema }), { state: 'applied', rows: 2, failed: 0 }, told.join('\n')); assert.deepEqual(await values('Result_1'), wanted); await connection.query('drop table Result_1');
      assert.deepEqual(await copyResult({ all: false, rows: held.rows.slice(0, 1), read: (signal, each) => service.openSession('again', { readOnly: true }).then(() => service.readRows(asked, { sessionId: 'again', signal }, each)).finally(() => service.closeSession('again')) }, { source: 'server', schema }), { state: 'applied', rows: 2, failed: 0 }, told.join('\n')); assert.deepEqual(await values('Result_1'), wanted); await connection.query('drop table Result_1');
      // A statement that was written in the window, into a SQLite file.
      assert.deepEqual(await copy({ kind: 'query', source: 'server', schema, name: 'boxes', sql: 'select name, id * 10 as id from tr_box where id > 1' }, { source: 'file', schema: 'main' }), { state: 'applied', rows: 1, failed: 0 }, told.join('\n')); assert.deepEqual(sql('select id, name from boxes'), [[20, "it's 한글"]]);

      // Inside the server nothing of the types is lost, and what stands there stays when a copy fails.
      assert.deepEqual(await copy(server('tr_item'), { source: 'server', schema, table: 'tr_again' }), { state: 'applied', rows: 2, failed: 0 }, told.join('\n'));
      assert.deepEqual((await query('select id, price, taken, hour, hex(data), flag + 0, kind, double_price from tr_again order by box_id')).rows, (await query('select id, price, taken, hour, hex(data), flag + 0, kind, double_price from tr_item order by box_id')).rows);
      assert.deepEqual(await copy(server('tr_box'), { source: 'server', schema, table: 'tr_box' }), { state: 'failed' }); assert.match(told.at(-1), /Duplicate entry/u);
      assert.deepEqual((await query('select count(*) from tr_box')).rows, [['2']]);
      const broken = table => transfer.carry([{ from: server('tr_item'), to: { source: 'server', schema, table, columns: [{ name: 'n', type: 'tinyint not null', from: 'price' }] } }]);
      assert.deepEqual(await broken('tr_broken'), { state: 'failed' });
      assert.match(told.at(-1), /CREATE TABLE separately.*tr_broken.*before retrying/u);
      assert.deepEqual((await query('select * from tr_broken')).rows, []);

      // Another connection can write immediately after the rollback, or replace the table entirely.
      const rollback = service.rollback, commit = service.commit;
      try {
        for (const name of ['tr_other_write', 'tr_replaced']) {
          service.rollback = async options => {
            await rollback.call(service, options);
            if (name === 'tr_replaced') await connection.query('drop table tr_replaced; create table tr_replaced(n int)');
            await connection.query(`insert into ${name} values (73)`);
          };
          assert.deepEqual(await broken(name), { state: 'failed' });
          assert.deepEqual((await query(`select n from ${name}`)).rows, [[73]]);
        }
        service.rollback = rollback;
        // Simulate only the missing reply. The server really committed both rows.
        service.commit = async options => {
          await commit.call(service, options);
          throw Error('Lost the COMMIT reply.');
        };
        assert.deepEqual(await copy(server('tr_box'), { source: 'server', schema, table: 'tr_ack' }), { state: 'failed' });
        assert.match(told.at(-1), /could not confirm.*tr_ack.*before retrying/iu);
        assert.deepEqual((await query('select id from tr_ack order by id')).rows, [[1], [2]]);
        service.commit = options => commit.call(service, { ...options, beforeCommit: () => { throw Error('Changed just before commit.'); } });
        assert.deepEqual(await copy(server('tr_box'), { source: 'server', schema, table: 'tr_guard' }), { state: 'failed' });
        assert.deepEqual((await query('select * from tr_guard')).rows, []);
      } finally { service.rollback = rollback; service.commit = commit; }
      const refused = path.join(folder, 'refused.txt');
      assert.deepEqual(await copy(server('tr_box'), { source: 'server', schema, table: 'tr_box' }, { errors: refused }), { state: 'applied', rows: 0, failed: 1 }); assert.equal(fs.readFileSync(refused, 'utf8').match(/insert into/gu).length, 2);
      // Trigger a statement error on the actual engine. It must not be reported as two bad rows.
      await connection.query("create table tr_stop(id int, name text); create trigger refuse_all before insert on tr_stop for each row signal sqlstate '45000' set message_text='stop import'");
      const notRows = path.join(folder, 'statement.txt');
      assert.deepEqual(await copy(server('tr_box'), { source: 'server', schema, table: 'tr_stop' }, { errors: notRows }), { state: 'failed' });
      assert.match(told.at(-1), /stop import/u);
      assert.equal(fs.existsSync(notRows), false);
      assert.deepEqual((await query('select * from tr_stop')).rows, []);
      // A valid mapping can go stale while the user is looking at the source rows.
      await connection.query('create table tr_shape(id int, name varchar(80))');
      window = async ask => {
        const from = server('tr_box'), to = { source: 'server', schema, table: 'tr_shape' };
        await ask('read', { from });
        const target = await ask('target', { from, to, name: from.name });
        assert.equal(target.existing, true);
        await connection.query('alter table tr_shape modify name varchar(100)');
        return { list: [{ from, to: { ...to, existing: true, columns: target.columns.map(column => ({ ...column, from: column.name })) } }] };
      };
      assert.deepEqual(await transfer.importData({ from: [server('tr_box')] }), { state: 'failed' });
      assert.match(told.at(-1), /destination columns changed/iu);
      assert.deepEqual((await query('select * from tr_shape')).rows, []);

      // The preview and the copy use independent, read-only source transactions.
      await connection.query(`create table tr_shelf (
          id int primary key auto_increment, title varchar(40) not null default 'untitled' comment 'Book title',
          price int default 3, twice int generated always as (price * 2) stored,
          box_id int, index by_title(title(10) desc) comment 'title prefix',
          constraint valid_price check(price > 0), constraint shelf_box foreign key (box_id) references tr_box(id) on update cascade
        ) engine=InnoDB comment 'Small shelf';
        insert into tr_shelf(title,price,box_id) values ('Blue',2,1),('Green',5,null);
        create trigger shelf_price before insert on tr_shelf for each row set new.price=9`);
      const structure = async (table, after, name = 'tr_shelf') => {
        const from = server(name, { dataOnly: false });
        window = async ask => {
          const to = { source: 'server', schema, table };
          const read = await ask('read', { from });
          assert.equal(read.error, undefined);
          const made = await ask('target', { from, to, name });
          assert.equal(made.existing, false, made.error);
          const columns = made.columns.map(c => ({ ...c, from: c.name, name: c.name === 'price' ? 'cost' : c.name }));
          const pair = { from, to: { ...to, existing: false, columns } };
          const preview = await ask('statement', pair);
          assert.equal(preview.error, undefined);
          if (name === 'tr_shelf') {
            for (const text of ['auto_increment', 'by_title', 'Book title', 'title prefix', table + '_valid_price', table + '_shelf_box', '`cost`']) {
              assert.ok(preview.text.includes(text), text + ': ' + preview.text);
            }
            assert.doesNotMatch(preview.text, /trigger|shelf_price/iu);
          }
          await after?.(pair, () => ask('statement', pair), preview.structure);
          return { list: [pair] };
        };
        return transfer.importData({ from: [from] });
      };
      assert.deepEqual(await structure('tr_archive'), { state: 'applied', rows: 2, failed: 0 }, told.at(-1));
      await connection.query('insert into tr_archive () values ()');
      assert.deepEqual((await query('select id,title,cost,twice,box_id from tr_archive order by id')).rows,
        [[1, 'Blue', 2, 4, 1], [2, 'Green', 5, 10, null], [3, 'untitled', 3, 6, null]]);
      await assert.rejects(connection.query('insert into tr_archive(cost) values(0)'), /check constraint|constraint .*failed/iu);
      await assert.rejects(connection.query('insert into tr_archive(box_id) values(99)'), /foreign key/iu);
      const [[, actual]] = (await query('show create table tr_archive')).rows;
      for (const text of ['Book title', 'Small shelf', 'by_title', 'title prefix', 'tr_archive_valid_price', 'tr_archive_shelf_box']) assert.ok(actual.includes(text));
      const reviewEdits = async (pair, refresh, model) => {
        assert.equal(model.table.comment, 'Small shelf');
        assert.equal(model.columns[2].name, 'cost');
        assert.equal(model.checks[0].original, 'valid_price');
        assert.match(model.checks[0].predicate, /`cost`/u);
        assert.equal(model.foreignKeys[0].original, 'shelf_box');
        assert.equal(model.keys[0].name, 'PRIMARY');
        const name = pair.to.table;
        pair.to.edits = [
          { kind: 'table', original: 'tr_shelf', comment: "Reader's copy" },
          { kind: 'columns', original: 'price', comment: 'Price; final' },
          { kind: 'checks', original: 'valid_price', name: 'valid_price' },
          { kind: 'foreignKeys', original: 'shelf_box', name: name + '_box' },
          { kind: 'indexes', original: 'by_title', name: 'by_book' }
        ];
        assert.match((await refresh()).error, /already in use/u);
        pair.to.edits[2].name = name + '_cost';
        const updated = await refresh();
        assert.equal(updated.error, undefined);
        assert.equal(updated.structure.checks[0].name, name + '_cost');
        assert.equal(updated.structure.columns[2].comment, 'Price; final');
        assert.match(updated.text, /index by_book/u);
        assert.match(updated.text, /comment = 'Reader''s copy'/u);
      };
      assert.deepEqual(await structure('tr_review', reviewEdits), { state: 'applied', rows: 2, failed: 0 }, told.at(-1));
      const [[, edited]] = (await query('show create table tr_review')).rows;
      for (const text of ["Reader''s copy", 'Price; final', 'by_book', 'tr_review_cost', 'tr_review_box']) assert.ok(edited.includes(text), text);
      assert.deepEqual((await query('select title,cost,twice from tr_review order by id')).rows, [['Blue', 2, 4], ['Green', 5, 10]]);
      await assert.rejects(connection.query('insert into tr_review(cost) values(-1)'), /tr_review_cost/u);
      await assert.rejects(connection.query('insert into tr_review(box_id) values(99)'), /tr_review_box/u);
      assert.deepEqual(await structure('tr_unseen', async (...args) => {
        await reviewEdits(...args);
        args[0].to.edits[2].name = 'unseen';
      }), { state: 'failed' });
      assert.match(told.at(-1), /definition or mapping changed/iu);
      assert.deepEqual(await structure('tr_covered', async (...args) => {
        await reviewEdits(...args);
        await connection.query("alter table tr_shelf comment 'changed under draft'");
      }), { state: 'failed' });
      assert.match(told.at(-1), /definition or mapping changed/iu);
      await connection.query("alter table tr_shelf comment 'Small shelf'");
      assert.deepEqual((await query("select TABLE_NAME from information_schema.tables where table_schema=database() and table_name in ('tr_unseen','tr_covered')")).rows, []);
      assert.deepEqual(await structure('tr_remap', pair => { pair.to.columns[0].name = 'other_id'; }), { state: 'failed' });
      assert.match(told.at(-1), /mapping changed/iu);
      assert.deepEqual(await structure('tr_old', () => connection.query("alter table tr_shelf comment 'changed'")), { state: 'failed' });
      assert.match(told.at(-1), /definition or mapping changed/iu);
      await connection.query("alter table tr_shelf comment 'Small shelf'");
      assert.deepEqual((await query("select table_name from information_schema.tables where table_schema=database() and table_name in ('tr_old','tr_remap')")).rows, []);
      // A different table may exist by the time the recipient is locked.
      const realQuery = service.query;
      try {
        service.query = async function (sql, options) {
          const result = await realQuery.call(this, sql, options);
          if (/^create table .*tr_swapped\b/iu.test(sql)) await connection.query("alter table tr_swapped comment 'another writer'");
          return result;
        };
        assert.deepEqual(await structure('tr_swapped'), { state: 'failed' });
        assert.match(told.at(-1), /definition or mapping changed.*before retrying/iu);
        assert.deepEqual((await query('select * from tr_swapped')).rows, []);
      } finally { service.query = realQuery; }
      assert.deepEqual((await query('select title,price from tr_shelf order by id')).rows, [['Blue', 2], ['Green', 5]]);
      await connection.query(`create table tr_node (id int primary key auto_increment, parent_id int,
          constraint node_parent foreign key(parent_id) references tr_node(id)) engine=InnoDB;
        insert into tr_node(parent_id) values (null),(1)`);
      const tree = 'Tr_Branch';
      assert.deepEqual(await structure(tree, undefined, 'tr_node'), { state: 'applied', rows: 2, failed: 0 }, told.at(-1));
      await connection.query('insert into Tr_Branch(parent_id) values (2),(3)');
      assert.deepEqual((await query('select id,parent_id from Tr_Branch order by id')).rows, [[1, null], [2, 1], [3, 2], [4, 3]]);
      await assert.rejects(connection.query('insert into Tr_Branch(parent_id) values(10)'), /foreign key/iu);
      await connection.query(`set @saved_mode = @@sql_mode;
        set sql_mode=concat_ws(',',nullif(@@sql_mode,''),'NO_AUTO_VALUE_ON_ZERO');
        insert into tr_node(id,parent_id) values (0,null);
        set sql_mode=@saved_mode`);
      assert.deepEqual(await structure('tr_zero', undefined, 'tr_node'), { state: 'failed' });
      assert.match(told.at(-1), /NO_AUTO_VALUE_ON_ZERO.*before retrying/iu);
      assert.deepEqual((await query('select * from tr_zero')).rows, []);
      assert.deepEqual((await query('select id from tr_node order by id')).rows, [[0], [1], [2]]);
      assert.deepEqual(await structure('tr_taken', () => connection.query(
        'create table tr_collision(id int, constraint tr_taken_valid_price check(id > 0))')), { state: 'failed' });
      assert.match(told.at(-1), /definition or mapping changed/iu);
      assert.deepEqual((await query("show tables like 'tr_taken'")).rows, []);

      // A large table goes through in parts, and its file is as long as the table.
      await connection.query("create table tr_big (id int primary key, text varchar(60)); insert into tr_big with recursive n(i) as (select 1 union all select i + 1 from n where i < 900) select a.i * 1000 + b.i, concat('row ', a.i, ' ', b.i) from n a, n b where a.i <= 60");
      assert.deepEqual(await copy(server('tr_big'), { source: 'file', schema: 'main' }), { state: 'applied', rows: 54000, failed: 0 }, told.join('\n'));
      assert.deepEqual(sql('select count(*), max(text) from tr_big'), [[54000, 'row 9 99']]);
      const csv = path.join(folder, 'tr_big.csv'); told.length = 0; window = ask => ask('exportRun', { extractor: 'csv', options: { columnHeader: true }, place: csv });
      assert.deepEqual(await transfer.exportData(sources.server, [{ schema, name: 'tr_big', kind: 'table' }]), { state: 'started' });
      while (!told.length) await new Promise(resolve => setTimeout(resolve, 50));
      assert.equal(fs.readFileSync(csv, 'utf8').split('\n').length, 54002, told.join('\n'));

      // A schema can be dropped.
      for (const statement of [].concat(dropSql({ kind: 'schema', name: schema }, sources.server.names, { ifExists: true }))) await connection.query(statement);
      assert.deepEqual((await query('show databases like ?', [schema])).rows, []);
    } finally { await connection.end(); await service.dispose(); await fixture.stop?.(); fs.rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); }
  });
}
