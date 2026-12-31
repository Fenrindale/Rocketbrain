'use strict';

// Introspection Level on a server of MySQL and of MariaDB: what a schema has at each level, and one table of it read in full.
// Runs with ROCKETBRAIN_DDL_DISPLAY_LIVE=1.

const assert = require('node:assert/strict');
const test = require('node:test');
const { MysqlService } = require('../src/db/mysql');
const { withColumns } = require('../src/db/named-columns');

for (const engine of ['mariadb', 'mysql']) {
  test(`${engine}: names only, without sources and everything`, { skip: process.env.ROCKETBRAIN_DDL_DISPLAY_LIVE !== '1', timeout: 360000 }, async () => {
    const fixture = await (engine === 'mysql' ? require('../scripts/integration-mysql').startMysqlFixture() : require('../scripts/integration-db').startFixture());
    const connection = await require('mysql2/promise').createConnection({ ...fixture.config, multipleStatements: true }), service = new MysqlService(fixture.config);
    try {
      await connection.query(`drop view if exists lv_shown; drop table if exists lv_item, lv_box;
        create table lv_box (id int primary key, name varchar(80) not null unique);
        create table lv_item (id bigint unsigned primary key, box_id int not null, price decimal(12,3) default 1.5, double_price decimal(13,3) generated always as (price * 2) virtual, key lv_price (price),
          constraint lv_item_box foreign key (box_id) references lv_box (id) on delete cascade, constraint lv_positive check (price > 0)) comment 'items';
        create view lv_shown as select id, price from lv_item; create trigger lv_before before insert on lv_item for each row set new.price = 2`);
      const of = (catalog, name) => [...catalog.tables, ...catalog.views].find(object => object.name === name), all = await service.metadata(), names = await service.metadata(undefined, { level: 1 }), skipped = await service.metadata(undefined, { level: 2 });
      assert.deepEqual([all.level, names.level, skipped.level], [undefined, 1, 2]); assert.deepEqual([all.complete, names.complete, skipped.complete], [true, false, true]);
      assert.deepEqual(names.tables.map(({ name }) => name), all.tables.map(({ name }) => name)); assert.deepEqual(names.views.map(({ name }) => name), all.views.map(({ name }) => name));
      assert.deepEqual(names.routines, all.routines); assert.deepEqual(names.triggers, all.triggers);
      assert.deepEqual(of(names, 'lv_item'), { name: 'lv_item', kind: 'table', engine: 'InnoDB', unread: true, columns: ['id', 'box_id', 'price', 'double_price'].map((name, at) => ({ name, ordinal: at + 1 })), indexes: [], foreignKeys: [], checks: [] });
      for (const name of ['lv_box', 'lv_item', 'lv_shown']) assert.deepEqual(of(skipped, name), of(all, name));

      // One table and one view in full are what the whole read has of them. A table that is gone is left out.
      const found = await service.objectsOf(['lv_item', 'lv_shown', 'lv_gone']); assert.deepEqual([...found.keys()], ['lv_item', 'lv_shown']);
      for (const [name, object] of found) assert.deepEqual(object, of(all, name));
      const filled = withColumns(names, found); assert.equal(of(filled, 'lv_item').foreignKeys[0].name, 'lv_item_box'); assert.equal(of(filled, 'lv_box').unread, true);

      // A schema of this size is read whole where the connection works in it, and without sources elsewhere.
      assert.equal((await service.metadata(undefined, { level: 'current' })).level, undefined); assert.equal((await service.metadata(undefined, { level: 'other' })).level, 2);
      const system = await service.metadata('information_schema', { level: 'system' }); assert.ok([1, 2].includes(system.level)); assert.equal(system.level, system.tables.length + system.views.length + system.routines.length > 100 ? 1 : 2);

      // Refresh of a table reads that table, and the others keep their names.
      const before = await service.metadata(undefined, { level: 1 });
      const { catalog, report } = await service.refreshCatalog({ before, names: ['lv_item'], fingerprints: new Map() });
      assert.deepEqual(report.failed, []); assert.equal(catalog.level, 1); assert.equal(of(catalog, 'lv_item').unread, undefined); assert.equal(of(catalog, 'lv_item').columns[2].type, 'decimal(12,3)'); assert.equal(of(catalog, 'lv_box').unread, true);
      assert.deepEqual(await service.refreshCatalog({ before, fingerprints: new Map() }), { full: true });
    } finally { await service.dispose(); await connection.end(); await fixture.stop(); }
  });
}
