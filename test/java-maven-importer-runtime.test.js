'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { resolveMavenImporterRuntime, parseMavenImporterVmOptions } =
  require('../src/java/maven-importer-runtime');
const { doubtOldIndexes, dropOldIndexes, jdtLaunchArguments, resolveLaunch } = require('../src/java/runtime');
const { createFixtureSet } = require('../scripts/create-public-import-fixtures');

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-importer-runtime-'));
  t.after(() => {
    assert.equal(path.dirname(root), os.tmpdir());
    assert.match(path.basename(root), /^rb-importer-runtime-/);
    fs.rmSync(root, { recursive: true, force: true });
  });
  const jdk = name => {
    const home = path.join(root, name);
    fs.mkdirSync(path.join(home, 'bin'), { recursive: true });
    fs.writeFileSync(path.join(home, 'release'), 'JAVA_VERSION="25.0.1"\nIMPLEMENTOR="Eclipse Adoptium"\n');
    fs.writeFileSync(path.join(home, 'bin', process.platform === 'win32' ? 'java.exe' : 'java'), 'fixture');
    return home;
  };
  return { root, jdk };
}

test('importer selection is independent of project and Runner JDK choices', t => {
  const f = fixture(t), engine = f.jdk('engine'), project = f.jdk('project'), custom = f.jdk('custom');
  const projectJdks = [{ name: 'JavaSE-25', path: project, default: true }];
  assert.equal(resolveMavenImporterRuntime({ engineJavaHome: engine,
    projectJdks, source: 'engine' }).javaHome, engine);
  assert.equal(resolveMavenImporterRuntime({ engineJavaHome: engine,
    projectJdks, source: 'project-default' }).javaHome, project);
  assert.equal(resolveMavenImporterRuntime({ engineJavaHome: engine,
    projectJdks, source: 'environment', environment: { JAVA_HOME: custom } }).javaHome, custom);
  assert.equal(resolveMavenImporterRuntime({ engineJavaHome: engine,
    projectJdks, source: 'custom', customJavaHome: custom }).javaHome, custom);
  assert.throws(() => resolveMavenImporterRuntime({ engineJavaHome: engine,
    projectJdks: [], source: 'project-default' }), /exactly one default/);
  assert.throws(() => resolveMavenImporterRuntime({ engineJavaHome: engine,
    source: 'environment', environment: {} }), /JAVA_HOME/);
  assert.throws(() => resolveMavenImporterRuntime({ engineJavaHome: engine,
    source: 'custom', customJavaHome: path.join(f.root, 'missing') }), /ENOENT|not found/);
});

test('unsupported JDK and VM options block before JDT launch', t => {
  const f = fixture(t), engine = f.jdk('engine');
  const old = f.jdk('old');
  fs.writeFileSync(path.join(old, 'release'), 'JAVA_VERSION="17.0.12"\n');
  assert.throws(() => resolveMavenImporterRuntime({ engineJavaHome: engine,
    source: 'custom', customJavaHome: old }), /JDK 25 or newer/);
  assert.deepEqual(parseMavenImporterVmOptions('-Xmx768m -Xms256m -Dspring.profiles.active="dev local"'),
    ['-Xmx768m', '-Xms256m', '-Dspring.profiles.active=dev local']);
  for (const options of ['-javaagent:evil.jar', '-Declipse.application=other', '-Xmx512m -Xmx1G',
    '-Djava.home=/tmp', '-DaccessToken=fixture-only', '-Dtest=ok\n-Dother=bad', '-Xmx', '"-Dfoo=unclosed',
    '-Xmx0g', '-Xms2g -Xmx1g']) {
    assert.throws(() => parseMavenImporterVmOptions(options),
      /unsupported|duplicate|one bounded line|unmatched|between 1 MiB|initial heap/);
  }
});

test('indexes that were saved too early are read again once, and new ones are saved at once', t => {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'rocketbrain-index-')); t.after(() => fs.rmSync(data, { recursive: true, force: true }));
  const folder = path.join(data, '.metadata', '.plugins', 'org.eclipse.jdt.core'), year = name => fs.statSync(path.join(folder, name)).mtime.getUTCFullYear(), now = new Date().getUTCFullYear();
  fs.mkdirSync(folder, { recursive: true });
  for (const name of ['860412487.index', 'savedIndexNames.txt']) fs.writeFileSync(path.join(folder, name), 'x');
  assert.equal(doubtOldIndexes(data), 1); assert.deepEqual([year('860412487.index'), year('savedIndexNames.txt')], [2000, now]);
  fs.writeFileSync(path.join(folder, '860412487.index'), 'y');
  assert.equal(doubtOldIndexes(data), 0); assert.equal(year('860412487.index'), now);
  // An engine that had no time to save its state misses the files made in the meantime. Only source files can be such.
  const resources = path.join(data, '.metadata', '.plugins', 'org.eclipse.core.resources'), index = (name, text) => fs.writeFileSync(path.join(folder, name), Buffer.from(`\0\x17INDEX VERSION 1.134\0${text}`, 'latin1'));
  index('1.index', 'J\0\x1csrc/main/java/lib/Lib.java\x04\0'); index('2.index', 'f\0:java.base|com/sun/crypto/AEADBufferedStream.class\x04'); index('3.index', 'B\0org/junit/Test.class\x04\0x.java');
  assert.equal(doubtOldIndexes(data), 0); fs.mkdirSync(resources); fs.writeFileSync(path.join(resources, '0.snap'), '');
  assert.equal(doubtOldIndexes(data), 1); assert.deepEqual(['1.index', '2.index', '3.index', '860412487.index'].map(year), [2000, now, now, now]);
  const fresh = path.join(data, 'fresh'); fs.mkdirSync(fresh);
  assert.equal(doubtOldIndexes(fresh), 0); assert.deepEqual(fs.readdirSync(fresh), ['.rocketbrain-index-dates']);
  assert.ok(jdtLaunchArguments({ launcher: 'l', configuration: 'c', data: 'd' }).includes('-Djdt.core.indexManager.notifyIdleWait=-1'));
});

