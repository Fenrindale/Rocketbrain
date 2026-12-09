'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const yauzl = require('yauzl');
const { stageVsixPayload, removeVsixStage } = require('../scripts/package-stage');

test('VSIX stage and actual package exclude the private local folder without traversing it', async (t) => {
  const fixture = fs.mkdtempSync(path.join(os.tmpdir(), 'rocketbrain-stage-fixture-'));
  t.after(() => {
    assert.equal(path.dirname(fs.realpathSync(fixture)), fs.realpathSync(os.tmpdir()));
    fs.rmSync(fixture, { recursive: true });
  });
  const source = path.join(fixture, 'source');
  const stagingBase = path.join(fixture, 'staging');
  fs.mkdirSync(path.join(source, 'dist'), { recursive: true });
  fs.mkdirSync(path.join(source, '_local', 'private'), { recursive: true });
  fs.mkdirSync(stagingBase);
  fs.writeFileSync(path.join(source, 'package.json'), JSON.stringify({
    name: 'rocketbrain-stage-fixture', displayName: 'Rocketbrain stage fixture', version: '0.0.1',
    publisher: 'rocketbrain-local', engines: { vscode: '^1.100.0' },
    main: './dist/extension.js', activationEvents: ['onStartupFinished'],
  }));
  fs.writeFileSync(path.join(source, 'README.md'), '# Rocketbrain stage fixture\n');
  fs.writeFileSync(path.join(source, '.vscodeignore'), '**/*\n!package.json\n!README.md\n!dist/**\n');
  fs.writeFileSync(path.join(source, 'dist', 'extension.js'), 'module.exports = 1;');
  fs.writeFileSync(path.join(source, '_local', 'private', 'credential.txt'), 'private sentinel');

  const originalReadDir = fs.readdirSync;
  const originalLstat = fs.lstatSync;
  const originalCopy = fs.copyFileSync;
  const guardPrivate = (name) => assert.ok(!String(name).includes('_local'), 'packaging visited a private local path');
  fs.readdirSync = function guardedReadDir(folder, ...args) {
    guardPrivate(folder);
    return originalReadDir.call(this, folder, ...args);
  };
  fs.lstatSync = function guardedLstat(file, ...args) {
    guardPrivate(file);
    return originalLstat.call(this, file, ...args);
  };
  fs.copyFileSync = function guardedCopy(sourceFile, targetFile, ...args) {
    guardPrivate(sourceFile);
    return originalCopy.call(this, sourceFile, targetFile, ...args);
  };
  let stage;
  try {
    stage = stageVsixPayload(source, ['package.json', 'README.md', 'dist/extension.js'], stagingBase);
  } finally {
    fs.readdirSync = originalReadDir;
    fs.lstatSync = originalLstat;
    fs.copyFileSync = originalCopy;
  }

  assert.deepEqual(fs.readdirSync(stage).sort(), ['.vscodeignore', 'README.md', 'dist', 'package.json']);
  assert.deepEqual(fs.readdirSync(path.join(stage, 'dist')), ['extension.js']);
  assert.equal(fs.readFileSync(path.join(stage, 'dist', 'extension.js'), 'utf8'), 'module.exports = 1;');
  assert.equal(fs.existsSync(path.join(stage, '_local')), false);
  assert.equal(fs.readFileSync(path.join(source, '_local', 'private', 'credential.txt'), 'utf8'), 'private sentinel');

  const archive = path.join(fixture, 'fixture.vsix');
  const vsce = path.join(path.dirname(require.resolve('@vscode/vsce/package.json')), 'vsce');
  const packaged = spawnSync(process.execPath, [vsce, 'package', '--no-dependencies', '--allow-missing-repository',
    '--no-rewrite-relative-links', '--skip-license', '-o', archive], { cwd: stage, encoding: 'utf8' });
  assert.equal(packaged.status, 0, packaged.stderr || packaged.stdout || packaged.error?.message);
  const entries = await new Promise((resolve, reject) => {
    yauzl.open(archive, { lazyEntries: true }, (error, zip) => {
      if (error) return reject(error);
      const names = [];
      zip.on('error', reject);
      zip.on('entry', (entry) => { names.push(entry.fileName.toLowerCase()); zip.readEntry(); });
      zip.on('end', () => resolve(names.sort()));
      zip.readEntry();
    });
  });
  assert.deepEqual(entries, [
    '[content_types].xml', 'extension.vsixmanifest', 'extension/dist/extension.js',
    'extension/package.json', 'extension/readme.md',
  ].sort());
  removeVsixStage(stage, stagingBase);
  assert.equal(fs.existsSync(stage), false);
});

