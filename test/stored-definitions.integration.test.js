'use strict';

// The definitions that a real server keeps for Find Usages (src/db/stored-definitions.js), read over the connection of the metadata and with the catalog of the server.
// Runs with ROCKETBRAIN_DDL_DISPLAY_LIVE=1.

const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { test } = require('node:test');
const { MysqlService } = require('../src/db/mysql');
const { catalogLookup, usageTarget, usagesIn } = require('../src/db/sql-usages');
const { objectLookup } = require('../src/db/sql-object-usages');
const { mysqlDefinitions } = require('../src/db/stored-definitions');

for (const dialect of ['mariadb', 'mysql']) {
  test(`${dialect}: the views, routines, triggers and foreign keys that name an object are found`, { skip: process.env.ROCKETBRAIN_DDL_DISPLAY_LIVE !== '1', timeout: 360000 }, async () => {
    const fixture = await (dialect === 'mysql' ? require('../scripts/integration-mysql').startMysqlFixture() : require('../scripts/integration-db').startFixture());
    const schema = fixture.config.database, other = `${schema}_u`; let writer, db, reader;
    try {
      writer = await require('mysql2/promise').createConnection(fixture.config); const run = sql => writer.query(sql);
      await fixture.withAdmin(async admin => { await admin.query('set global log_bin_trust_function_creators = 1'); await admin.query(`create database \`${other}\``); await admin.query(`grant all privileges on \`${other}\`.* to ?@?`, [fixture.config.user, '127.0.0.1']); });
      await run('create table us_authors (id int primary key, name varchar(40), key us_by_name (name)) engine=InnoDB');
      await run('create table us_entries (id int primary key, author_id int, note varchar(40), constraint us_entry_author foreign key (author_id) references us_authors (id)) engine=InnoDB');
      await run('create function us_name(which int) returns varchar(40) reads sql data return (select name from us_authors where id = which)');
      await run('create procedure us_add(a int) insert into us_entries (id, author_id) values (a, a)');
      await run('create procedure us_two() begin call us_add(1); call us_add(2); select us_name(1) from us_authors use index (us_by_name); end');
      await run('create view us_titled as select us_name(author_id) as title from us_entries');
      await run('create trigger us_before before insert on us_entries for each row set new.note = us_name(new.author_id)');
      // Made by another account, so MySQL does not list its text to this one.
      await fixture.withAdmin(admin => admin.query(`create sql security invoker view \`${schema}\`.us_foreign as select \`${schema}\`.us_name(id) as title from \`${schema}\`.us_entries`));
      await run(`create table \`${other}\`.us_authors (id int primary key)`); await run(`create procedure \`${other}\`.us_add() select count(*) from us_authors`);

      db = new MysqlService({ ...fixture.config, sessionControl: 'dedicated' });
      const catalogs = [await db.metadata(schema, { remember: true }), await db.metadata(other, { remember: true })], lookups = new Map(catalogs.map(catalog => [catalog.database, catalogLookup(catalog)]));
      const optionsOf = home => ({ dialect, lookup: Object.assign(parts => lookups.get(parts.length > 1 ? parts.at(-2).value : home)?.(parts), { has: () => true }), objects: objectLookup(catalogs, home) });
      const query = (sql, values) => db._metadataQuery(sql, values);
      // The sample of the server has a routine of its owner, whose text MySQL shows to nobody else without SHOW_ROUTINE.
      const unread = dialect === 'mysql' ? ['One definition could not be read with this account.'] : [];
      /** Where a name of `asking` is used in the definitions: 'kind name count'. */
      const uses = async (asking, needle, tables, from = query) => {
        const target = usageTarget(asking, asking.indexOf(needle) + 1, optionsOf(schema)); assert.ok(target, needle);
        const { found, notes } = await mysqlDefinitions(from, { schemas: catalogs.map(catalog => catalog.database), tables, mentions: text => text.toLowerCase().includes(target.name.toLowerCase()) });
        return [target.kind, ...found.map(item => [item, usagesIn(item.text, target, optionsOf(item.schema)).length]).filter(([, count]) => count).map(([item, count]) => `${item.kind} ${item.schema === schema ? '' : 'other.'}${item.name} ${count}`), ...notes];
      };
      assert.deepEqual(await uses('select us_name(1)', 'us_name'), ['function', 'view us_foreign 1', 'view us_titled 1', 'procedure us_two 1', 'trigger us_before 1', ...unread]);
      assert.deepEqual(await uses('call us_add(1)', 'us_add'), ['procedure', 'procedure us_two 2', ...unread]);
      assert.deepEqual(await uses('drop index us_by_name on us_authors', 'us_by_name'), ['index', 'procedure us_two 1', ...unread]);
      assert.deepEqual(await uses('select * from us_authors', 'us_authors', [{ schema, name: 'us_entries' }]), ['table', 'function us_name 1', 'procedure us_two 1', 'table us_entries 1', ...unread]);
      assert.deepEqual(await uses(`select * from \`${other}\`.us_authors`, 'us_authors'), ['table', 'procedure other.us_add 1', ...unread], 'a name alone belongs to the schema of the routine');
      assert.match((await uses(`use \`${schema}\``, schema)).join(' '), /^schema .*view us_titled \d/u);

      // An account that may call a routine but not see its text.
      const name = `us_${process.pid}`, password = randomUUID();
      await fixture.withAdmin(async admin => { await admin.query('create user ?@? identified by ?', [name, '127.0.0.1', password]); await admin.query(`grant select, execute on \`${schema}\`.* to ?@?`, [name, '127.0.0.1']); });
      reader = new MysqlService({ ...fixture.config, user: name, password, sessionControl: 'dedicated' });
      const seen = await uses('call us_add(1)', 'us_add', undefined, (sql, values) => reader._metadataQuery(sql, values));
      assert.equal(seen[0], 'procedure'); assert.match(seen.at(-1), /could not be read with this account\.$/u);
    } finally { await reader?.dispose(); await db?.dispose(); await writer?.end(); await fixture.stop(); }
  });
}
