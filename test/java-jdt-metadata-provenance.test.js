'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { hasEclipseMetadata, inspectEclipseMetadata, jdtMetadataKey, beginJdtGeneratedMetadata,
  completeJdtGeneratedMetadata, validJdtGeneratedMetadata,
  refreshJdtGeneratedMetadata, reviewSettingsOnlyMaven,
  createSettingsOnlyMavenBackup, validSettingsOnlyMavenBackup } = require('../src/java/eclipse-isolated-model');

const projectXml = '<projectDescription><name>app</name><buildSpec>' +
  '<buildCommand><name>org.eclipse.jdt.core.javabuilder</name></buildCommand>' +
  '<buildCommand><name>org.eclipse.m2e.core.maven2Builder</name></buildCommand>' +
  '</buildSpec><natures><nature>org.eclipse.jdt.core.javanature</nature>' +
  '<nature>org.eclipse.m2e.core.maven2Nature</nature></natures></projectDescription>';
const classpathXml = '<classpath><classpathentry kind="src" path="src/main/java">' +
  '<attributes><attribute name="maven.pomderived" value="true"/></attributes>' +
  '</classpathentry></classpath>';

function fixture(t) {
  const base = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'rb-jdt-metadata-')));
  t.after(() => {
    assert.equal(path.dirname(base), fs.realpathSync.native(os.tmpdir()));
    assert.match(path.basename(base), /^rb-jdt-metadata-/);
    fs.rmSync(base, { recursive: true, force: true });
  });
  const root = path.join(base, 'maven');
  fs.mkdirSync(path.join(root, 'src', 'main', 'java'), { recursive: true });
  fs.writeFileSync(path.join(root, 'pom.xml'), '<project><modelVersion>4.0.0</modelVersion></project>');
  return { base, root };
}

function writeJdtMetadata(root) {
  fs.writeFileSync(path.join(root, '.project'), projectXml);
  fs.writeFileSync(path.join(root, '.classpath'), classpathXml);
  fs.mkdirSync(path.join(root, '.settings'));
  fs.writeFileSync(path.join(root, '.settings', 'org.eclipse.jdt.core.prefs'), 'eclipse.preferences.version=1\n');
}

test('a plain Maven project records JDT-created metadata and reopens without Eclipse review', t => {
  const { root } = fixture(t);
  const before = beginJdtGeneratedMetadata([root]);
  assert.equal(before.phase, 'pending');
  assert.equal(before.files.length, 0);
  const key = jdtMetadataKey([root]);
  assert.match(key, /^rocketbrain\.jdtGeneratedMetadata\.v1\.[a-f0-9]{64}$/);
  writeJdtMetadata(root);
  assert.equal(hasEclipseMetadata([root]), true);
  const saved = completeJdtGeneratedMetadata(before, [root]);
  assert.equal(saved.phase, 'verified');
  assert.deepEqual(saved.files.map(file => path.basename(file.path)), ['.classpath', '.project']);
  assert.deepEqual(saved.createdSettings, [path.join(root, '.settings')]);
  const reopened = JSON.parse(JSON.stringify(saved));
  assert.equal(validJdtGeneratedMetadata(reopened, [root], true), true);
  assert.equal(validJdtGeneratedMetadata(reopened, [root], false), false);
  assert.equal(validJdtGeneratedMetadata(reopened, [path.join(root, 'src')], true), false);
  assert.equal(beginJdtGeneratedMetadata([root]), null,
    'a second session must not create new provenance over existing metadata');
  fs.appendFileSync(path.join(root, '.classpath'), '\n<!-- importer update -->');
  assert.equal(validJdtGeneratedMetadata(reopened, [root], true), false);
  assert.equal(refreshJdtGeneratedMetadata(reopened, [root], true), null,
    'user-edited generated metadata must not be blessed by a later JDT stop');
});

