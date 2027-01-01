'use strict';

// Rename of a table, a column, a view and a routine of MySQL and MariaDB with the definitions that name them (docs/desktop-05800-rename-usages.md), on a server of each. Runs with ROCKETBRAIN_DDL_DISPLAY_LIVE=1.
const assert = require('node:assert/strict');
const test = require('node:test');
const { MysqlService } = require('../src/db/mysql');
const { loadSource, contextOf } = require('../src/db/object-source');
const { renderDefinition, mysqlScript } = require('../src/db/managed-table-definition');
const { runStatements } = require('../src/db/run-statements');
const { namesOf } = require('../src/db/tree-objects');
const { mysqlBase, mysqlEditing } = require('../src/db/definition-editing');
const { mysqlDefinitions } = require('../src/db/stored-definitions');
const { renameLive } = require('./helpers/rename-live');

for (const engine of ['mysql', 'mariadb']) {
  test(`${engine}: the definitions that still have the old name wait as drafts that the server takes`, { skip: process.env.ROCKETBRAIN_DDL_DISPLAY_LIVE !== '1', timeout: 360000 }, async () => {
    const fixture = await (engine === 'mysql' ? require('../scripts/integration-mysql').startMysqlFixture() : require('../scripts/integration-db').startFixture());
    const connection = await require('mysql2/promise').createConnection({ ...fixture.config, multipleStatements: true }), service = new MysqlService(fixture.config), schema = fixture.config.database;
    const value = async sql => { const [rows] = await connection.query({ sql, rowsAsArray: true }); return rows[0]?.[0]; };
    try {
      await connection.query(`create table rn_shelf (id int primary key, label varchar(30)); create table rn_book (id int primary key, shelf_id int, title varchar(80)); insert into rn_shelf values (1, 'low'), (2, 'high');
        create view rn_labels as select id, label from rn_shelf;
        create function rn_name(wanted int) returns varchar(30) reads sql data return (select label from rn_shelf where id = wanted /* the rn_shelf */);
        create procedure rn_count(out n int) begin select count(*) into n from rn_shelf where rn_shelf.label is not null and rn_name(1) is not null; end;
        create trigger rn_added after insert on rn_shelf for each row insert into rn_book (id, title) select NEW.id, concat(NEW.label, 'rn_shelf') from rn_shelf where rn_shelf.id = NEW.id`);
      await service.connectMetadata(); const query = (sql, values) => service._metadataQuery(sql, values), context = await contextOf(query), names = namesOf({ family: 'mysql', dialect: context.dialect, current: schema });
      const source = { names, run: async (list, how) => { const outcome = await runStatements(service, [`use ${names.label(schema)};`, ...list], how); return { ...outcome, completed: Math.max(0, outcome.completed - 1) }; } };
      const live = renameLive({ dialect: context.dialect, schema, run: sql => connection.query(sql), script: (what, options) => mysqlScript(what, query, object => loadSource(query, context, object), options),
        storedOf: target => mysqlDefinitions(query, { schemas: [schema], mentions: text => { const own = text.toLowerCase(); return own.includes(target.name.toLowerCase()); } }),
        async catalog() {
          const [rows] = await connection.query({ sql: 'select t.table_name, t.table_type, c.column_name from information_schema.tables t join information_schema.columns c using (table_schema, table_name) where table_schema = ? order by 1, c.ordinal_position', rowsAsArray: true }, [schema]), all = new Map();
          for (const [name, kind, column] of rows) { if (!all.has(name)) all.set(name, { name, kind, columns: [] }); all.get(name).columns.push(column); }
          return { dialect: context.dialect, database: schema, tables: [...all.values()].filter(({ kind }) => kind === 'BASE TABLE'), views: [...all.values()].filter(({ kind }) => kind === 'VIEW') };
        },
        tabOf: ({ kind, name }) => {
          const read = async (wanted = name) => { const loaded = await loadSource(query, context, { schema, name: wanted, kind }), text = await renderDefinition(loaded, query); return { ...loaded, text, base: await mysqlBase(query, loaded, text, names.label) }; };
          return { read: () => read(), migration: mysqlEditing({ id: 'live', source: () => source, read, toConsole: async () => assert.fail('nothing is lost') }) };
        } });

      const table = await live.refactor({ kind: 'table', name: 'rn_shelf' }, 'rn_rack'); assert.deepEqual(live.warnings, []); assert.deepEqual(table.kept.sort(), ['rn_added', 'rn_count', 'rn_labels', 'rn_name'], table.places.join(' | '));
      await assert.rejects(connection.query('select * from rn_labels'), 'a view of the old name fails'); assert.ok(table.places.includes('Usage in comments: rn_name (Text occurrence.)'), table.places.join(' | '));
      const { draft } = live.drafts.get('rn_added'); assert.match(draft, /on rn_rack/u); assert.match(draft, /concat\(NEW\.label, 'rn_shelf'\) from rn_rack where rn_rack\.id = NEW\.id/u);
      for (const name of table.kept) await live.submit(name);
      assert.equal(Number(await value('select count(*) from rn_labels')), 2); assert.equal(await value('select rn_name(2)'), 'high'); await connection.query('call rn_count(@n)'); assert.equal(Number(await value('select @n')), 2);
      await connection.query("insert into rn_rack values (3, 'top')"); assert.equal(await value('select title from rn_book where id = 3'), 'toprn_shelf');

      const column = await live.refactor({ kind: 'column', table: 'rn_rack', name: 'label' }, 'title'); assert.deepEqual(live.warnings, []); assert.deepEqual(column.kept.sort(), ['rn_added', 'rn_count', 'rn_labels', 'rn_name'], column.places.join(' | '));
      for (const name of column.kept) await live.submit(name);
      assert.equal(await value('select rn_name(3)'), 'top'); await connection.query("insert into rn_rack values (4, 'far')"); assert.equal(await value('select title from rn_book where id = 4'), 'farrn_shelf'); assert.equal(Number(await value('select count(*) from rn_labels')), 4);

      const routine = await live.refactor({ kind: 'function', name: 'rn_name' }, 'rn_title'); assert.deepEqual(routine.kept, ['rn_count']); assert.equal(routine.calls.length, 2); await live.submit('rn_count'); await connection.query('call rn_count(@n)'); assert.equal(Number(await value('select @n')), 4);
    } finally { await service.dispose(); await connection.end(); await fixture.stop(); }
  });
}
