'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { postgresqlRoute, postgresJdbcUrl, postgresJdbcEndpointUrl, parsePostgresJdbcEndpoint, postgresUrlValues,
  validatePostgreSqlQuery } = require('../src/db/postgresql-jdbc');
const { consoleUrl } = require('../src/db/live/jdbc-source');

const route = { host: '127.0.0.1', port: 5432, database: 'catalog', schema: 'analytics', tls: 'loopback' };
const remote = { ...route, host: 'db.example.test' };
const optionsOf = url => new URLSearchParams(url.slice(url.indexOf('?') + 1));
const code = { code: 'ROCKETBRAIN_POSTGRESQL' };

test('PostgreSQL profile constructs one schema-scoped URL and asks for a choice before it leaves this computer', () => {
  assert.match(postgresJdbcUrl(route), /^jdbc:postgresql:\/\/127\.0\.0\.1:5432\/catalog\?currentSchema=analytics&sslmode=disable&/);
  assert.match(postgresJdbcUrl({ ...route, host: '::1' }), /\/\/\[::1\]:5432/);
  const cert = path.resolve('root CA.pem');
  const verified = postgresJdbcUrl({ ...route, host: 'postgres.example.test', tls: 'verify-full', ca: cert });
  assert.match(verified, /sslmode=verify-full/);
  assert.equal(new URLSearchParams(verified.split('?')[1]).get('sslrootcert'), cert);
  assert.match(postgresJdbcUrl({ ...route, host: 'localhost' }), /^jdbc:postgresql:\/\/localhost:5432\/catalog\?.*sslmode=disable/);
  // Nobody chose an open connection to another computer: the one that was stored for this computer does not become one.
  for (const host of ['db.example.test', '10.0.0.7', 'localhost.example.test', '127.0.0.2', 'build_pc', 'shop_db.example.test']) {
    assert.throws(() => postgresqlRoute({ ...route, host }), error => error.message.includes(host) && /another computer.*SSH\/SSL/.test(error.message));
  }
  assert.throws(() => postgresqlRoute({ ...route, tls: undefined }), /SSH\/SSL page/);
  assert.throws(() => postgresqlRoute({ ...route, schema: '' }), /schema name/);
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
  const checked = postgresqlRoute({ ...route, host: 'db.example.test', tls: 'verify-full',
    ca: path.resolve('root-ca.pem'), connectionType: 'url-only',
    jdbcUrl: 'jdbc:postgresql://db.example.test:5432/catalog' });
  assert.equal(new URLSearchParams(postgresJdbcUrl(checked).split('?')[1]).get('sslmode'), 'verify-full');
  assert.equal(new URLSearchParams(postgresJdbcUrl(checked).split('?')[1]).get('sslrootcert'), path.resolve('root-ca.pem'));
  for (const invalid of [
    'jdbc:postgresql://127.0.0.1',
    'jdbc:postgresql://127.0.0.1:5432/catalog?user=reader',
    'jdbc:postgresql://user:secret@127.0.0.1:5432/catalog',
    'jdbc:postgresql://127.0.0.1,127.0.0.2:5432/catalog',
    'jdbc:postgresql://127.0.0.1:05432/catalog',
    'jdbc:postgresql://127.0.0.1:5432/catalog#fragment',
    'jdbc:postgresql://127.0.0.1:5432/catalog%2Fother',
    'jdbc:postgresql://127.0.0.1:5432/catalog%2',
  ]) assert.throws(() => parsePostgresJdbcEndpoint(invalid), code);
  assert.equal(parsePostgresJdbcEndpoint('jdbc:postgresql://db.example.test/catalog').port, 5432);
  assert.throws(() => postgresqlRoute({ ...route, database: 'other', connectionType: 'url-only', jdbcUrl }), /conflicts/);
  assert.throws(() => postgresqlRoute({ ...route, connectionType: 'url-only',
    jdbcUrl: 'jdbc:postgresql://localhost:5432/catalog' }), /conflicts/);
  assert.throws(() => postgresqlRoute({ ...remote, connectionType: 'url-only',
    jdbcUrl: 'jdbc:postgresql://db.example.test:5432/catalog' }), /another computer/);
});

