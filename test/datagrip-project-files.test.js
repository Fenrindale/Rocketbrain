'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { parseDataSources, inspectForest } = require('../src/db/datagrip-project-files');
const { createDataGripProjectProfileState } = require('../src/db/datagrip-project-profile-state');
const { normalizeProfile } = require('../src/db/connection-profiles');

const id = number => `00000000-0000-4000-8000-${String(number).padStart(12, '0')}`;
const source = (number, name, url, driver = 'mysql.8', group = '') =>
  `<data-source source="LOCAL" name="${name}" group="${group}" uuid="${id(number)}">` +
  `<driver-ref>${driver}</driver-ref><jdbc-url>${url}</jdbc-url>` +
  '<user-name>dev</user-name><secret-storage>master_key</secret-storage></data-source>';
const document = (...rows) => Buffer.from('<?xml version="1.0" encoding="UTF-8"?>' +
  '<project version="4"><component name="DataSourceManagerImpl" format="xml">' +
  rows.join('') + '</component></project>');

test('a copied DataGrip project restores two password-free MySQL/MariaDB profiles across profiles and paths', async t => {
  const parent = await fs.mkdtemp(path.join(os.tmpdir(), 'rb-datagrip-project-'));
  t.after(() => fs.rm(parent, { recursive: true, force: true }));
  const project = path.join(parent, 'project');
  await fs.mkdir(path.join(project, '.idea'), { recursive: true });
  const xml = document(
    source(1, 'Orders', 'jdbc:mysql://127.0.0.1:3306/orders', 'mysql.8', 'Production'),
    source(2, 'Analytics', 'jdbc:mariadb://localhost:3307/analytics', 'mariadb', 'Reporting'),
    source(3, 'Other', 'jdbc:postgresql://localhost:5432/app', 'postgresql')
  );
  const sourcePath = path.join(project, '.idea', 'dataSources.xml');
  await fs.writeFile(sourcePath, xml);
  await fs.writeFile(path.join(project, '.idea', 'db-forest-config.xml'),
    '<project version="4"><component name="DbForestConfig" /></project>');
  const markers = new Map();
  const workspaceState = { get: key => markers.get(key),
    async update(key, value) { markers.set(key, value); } };
  const storageDirectory = path.join(parent, 'storage');
  const state = await createDataGripProjectProfileState({ projectRoot: project,
    storageDirectory, workspaceState });
  assert.deepEqual(state.sourceImport, { imported: 2, skipped: 1, forestPresent: true });
  const profiles = state.get('rocketbrain.database.profiles.v1');
  assert.deepEqual(profiles.map(item => [item.profile.name, item.profile.group,
    item.profile.provider, item.rememberPassword]), [
    ['Orders', 'Production', 'mysql', false],
    ['Analytics', 'Reporting', 'mariadb', false]
  ]);
  assert.deepEqual(await fs.readFile(sourcePath), xml);
  assert.doesNotMatch(await fs.readFile(state.recordPath, 'utf8'), /master_key|password|jdbc-url/u);
  const reopened = await createDataGripProjectProfileState({ projectRoot: project,
    storageDirectory, workspaceState });
  assert.equal(reopened.sourceImport, null);
  assert.deepEqual(reopened.get('rocketbrain.database.profiles.v1'), profiles);
  const moved = path.join(parent, 'moved');
  await fs.rename(project, moved);
  const relocated = await createDataGripProjectProfileState({ projectRoot: moved,
    storageDirectory, workspaceState });
  assert.notEqual(relocated.scopeId, state.scopeId);
  assert.equal(relocated.sourceImport.imported, 2);
  assert.deepEqual(relocated.get('rocketbrain.database.profiles.v1').map(item => item.profile.id),
    profiles.map(item => item.profile.id));
  const freshProfile = await createDataGripProjectProfileState({ projectRoot: moved,
    storageDirectory: path.join(parent, 'other-storage'),
    workspaceState: { get() {}, async update() {} } });
  assert.equal(freshProfile.sourceImport.imported, 2);
  assert.notEqual(freshProfile.recordPath, relocated.recordPath);
  assert.deepEqual(freshProfile.get('rocketbrain.database.profiles.v1'),
    relocated.get('rocketbrain.database.profiles.v1'));
});

test('DataGrip XML rejects malformed, duplicate, oversized and linked source metadata before writing records', async t => {
  const parent = await fs.mkdtemp(path.join(os.tmpdir(), 'rb-datagrip-project-invalid-'));
  t.after(() => fs.rm(parent, { recursive: true, force: true }));
  const project = path.join(parent, 'project'), idea = path.join(project, '.idea');
  await fs.mkdir(idea, { recursive: true });
  const storageDirectory = path.join(parent, 'storage');
  const workspaceState = { get() {}, async update() {} };
  for (const invalid of [
    Buffer.from('<project><component>'),
    Buffer.from('<!DOCTYPE project [<!ENTITY leak SYSTEM "file:///secret">]><project/>'),
    document(source(1, 'A', 'jdbc:mysql://localhost:3306/a'),
      source(1, 'B', 'jdbc:mysql://localhost:3306/b')),
    Buffer.alloc(1024 * 1024 + 1, 65)
  ]) {
    await fs.writeFile(path.join(idea, 'dataSources.xml'), invalid);
    await assert.rejects(createDataGripProjectProfileState({ projectRoot: project,
      storageDirectory, workspaceState }), /DataGrip|XML|data source/i);
    const storageFiles = await fs.readdir(path.join(storageDirectory, 'datagrip-project-sources'));
    assert.equal(storageFiles.filter(name => name.endsWith('.json')).length, 0);
  }
  await fs.writeFile(path.join(idea, 'dataSources.xml'), document(
    source(2, 'Safe', 'jdbc:mysql://localhost:3306/safe')));
  const sourcePath = path.join(idea, 'dataSources.xml');
  const physicalSourcePath = await fs.realpath(sourcePath);
  let linkedSourceObserved = false;
  const linkedFileSystem = { ...fs, async lstat(value) {
    const result = await fs.lstat(value);
    const physicalValue = await fs.realpath(value);
    const sameFile = process.platform === 'win32'
      ? physicalValue.toLowerCase() === physicalSourcePath.toLowerCase()
      : physicalValue === physicalSourcePath;
    if (sameFile) {
      linkedSourceObserved = true;
      return { ...result, isFile: () => true, isSymbolicLink: () => true };
    }
    return result;
  } };
  await assert.rejects(createDataGripProjectProfileState({ projectRoot: project,
    storageDirectory, workspaceState, fileSystem: linkedFileSystem }), /physical file/i);
  assert.equal(linkedSourceObserved, true);
});

