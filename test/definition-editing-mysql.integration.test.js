'use strict';

// Definitions of MySQL and MariaDB that are changed in their tab and submitted (docs/desktop-05700-edit-definitions.md), on a server of each. Runs with ROCKETBRAIN_DDL_DISPLAY_LIVE=1.
const assert = require('node:assert/strict');
const test = require('node:test');
const { MysqlService } = require('../src/db/mysql');
const { loadSource, contextOf } = require('../src/db/object-source');
const { renderDefinition } = require('../src/db/managed-table-definition');
const { runStatements } = require('../src/db/run-statements');
const { namesOf } = require('../src/db/tree-objects');
const { mysqlBase, mysqlEditing } = require('../src/db/definition-editing');

for (const engine of ['mysql', 'mariadb']) {
  test(`${engine}: a changed definition reaches the server, and one that fails leaves the object there`, { skip: process.env.ROCKETBRAIN_DDL_DISPLAY_LIVE !== '1', timeout: 360000 }, async () => {
    const fixture = await (engine === 'mysql' ? require('../scripts/integration-mysql').startMysqlFixture() : require('../scripts/integration-db').startFixture());
    const connection = await require('mysql2/promise').createConnection({ ...fixture.config, multipleStatements: true }), service = new MysqlService(fixture.config);
    const value = async sql => { const [rows] = await connection.query({ sql, rowsAsArray: true }); return rows[0]?.[0]; }, schema = fixture.config.database;
    try {
      await connection.query(`create table ed_book (id int primary key, title varchar(80), price decimal(10,2)); insert into ed_book values (1, 'one', 5), (2, 'two', 50);
        create view ed_cheap as select id, title from ed_book where price < 10;
        create function ed_twice(n int) returns int deterministic return n * 2;
        create procedure ed_clear(in wanted int, out left_over int) begin declare done int default 0; if wanted > 0 then set done = 1; end if; select count(*) + done into left_over from ed_book; end;
        create trigger ed_first before insert on ed_book for each row set new.title = concat(coalesce(new.title, ''), 'a');
        create trigger ed_second before insert on ed_book for each row set new.title = concat(new.title, 'b')`);
      await connection.query("set session sql_mode = 'NO_BACKSLASH_ESCAPES'"); await connection.query("create function ed_slash() returns varchar(9) deterministic return '\\\\'"); await connection.query('set session sql_mode = default');
      await service.connectMetadata(); const query = (sql, values) => service._metadataQuery(sql, values), context = await contextOf(query), names = namesOf({ family: 'mysql', dialect: context.dialect, current: schema });
      const signal = new AbortController().signal, consoles = []; let ran;
      const source = { names, run: async (list, how) => { const outcome = await runStatements(service, [`use ${names.label(schema)};`, ...list], how); ran = list; return { ...outcome, completed: Math.max(0, outcome.completed - 1) }; } };
      const tab = (kind, name) => {
        const read = async (wanted = name) => { const loaded = await loadSource(query, context, { schema, name: wanted, kind }), text = await renderDefinition(loaded, query); return { ...loaded, text, base: await mysqlBase(query, loaded, text, names.label) }; };
        const migration = mysqlEditing({ id: 'm', source: () => source, read, toConsole: async text => { consoles.push(text); } });
        const submit = async (...changes) => {
          const { base } = await read(); let draft = base.text; for (const [from, to] of changes) { assert.ok(draft.includes(from), `${from} in ${draft}`); draft = draft.replace(from, () => to); }
          return migration.submit(base, draft, migration.plan(base, draft).preview, () => {}, signal);
        };
        return { read, submit, migration };
      };

      const cheap = tab('view', 'ed_cheap'); await cheap.submit(['< 10', '< 100']); assert.equal(await value('select count(*) from ed_cheap'), 2); assert.match(ran[1], /^create or replace definer = /u); assert.equal(ran.length, 2);
      assert.equal((await cheap.submit(['view ed_cheap', 'view ed_low'])).name, 'ed_low'); assert.equal(await value('select count(*) from ed_low'), 2);

      const twice = tab('function', 'ed_twice'); await twice.submit(['n * 2', 'n * 3']); assert.equal(await value('select ed_twice(4)'), 12); assert.equal((await twice.submit(['ed_twice(', 'ed_thrice('])).name, 'ed_thrice'); assert.equal(await value('select ed_thrice(1)'), 3);
      const clear = tab('procedure', 'ed_clear'), saved = await clear.submit(['set done = 1;', 'set done = 5;']); assert.match(saved.text, /set done = 5;/u); await connection.query('call ed_clear(1, @left)'); assert.equal(Number(await value('select @left')), 7);

      // What the server does not take is not left out: the routine and the trigger from before are there again.
      const before = (await clear.read()).text; await assert.rejects(clear.submit(['set done = 5;', 'set done == 5;']), /The definition from before was put back\./u); assert.equal((await clear.read()).text, before);
      const first = tab('trigger', 'ed_first'); await assert.rejects(first.submit(["'a')", "'a'"]), /not closed|put back/u); await assert.rejects(first.submit(['new.title =', 'new.missing =']), /put back/u);
      await connection.query("insert into ed_book values (3, 'x', 1)"); assert.equal(await value('select title from ed_book where id = 3'), 'xab', 'in the order from before');
      await first.submit(["'a')", "'c')"]); await connection.query("insert into ed_book values (4, 'x', 1)"); assert.equal(await value('select title from ed_book where id = 4'), 'xcb'); assert.match(ran.at(-1), /precedes ed_second/u);

      // The mode of the session that made a routine stays with it.
      const slash = tab('function', 'ed_slash'), modeOf = () => value("select sql_mode from information_schema.routines where routine_name = 'ed_slash'"), mode = await modeOf(); assert.match(mode, /NO_BACKSLASH_ESCAPES/u); assert.equal(await value('select char_length(ed_slash())'), 2);
      await slash.submit(["return '\\\\'", "return '\\\\\\'"]); assert.equal(await value('select char_length(ed_slash())'), 3); assert.equal(await modeOf(), mode);

      const late = await clear.read(); await connection.query('drop procedure ed_clear; create procedure ed_clear() select 1'); await assert.rejects(clear.migration.submit(late.base, late.text, 'drop procedure ed_clear;', () => {}, signal), /changed on the server/u); assert.equal(await value("select count(*) from information_schema.routines where routine_name = 'ed_clear'"), 1);
      const now = await clear.read(); await assert.rejects(clear.migration.submit(now.base, now.text, 'drop procedure ed_clear;\n\ncreate procedure ed_clear() select 2;\n\ngrant execute on procedure ed_none to nobody;', () => {}, signal).then(({ warning }) => { throw Error(warning); }), /2 of 3 statements ran\./u); assert.match((await clear.read()).text, /select 2/u);
      assert.deepEqual(consoles, []);
    } finally {
      await connection.query('drop view if exists ed_cheap, ed_low; drop table if exists ed_book; drop function if exists ed_twice; drop function if exists ed_thrice; drop function if exists ed_slash; drop procedure if exists ed_clear').catch(() => {});
      await connection.end(); await service.dispose(); await fixture.stop();
    }
  });
}
