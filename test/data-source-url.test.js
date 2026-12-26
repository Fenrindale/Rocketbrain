'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { readSourceFile, readSourceUrl } = require('../src/db/data-source-url');
const { h2JdbcUrl } = require('../src/db/h2-jdbc-route');
const { hsqldbJdbcUrl } = require('../src/db/hsqldb-jdbc-route');
const { derbyJdbcUrl } = require('../src/db/derby-jdbc-route');
const { sqlServerJdbcUrl } = require('../src/db/sqlserver-dialog-adapter');
const { createQueryFile, kindOfDatabase } = require('../src/db/database-files');

test('a URL fills the fields of its driver and names the source after the database and the host', () => {
  const values = (engine, url) => { const { values, name } = readSourceUrl(engine, url); return { ...values, name }; };
  assert.deepEqual(values('postgresql', 'jdbc:postgresql://localhost:5433/shop'), { host: 'localhost', port: 5433, database: 'shop', name: 'shop@localhost' });
  assert.deepEqual(values('postgresql', 'postgres://sam@db.example/shop?sslmode=disable'), { user: 'sam', connectionType: 'url-only', jdbcUrl: 'jdbc:postgresql://db.example:5432/shop?sslmode=disable', name: 'shop@db.example' });
  assert.deepEqual(values('postgresql', 'jdbc:postgresql://[::1]/My%20Shop?user=sam&currentSchema=Sales%20Data&ApplicationName=Shop').jdbcUrl, 'jdbc:postgresql://[::1]:5432/My%20Shop?currentSchema=Sales+Data&ApplicationName=Shop');
  assert.deepEqual(values('cockroach', 'postgresql://db.example/shop?sslmode=verify-full'), { host: 'db.example', port: 26257, database: 'shop', tlsMode: 'verify-full', name: 'shop@db.example' });
  assert.throws(() => values('postgresql', 'postgres://db.example/shop?socketFactory=x.Y'), /socketFactory/);
  assert.throws(() => values('postgresql', 'postgres://db.example/shop?nonsense=1'), /nonsense/);
  assert.throws(() => values('cockroach', 'postgres://db.example/shop?connectTimeout=5'), /connectTimeout/);
  assert.deepEqual(values('mysql', 'jdbc:mysql://127.0.0.1'), { host: '127.0.0.1', port: 3306, name: '@127.0.0.1' });
  assert.deepEqual(values('mariadb', 'jdbc:mariadb://[::1]:3307/shop'), { host: '::1', port: 3307, database: 'shop', name: 'shop@::1' });
  assert.deepEqual(values('sqlserver', 'jdbc:sqlserver://host\\SQLEXPRESS:1444;databaseName=shop;user=sam'), { host: 'host', port: 1444, database: 'shop', user: 'sam', instance: 'SQLEXPRESS', name: 'shop@host' });
  assert.deepEqual(values('oracle', 'jdbc:oracle:thin:@host:1521:ORCL'), { host: 'host', port: 1521, connectionType: 'sid', sid: 'ORCL', name: 'ORCL@host' });
  assert.deepEqual(values('oracle', 'jdbc:oracle:thin:@//host:1522/shop.example'), { host: 'host', port: 1522, connectionType: 'service', service: 'shop.example', name: 'shop.example@host' });
  assert.deepEqual(values('h2', 'jdbc:h2:tcp://localhost/~/shop'), { host: 'localhost', port: 9092, database: '~/shop', connectionType: 'remote', name: '~/shop@localhost' });
  assert.deepEqual(values('h2', 'jdbc:h2:file:C:/data/shop;MODE=MySQL'), { connectionType: 'embedded', file: 'C:/data/shop.mv.db', name: 'shop' });
  assert.deepEqual(values('hsqldb', 'jdbc:hsqldb:hsql://localhost/shop'), { host: 'localhost', port: 9001, database: 'shop', connectionType: 'remote', name: 'shop@localhost' });
  assert.deepEqual(values('derby', 'jdbc:derby://localhost:1527/shop;create=true'), { host: 'localhost', port: 1527, database: 'shop', connectionType: 'remote', name: 'shop@localhost' });
  assert.deepEqual(values('cockroach', 'jdbc:postgresql://localhost:26257/defaultdb'), { host: 'localhost', port: 26257, database: 'defaultdb', name: 'defaultdb@localhost' });
  assert.deepEqual(values('clickhouse', 'jdbc:ch:http://localhost:8123/shop'), { host: 'localhost', port: 8123, database: 'shop', name: 'shop@localhost' });
  assert.deepEqual(values('firebird', 'jdbc:firebirdsql://localhost/D:/data/한글 상점 100%.fdb'), { host: 'localhost', port: 3050, database: 'D:/data/한글 상점 100%.fdb', name: 'D:/data/한글 상점 100%.fdb@localhost' });
  assert.deepEqual(values('firebird', 'jdbc:firebird://build_pc:3051//srv/My Shop?user=sam&encoding=UTF8'), { host: 'build_pc', port: 3051, database: '/srv/My Shop', user: 'sam', name: '/srv/My Shop@build_pc' });
  assert.throws(() => readSourceUrl('firebird', 'jdbc:firebirdsql://localhost/shop?wireCrypt=REQUIRED'), /does not keep the option wireCrypt/);
  assert.deepEqual(values('sqlite', 'jdbc:sqlite:C:\\data\\shop.sqlite'), { file: 'C:\\data\\shop.sqlite', name: 'shop.sqlite' });
});

