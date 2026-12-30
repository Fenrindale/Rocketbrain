'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { MysqlService } = require('../src/db/mysql');
const { keptTableDdl } = require('../src/db/kept-table-ddl');
const { renderDefinition } = require('../src/db/managed-table-definition');
const { createSourceContents, targetOf } = require('../src/db/source-contents');
const { canReuse, isRetainedTable } = require('../src/db/catalog-origin');

for (const dialect of ['mariadb', 'mysql']) {
  test(`${dialect}: offline table definitions match the live editor across refresh and restart`,
    { skip: process.env.ROCKETBRAIN_DDL_DISPLAY_LIVE !== '1', timeout: 360000 }, async t => {
      const fixture = await (dialect === 'mysql' ? require('../scripts/integration-mysql').startMysqlFixture() : require('../scripts/integration-db').startFixture());
      const root = await fs.mkdtemp(path.join(os.tmpdir(), 'rb-kept-ddl-'));
      const config = { ...fixture.config, sessionControl: 'dedicated' }, schema = config.database;
      const source = { id: 'offline-read', target: targetOf(config) };
      let writer, store, db;
      try {
        writer = await require('mysql2/promise').createConnection({ ...fixture.config, rowsAsArray: true });
        const query = async (sql, values) => ({ rows: (await writer.query(sql, values))[0] });
        const live = async name => {
          const { rows: [[, source]] } = await query('show create table `' + name + '`');
          return renderDefinition({ object: { kind: 'table', schema, name }, source, dialect }, query);
        };
        await query('alter database character set utf8mb4 collate utf8mb4_bin');
        await query(`create table kd_orders (id int not null primary key, price int, qty int,
          total int generated always as (qty * price) stored, twice int generated always as (price * 2) virtual,
          constraint kd_positive check (price > 0)) engine=InnoDB row_format=COMPACT`);
        await query('create table kd_plain (id int primary key, value_1 varchar(30)) engine=InnoDB');
        await query('create table kd_parts (id int not null primary key) engine=InnoDB partition by hash(id) partitions 2');
        await query("create table kd_text (id int, tag varchar(50) generated always as (concat('private_marker', id))) engine=InnoDB");
        if (dialect === 'mariadb') await query('create table kd_history (id int primary key) engine=InnoDB with system versioning');
        const tables = ['kd_orders', 'kd_plain', ...(dialect === 'mariadb' ? ['kd_history'] : [])];
        const compare = async catalog => {
          for (const name of tables) {
            const expected = await live(name);
            assert.equal(keptTableDdl(catalog, name)?.text, expected, name);
          }
          for (const name of ['kd_parts', 'kd_text']) assert.equal(keptTableDdl(catalog, name), undefined, name);
          assert.doesNotMatch(JSON.stringify(catalog), /private_marker/u);
        };
        db = new MysqlService(config);
        const first = await db.metadata(schema, { remember: true });
        assert.equal(first.dialect, dialect);
        assert.equal(first.collation, 'utf8mb4_bin');
        assert.ok(canReuse(first, schema));
        await compare(first);
        const previous = keptTableDdl(first, 'kd_orders').text;
        assert.match(previous, /row_format = COMPACT/u);
        await query('alter table kd_orders modify twice int generated always as (price * 3) virtual, row_format=DYNAMIC');
        const names = ['kd_orders'];
        const { catalog, report } = await db.refreshCatalog({ before: first, names });
        assert.deepEqual(report.refreshed, names);
        assert.equal(keptTableDdl(first, 'kd_orders').text, previous);
        assert.match(keptTableDdl(catalog, 'kd_orders').text, /row_format = DYNAMIC/u);
        await compare(catalog);
        store = createSourceContents({ root });
        await store.put(source, schema, catalog, store.begin());
        await store.dispose();
        await db.dispose();
        store = createSourceContents({ root });
        const saved = await store.schema(source, schema);
        assert.ok(canReuse(saved, schema));
        await compare(saved);
        db = new MysqlService(config);
        await db.connectMetadata();
        await query('alter database character set utf8mb4 collate utf8mb4_unicode_ci');
        await query('alter table kd_orders modify twice int generated always as (price * 4) virtual');
        const adopted = await db.adoptCatalog({ before: saved, schema, names });
        assert.notEqual(adopted.full, true);
        assert.equal(adopted.catalog.collation, 'utf8mb4_unicode_ci');
        assert.deepEqual(adopted.report.refreshed, names);
        assert.equal(isRetainedTable(adopted.catalog, 'kd_plain'), true);
        assert.equal(isRetainedTable(adopted.catalog, 'kd_orders'), false);
        assert.equal(db.isCurrentCatalog(adopted.catalog), false);
        await compare(adopted.catalog);
        t.diagnostic('Compared generated columns, schema defaults, storage, restart and previous-login refresh.');
      } finally {
        try { await Promise.allSettled([writer?.end(), db?.dispose(), store?.dispose()]); }
        finally {
          try { await fixture.stop(); }
          finally { await fs.rm(root, { recursive: true, force: true, maxRetries: 5 }); }
        }
      }
    });
}
