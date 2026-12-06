'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { createJetBrainsCodeStyleImport } = require('../src/jetbrains-code-style-import');
const { createDataGripGlobalProfileState } = require('../src/db/datagrip-global-profile-state');
const { createConnectionProfiles } = require('../src/db/connection-profiles');
const { createScopedConnectionProfiles } = require('../src/db/scoped-connection-profiles');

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
    const name = Buffer.from(item.name), data = Buffer.from(item.data ?? '');
    const crc = crc32(data);
    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034B50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(data.length, 18);
    localHeader.writeUInt32LE(data.length, 22);
    localHeader.writeUInt16LE(name.length, 26);
    local.push(localHeader, name, data);
    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014B50, 0);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(data.length, 20);
    centralHeader.writeUInt32LE(data.length, 24);
    centralHeader.writeUInt16LE(name.length, 28);
    centralHeader.writeUInt32LE(0x80000000, 38);
    centralHeader.writeUInt32LE(offset, 42);
    central.push(centralHeader, name);
    offset += localHeader.length + name.length + data.length;
  }
  const directory = Buffer.concat(central), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054B50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...local, directory, end]);
}

const source = (name = 'Imported MySQL') =>
  `<data-source source="GLOBAL" name="${name}" group="Examples">` +
  '<driver-ref>mysql.8</driver-ref><jdbc-driver>com.mysql.cj.jdbc.Driver</jdbc-driver>' +
  '<jdbc-url>jdbc:mysql://127.0.0.1:3306/sample</jdbc-url>' +
  '<schema-mapping/><secret-storage>master_key</secret-storage></data-source>';
const sourceXml = name => '<application><component name="DataSourceManagerImpl">' +
  source(name) + '</component></application>';
const driverXml = '<application><component name="DatabaseDriverManager">' +
  '<driver id="mysql.8" name="MySQL Connector/J" class="com.mysql.cj.jdbc.Driver"/>' +
  '</component></application>';
const archive = (name, { includeStyle = false, includeSources = true, includeDrivers = true } = {}) => zip([
  ...(includeSources ? [{ name: 'options/dataSources.xml', data: sourceXml(name) }] : []),
  ...(includeDrivers ? [{ name: 'options/databaseDrivers.xml', data: driverXml }] : []),
  ...(includeStyle ? [{ name: 'codestyles/Default.xml', data: '<code_scheme name="Default"><option name="OTHER_INDENT_OPTIONS"><value><option name="INDENT_SIZE" value="4"/></value></option></code_scheme>' }] : []),
]);

function state() {
  const values = new Map();
  let writes = 0, fail = false;
  return { values, get(key, fallback) { return values.get(key) ?? fallback; },
    async update(key, value) {
      if (fail) throw Error('synthetic persistent write failure');
      writes++;
      values.set(key, structuredClone(value));
    },
    setFail(value) { fail = value; }, writes: () => writes };
}

function scope(projectState, globalState) {
  const secrets = { async get() {}, async store() {}, async delete() {} };
  const build = storage => createConnectionProfiles({ state: storage, secrets,
    connect: async () => { throw Error('The ZIP must not connect to a database.'); },
    disconnect: async () => {}, getActiveProfile: () => null, isTrusted: () => true,
    createService: () => { throw Error('The ZIP must not open a database service.'); } });
  const project = build(projectState);
  const global = build(globalState);
  return createScopedConnectionProfiles({ project, global });
}

async function fixture(t, initialName, archiveOptions) {
  const parent = await fs.realpath(os.tmpdir());
  const scratch = await fs.mkdtemp(path.join(parent, 'rb-dg-zip-import-'));
  t.after(async () => {
    assert.equal(path.dirname(await fs.realpath(scratch)), parent);
    assert.match(path.basename(scratch), /^rb-dg-zip-import-/);
    await fs.rm(scratch, { recursive: true, force: true });
  });
  const file = path.join(scratch, 'settings.zip');
  await fs.writeFile(file, archive(initialName, archiveOptions));
  const globalStorage = state();
  const globalProfileState = createDataGripGlobalProfileState(globalStorage);
  const manager = scope(state(), globalProfileState);
  const vscode = { ConfigurationTarget: { Global: 1 },
    window: { showOpenDialog: async () => [{ fsPath: file }] },
    workspace: { getConfiguration: () => ({ inspect: () => ({ globalValue: undefined }),
      update: async () => { throw Error('Code style must stay unchanged.'); } }) } };
  const importer = createJetBrainsCodeStyleImport(vscode,
    { globalProfileState, getGlobalProfiles: () => manager });
  return { file, globalStorage, globalProfileState, manager, importer };
}