test('each choice of the SSL page tells the driver what it checks', () => {
  const ca = path.resolve('company-ca.pem');
  const ask = more => { const found = optionsOf(postgresJdbcUrl({ ...remote, ...more })); return ['sslmode', 'sslrootcert', 'sslfactory'].map(name => found.get(name)); };
  assert.deepEqual(ask({ tls: 'disable' }), ['disable', null, null]);
  assert.deepEqual(ask({ tls: 'require' }), ['require', null, null]);
  // Without a file of the user the certificates of the Java runtime say whom to trust. The driver itself would look for a file in the home folder.
  for (const tls of ['verify-ca', 'verify-full']) {
    assert.deepEqual(ask({ tls }), [tls, null, 'org.postgresql.ssl.DefaultJavaSSLFactory']);
    assert.deepEqual(ask({ tls, ca }), [tls, ca, null]);
  }
  // The page takes a CA file with every mode. One that checks nothing keeps it for later and does not name it to the driver.
  for (const tls of ['require', 'disable']) {
    assert.equal(postgresqlRoute({ ...remote, tls, ca }).ca, ca);
    assert.deepEqual(ask({ tls, ca }), [tls, null, null]);
  }
  assert.throws(() => postgresqlRoute({ ...remote, tls: 'verify-full', ca: 'company-ca.pem' }), /whole path/);
  assert.throws(() => postgresqlRoute({ ...remote, tls: 'verify-full', ca: '\\\\files\\ca.pem' }), /whole path/);
  assert.throws(() => postgresqlRoute({ ...remote, tls: 'none' }), code);
});

test('a stored PostgreSQL route is read back as it was', () => {
  const ca = path.resolve('root-ca.pem');
  for (const stored of [route, { ...route, host: '::1' }, { ...remote, tls: 'verify-full', ca },
    { ...remote, tls: 'verify-full', ca: '//files/certificates/ca.pem' },
    { ...route, connectionType: 'url-only', jdbcUrl: 'jdbc:postgresql://127.0.0.1:5432/catalog' }]) {
    assert.equal(JSON.stringify(postgresqlRoute(stored)), JSON.stringify(stored));
  }
});

test('database and schema names keep their capital letters, dashes, dots and blanks', () => {
  const named = { ...route, database: 'My-App.v2 Test', schema: 'Sales Data' }, url = postgresJdbcUrl(named);
  assert.equal(postgresJdbcEndpointUrl(named), 'jdbc:postgresql://127.0.0.1:5432/My-App.v2%20Test');
  assert.equal(decodeURIComponent(url.slice(url.lastIndexOf('/', url.indexOf('?')) + 1, url.indexOf('?'))), 'My-App.v2 Test');
  // The server makes small letters of a name without quotation marks, and a dash ends it.
  assert.equal(optionsOf(url).get('currentSchema'), '"Sales Data"');
  assert.equal(optionsOf(postgresJdbcUrl({ ...route, schema: 'Sales' })).get('currentSchema'), '"Sales"');
  assert.equal(optionsOf(postgresJdbcUrl(route)).get('currentSchema'), 'analytics');
  const back = postgresJdbcEndpointUrl({ ...route, database: '주문 100%?&=#' });
  assert.equal(parsePostgresJdbcEndpoint(back).database, '주문 100%?&=#');
  assert.equal(postgresqlRoute(named).database, 'My-App.v2 Test');
  for (const database of ['', ' app', 'app ', 'a"b', 'a/b', 'a\nb', 'x'.repeat(64), '가'.repeat(22)]) {
    assert.throws(() => postgresqlRoute({ ...route, database }), /database name/);
  }
});

