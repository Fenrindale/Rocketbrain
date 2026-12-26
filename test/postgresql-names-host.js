'use strict';

const assert = require('node:assert/strict');
const { startPostgreSqlFixture } = require('./helpers/postgresql-fixture');
const { quoted } = require('../src/db/postgresql-names');

/** Names of up to 63 bytes that a server takes only in quotation marks. */
const strange = ['My-Shop 2', 'Ünï.Büro', 'a"b', '"', '100% \\ off', "it's", '주문 내역', ' at both ends ', '?', '{fn now()}', '$1', '*', 'a,b=c;--', 'x"; DROP TABLE "decoy', 'two\nlines\tand a tab', 'X'.repeat(63), '가'.repeat(21)];

const text = value => "'" + value.replaceAll("'", "''") + "'";

/** Creates tables of these names in a server of its own, and estimates, measures, reads and edits them through the driver. */
async function verifyPostgreSqlNames(api, { bin, jar }) {
  const fixture = await startPostgreSqlFixture(bin), profiles = [];
  const code = value => ({ code: 'ROCKETBRAIN_JDBC_' + value });
  async function connect(schema, database = fixture.route.database, options) {
    const url = options && { connectionType: 'url-only', jdbcUrl: `jdbc:postgresql://${fixture.route.host}:${fixture.route.port}/${database}?${options}` };
    const draft = await api.prepare({ name: 'Names ' + profiles.length, jar, driverClass: 'org.postgresql.Driver', postgresql: { ...fixture.route, schema, database, ...url }, postgresqlGridEditing: true });
    profiles.push(await api.save(draft.id, true));
    return api.open(draft.id, fixture.auth);
  }
  const statement = ([schema, table, key, column], word = '') => `SELECT ${quoted(key)}, ${quoted(column)}${word} FROM ${quoted(schema)}.${quoted(table)} WHERE ${quoted(key)} = 2`;
  try {
    // Every name is a schema, a table, a key and a column once.
    const places = [0, 4, 8, 12].map(at => strange.slice(at, at + 4));
    places.push(['가'.repeat(21), 'X'.repeat(63), 'select', 'nextval']);
    const seen = [];
    for (const place of places) {
      const [schema, table, key, column] = place, whole = quoted(schema) + '.' + quoted(table);
      await fixture.ownerQuery(`CREATE SCHEMA ${quoted(schema)}; CREATE TABLE ${quoted(schema)}."decoy"(id int); INSERT INTO ${quoted(schema)}."decoy" VALUES (1);
        CREATE TABLE ${whole}(${quoted(key)} bigint PRIMARY KEY, ${quoted(column)} text); INSERT INTO ${whole} SELECT g, 'old' FROM generate_series(1, 3) g; ANALYZE ${whole};
        GRANT USAGE ON SCHEMA ${quoted(schema)} TO rb_fixture; GRANT SELECT, UPDATE, MAINTAIN ON ${whole} TO rb_fixture;`);
      const catalog = await connect(schema);
      assert.ok(catalog.objects.some(item => item.schema === schema && item.name === table));
      const plan = await api.estimatePostgreSqlPlan(statement(place));
      assert.deepEqual([plan.schema, plan.table], [schema, table]);
      assert.equal(JSON.parse(plan.raw)[0].Plan['Relation Name'], table);
      const grid = await api.previewPostgreSqlGrid(table);
      assert.deepEqual(grid.columns.map(item => item.name), [key, column]);
      const edit = api.preparePostgreSqlGridEdit(grid.id, 1, 1, 'new');
      assert.deepEqual(await api.applyPostgreSqlGridEdit(edit.id, true), { identity: '2', value: 'new', committed: true });
      assert.equal((await fixture.ownerQuery(`SELECT string_agg(${quoted(column)}, ',' ORDER BY ${quoted(key)}) FROM ${whole};`)).trim(), 'old,new,old');
      assert.equal((await fixture.ownerQuery(`SELECT count(*) FROM ${quoted(schema)}."decoy";`)).trim(), '1');
      seen.push([schema, table]);
    }
    // The connection to the last of them is open: its row of the tree, the longest name and one letter more.
    const [schema, table, key, column] = places.at(-1);
    assert.equal((await api.query(`SELECT * FROM ${quoted(schema)}.${quoted(table)} LIMIT 500`)).rows.length, 3);
    assert.throws(() => quoted(table + 'X'), /1 to 63/);
    await fixture.ownerQuery(`CREATE TABLE ${quoted(schema)}.${quoted('나'.repeat(21))}(id int); GRANT SELECT ON ${quoted(schema)}.${quoted('나'.repeat(21))} TO rb_fixture;`);
    assert.equal((await api.estimatePostgreSqlPlan(`SELECT id FROM ${quoted('나'.repeat(21))}`)).table, '나'.repeat(21));
    // The server would cut this name to the one above without a word. It is compared as it stands.
    await assert.rejects(api.estimatePostgreSqlPlan(`SELECT id FROM ${quoted('나'.repeat(22))}`), code('PLAN_SCOPE'));
    // With these options the driver leaves the type of what it sends to the server, and that one would make a name of it.
    for (const options of ['stringtype=unspecified', 'preferQueryMode=simple']) {
      await connect(schema, undefined, options);
      assert.equal((await api.estimatePostgreSqlPlan(`SELECT id FROM ${quoted('나'.repeat(21))}`)).table, '나'.repeat(21));
      await assert.rejects(api.estimatePostgreSqlPlan(`SELECT id FROM ${quoted('나'.repeat(22))}`), code('PLAN_SCOPE'));
    }

    // Small and capital letters are two tables, and only quotation marks lead to the second one.
    await fixture.ownerQuery(`CREATE SCHEMA "Sales"; CREATE TABLE "Sales".orders(id bigint PRIMARY KEY, small text); CREATE TABLE "Sales"."Orders"("Id" bigint PRIMARY KEY, id text); CREATE TABLE "Sales"."user"(id int);
      GRANT USAGE ON SCHEMA "Sales" TO rb_fixture; GRANT SELECT, UPDATE, MAINTAIN ON ALL TABLES IN SCHEMA "Sales" TO rb_fixture;`);
    await connect('Sales');
    const small = await api.estimatePostgreSqlPlan('select ID from Orders where ID = 1'), large = await api.estimatePostgreSqlPlan('select "Id" from "Sales"."Orders" where "Id" = 1');
    assert.notEqual(small.relation, large.relation);
    assert.throws(() => api.comparePostgreSqlPlans(small.id, large.id), /same PostgreSQL statement/);
    await assert.rejects(api.estimatePostgreSqlPlan('select id from Sales.orders'), code('PLAN_QUERY'));
    await assert.rejects(api.estimatePostgreSqlPlan('select "ID" from orders'), code('PLAN_SCOPE'));
    assert.equal((await api.estimatePostgreSqlPlan('select id from "Sales".user')).table, 'user');
    let measured = false;
    if (api.supportsPostgreSqlMeasurements()) {
      const review = await api.reviewPostgreSqlMeasurement('select "Id", "id" from "Orders" where "Id" = 1');
      const run = await api.measurePostgreSqlPlan(review.id, true);
      assert.equal(run.executionSql.startsWith('SELECT "Id", "id" FROM ONLY "Sales"."Orders" WHERE "Id" '), true);
      const all = await api.reviewPostgreSqlMeasurement('select * from "Orders"');
      assert.equal((await api.measurePostgreSqlPlan(all.id, true)).measured, true);
      measured = true;
    }

    // The driver sends the schema of its URL in UTF-8, and this database refuses the bytes of a Korean name in it.
    await fixture.ownerQuery('DROP DATABASE IF EXISTS rocketbrain_korean;');
    await fixture.ownerQuery("CREATE DATABASE rocketbrain_korean TEMPLATE template0 ENCODING 'EUC_KR' LOCALE 'C';");
    await fixture.ownerQuery(`\\connect rocketbrain_korean
      CREATE SCHEMA "한글 상점"; CREATE TABLE "한글 상점"."주문"("번호" bigint PRIMARY KEY, "메모" text); INSERT INTO "한글 상점"."주문" VALUES (1, '옛것');
      GRANT USAGE ON SCHEMA "한글 상점" TO rb_fixture; GRANT SELECT, UPDATE ON "한글 상점"."주문" TO rb_fixture;`);
    try {
      const catalog = await connect('한글 상점', 'rocketbrain_korean');
      assert.deepEqual(catalog.objects.map(item => item.name), ['주문']);
      assert.equal((await api.estimatePostgreSqlPlan('SELECT 번호, 메모 FROM 주문 WHERE 번호 = 1')).table, '주문');
      const grid = await api.previewPostgreSqlGrid('주문'), edit = api.preparePostgreSqlGridEdit(grid.id, 0, 1, '새것');
      assert.equal((await api.applyPostgreSqlGridEdit(edit.id, true)).value, '새것');
    } finally {
      api.close();
      await fixture.ownerQuery('DROP DATABASE rocketbrain_korean WITH (FORCE);');
    }

    // One byte for each letter: there the server also makes a small Ü of a capital one, but only without quotation marks.
    let latin = false;
    if (process.platform === 'win32') {
      await fixture.ownerQuery(`DROP DATABASE IF EXISTS rocketbrain_latin;`);
      await fixture.ownerQuery(`CREATE DATABASE rocketbrain_latin TEMPLATE template0 ENCODING 'WIN1252' LOCALE 'German_Germany.1252';`);
      await fixture.ownerQuery(`\\connect rocketbrain_latin
        CREATE SCHEMA "Büro"; CREATE TABLE "Büro"."ÜBER"(id bigint PRIMARY KEY, "GRÖßE" text); CREATE TABLE "Büro"."über"(id int); INSERT INTO "Büro"."ÜBER" VALUES (1, ${text('alt')});
        GRANT USAGE ON SCHEMA "Büro" TO rb_fixture; GRANT SELECT, UPDATE ON ALL TABLES IN SCHEMA "Büro" TO rb_fixture;`);
      try {
        await connect('Büro', 'rocketbrain_latin');
        assert.equal((await api.estimatePostgreSqlPlan('SELECT "GRÖßE" FROM "ÜBER"')).table, 'ÜBER');
        assert.equal((await api.estimatePostgreSqlPlan('SELECT ID FROM über')).table, 'über');
        await assert.rejects(api.estimatePostgreSqlPlan('SELECT id FROM ÜBER'), code('PLAN_NAME'));
        const grid = await api.previewPostgreSqlGrid('ÜBER'), edit = api.preparePostgreSqlGridEdit(grid.id, 0, 1, 'grün');
        assert.equal((await api.applyPostgreSqlGridEdit(edit.id, true)).value, 'grün');
        // This database has no such letter, so it has no such table either.
        await assert.rejects(api.estimatePostgreSqlPlan('SELECT id FROM "주문"'), { code: /^ROCKETBRAIN_JDBC_/u });
        latin = true;
      } finally {
        api.close();
        await fixture.ownerQuery('DROP DATABASE rocketbrain_latin WITH (FORCE);');
      }
    }
    return { server: fixture.version, names: seen.length, measured, korean: true, latin };
  } finally {
    api.close();
    for (const profile of profiles.reverse()) await api.remove(profile.id);
    await fixture.close();
  }
}

module.exports = { strange, verifyPostgreSqlNames };
