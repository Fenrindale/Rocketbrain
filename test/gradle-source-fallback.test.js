'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { reviewGradleSourceFallback, createGradleSourceShadow,
  validGradleSourceShadow, removeGradleSourceShadow } = require('../src/java/gradle-source-fallback');

function fixture(t) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-gradle-shadow-'));
  t.after(() => {
    assert.equal(path.dirname(fs.realpathSync.native(base)), fs.realpathSync.native(os.tmpdir()));
    assert.ok(path.basename(base).startsWith('rb-gradle-shadow-'));
    fs.rmSync(base, { recursive: true, force: true });
  });
  const root = path.join(base, 'original');
  const storage = path.join(base, 'app-data');
  for (const module of ['app', 'core']) {
    const source = path.join(root, module, 'src/main/java/example');
    fs.mkdirSync(source, { recursive: true });
    fs.writeFileSync(path.join(root, module, 'build.gradle'), 'plugins { id "java" }\n');
    fs.writeFileSync(path.join(source, module + '.java'),
      'package example; class ' + module + ' {}\n');
  }
  fs.writeFileSync(path.join(root, 'build.gradle'), 'plugins { id "java" }\n');
  fs.writeFileSync(path.join(root, 'settings.gradle'), "include ':app', ':core'\n");
  return { root, storage, descriptor: path.join(root, 'build.gradle') };
}

test('reviewed Gradle Java roots become a cache-only Eclipse project with original source URIs', t => {
  const { root, storage, descriptor } = fixture(t);
  const plan = reviewGradleSourceFallback(descriptor);
  assert.equal(plan.sourceRoots.length, 2);
  assert.equal(plan.complete, true);
  const originalFiles = ['.project', '.classpath', 'app/.project', 'app/.classpath',
    'core/.project', 'core/.classpath'];
  assert.ok(originalFiles.every(file => !fs.existsSync(path.join(root, file))));
  const record = createGradleSourceShadow(plan, storage);
  assert.ok(validGradleSourceShadow(record, storage, [root]));
  const project = fs.readFileSync(path.join(record.projectRoot, '.project'), 'utf8');
  const classpath = fs.readFileSync(path.join(record.projectRoot, '.classpath'), 'utf8');
  for (const source of plan.sourceRoots) assert.ok(project.includes(pathToFileURL(source.path).href));
  assert.match(project, /<locationURI>file:\/\//);
  assert.match(classpath, /kind="src" path="src0"/);
  assert.match(classpath, /kind="src" path="src1"/);
  assert.ok(originalFiles.every(file => !fs.existsSync(path.join(root, file))));
  const jdtCache = path.join(storage, 'jdt', path.basename(record.shadowRoot));
  fs.mkdirSync(jdtCache, { recursive: true });
  fs.writeFileSync(path.join(jdtCache, 'cache.bin'), 'cache');
  removeGradleSourceShadow(record, storage, [root]);
  assert.ok(!fs.existsSync(record.shadowRoot));
  assert.ok(!fs.existsSync(jdtCache));
  assert.ok(fs.existsSync(path.join(root, 'app/src/main/java/example/app.java')));
});

test('source index rejects an altered review and storage inside the original project', t => {
  const { root, descriptor } = fixture(t);
  const plan = reviewGradleSourceFallback(descriptor);
  assert.throws(() => createGradleSourceShadow(plan, path.join(root, '.cache')),
    /separate|resolves into the original project/);
  fs.writeFileSync(path.join(root, 'settings.gradle'), "include ':app'\n");
  assert.throws(() => createGradleSourceShadow(plan, path.join(path.dirname(root), 'app-data')),
    /changed/);
});

test('Windows path alias selects the same reviewed Gradle file without widening cache storage',
  { skip: process.platform !== 'win32' }, t => {
    const { root, storage, descriptor } = fixture(t);
    const alias = path.toNamespacedPath(descriptor);
    assert.notEqual(alias, descriptor);
    const plan = reviewGradleSourceFallback(alias);
    assert.equal(fs.realpathSync.native(plan.descriptor), fs.realpathSync.native(descriptor));
    const record = createGradleSourceShadow(plan, storage);
    assert.ok(validGradleSourceShadow(record, storage, [path.toNamespacedPath(root)]));
    assert.throws(() => createGradleSourceShadow(plan,
      path.join(path.toNamespacedPath(root), 'cache-inside-project')), /separate|resolves into/);
    assert.equal(fs.existsSync(path.join(root, 'cache-inside-project')), false);
    removeGradleSourceShadow(record, storage, [path.toNamespacedPath(root)]);
  });

test('source index rejects a cache junction into the original before creating storage', t => {
  const { root, descriptor } = fixture(t);
  const link = path.join(path.dirname(root), 'redirected-cache');
  try { fs.symlinkSync(root, link, process.platform === 'win32' ? 'junction' : 'dir'); }
  catch (error) {
    if (['EPERM', 'EACCES', 'ENOTSUP'].includes(error.code)) return t.skip('Junction creation is unavailable.');
    throw error;
  }
  try {
    const storage = path.join(link, 'new-app-data');
    assert.throws(() => createGradleSourceShadow(reviewGradleSourceFallback(descriptor), storage),
      /resolves into the original project/);
    assert.equal(fs.existsSync(path.join(root, 'new-app-data')), false);
  } finally { fs.unlinkSync(link); }
});

test('cache removal refuses a redirected entry and leaves the external target intact', t => {
  const { root, storage, descriptor } = fixture(t);
  const record = createGradleSourceShadow(reviewGradleSourceFallback(descriptor), storage);
  const outside = path.join(path.dirname(root), 'external-target');
  fs.mkdirSync(outside);
  const sentinel = path.join(outside, 'keep.txt');
  fs.writeFileSync(sentinel, 'keep');
  const link = path.join(record.shadowRoot, 'redirected');
  try { fs.symlinkSync(outside, link, process.platform === 'win32' ? 'junction' : 'dir'); }
  catch (error) {
    if (['EPERM', 'EACCES', 'ENOTSUP'].includes(error.code)) return t.skip('Junction creation is unavailable.');
    throw error;
  }
  assert.throws(() => removeGradleSourceShadow(record, storage, [root]), /redirected entry/);
  assert.equal(fs.readFileSync(sentinel, 'utf8'), 'keep');
  fs.unlinkSync(link);
  removeGradleSourceShadow(record, storage, [root]);
});
