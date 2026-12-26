'use strict';

// A driver JAR is kept with the path it was chosen by. The file window of Windows gives a small drive letter, and a folder may be a link:
// the source must be there after Apply all the same, and the driver must not be refused.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { test } = require('node:test');
const { crc32 } = require('../src/java/signature-compiler');
const { examineJdbcDriver } = require('../src/db/jdbc');

const folder = fs.mkdtempSync(path.join(fs.realpathSync.native(os.tmpdir()), 'rocketbrain-driver-path-'));
test.after(() => { fs.rmSync(folder, { recursive: true, force: true }); });

/** A JAR with the class of a driver by name; the text makes its content its own. */
function writeJar(file, name, text) {
  const title = Buffer.from(name), data = Buffer.from(text), head = Buffer.alloc(30), entry = Buffer.alloc(46), end = Buffer.alloc(22);
  head.writeUInt32LE(0x04034b50, 0); head.writeUInt16LE(20, 4); head.writeUInt32LE(crc32(data), 14); head.writeUInt32LE(data.length, 18); head.writeUInt32LE(data.length, 22); head.writeUInt16LE(title.length, 26);
  entry.writeUInt32LE(0x02014b50, 0); entry.writeUInt16LE(20, 4); entry.writeUInt16LE(20, 6); entry.writeUInt32LE(crc32(data), 16); entry.writeUInt32LE(data.length, 20); entry.writeUInt32LE(data.length, 24); entry.writeUInt16LE(title.length, 28);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(1, 8); end.writeUInt16LE(1, 10); end.writeUInt32LE(entry.length + title.length, 12); end.writeUInt32LE(head.length + title.length + data.length, 16);
  fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, Buffer.concat([head, title, data, entry, title, end]));
}
const jars = path.join(folder, 'drivers'), linked = path.join(folder, 'linked'), database = path.join(folder, 'shop');
for (const [name, type] of [['h2', 'org/h2/Driver'], ['hsqldb', 'org/hsqldb/jdbc/JDBCDriver'], ['jaybird', 'org/firebirdsql/jdbc/FBDriver'], ['postgresql', 'org/postgresql/Driver'], ['clickhouse', 'com/clickhouse/jdbc/ClickHouseDriver'],
  ['derbytools', 'org/apache/derby/jdbc/EmbeddedDriver'], ['derby', 'org/apache/derby/impl/Engine'], ['derbyshared', 'org/apache/derby/shared/Shared']]) writeJar(path.join(jars, `${name}.jar`), `${type}.class`, name);
fs.symlinkSync(jars, linked, 'junction');
fs.mkdirSync(database); fs.writeFileSync(path.join(database, 'service.properties'), '#');

const memento = () => { const values = new Map(); return { get: key => structuredClone(values.get(key)), async update(key, value) { values.set(key, structuredClone(value)); } }; };
const server = { connectionType: 'default', host: '127.0.0.1', port: 9000, database: 'shop', user: 'reader' };
const engines = {
  h2: ['createH2DialogAdapter', 'h2', { ...server, connectionType: 'remote' }], hsqldb: ['createHSQLDBDialogAdapter', 'hsqldb', { ...server, connectionType: 'remote' }], firebird: ['createFirebirdDialogAdapter', 'jaybird', server],
  cockroach: ['createCockroachDialogAdapter', 'postgresql', { ...server, schema: 'public', authMode: 'user-password', tlsMode: 'loopback', ca: '' }], clickhouse: ['createClickHouseDialogAdapter', 'clickhouse', { ...server, authMode: 'user-password' }],
  derby: ['createDerbyDialogAdapter', 'derbytools', { name: 'shop', connectionType: 'embedded', path: database, user: 'APP', host: '127.0.0.1', port: 1527, database: 'shop' }]
};
const spellings = { 'a folder that is a link': name => path.join(linked, name), ...process.platform === 'win32' ? { 'a small drive letter': name => path.join(jars, name).replace(/^[A-Z]/u, letter => letter.toLowerCase()) } : {} };

for (const [engine, [make, name, fields]] of Object.entries(engines)) for (const [how, spelled] of Object.entries(spellings)) test(`${engine}: a JAR chosen with ${how} is taken, and the source stays`, async () => {
  const jar = spelled(`${name}.jar`), asked = [], state = memento(), adapter = require(`../src/db/${engine}-dialog-adapter`)[make]({ state, getJavaHome: () => folder, approve: async plan => { asked.push(plan.jar); return true; }, approveSource: async () => true });
  try {
    const saved = await adapter.save({ profile: { id: randomUUID(), name: 'Shop', ...fields, jar } });
    assert.deepEqual(adapter.list().map(item => [item.id, item.profile.jar]), [[saved.id, jar]]);
    assert.deepEqual(asked, [jar]);
    // The same source again needs no second question.
    await adapter.save({ profile: { ...adapter.list()[0].profile, name: 'Shop 2' }, expectedRevision: saved.revision });
    assert.deepEqual(adapter.list().map(item => item.profile.name), ['Shop 2']); assert.deepEqual(asked, [jar]);
  } finally { adapter.dispose(); }
});

test('the driver itself is told by its real path', async () => {
  const plan = await examineJdbcDriver(path.join(linked, 'h2.jar'), 'org.h2.Driver');
  assert.equal(plan.jar, path.join(jars, 'h2.jar'));
});