test('genuine pre-existing Eclipse metadata and changed paths cannot gain JDT provenance', t => {
  const { base, root } = fixture(t);
  writeJdtMetadata(root);
  assert.equal(beginJdtGeneratedMetadata([root]), null);
  assert.equal(validJdtGeneratedMetadata(undefined, [root], true), false);
  const replacement = path.join(base, 'replacement');
  fs.mkdirSync(replacement);
  fs.writeFileSync(path.join(replacement, 'pom.xml'), '<project/>');
  const before = beginJdtGeneratedMetadata([replacement]);
  fs.writeFileSync(path.join(replacement, '.project'), projectXml);
  fs.writeFileSync(path.join(replacement, '.classpath'), '<classpath/>');
  assert.equal(completeJdtGeneratedMetadata(before, [replacement]), null,
    'unrecognized Eclipse classpath content is never marked as app generated');
  assert.equal(hasEclipseMetadata([replacement]), true);
});

test('a new Eclipse project next to a recorded Maven module invalidates its provenance', t => {
  const { root } = fixture(t);
  const child = path.join(root, 'module');
  fs.mkdirSync(child);
  fs.writeFileSync(path.join(child, 'pom.xml'), '<project/>');
  const before = beginJdtGeneratedMetadata([root]);
  writeJdtMetadata(child);
  const saved = completeJdtGeneratedMetadata(before, [root]);
  assert.ok(saved);
  const foreign = path.join(root, 'services', 'api', 'foreign');
  fs.mkdirSync(foreign, { recursive: true });
  fs.writeFileSync(path.join(foreign, '.project'), '<projectDescription><name>foreign</name></projectDescription>');
  assert.equal(hasEclipseMetadata([root]), true, 'nested Eclipse metadata remains in the review scope');
  assert.equal(validJdtGeneratedMetadata(saved, [root], true), false);
  assert.equal(refreshJdtGeneratedMetadata(saved, [root], true), null);
});

test('unrelated linked resources do not masquerade as an Eclipse project', t => {
  const { base, root } = fixture(t);
  const docs = path.join(base, 'external-docs'), link = path.join(root, 'docs');
  fs.mkdirSync(docs);
  try { fs.symlinkSync(docs, link, process.platform === 'win32' ? 'junction' : 'dir'); }
  catch (error) {
    if (['EPERM', 'EACCES', 'ENOTSUP'].includes(error.code)) { t.skip('Symlink creation is unavailable.'); return; }
    throw error;
  }
  assert.equal(hasEclipseMetadata([root]), false);
  assert.equal(inspectEclipseMetadata([root]).incomplete, true);
  const pending = beginJdtGeneratedMetadata([root]);
  assert.ok(pending, 'an inspected linked resource can be fingerprinted');
  writeJdtMetadata(root);
  const verified = completeJdtGeneratedMetadata(pending, [root]);
  assert.equal(validJdtGeneratedMetadata(verified, [root], true), true);
  fs.writeFileSync(path.join(docs, '.project'), projectXml);
  assert.equal(validJdtGeneratedMetadata(verified, [root], true), false,
    'new Eclipse metadata under a linked resource invalidates provenance');
});

test('a linked child containing an Eclipse project still requires review', t => {
  const { base, root } = fixture(t);
  const external = path.join(base, 'linked-eclipse'), link = path.join(root, 'linked-module');
  fs.mkdirSync(external);
  fs.writeFileSync(path.join(external, '.project'), projectXml);
  try { fs.symlinkSync(external, link, process.platform === 'win32' ? 'junction' : 'dir'); }
  catch (error) {
    if (['EPERM', 'EACCES', 'ENOTSUP'].includes(error.code)) { t.skip('Symlink creation is unavailable.'); return; }
    throw error;
  }
  assert.equal(inspectEclipseMetadata([root]).present, true);
  assert.equal(hasEclipseMetadata([root]), true);
  assert.equal(beginJdtGeneratedMetadata([root]), null);
});

test('an unreadable nested directory reports unsafe scan uncertainty', t => {
  const { root } = fixture(t);
  const readdir = fs.readdirSync, unreadable = path.join(root, 'src');
  fs.readdirSync = (directory, options) => {
    if (directory === unreadable) throw Object.assign(Error('access denied'), { code: 'EACCES' });
    return readdir(directory, options);
  };
  try {
    const result = inspectEclipseMetadata([root]);
    assert.equal(result.present, false);
    assert.equal(result.incomplete, true);
    assert.equal(result.unsafe, true);
    assert.equal(beginJdtGeneratedMetadata([root]), null);
  } finally { fs.readdirSync = readdir; }
});