test('the options of a PostgreSQL URL reach the driver, and the window learns what they say', () => {
  const url = 'jdbc:postgresql://db.example.test:5432/App?sslmode=require&connectTimeout=30&currentSchema=Sales&ApplicationName=My%20App';
  const values = postgresUrlValues(url);
  assert.deepEqual(values, { host: 'db.example.test', port: 5432, database: 'App', schema: 'Sales', postgresqlTls: 'require' });
  const saved = postgresqlRoute({ ...values, tls: values.postgresqlTls, connectionType: 'url-only', jdbcUrl: url });
  assert.equal(saved.jdbcUrl, url);
  const found = optionsOf(postgresJdbcUrl(saved));
  assert.deepEqual(['sslmode', 'connectTimeout', 'socketTimeout', 'currentSchema', 'ApplicationName', 'readOnlyMode'].map(name => found.get(name)),
    ['require', '30', '10', '"Sales"', 'My App', 'transaction']);
  const written = text => optionsOf(consoleUrl(postgresJdbcUrl(postgresqlRoute({ host: 'db', port: 5432, database: 'App', schema: 'public', tls: 'require', connectionType: 'url-only', jdbcUrl: 'jdbc:postgresql://db:5432/App' + text }))));
  assert.deepEqual(['', '?socketTimeout=10', '?socketTimeout=3'].map(text => written(text).get('socketTimeout')), [null, '10', '3'], 'ten seconds of ours end no statement of a console, those of the user do');
  const ca = path.resolve('root ca.pem');
  assert.deepEqual(postgresUrlValues('jdbc:postgresql://db/App?sslmode=verify-ca&sslrootcert=' + encodeURIComponent(ca)),
    { host: 'db', port: 5432, database: 'App', postgresqlTls: 'verify-ca', ca });
  for (const several of ['a,b', '%22a%22,b', '%22a,x%22,b']) assert.throws(() => postgresUrlValues('jdbc:postgresql://db/App?currentSchema=' + several), /one schema/);
  assert.equal(postgresUrlValues('jdbc:postgresql://db/App?ssl=true').postgresqlTls, 'verify-full');
  assert.equal(postgresUrlValues('jdbc:postgresql://db/App?ssl=false').postgresqlTls, 'prefer');
  assert.equal(postgresUrlValues('jdbc:postgresql://db/App?ssl=true&sslmode=disable').postgresqlTls, 'disable');
  assert.equal(postgresUrlValues('jdbc:postgresql://db/App?currentSchema=%22Big%20One%22').schema, 'Big One');
  // What the page shows and what the URL says are the same connection.
  assert.throws(() => postgresqlRoute({ ...values, tls: 'verify-full', connectionType: 'url-only', jdbcUrl: url }), /conflict with the schema or the SSL settings/);
  assert.throws(() => postgresqlRoute({ ...values, schema: 'public', tls: 'require', connectionType: 'url-only', jdbcUrl: url }), /conflict with the schema or the SSL settings/);
});

test('an option that is not known is named, and one that runs code or opens files is refused', () => {
  const read = query => postgresUrlValues('jdbc:postgresql://127.0.0.1:5432/app?' + query);
  assert.throws(() => read('conectTimeout=5'), /option conectTimeout .* not known/);
  // The driver passes over a name with other capital letters without a word.
  assert.throws(() => read('applicationName=x'), /as ApplicationName/);
  assert.throws(() => read('sslMode=disable'), /as sslmode/);
  for (const name of ['loggerFile', 'loggerLevel', 'socketFactory', 'socketFactoryArg', 'sslfactory', 'sslfactoryarg', 'sslhostnameverifier',
    'sslpasswordcallback', 'authenticationPluginClassName', 'connectExecutor', 'classLoaderStrategy', 'pemKeyAlgorithm', 'xmlFactoryFactory', 'jaasLogin', 'service', 'sslkey', 'sslcert', 'readOnly', 'readOnlyMode',
    'user', 'password', 'sslpassword', 'PGHOST', 'LoggerFile', 'SOCKETFACTORY', 'sslFactory', 'logger%46ile']) {
    assert.throws(() => read(name + '=value'), error => error.code === 'ROCKETBRAIN_POSTGRESQL' && /^Remove the option /.test(error.message) &&
      !error.message.includes('value') , name);
  }
  assert.throws(() => read('connectTimeout=5&connectTimeout=6'), /twice/);
  assert.throws(() => read('connectTimeout=soon'), /number of seconds/);
  assert.throws(() => read('sslmode=verify'), /sslmode/);
  assert.throws(() => read('sslrootcert=ca.pem'), /whole path/);
  assert.throws(() => read('ApplicationName=%E0'), /percent signs/);
  assert.throws(() => read('ApplicationName=My App'), /%20/);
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
