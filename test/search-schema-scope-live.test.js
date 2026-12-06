'use strict';

const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { test } = require('node:test');
const { MysqlService } = require('../src/db/mysql');
const { contextOf, listNames } = require('../src/db/object-source');
const { searchDatabaseText } = require('../src/db/unified-search');
const { owned } = require('./schema-stored-diff-host');

const quote = name => '`' + name.replaceAll('`', '``') + '`';
const related = 'rocketbrain_related';

async function startCrossSchemaFixture(start) {
  const previous = process.env.ROCKETBRAIN_CROSS_SCHEMA_TEST;
  process.env.ROCKETBRAIN_CROSS_SCHEMA_TEST = '1';
  try { return await start(); }
  finally {
    if (previous === undefined) delete process.env.ROCKETBRAIN_CROSS_SCHEMA_TEST;
    else process.env.ROCKETBRAIN_CROSS_SCHEMA_TEST = previous;
  }
}

test('owned MySQL and MariaDB database search respects selected current and related schemas', {
  skip: process.env.ROCKETBRAIN_SEARCH_SCHEMA_SCOPE_LIVE !== '1', timeout: 360000
}, async () => {
  const fixtures = [
    ['mysql', '8.4.13', () => require('../scripts/integration-mysql').startMysqlFixture({ mysqlVersion: '8.4.13' })],
    ['mariadb', '11.4.8', () => require('../scripts/integration-db-fixture').startFixture({ version: '11.4.8' })]
  ].filter(([engine]) => !process.env.ROCKETBRAIN_TEST_MYSQL_ENGINE ||
    process.env.ROCKETBRAIN_TEST_MYSQL_ENGINE === engine);
  for (const [engine, expectedVersion, start] of fixtures) {
    const fixture = await startCrossSchemaFixture(start);
    let actor, service;
    try {
      ({ actor } = await owned(fixture.configPath));
      assert.ok(fixture.crossConfigPath, 'the disposable fixture must grant the related schema');
      service = new MysqlService(fixture.config);
      const query = (...args) => service._metadataQuery(...args);
      const context = await contextOf(query);
      assert.equal(context.dialect, engine);
      assert.ok(context.version.startsWith(expectedVersion), engine);
      assert.equal(context.database, fixture.config.database);

      const visible = await listNames(query, context, { kind: 'schema' });
      assert.ok(visible.items.some(item => item.name === context.database));
      assert.ok(visible.items.some(item => item.name === related));

      const suffix = randomBytes(5).toString('hex');
      const film = 'rb_scope_film_' + suffix;
      const other = 'rb_scope_other_' + suffix;
      const view = 'rb_scope_film_view_' + suffix;
      const selected = [context.database, related];
      try {
        await actor.query(`CREATE TABLE ${quote(film)} (id INT PRIMARY KEY) ENGINE=InnoDB`);
        await actor.query(`CREATE TABLE ${quote(related)}.${quote(film)} (id INT PRIMARY KEY) ENGINE=InnoDB`);
        await actor.query(`CREATE TABLE ${quote(related)}.${quote(other)} (id INT PRIMARY KEY) ENGINE=InnoDB`);
        await actor.query(`CREATE VIEW ${quote(related)}.${quote(view)} AS SELECT id FROM ${quote(related)}.${quote(film)}`);

        const kindOnly = await searchDatabaseText(query, context,
          { schemas: selected, kinds: ['table'], includeDdl: false });
        assert.deepEqual(kindOnly.coverage.scopes, selected);
        assert.deepEqual(kindOnly.coverage.unavailableSchemas, []);
        assert.deepEqual(kindOnly.names.filter(item => item.object.name === film)
          .map(item => item.object.schema), selected);
        assert.ok(kindOnly.names.some(item => item.object.name === other && item.object.schema === related));
        assert.ok(kindOnly.names.every(item => item.object.kind === 'table'));
        assert.ok(!kindOnly.names.some(item => item.object.name === view));
        assert.deepEqual(kindOnly.ddl, []);

        const kindAndName = await searchDatabaseText(query, context,
          { schemas: selected, kinds: ['table'], term: 'film', includeDdl: false });
        assert.deepEqual(kindAndName.names.filter(item => item.object.name === film)
          .map(item => item.object.schema), selected);
        assert.ok(!kindAndName.names.some(item => [other, view].includes(item.object.name)));
        assert.ok(kindAndName.names.every(item => item.object.kind === 'table'));
        assert.deepEqual(kindAndName.coverage.scopes, selected);
        assert.deepEqual(kindAndName.ddl, []);

        const currentOnly = await searchDatabaseText(query, context,
          { schemas: [context.database], kinds: ['table'], term: 'film', includeDdl: false });
        assert.deepEqual(currentOnly.names.filter(item => item.object.name === film)
          .map(item => item.object.schema), [context.database]);
        assert.deepEqual(currentOnly.coverage.scopes, [context.database]);

        const missing = 'rb_scope_missing_' + suffix;
        const incomplete = await searchDatabaseText(query, context,
          { schemas: [...selected, missing], kinds: ['table'], term: 'film', includeDdl: false });
        assert.deepEqual(incomplete.coverage.scopes, selected);
        assert.deepEqual(incomplete.coverage.unavailableSchemas, [missing]);

        console.log(JSON.stringify({ engine, version: expectedVersion,
          visibleScopes: true, kindOnly: true, kindAndName: true,
          currentOnly: true, missingScopeReported: true, noDdlRead: true }));
      } finally {
        await actor.query(`DROP VIEW IF EXISTS ${quote(related)}.${quote(view)}`).catch(() => {});
        await actor.query(`DROP TABLE IF EXISTS ${quote(related)}.${quote(other)}`).catch(() => {});
        await actor.query(`DROP TABLE IF EXISTS ${quote(related)}.${quote(film)}`).catch(() => {});
        await actor.query(`DROP TABLE IF EXISTS ${quote(film)}`).catch(() => {});
      }
    } finally {
      await Promise.allSettled([service?.dispose(), actor?.end()]);
      await fixture.stop();
    }
  }
});