test('generated Eclipse settings are fingerprinted and pre-existing settings require review', t => {
  const { base, root } = fixture(t);
  fs.mkdirSync(path.join(root, '.settings'));
  fs.writeFileSync(path.join(root, '.settings', 'user.prefs'), 'user=true\n');
  assert.equal(hasEclipseMetadata([root]), true,
    'settings-only Eclipse metadata must stop automatic JDT import');
  assert.equal(beginJdtGeneratedMetadata([root]), null,
    'pre-existing Eclipse settings cannot be attributed to JDT');
  const other = path.join(base, 'other');
  fs.mkdirSync(other);
  fs.writeFileSync(path.join(other, 'pom.xml'), '<project/>');
  const pending = beginJdtGeneratedMetadata([other]);
  writeJdtMetadata(other);
  const verified = completeJdtGeneratedMetadata(pending, [other]);
  assert.equal(validJdtGeneratedMetadata(verified, [other], true), true);
  fs.writeFileSync(path.join(other, '.settings', 'org.eclipse.jdt.core.prefs'), 'user=changed\n');
  assert.equal(validJdtGeneratedMetadata(verified, [other], true), false);
  assert.equal(refreshJdtGeneratedMetadata(verified, [other], true), null);
});

test('reviewed Maven settings get an intact backup and changed originals require another review', t => {
  const { base, root } = fixture(t);
  const settings = path.join(root, '.settings');
  fs.mkdirSync(settings);
  fs.writeFileSync(path.join(settings, 'user.prefs'), 'user=true\n');
  const storage = path.join(base, 'backups');
  assert.equal(reviewSettingsOnlyMaven(root).count, 1);
  const approved = createSettingsOnlyMavenBackup(root, storage);
  assert.equal(validSettingsOnlyMavenBackup(approved, root, storage), true);
  assert.equal(fs.readFileSync(path.join(approved.backupRoot, '.settings', 'user.prefs'), 'utf8'),
    'user=true\n');
  assert.equal(validSettingsOnlyMavenBackup({ ...approved, backupFiles: [] }, root, storage), false,
    'a truncated backup manifest cannot claim the reviewed settings');
  fs.writeFileSync(path.join(approved.backupRoot, '.settings', 'user.prefs'), 'tampered\n');
  assert.equal(validSettingsOnlyMavenBackup(approved, root, storage), false,
    'corrupt backup bytes cannot authorize Java import');
  fs.writeFileSync(path.join(settings, 'user.prefs'), 'user=changed\n');
  assert.equal(validSettingsOnlyMavenBackup(approved, root, storage), false);
  fs.writeFileSync(path.join(root, '.project'), projectXml);
  fs.writeFileSync(path.join(root, '.classpath'), classpathXml);
  const reviewedAgain = createSettingsOnlyMavenBackup(root, storage);
  assert.equal(reviewedAgain.backupFiles.length, 3,
    'explicit re-review backs up settings, .project, and .classpath');
  assert.equal(validSettingsOnlyMavenBackup(reviewedAgain, root, storage), true);
});

test('a linked backup parent cannot redirect reviewed settings into the project', t => {
  const { base, root } = fixture(t);
  fs.mkdirSync(path.join(root, '.settings'));
  fs.writeFileSync(path.join(root, '.settings', 'user.prefs'), 'user=true\n');
  const storage = path.join(base, 'storage'), redirected = path.join(root, 'redirected');
  fs.mkdirSync(storage);
  fs.mkdirSync(redirected);
  try { fs.symlinkSync(redirected, path.join(storage, 'settings-only-maven-backups'),
    process.platform === 'win32' ? 'junction' : 'dir'); }
  catch (error) {
    if (['EPERM', 'EACCES', 'ENOTSUP'].includes(error.code)) { t.skip('Symlink creation is unavailable.'); return; }
    throw error;
  }
  assert.throws(() => createSettingsOnlyMavenBackup(root, storage), /linked directory/);
  assert.deepEqual(fs.readdirSync(redirected), [], 'backup bytes never reached the linked project path');
});