test('a password in the URL is left out and said', () => {
  for (const [engine, url] of [['postgresql', 'postgres://sam:hidden@localhost/shop'], ['mysql', 'jdbc:mysql://localhost/shop?user=sam&password=hidden'], ['sqlserver', 'jdbc:sqlserver://localhost;password=hidden'], ['oracle', 'jdbc:oracle:thin:sam/hidden@host:1521:ORCL'], ['derby', 'jdbc:derby:C:/shop;password=hidden']]) {
    const found = readSourceUrl(engine, url);
    assert.equal(found.secret, true, url);
    assert.doesNotMatch(JSON.stringify(found), /hidden/, url);
  }
});

test('what a URL asks of the protection of the connection is kept in a field, or the option is named', () => {
  const read = (engine, url) => { try { return readSourceUrl(engine, url).values; } catch (error) { assert.equal(error.code, 'ROCKETBRAIN_DIALOG', url); return error.message; } };
  for (const [engine, url] of [['mysql', 'jdbc:mysql://db.example/shop?sslMode=VERIFY_IDENTITY&characterEncoding=utf8'], ['mysql', 'mysql://db.example/shop?ssl-mode=verify_identity'], ['mariadb', 'jdbc:mariadb://db.example/shop?sslMode=verify-full']])
    assert.deepEqual(read(engine, url).tls, { mode: 'verify', serverName: 'db.example' }, url);
  assert.deepEqual(read('mysql', 'jdbc:mysql://10.0.0.7/shop?sslMode=VERIFY_IDENTITY').tls, { mode: 'verify', serverName: '' }, 'the window asks for the name of the certificate');
  for (const [engine, url, option] of [['mysql', 'jdbc:mysql://db.example/shop?sslMode=REQUIRED', /sslMode=REQUIRED/], ['mysql', 'jdbc:mysql://db.example/shop?useSSL=true', /useSSL/], ['mariadb', 'jdbc:mariadb://db.example/shop?sslMode=trust', /sslMode=trust/],
    ['mysql', 'jdbc:mysql://db.example/shop?sslMode=VERIFY_IDENTITY&trustCertificateKeyStorePassword=hidden', /trustCertificateKeyStorePassword of/], ['mariadb', 'jdbc:mariadb://db.example/shop?serverSslCert=C:/ca.pem', /serverSslCert/],
    ['clickhouse', 'jdbc:clickhouse://db.example:8443/shop?ssl=true', /ssl.*not encrypted/], ['clickhouse', 'jdbc:ch://db.example/shop?sslmode=strict', /sslmode/], ['derby', 'jdbc:derby://db.example:1527/shop;ssl=peerAuthentication', /ssl.*not encrypted/]]) {
    assert.match(read(engine, url), option, url);
    assert.doesNotMatch(read(engine, url), /hidden/, url);
  }
  for (const [engine, url] of [['mysql', 'jdbc:mysql://db.example/shop?sslMode=DISABLED'], ['mysql', 'jdbc:mysql://db.example/shop?useSSL=false&useUnicode=true'], ['clickhouse', 'jdbc:clickhouse://db.example:7777/shop?ssl=false&compress=0'], ['derby', 'jdbc:derby://db.example:1527/shop;ssl=off']])
    assert.deepEqual([read(engine, url).host, read(engine, url).tls], ['db.example', undefined], url);
  const trust = value => read('sqlserver', `jdbc:sqlserver://db.example:1433;databaseName=shop;encrypt=true;trustServerCertificate=${value}`).trustServerCertificate;
  assert.deepEqual([trust('true'), trust('TRUE'), trust('false')], [true, true, undefined]);
});

test('the URL that the window shows is read back as the same source', () => {
  const own = { id: '00000000-0000-4000-a000-000000000097', name: 'Shop', user: 'sa', jar: path.resolve('derbytools.jar'), host: 'db.example', port: 7777, connectionType: 'remote' };
  for (const [engine, make, names] of [['sqlserver', sqlServerJdbcUrl, ['My Shop', 'shop.v2', '가게']], ['h2', h2JdbcUrl, ['My Shop', '~/shop']], ['hsqldb', hsqldbJdbcUrl, ['My Shop']], ['derby', derbyJdbcUrl, ['My Shop']]]) for (const database of names) {
    const url = make({ ...own, database });
    assert.equal(readSourceUrl(engine, url).values.database, database, url);
  }
  assert.equal(readSourceUrl('sqlserver', 'jdbc:sqlserver://db.example;databaseName={a;b}}c};user=sam').values.database, 'a;b}c');
});