test('VSIX staging refuses paths outside its payload allowlist and cleanup ownership', (t) => {
  const fixture = fs.mkdtempSync(path.join(os.tmpdir(), 'rocketbrain-stage-fixture-'));
  t.after(() => {
    assert.equal(path.dirname(fs.realpathSync(fixture)), fs.realpathSync(os.tmpdir()));
    fs.rmSync(fixture, { recursive: true });
  });
  fs.writeFileSync(path.join(fixture, 'keep.txt'), 'keep');
  fs.writeFileSync(path.join(fixture, '.vscodeignore'), '**/*\n');
  assert.throws(() => stageVsixPayload(fixture, ['../keep.txt'], fixture), /Invalid VSIX payload path/);
  assert.deepEqual(fs.readdirSync(fixture).sort(), ['.vscodeignore', 'keep.txt']);
  assert.throws(() => removeVsixStage(fixture, os.tmpdir()), /Refusing to remove/);
  assert.equal(fs.readFileSync(path.join(fixture, 'keep.txt'), 'utf8'), 'keep');
});

test('VSIX staging rejects a regular payload reached through a private or external junction', (t) => {
  const fixture = fs.mkdtempSync(path.join(os.tmpdir(), 'rocketbrain-stage-fixture-'));
  const links = [];
  t.after(() => {
    for (const link of links) fs.unlinkSync(link);
    assert.equal(path.dirname(fs.realpathSync(fixture)), fs.realpathSync(os.tmpdir()));
    fs.rmSync(fixture, { recursive: true });
  });
  const source = path.join(fixture, 'source');
  const stagingBase = path.join(fixture, 'staging');
  const privateDir = path.join(source, '_local', 'debug');
  const externalDir = path.join(fixture, 'external');
  fs.mkdirSync(path.join(source, 'dist'), { recursive: true });
  fs.mkdirSync(privateDir, { recursive: true });
  fs.mkdirSync(externalDir);
  fs.mkdirSync(stagingBase);
  fs.writeFileSync(path.join(source, '.vscodeignore'), '**/*\n!dist/**\n');
  fs.writeFileSync(path.join(privateDir, 'LocalValueInspection.java'), 'private sentinel');
  fs.writeFileSync(path.join(externalDir, 'TaskTrace.java'), 'external sentinel');
  const junctionType = process.platform === 'win32' ? 'junction' : 'dir';
  try {
    const privateLink = path.join(source, 'dist', 'java-debug');
    fs.symlinkSync(privateDir, privateLink, junctionType);
    links.push(privateLink);
    const externalLink = path.join(source, 'dist', 'java-async');
    fs.symlinkSync(externalDir, externalLink, junctionType);
    links.push(externalLink);
  } catch (error) {
    if (['EPERM', 'EACCES', 'ENOTSUP'].includes(error.code)) {
      t.skip(`Directory links are unavailable: ${error.code}`);
      return;
    }
    throw error;
  }

  assert.throws(() => stageVsixPayload(source, ['dist/java-debug/LocalValueInspection.java'], stagingBase),
    /resolves into private _local data/);
  assert.throws(() => stageVsixPayload(source, ['dist/java-async/TaskTrace.java'], stagingBase),
    /resolves outside the source tree/);
  assert.deepEqual(fs.readdirSync(stagingBase), []);
  assert.equal(fs.readFileSync(path.join(privateDir, 'LocalValueInspection.java'), 'utf8'), 'private sentinel');
  assert.equal(fs.readFileSync(path.join(externalDir, 'TaskTrace.java'), 'utf8'), 'external sentinel');
});
