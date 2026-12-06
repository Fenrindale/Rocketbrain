'use strict';

const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { test } = require('node:test');
const { MysqlService } = require('../src/db/mysql');
const { contextOf } = require('../src/db/object-source');
const { searchDatabaseText } = require('../src/db/unified-search');
const { owned } = require('./schema-stored-diff-host');

const quote = name => '`' + name.replaceAll('`', '``') + '`';

test('owned MySQL and MariaDB kind-only and kind+name searches use a separate live metadata connection', {
  skip: process.env.ROCKETBRAIN_SEARCH_KIND_LIVE !== '1', timeout: 360000
}, async () => {
  const fixtures = [
    ['mysql', '8.4.13', () => require('../scripts/integration-mysql').startMysqlFixture({ mysqlVersion: '8.4.13' })],
    ['mariadb', '11.4.8', () => require('../scripts/integration-db-fixture').startFixture({ version: '11.4.8' })]
  ];
  for (const [engine, expectedVersion, start] of fixtures) {
    const fixture = await start();
    let actor, service;
    try {
      ({ actor } = await owned(fixture.configPath));
      service = new MysqlService(fixture.config);
      const query = (...args) => service._metadataQuery(...args);
      const context = await contextOf(query);
      assert.equal(context.dialect, engine);
      assert.ok(context.version.startsWith(expectedVersion), engine);
      assert.equal(context.database, fixture.config.database);
      const [[actorConnection]] = await actor.query('SELECT CONNECTION_ID() AS id');
      const { rows: [[metadataConnection]] } = await query('SELECT CONNECTION_ID()');
      assert.notEqual(metadataConnection, actorConnection.id,
        'search must use its own metadata connection');

      const suffix = randomBytes(5).toString('hex');
      const film = 'rb_kind_film_' + suffix;
      const other = 'rb_kind_other_' + suffix;
      const view = 'rb_kind_film_view_' + suffix;
      try {
        await actor.query(`CREATE TABLE ${quote(film)} (id INT PRIMARY KEY) ENGINE=InnoDB`);
        await actor.query(`CREATE TABLE ${quote(other)} (id INT PRIMARY KEY) ENGINE=InnoDB`);
        await actor.query(`CREATE VIEW ${quote(view)} AS SELECT id FROM ${quote(film)}`);

        const kindOnly = await searchDatabaseText(query, context, { kinds: ['table'], includeDdl: false });
        assert.ok(kindOnly.names.some(item => item.object.name === film), engine);
        assert.ok(kindOnly.names.some(item => item.object.name === other), engine);
        assert.ok(kindOnly.names.every(item => item.object.kind === 'table' &&
          item.object.schema === fixture.config.database), engine);
        assert.ok(!kindOnly.names.some(item => item.object.name === view), engine);
        assert.deepEqual(kindOnly.coverage.scopes, [fixture.config.database]);
        assert.equal(kindOnly.coverage.sourceSkipped, true);
        assert.deepEqual(kindOnly.ddl, []);

        const kindAndName = await searchDatabaseText(query, context,
          { kinds: ['table'], term: 'film', includeDdl: false });
        assert.ok(kindAndName.names.some(item => item.object.name === film), engine);
        assert.ok(!kindAndName.names.some(item => item.object.name === other), engine);
        assert.ok(!kindAndName.names.some(item => item.object.name === view), engine);
        assert.ok(kindAndName.names.every(item => item.object.kind === 'table' &&
          item.object.schema === fixture.config.database), engine);
        assert.deepEqual(kindAndName.coverage.scopes, [fixture.config.database]);
        assert.equal(kindAndName.coverage.sourceSkipped, true);
        assert.deepEqual(kindAndName.ddl, []);
        console.log(JSON.stringify({ engine, version: expectedVersion, separateMetadataConnection: true,
          kindOnly: true, kindAndName: true, currentSchemaOnly: true, noDdlRead: true }));
      } finally {
        await actor.query(`DROP VIEW IF EXISTS ${quote(view)}`).catch(() => {});
        await actor.query(`DROP TABLE IF EXISTS ${quote(other)}`).catch(() => {});
        await actor.query(`DROP TABLE IF EXISTS ${quote(film)}`).catch(() => {});
      }
    } finally {
      await Promise.allSettled([service?.dispose(), actor?.end()]);
      await fixture.stop();
    }
  }
});