test('ZIP component Apply stores global sources and driver descriptions once, visible in another project', async t => {
  const f = await fixture(t, 'Imported MySQL');
  t.after(() => f.manager.dispose());
  const preview = await f.importer.chooseArchiveComponentsAndPreview();
  assert.deepEqual(preview.components.map(item => [item.id, item.supported]),
    [['global-data-sources', true], ['drivers', true]]);
  assert.equal(f.globalStorage.writes(), 0);
  const result = await f.importer.applyArchiveComponents(preview.token,
    ['global-data-sources', 'drivers']);
  assert.deepEqual(result, { count: 2, sources: 1, drivers: 1,
    components: ['global-data-sources', 'drivers'], restartRequired: false,
    requiresCredentials: true });
  assert.equal(f.globalStorage.writes(), 1);
  assert.equal(f.manager.list()[0].scope, 'global');
  assert.equal(f.manager.list()[0].profile.user, '');
  assert.equal(f.manager.list()[0].hasSavedPassword, false);
  await assert.rejects(f.manager.connect({ id: f.manager.list()[0].id }),
    /Enter the database user in this imported data source/);
  assert.deepEqual(f.globalProfileState.listDrivers().map(item => item.id), ['mysql.8']);
  const next = scope(state(), createDataGripGlobalProfileState(f.globalStorage));
  try {
    assert.deepEqual(next.list().map(row => [row.scope, row.profile.name]),
      [['global', 'Imported MySQL']]);
  } finally { await next.dispose(); }
});

test('data sources and driver descriptions can each be selected without the other component', async t => {
  const sourceOnly = await fixture(t, 'Source only', { includeDrivers: false });
  t.after(() => sourceOnly.manager.dispose());
  const sourcePreview = await sourceOnly.importer.chooseArchiveComponentsAndPreview();
  assert.deepEqual(sourcePreview.components.map(item => item.id), ['global-data-sources']);
  const sourceResult = await sourceOnly.importer.applyArchiveComponents(sourcePreview.token,
    ['global-data-sources']);
  assert.equal(sourceResult.sources, 1);
  assert.equal(sourceResult.drivers, 0);
  assert.deepEqual(sourceOnly.globalProfileState.listDrivers(), []);

  const driverOnly = await fixture(t, 'Unused source', { includeSources: false });
  t.after(() => driverOnly.manager.dispose());
  const driverPreview = await driverOnly.importer.chooseArchiveComponentsAndPreview();
  assert.deepEqual(driverPreview.components.map(item => item.id), ['drivers']);
  const driverResult = await driverOnly.importer.applyArchiveComponents(driverPreview.token,
    ['drivers']);
  assert.equal(driverResult.sources, 0);
  assert.equal(driverResult.drivers, 1);
  assert.equal(driverResult.requiresCredentials, false);
  assert.deepEqual(driverOnly.manager.list(), []);
  assert.deepEqual(driverOnly.globalProfileState.listDrivers().map(item => item.id), ['mysql.8']);
});

test('malformed Code Style remains unavailable while a valid database ZIP component can apply', async t => {
  const f = await fixture(t, 'Style independent');
  t.after(() => f.manager.dispose());
  await fs.writeFile(f.file, zip([
    { name: 'codestyles/Default.xml', data: '<code_scheme><option>' },
    { name: 'options/dataSources.xml', data: sourceXml('Style independent') },
  ]));
  const preview = await f.importer.chooseArchiveComponentsAndPreview();
  assert.deepEqual(preview.components.map(item => [item.id, item.supported]),
    [['code-style', false], ['global-data-sources', true]]);
  assert.match(preview.components[0].note, /Code Style XML is invalid or unsupported/);
  await assert.rejects(f.importer.applyArchiveComponents(preview.token, ['code-style']),
    /supported component/);
  assert.equal(f.globalStorage.writes(), 0);
  const applied = await f.importer.applyArchiveComponents(preview.token, ['global-data-sources']);
  assert.equal(applied.sources, 1);
  assert.equal(f.globalStorage.writes(), 1);
  assert.deepEqual(f.manager.list().map(row => row.profile.name), ['Style independent']);
});

