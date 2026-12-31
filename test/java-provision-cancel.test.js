'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const { spawnSync } = require('node:child_process');
const { test } = require('node:test');
const { download, extract, provision, COMPLETE_FILE } = require('../scripts/java-provision');
// The one of Windows, as the script itself takes it: that of Git for Windows reads "C:" as the name of a computer.
const TAR = process.platform === 'win32' ? path.join(process.env.SystemRoot, 'System32', 'tar.exe') : 'tar';

test('cancelled Java engine download removes its partial file and can be retried', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rocketbrain-java-cancel-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const file = path.join(root, 'runtime.tar.gz');
  let started;
  const received = new Promise(resolve => { started = resolve; });
  const server = http.createServer((_request, response) => {
    response.writeHead(200, { 'Content-Type': 'application/octet-stream' });
    response.write(Buffer.alloc(2048));
    started();
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => { server.closeAllConnections(); server.close(); });
  const controller = new AbortController();
  const url = `http://127.0.0.1:${server.address().port}/runtime`;
  const pending = download(url, file, '0'.repeat(64), controller.signal);
  await received;
  controller.abort();
  await assert.rejects(pending, error => error.name === 'AbortError');
  assert.equal(fs.existsSync(file), false);
  assert.equal(fs.readdirSync(root).some(name => name.endsWith('.partial')), false);
});

test('pre-cancelled Java provisioning does not create or change a runtime', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rocketbrain-java-cancel-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const target = path.join(root, 'java-engine');
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(provision({ target, signal: controller.signal }), error => error.name === 'AbortError');
  assert.equal(fs.existsSync(target), false);
});

test('cancellation leaves an existing verified runtime archive untouched', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rocketbrain-java-cancel-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const file = path.join(root, 'existing-runtime.tar.gz');
  fs.writeFileSync(file, 'existing verified archive');
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(download('https://example.invalid/archive', file, '0'.repeat(64), controller.signal),
    error => error.name === 'AbortError');
  assert.equal(fs.readFileSync(file, 'utf8'), 'existing verified archive');
});

test('cancelled extraction removes only staging files and preserves an installed engine', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rocketbrain-java-cancel-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const source = path.join(root, 'source');
  const destination = path.join(root, 'engine');
  fs.mkdirSync(source);
  fs.mkdirSync(destination);
  fs.writeFileSync(path.join(source, 'new.txt'), 'new runtime');
  fs.writeFileSync(path.join(destination, 'existing.txt'), 'installed runtime');
  const archive = path.join(root, 'runtime.tar');
  const tar = spawnSync(TAR, ['-cf', archive, '-C', source, '.'], { encoding: 'utf8', windowsHide: true });
  assert.equal(tar.status, 0, tar.stderr);
  const controller = new AbortController();
  await assert.rejects(extract(archive, destination, controller.signal, () => controller.abort()),
    error => error.name === 'AbortError');
  assert.equal(fs.readFileSync(path.join(destination, 'existing.txt'), 'utf8'), 'installed runtime');
  assert.equal(fs.existsSync(path.join(destination, 'new.txt')), false);
  assert.equal(fs.readdirSync(root).some(name => name.endsWith('.partial')), false);
});

test('Windows rename lock falls back to a complete published copy', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rocketbrain-java-publish-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const source = path.join(root, 'source');
  const destination = path.join(root, 'engine');
  fs.mkdirSync(source);
  fs.writeFileSync(path.join(source, 'launcher.jar'), 'verified contents');
  const archive = path.join(root, 'runtime.tar');
  const tar = spawnSync(TAR, ['-cf', archive, '-C', source, '.'], { encoding: 'utf8', windowsHide: true });
  assert.equal(tar.status, 0, tar.stderr);
  const rename = fs.promises.rename;
  let attempts = 0;
  fs.promises.rename = async (from, to) => {
    if (to === destination && from.endsWith('.partial')) {
      attempts++;
      throw Object.assign(new Error('scanner holds the directory'), { code: 'EPERM' });
    }
    return rename(from, to);
  };
  try { await extract(archive, destination); }
  finally { fs.promises.rename = rename; }
  assert.ok(attempts > 1);
  assert.equal(fs.readFileSync(path.join(destination, 'launcher.jar'), 'utf8'), 'verified contents');
  assert.equal(fs.readFileSync(path.join(destination, COMPLETE_FILE), 'utf8'), 'complete\n');
  assert.equal(fs.readdirSync(root).some(name => name.endsWith('.partial')), false);
});

test('Java engine archive extracts under a Unicode Windows user path', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rocketbrain-java-unicode-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const source = path.join(root, 'source');
  const deepProfile = Array.from({ length: 7 }, (_, index) =>
    `profile-part-${index}-${'x'.repeat(18)}`);
  const destination = path.join(root, '사용자-路径', ...deepProfile, 'java-engine');
  if (process.platform === 'win32') {
    assert.ok(destination.length > 260, 'the staging path must exceed legacy MAX_PATH');
  }
  fs.mkdirSync(source);
  fs.writeFileSync(path.join(source, 'release'), 'JAVA_VERSION="25"\n');
  const archive = path.join(root, 'runtime.tar');
  const tar = spawnSync(TAR, ['-cf', archive, '.'], {
    cwd: source, encoding: 'utf8', windowsHide: true
  });
  assert.equal(tar.status, 0, tar.stderr);
  await extract(archive, destination);
  assert.equal(fs.readFileSync(path.join(destination, 'release'), 'utf8'), 'JAVA_VERSION="25"\n');
  assert.equal(fs.readFileSync(path.join(destination, COMPLETE_FILE), 'utf8'), 'complete\n');
  // The archive may lie in such a folder as well. The code page of a system seldom has this letter.
  const folder = path.join(root, 'ก'), copy = path.join(folder, 'runtime.tar');
  fs.mkdirSync(folder);
  fs.copyFileSync(archive, copy);
  await extract(copy, path.join(folder, 'engine'));
  assert.equal(fs.readFileSync(path.join(folder, 'engine', 'release'), 'utf8'), 'JAVA_VERSION="25"\n');
});
