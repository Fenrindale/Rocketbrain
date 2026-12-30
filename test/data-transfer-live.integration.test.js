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