test('component preview discloses skipped provider and driver file without importing them', async t => {
  const f = await fixture(t, 'Supported MySQL');
  t.after(() => f.manager.dispose());
  const unsupported = '<data-source source="GLOBAL" name="Skipped PostgreSQL">' +
    '<driver-ref>postgresql</driver-ref>' +
    '<jdbc-url>jdbc:postgresql://localhost:5432/sample</jdbc-url></data-source>';
  await fs.writeFile(f.file, zip([
    { name: 'options/dataSources.xml', data: sourceXml('Supported MySQL').replace(
      '</component>', unsupported + '</component>') },
    { name: 'options/databaseDrivers.xml', data: driverXml },
    { name: 'jdbc-drivers/custom.jar', data: 'not executable by this import' },
  ]));
  const preview = await f.importer.chooseArchiveComponentsAndPreview();
  const sources = preview.components.find(item => item.id === 'global-data-sources');
  const drivers = preview.components.find(item => item.id === 'drivers');
  assert.match(sources.note, /1 skipped: Only credential-free MySQL\/MariaDB/);
  assert.match(drivers.note, /1 skipped: Driver files inside the ZIP are not extracted/);
  await f.importer.applyArchiveComponents(preview.token, ['global-data-sources']);
  assert.deepEqual(f.manager.list().map(item => item.profile.name), ['Supported MySQL']);
  assert.deepEqual(f.globalProfileState.listDrivers(), []);
});

test('Cancel, changed ZIP and project-name collision leave global data unchanged', async t => {
  const f = await fixture(t, 'Imported MySQL');
  t.after(() => f.manager.dispose());
  const cancelled = await f.importer.chooseArchiveComponentsAndPreview();
  assert.equal(f.importer.cancel(cancelled.token), true);
  await assert.rejects(f.importer.applyArchiveComponents(cancelled.token,
    ['global-data-sources']), /expired/);
  const stale = await f.importer.chooseArchiveComponentsAndPreview();
  await fs.writeFile(f.file, archive('New Name'));
  await assert.rejects(f.importer.applyArchiveComponents(stale.token,
    ['global-data-sources']), /changed after the preview/);
  assert.equal(f.globalStorage.writes(), 0);
  await fs.writeFile(f.file, archive('Imported MySQL'));
  const project = f.manager.importProfiles({ format: 'RocketbrainConnectionProfiles',
    version: 1, credentialsIncluded: false, profiles: [{ name: 'Imported MySQL',
      group: 'Examples', host: '127.0.0.1', port: 3306, user: 'local', database: 'sample' }] });
  await project;
  const conflict = await f.importer.chooseArchiveComponentsAndPreview();
  await assert.rejects(f.importer.applyArchiveComponents(conflict.token,
    ['global-data-sources']), /already uses an imported name/);
  assert.equal(f.globalStorage.writes(), 0);
});

test('failed global write and mixed Code Style selection never partially apply', async t => {
  const f = await fixture(t, 'Imported MySQL', { includeStyle: true });
  t.after(() => f.manager.dispose());
  const mixed = await f.importer.chooseArchiveComponentsAndPreview();
  assert.ok(mixed.components.some(item => item.id === 'code-style' && item.supported));
  await assert.rejects(f.importer.applyArchiveComponents(mixed.token,
    ['code-style', 'global-data-sources']), /separately/);
  assert.equal(f.globalStorage.writes(), 0);
  const preview = await f.importer.chooseArchiveComponentsAndPreview();
  f.globalStorage.setFail(true);
  await assert.rejects(f.importer.applyArchiveComponents(preview.token,
    ['global-data-sources', 'drivers']), /could not be saved|synthetic/);
  assert.equal(f.globalStorage.writes(), 0);
  assert.deepEqual(f.globalProfileState.listDrivers(), []);
  assert.deepEqual(f.manager.list(), []);
});
