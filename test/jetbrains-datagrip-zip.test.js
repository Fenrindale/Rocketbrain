'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const zlib = require('node:zlib');
const { parseGlobalDataSourcesXml, parseDriverMetadataXml,
  readDataGripZipComponents } = require('../src/jetbrains-datagrip-zip');

const crcTable = Uint32Array.from({ length: 256 }, (_, initial) => {
  let crc = initial;
  for (let index = 0; index < 8; index++) crc = (crc >>> 1) ^ (crc & 1 ? 0xEDB88320 : 0);
  return crc >>> 0;
});
function crc32(bytes) {
  let crc = 0xFFFFFFFF;
  for (const byte of bytes) crc = crcTable[(crc ^ byte) & 255] ^ (crc >>> 8);
  return (crc ^ 0xFFFFFFFF) >>> 0;
}
function zip(entries) {
  const local = [], central = [];
  let offset = 0;
  for (const item of entries) {
    const name = Buffer.from(item.name);
    const data = Buffer.from(item.data ?? '');
    const payload = item.deflated ? zlib.deflateRawSync(data) : data;
    const crc = item.badCrc ? 0 : crc32(data);
    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034B50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(item.flags ?? 0, 6);
    localHeader.writeUInt16LE(item.deflated ? 8 : 0, 8);
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(payload.length, 18);
    localHeader.writeUInt32LE(data.length, 22);
    localHeader.writeUInt16LE(name.length, 26);
    local.push(localHeader, name, payload);
    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014B50, 0);
    centralHeader.writeUInt16LE(0x0314, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(item.flags ?? 0, 8);
    centralHeader.writeUInt16LE(item.deflated ? 8 : 0, 10);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(payload.length, 20);
    centralHeader.writeUInt32LE(data.length, 24);
    centralHeader.writeUInt16LE(name.length, 28);
    centralHeader.writeUInt32LE(((item.mode ?? 0x8000) << 16) >>> 0, 38);
    centralHeader.writeUInt32LE(offset, 42);
    central.push(centralHeader, name);
    offset += localHeader.length + name.length + payload.length;
  }
  const directory = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054B50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...local, directory, end]);
}

const globalXml = (entries, root = 'application') => `<?xml version="1.0" encoding="UTF-8"?>\n` +
  `<${root}${root === 'project' ? ' version="4"' : ''}><component name="DataSourceManagerImpl" format="xml" multifile-model="true">` +
  entries.join('') + `</component></${root}>`;
const mysql = (name = 'Local MySQL', extra = '') =>
  `<data-source source="GLOBAL" name="${name}" group="Examples" uuid="75efad65-3108-48ea-a9d6-40af7927ed47">` +
  '<database-info product="MySQL" driver-name="Connector/J"/>' +
  '<driver-ref>mysql.8</driver-ref><jdbc-driver>com.mysql.cj.jdbc.Driver</jdbc-driver>' +
  '<jdbc-url>jdbc:mysql://127.0.0.1:3306/sample</jdbc-url><user-name>app</user-name>' +
  '<schema-mapping/><secret-storage>master_key</secret-storage>' + extra + '</data-source>';
const mariadb = '<data-source source="GLOBAL" name="Local MariaDB">' +
  '<driver-ref>mariadb</driver-ref><jdbc-driver>org.mariadb.jdbc.Driver</jdbc-driver>' +
  '<jdbc-url>jdbc:mariadb://localhost:3307</jdbc-url></data-source>';
const driverXml = '<application><component name="DatabaseDriverManager">' +
  '<driver id="mysql.8" name="MySQL Connector/J" class="com.mysql.cj.jdbc.Driver"/>' +
  '<driver id="mariadb" name="MariaDB JDBC" class="org.mariadb.jdbc.Driver"/>' +
  '</component></application>';

test('strict global XML maps only credential-free MySQL and MariaDB endpoints', () => {
  const parsed = parseGlobalDataSourcesXml(Buffer.from(globalXml([mysql(), mariadb])));
  assert.deepEqual(parsed.sources.map(({ provider, host, port, user, database }) =>
    [provider, host, port, user, database]), [
    ['mysql', '127.0.0.1', 3306, 'app', 'sample'],
    ['mariadb', 'localhost', 3307, '', '']
  ]);
  assert.deepEqual(parsed.unsupported, []);
  assert.deepEqual(parsed.sources[0].ignoredSettings,
    ['database-info', 'schema-mapping', 'secret-storage']);
  assert.deepEqual(parseDriverMetadataXml(Buffer.from(driverXml)).drivers.map(item => item.id),
    ['mysql.8', 'mariadb']);
});