test('legacy and existing Rocketbrain records take precedence over matching DataGrip XML sources', async t => {
  const parent = await fs.mkdtemp(path.join(os.tmpdir(), 'rb-datagrip-project-merge-'));
  t.after(() => fs.rm(parent, { recursive: true, force: true }));
  const projectRoot = path.join(parent, 'project');
  await fs.mkdir(path.join(projectRoot, '.idea'), { recursive: true });
  const xmlPath = path.join(projectRoot, '.idea', 'dataSources.xml');
  await fs.writeFile(xmlPath, document(
    source(1, 'XML conflict', 'jdbc:mysql://localhost:3306/xml'),
    source(2, 'XML new', 'jdbc:mariadb://localhost:3306/new', 'mariadb')));
  const legacy = normalizeProfile({ id: id(1), name: 'Retained', group: 'Legacy',
    host: 'localhost', port: 3306, user: 'dev', database: 'legacy',
    provider: 'mysql', tls: { mode: 'disabled' } });
  const saved = new Map([['rocketbrain.database.profiles.v1',
    [{ profile: legacy, revision: 1, rememberPassword: false }]]]);
  const workspaceState = { get: key => saved.get(key),
    async update(key, value) { saved.set(key, value); } };
  const settings = { projectRoot, storageDirectory: path.join(parent, 'storage'), workspaceState };
  const first = await createDataGripProjectProfileState(settings);
  assert.deepEqual(first.sourceImport, { imported: 1, skipped: 1, forestPresent: false });
  assert.deepEqual(first.get('rocketbrain.database.profiles.v1').map(item => item.profile.name),
    ['Retained', 'XML new']);
  await fs.writeFile(xmlPath, document(source(3, 'Later XML',
    'jdbc:mysql://localhost:3306/later')));
  const reopened = await createDataGripProjectProfileState(settings);
  assert.equal(reopened.sourceImport, null);
  assert.deepEqual(reopened.get('rocketbrain.database.profiles.v1').map(item => item.profile.name),
    ['Retained', 'XML new']);
  await fs.writeFile(xmlPath, '<project><broken>');
  const reopenedAfterXmlEdit = await createDataGripProjectProfileState(settings);
  assert.equal(reopenedAfterXmlEdit.sourceImport, null);
  assert.deepEqual(reopenedAfterXmlEdit.get('rocketbrain.database.profiles.v1'),
    reopened.get('rocketbrain.database.profiles.v1'));
});

test('only exact, credential-free single-endpoint JDBC URLs become usable profiles', () => {
  const parsed = parseDataSources(document(
    source(1, 'Valid', 'jdbc:mysql://localhost:3306/app'),
    source(2, 'URL password', 'jdbc:mysql://name:pass@localhost:3306/app'),
    source(3, 'URL options', 'jdbc:mysql://localhost:3306/app?useSSL=false'),
    source(4, 'Other', 'jdbc:postgresql://localhost:5432/app', 'postgresql'),
    source(5, 'Read only', 'jdbc:mysql://localhost:3306/app')
      .replace('</data-source>', '<read-only>true</read-only></data-source>')
  ));
  assert.deepEqual(parsed.profiles.map(item => item.name), ['Valid']);
  assert.equal(parsed.skipped, 4);
  assert.throws(() => inspectForest(Buffer.from('<!DOCTYPE project><project />')), /document type/);
});

test('a new DataGrip data source without a user and with the default working directory imports unconfigured', () => {
  const xml = '<?xml version="1.0" encoding="UTF-8"?>\n<project version="4">\n' +
    '  <component name="DataSourceManagerImpl" format="xml" multifile-model="true">\n' +
    '    <data-source source="LOCAL" name="observe@localhost" uuid="6f0c2b7e-3d1a-4c55-9a51-0b6c2f1d7e01">\n' +
    '      <driver-ref>mysql.8</driver-ref>\n      <synchronize>true</synchronize>\n' +
    '      <jdbc-driver>com.mysql.cj.jdbc.Driver</jdbc-driver>\n' +
    '      <jdbc-url>jdbc:mysql://127.0.0.1:3306</jdbc-url>\n' +
    '      <working-dir>$ProjectFileDir$</working-dir>\n    </data-source>\n  </component>\n</project>\n';
  const parsed = parseDataSources(Buffer.from(xml));
  assert.equal(parsed.skipped, 0);
  assert.deepEqual(parsed.profiles.map(item => [item.name, item.host, item.port, item.user]),
    [['observe@localhost', '127.0.0.1', 3306, '']]);
  const otherDirectory = parseDataSources(Buffer.from(xml.replace('$ProjectFileDir$', 'C:/elsewhere')));
  assert.equal(otherDirectory.profiles.length, 0);
  assert.equal(otherDirectory.skipped, 1);
});