test('a pom-only Maven aggregator can retain JDT project metadata without a classpath', t => {
  const { root } = fixture(t);
  fs.writeFileSync(path.join(root, 'pom.xml'), '<project><packaging>pom</packaging></project>');
  const pending = beginJdtGeneratedMetadata([root]);
  fs.writeFileSync(path.join(root, '.project'), projectXml);
  const verified = completeJdtGeneratedMetadata(pending, [root]);
  assert.deepEqual(verified.files.map(file => path.basename(file.path)), ['.project']);
  assert.equal(validJdtGeneratedMetadata(verified, [root], true), true);
});

test('Windows short and long spellings of the same physical Maven root share provenance', t => {
  const { base, root } = fixture(t);
  const aliasRoot = path.join(os.tmpdir(), path.basename(base), 'maven');
  const canonical = fs.realpathSync.native(aliasRoot);
  if (process.platform !== 'win32' || path.normalize(aliasRoot).toLowerCase() ===
      path.normalize(canonical).toLowerCase()) {
    t.skip('The test host has no distinct short-path alias.');
    return;
  }
  assert.equal(jdtMetadataKey([aliasRoot]), jdtMetadataKey([canonical]));
  const pending = beginJdtGeneratedMetadata([aliasRoot]);
  writeJdtMetadata(root);
  const verified = completeJdtGeneratedMetadata(pending, [canonical]);
  assert.equal(validJdtGeneratedMetadata(verified, [aliasRoot], true), true);
});

test('a simulated Windows 8.3 alias canonicalizes the provenance key and snapshot', t => {
  const { base, root } = fixture(t);
  const alias = path.join(base, 'RUNNER~1');
  const native = fs.realpathSync.native, lstat = fs.lstatSync;
  fs.realpathSync.native = location => path.resolve(location) === alias ? root : native(location);
  fs.lstatSync = location => path.resolve(location) === alias ? lstat(root) : lstat(location);
  try {
    assert.equal(jdtMetadataKey([alias]), jdtMetadataKey([root]));
    const pending = beginJdtGeneratedMetadata([alias]);
    assert.ok(pending);
    writeJdtMetadata(root);
    const verified = completeJdtGeneratedMetadata(pending, [root]);
    assert.equal(validJdtGeneratedMetadata(verified, [alias], true), true);
  } finally {
    fs.realpathSync.native = native;
    fs.lstatSync = lstat;
  }
});

test('a project that is opened through a link has the metadata of the folder that it leads to', t => {
  const { base, root } = fixture(t);
  const link = path.join(base, 'linked-root');
  try { fs.symlinkSync(root, link, process.platform === 'win32' ? 'junction' : 'dir'); }
  catch (error) {
    if (['EPERM', 'EACCES', 'ENOTSUP'].includes(error.code)) { t.skip('Symlink creation is unavailable.'); return; }
    throw error;
  }
  assert.equal(jdtMetadataKey([link]), jdtMetadataKey([root]));
  assert.deepEqual(inspectEclipseMetadata([link]), inspectEclipseMetadata([root]));
  assert.equal(inspectEclipseMetadata([link]).unsafe, false);
  const pending = beginJdtGeneratedMetadata([link]);
  writeJdtMetadata(root);
  const verified = completeJdtGeneratedMetadata(pending, [link]);
  assert.equal(validJdtGeneratedMetadata(verified, [root], true), true);
  assert.equal(validJdtGeneratedMetadata(verified, [link], true), true);
  assert.equal(inspectEclipseMetadata([link]).present, true, 'the metadata behind the link is seen');
  // The same link to another folder is another project.
  const other = path.join(base, 'other');
  fs.mkdirSync(other); fs.rmSync(link, { recursive: true }); fs.symlinkSync(other, link, process.platform === 'win32' ? 'junction' : 'dir');
  assert.equal(fs.existsSync(path.join(root, '.project')), true);
  assert.notEqual(jdtMetadataKey([link]), jdtMetadataKey([root]));
  assert.equal(validJdtGeneratedMetadata(verified, [link], true), false);
});