test('settings ZIP stages only global sources and metadata; other providers and JARs are disclosed', async () => {
  const buffer = zip([
    { name: 'options/dataSources.xml', data: globalXml([mysql(),
      '<data-source source="GLOBAL" name="Remote PostgreSQL"><driver-ref>postgresql</driver-ref>' +
      '<jdbc-url>jdbc:postgresql://localhost:5432/sample</jdbc-url></data-source>']), deflated: true },
    { name: 'options/databaseDrivers.xml', data: driverXml },
    { name: 'jdbc-drivers/custom.jar', data: Buffer.from('not executed') },
    { name: 'codestyles/Default.xml', data: '<code_scheme />' }
  ]);
  const result = await readDataGripZipComponents(buffer);
  assert.equal(result.fingerprint.length, 64);
  assert.deepEqual(result.sources.map(item => item.name), ['Local MySQL']);
  assert.deepEqual(result.drivers.map(item => item.id), ['mysql.8', 'mariadb']);
  assert.deepEqual(result.unsupported.map(item => item.code), ['source-provider', 'driver-artifact']);
  assert.deepEqual(result.present, { globalDataSources: true, drivers: true });
  assert.equal(JSON.stringify(result).includes('not executed'), false);
});

test('project-level XML is not promoted to a global data source', async () => {
  const result = await readDataGripZipComponents(zip([
    { name: 'options/dataSources.xml', data: globalXml([mysql()], 'project') }
  ]));
  assert.deepEqual(result.sources, []);
  assert.deepEqual(result.unsupported.map(item => item.code), ['source-xml']);
});

test('credential fields, URL secrets and external driver URLs reject the archive', async () => {
  for (const entry of [
    globalXml([mysql('One', '<password>synthetic-secret</password>')]),
    globalXml([mysql('One').replace('jdbc:mysql://127.0.0.1:3306/sample',
      'jdbc:mysql://user:secret@127.0.0.1:3306/sample')]),
    globalXml([mysql('One', '<ssh-config host="remote"/>')])
  ]) await assert.rejects(readDataGripZipComponents(zip([
    { name: 'options/dataSources.xml', data: entry }
  ])), /credential|private|secret|tunnel/i);
  await assert.rejects(readDataGripZipComponents(zip([
    { name: 'options/databaseDrivers.xml', data: driverXml.replace('</component>',
      '<repository-url>https://example.invalid/driver.jar</repository-url></component>') }
  ])), /external URL/i);
});

test('settings ZIP rejects traversal, duplicate names, links, encryption and wrong CRC', async () => {
  const valid = globalXml([mysql()]);
  for (const entries of [
    [{ name: '../options/dataSources.xml', data: valid }],
    [{ name: 'options/dataSources.xml', data: valid },
      { name: 'OPTIONS/DATASOURCES.XML', data: valid }],
    [{ name: 'options/dataSources.xml', data: valid, mode: 0xA000 }],
    [{ name: 'options/dataSources.xml', data: valid, flags: 1 }],
    [{ name: 'options/dataSources.xml', data: valid, badCrc: true }],
  ]) await assert.rejects(readDataGripZipComponents(zip(entries)));
});

test('unsupported connection options and duplicate global names never become candidates', async () => {
  const result = await readDataGripZipComponents(zip([
    { name: 'options/dataSources.xml', data: globalXml([mysql('One', '<jdbc-additional-properties/>')]) }
  ]));
  assert.equal(result.sources.length, 0);
  assert.deepEqual(result.unsupported.map(item => item.code), ['source-options']);
  await assert.rejects(readDataGripZipComponents(zip([
    { name: 'options/dataSources.xml', data: globalXml([mysql('Same'), mysql('Same')]) }
  ])), /duplicate global data source names/);
  await assert.rejects(readDataGripZipComponents(zip([
    { name: 'options/databaseDrivers.xml', data: driverXml.replace('</component>',
      '<driver id="mysql.8" name="Copy" class="com.mysql.cj.jdbc.Driver"/></component>') }
  ])), /duplicate driver identities/);
});