test('public Maven reactor JDT launch uses selected importer JVM and options', t => {
  const f = fixture(t), engine = f.jdk('engine'), importer = f.jdk('importer');
  const fixtureRoot = path.join(f.root, 'public', 'inputs');
  createFixtureSet(fixtureRoot);
  assert.equal(fs.existsSync(path.join(fixtureRoot, 'maven-reactor', 'reference', 'reactor', 'pom.xml')), true);
  const server = path.join(f.root, 'jdt');
  fs.mkdirSync(path.join(server, 'plugins'), { recursive: true });
  fs.mkdirSync(path.join(server, process.platform === 'win32' ? 'config_win' :
    process.platform === 'darwin' ? 'config_mac' : 'config_linux' + (process.arch === 'arm64' ? '_arm' : '')),
  { recursive: true });
  const config = process.platform === 'win32' ? 'config_win' :
    process.platform === 'darwin' ? 'config_mac' : 'config_linux' + (process.arch === 'arm64' ? '_arm' : '');
  fs.writeFileSync(path.join(server, config, 'config.ini'), 'fixture');
  fs.writeFileSync(path.join(server, 'plugins', 'org.eclipse.equinox.launcher_1.0.0.jar'), 'fixture');
  fs.writeFileSync(path.join(server, 'plugins', 'org.eclipse.jdt.ls.core_1.0.0.jar'), 'fixture');
  const selected = resolveMavenImporterRuntime({ engineJavaHome: engine,
    source: 'custom', customJavaHome: importer, vmOptions: '-Xmx768m -Dspring.profiles.active=dev' });
  const launch = resolveLaunch({ serverPath: server, javaHome: selected.javaHome,
    vmOptions: selected.vmOptions, storagePath: path.join(f.root, 'storage') });
  assert.equal(launch.command, selected.command);
  assert.equal(launch.options.env.JAVA_HOME, importer);
  assert.ok(launch.args.includes('-Xmx768m'));
  assert.ok(launch.args.includes('-Dspring.profiles.active=dev'));
  assert.equal(launch.args.includes('-Xmx1G'), false);
  assert.equal(selected.coupledToLanguageServer, true);
});

test('indexes of engines that were not used for two weeks are deleted, never the one in use', async t => {
  const storage = fs.mkdtempSync(path.join(os.tmpdir(), 'rocketbrain-indexes-')); t.after(() => fs.rmSync(storage, { recursive: true, force: true })); const id = letter => letter.repeat(20), day = 86400000, now = Date.now(), aged = (file, days) => fs.utimesSync(file, new Date(now - days * day), new Date(now - days * day));
  for (const letter of 'abcd') for (const kind of ['workspaces', 'configuration']) { const folder = path.join(storage, kind, id(letter)); fs.mkdirSync(path.join(folder, '.metadata'), { recursive: true }); fs.writeFileSync(path.join(folder, '.metadata', '.log'), 'x'); }
  fs.writeFileSync(path.join(storage, 'workspaces', id('c'), '.rocketbrain-used'), '1'); for (const kind of ['workspaces', 'configuration']) { fs.mkdirSync(path.join(storage, kind, 'mine')); for (const letter of 'abcd') { aged(path.join(storage, kind, id(letter), '.metadata', '.log'), letter === 'd' ? 3 : 40); aged(path.join(storage, kind, id(letter)), 40); } aged(path.join(storage, kind, 'mine'), 90); }
  assert.deepEqual((await dropOldIndexes(storage, id('a'), { now })).sort(), [`configuration/${id('b')}`, `workspaces/${id('b')}`]); assert.deepEqual(fs.readdirSync(path.join(storage, 'workspaces')).sort(), [id('a'), id('c'), id('d'), 'mine'], 'the one in use, one used lately and what has another name stay'); assert.ok(fs.existsSync(path.join(storage, 'workspaces', id('a'), '.rocketbrain-used')));
  assert.deepEqual(await dropOldIndexes(path.join(storage, 'none'), id('a')), []);
});
