'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { postgresqlRoute, postgresJdbcUrl, postgresJdbcEndpointUrl, parsePostgresJdbcEndpoint,
  validatePostgreSqlQuery } = require('../src/db/postgresql-jdbc');

const route = { host: '127.0.0.1', port: 5432, database: 'catalog', schema: 'analytics', tls: 'loopback' };

test('PostgreSQL profile constructs one schema-scoped URL and rejects remote insecure routes', () => {
  assert.match(postgresJdbcUrl(route), /^jdbc:postgresql:\/\/127\.0\.0\.1:5432\/catalog\?currentSchema=analytics&sslmode=disable&/);
  assert.match(postgresJdbcUrl({ ...route, host: '::1' }), /\/\/\[::1\]:5432/);
  const cert = path.resolve('root CA.pem');
  const verified = postgresJdbcUrl({ ...route, host: 'postgres.example.test', tls: 'verify-full', ca: cert });
  assert.match(verified, /sslmode=verify-full/);
  assert.equal(new URLSearchParams(verified.split('?')[1]).get('sslrootcert'), cert);
  assert.throws(() => postgresqlRoute({ ...route, host: 'localhost' }), /verified PostgreSQL TLS/);
  assert.throws(() => postgresqlRoute({ ...route, schema: 'analytics,private' }), /schema name/);
});

test('URL only accepts one canonical endpoint and keeps the runtime JDBC security options', () => {
  const jdbcUrl = 'jdbc:postgresql://127.0.0.1:5432/catalog';
  assert.equal(postgresJdbcEndpointUrl(route), jdbcUrl);
  assert.deepEqual(parsePostgresJdbcEndpoint(jdbcUrl), {
    host: '127.0.0.1', port: 5432, database: 'catalog'
  });
  const saved = postgresqlRoute({ ...route, connectionType: 'url-only', jdbcUrl });
  assert.equal(saved.connectionType, 'url-only');
  assert.equal(saved.jdbcUrl, jdbcUrl);
  const runtime = postgresJdbcUrl(saved);
  assert.match(runtime, /^jdbc:postgresql:\/\/127\.0\.0\.1:5432\/catalog\?/);
  assert.equal(new URLSearchParams(runtime.split('?')[1]).get('sslmode'), 'disable');
  assert.equal(new URLSearchParams(runtime.split('?')[1]).get('currentSchema'), 'analytics');
  assert.equal(postgresJdbcEndpointUrl({ ...route, host: '::1' }),
    'jdbc:postgresql://[::1]:5432/catalog');
  assert.equal(parsePostgresJdbcEndpoint('jdbc:postgresql://[::1]:5432/catalog').host, '::1');
  const remote = postgresqlRoute({ ...route, host: 'db.example.test', tls: 'verify-full',
    ca: path.resolve('root-ca.pem'), connectionType: 'url-only',
    jdbcUrl: 'jdbc:postgresql://db.example.test:5432/catalog' });
  assert.equal(new URLSearchParams(postgresJdbcUrl(remote).split('?')[1]).get('sslmode'), 'verify-full');
  assert.equal(new URLSearchParams(postgresJdbcUrl(remote).split('?')[1]).get('sslrootcert'), path.resolve('root-ca.pem'));
  for (const invalid of [
    'jdbc:postgresql://127.0.0.1/catalog',
    'jdbc:postgresql://127.0.0.1:5432/catalog?sslmode=disable',
    'jdbc:postgresql://user:secret@127.0.0.1:5432/catalog',
    'jdbc:postgresql://127.0.0.1,127.0.0.2:5432/catalog',
    'jdbc:postgresql://127.0.0.1:05432/catalog',
    'jdbc:postgresql://127.0.0.1:5432/catalog#fragment',
    'jdbc:postgresql://127.0.0.1:5432/catalog%2Fother',
  ]) assert.throws(() => parsePostgresJdbcEndpoint(invalid), { code: 'ROCKETBRAIN_POSTGRESQL' });
  assert.throws(() => postgresqlRoute({ ...route, database: 'other', connectionType: 'url-only', jdbcUrl }), /conflicts/);
  assert.throws(() => postgresqlRoute({ ...route, connectionType: 'url-only',
    jdbcUrl: 'jdbc:postgresql://localhost:5432/catalog' }), /conflicts/);
  assert.throws(() => postgresqlRoute({ ...route, host: 'localhost', connectionType: 'url-only',
    jdbcUrl: 'jdbc:postgresql://localhost:5432/catalog' }), /verified PostgreSQL TLS/);
});

test('PostgreSQL read query scanning understands native literal boundaries, comments, casts, and JSON operators', () => {
  const sql = "/* tail /* nested */ comment */ WITH selected AS (SELECT '{\"name\":1}'::jsonb AS j) SELECT j #>> '{name}', j ? 'name', $한글$semi;DELETE$한글$ FROM selected; -- trailing";
  assert.equal(validatePostgreSqlQuery(sql), sql);
  assert.doesNotThrow(() => validatePostgreSqlQuery("SELECT E'quoted\\\';still a string', 'normal\\', \"delete\" FROM sample"));
  assert.throws(() => validatePostgreSqlQuery('SELECT $$closed$$; VALUES (1)'), /one PostgreSQL statement/);
  assert.throws(() => validatePostgreSqlQuery('SELECT 1 AS 이름$x$; SELECT 2'), /one PostgreSQL statement/);
  assert.throws(() => validatePostgreSqlQuery('SELECT $tag$open'), /dollar-quoted/);
  assert.throws(() => validatePostgreSqlQuery('SELECT /* open'), /block comment/);
  for (const source of ["SELECT \"set_config\"/* test */('timezone','on',FALSE)", 'SELECT id FROM events FOR KEY SHARE',
    'WITH removed AS (DELETE FROM events RETURNING 1) SELECT * FROM removed', "SELECT pg_read_file('fixture')", 'SELECT 1; \\q']) {
    assert.throws(() => validatePostgreSqlQuery(source), { code: 'ROCKETBRAIN_POSTGRESQL' });
  }
});