test('a percent sign that stands for nothing gets a sentence of ours', () => {
  for (const [engine, url] of [['postgresql', 'jdbc:postgresql://db.example/100%'], ['mysql', 'jdbc:mysql://db.example/a%2'], ['h2', 'jdbc:h2:tcp://db.example/100%'], ['clickhouse', 'jdbc:clickhouse://db.example/50%25%']])
    assert.throws(() => readSourceUrl(engine, url), error => error.code === 'ROCKETBRAIN_DIALOG' && /%25/.test(error.message), url);
});

test('a URL of another driver or without a host is refused', () => {
  for (const [engine, url] of [['mysql', 'jdbc:postgresql://localhost/shop'], ['postgresql', 'jdbc:postgresql://'], ['postgresql', 'jdbc:postgresql://localhost:99999/shop'], ['h2', 'jdbc:h2:mem:shop'], ['oracle', 'jdbc:oracle:thin:nowhere'], ['sqlite', '']])
    assert.throws(() => readSourceUrl(engine, url), error => error.code === 'ROCKETBRAIN_DIALOG', url);
});

test('a path becomes the file or the directory of its driver', () => {
  assert.deepEqual(readSourceFile('h2', 'C:\\data\\shop.mv.db'), { values: { connectionType: 'embedded', file: 'C:\\data\\shop.mv.db' }, secret: false, name: 'shop.mv.db' });
  assert.deepEqual(readSourceFile('hsqldb', 'C:/data/shop.script').values, { connectionType: 'embedded', path: 'C:/data', database: 'shop' });
  // What is read opens that very database.
  const own = { id: '00000000-0000-4000-a000-000000000097', name: 'Shop', user: 'sa', jar: path.resolve('driver.jar') }, folder = path.resolve('가게 1'), slashes = folder.replaceAll('\\', '/');
  for (const { values } of [readSourceFile('hsqldb', path.join(folder, 'shop.script')), readSourceUrl('hsqldb', `jdbc:hsqldb:file:${slashes}/shop;ifexists=true`)])
    assert.equal(hsqldbJdbcUrl({ ...own, ...values }), `jdbc:hsqldb:file:${slashes}/shop;ifexists=true;readonly=true`);
  for (const { values, name } of [readSourceFile('h2', path.join(folder, 'shop.mv.db')), readSourceUrl('h2', `jdbc:h2:file:${folder}${path.sep}shop`), readSourceUrl('h2', `jdbc:h2:${folder}${path.sep}shop`)]) {
    assert.equal(h2JdbcUrl({ ...own, ...values }), `jdbc:h2:file:${path.join(folder, 'shop')};IFEXISTS=TRUE;ACCESS_MODE_DATA=r`);
    assert.match(name, /^shop/u);
  }
  assert.deepEqual(readSourceFile('duckdb', 'C:/data/shop.duckdb').values, { file: 'C:/data/shop.duckdb' });
  assert.throws(() => readSourceFile('postgresql', 'C:/data/shop'), /does not open files/);
});

test('database files are known by their content, and a query file never replaces another', async t => {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'rocketbrain-files-'));
  t.after(() => fs.rm(folder, { recursive: true, force: true }));
  const write = async (name, data) => { const file = path.join(folder, name); await fs.writeFile(file, data); return file; };
  assert.equal(await kindOfDatabase(await write('a.bin', Buffer.concat([Buffer.from('SQLite format 3\0'), Buffer.alloc(84)]))), 'SQLite');
  assert.equal(await kindOfDatabase(await write('b.bin', Buffer.concat([Buffer.alloc(8), Buffer.from('DUCK'), Buffer.alloc(20)]))), 'DuckDB');
  assert.equal(await kindOfDatabase(await write('c.mv.db', 'H:2,block:0')), 'H2');
  assert.equal(await kindOfDatabase(await write('d.script', 'SET DATABASE UNIQUE NAME D')), 'HSQLDB');
  assert.equal(await kindOfDatabase(await write('e.txt', 'hello')), undefined);
  await fs.mkdir(path.join(folder, 'derby')); await write(path.join('derby', 'service.properties'), '');
  assert.equal(await kindOfDatabase(path.join(folder, 'derby')), 'Apache Derby');
  assert.equal(await kindOfDatabase(path.join(folder, 'missing')), undefined);
  assert.equal(path.basename(await createQueryFile({ name: 'Query', folder })), 'Query.sql');
  for (const [name, file] of [['orders.pks', 'orders.pks'], ['notes.txt', 'notes.txt'], [' 월별 재고 ', '월별 재고.sql'], ['1. orders', '1. orders.sql']]) assert.equal(path.basename(await createQueryFile({ name, folder })), file);
  await assert.rejects(createQueryFile({ name: 'orders.pks', folder }), /'orders\.pks' already exists/);
  for (const name of ['con', 'NUL.sql', 'a/b', 'orders.', '']) await assert.rejects(createQueryFile({ name, folder }), /valid file name/, name);
  await assert.rejects(createQueryFile({ name: 'Query.sql', folder }), /already exists/);
  await assert.rejects(createQueryFile({ name: '..\\x', folder }), /valid file name/);
  await assert.rejects(createQueryFile({ name: 'x', folder: path.join(folder, 'none') }), /existing directory/);
});
