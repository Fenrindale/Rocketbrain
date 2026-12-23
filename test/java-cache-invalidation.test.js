'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { registerCacheRecovery } = require('../src/java/cache-recovery-vscode');
const { pointerKey } = require('../src/java/workspace-index');
const { pendingKey, stageCacheInvalidation, cancelStagedCacheInvalidation,
  applyPendingCacheInvalidation } = require('../src/java/cache-invalidation');

function fixture(t) {
  const temporary = fs.realpathSync.native(os.tmpdir());
  const base = fs.realpathSync.native(fs.mkdtempSync(path.join(temporary, 'rb-cache-invalidation-')));
  t.after(() => {
    const resolved = fs.realpathSync.native(base);
    assert.equal(path.dirname(resolved), temporary);
    assert.match(path.basename(resolved), /^rb-cache-invalidation-/);
    fs.rmSync(resolved, { recursive: true, force: true });
  });
  const project = path.join(base, 'project');
  const storage = path.join(base, 'workspace-storage');
  const global = path.join(base, 'global-storage');
  const other = path.join(base, 'other-project-storage');
  for (const directory of [project, storage, global, other]) fs.mkdirSync(directory);
  const cache = path.join(storage, 'java');
  fs.mkdirSync(path.join(cache, 'engine'), { recursive: true });
  fs.writeFileSync(path.join(cache, 'engine', 'index.bin'), 'owned index');
  for (const directory of [path.join(global, 'java-engine'), path.join(storage, 'local-history'),
    path.join(storage, 'vcs-log'), path.join(storage, 'browser-cookies'), path.join(other, 'java')]) {
    fs.mkdirSync(directory);
    fs.writeFileSync(path.join(directory, 'retained'), 'do not remove');
  }
  const state = new Map([[pointerKey, { format: 1, scope: 'fixture', id: 'old-generation' }]]);
  const context = {
    globalStorageUri: { scheme: 'file', fsPath: global },
    storageUri: { scheme: 'file', fsPath: storage },
    workspaceState: { get: key => state.get(key),
      async update(key, value) { if (value === undefined) state.delete(key); else state.set(key, value); } }
  };
  const vscode = { env: {}, workspace: { isTrusted: true,
    workspaceFolders: [{ uri: { scheme: 'file', fsPath: project } }] } };
  return { base, project, storage, global, other, cache, state, context, vscode };
}

test('Cancel discards a staged invalidation without touching the Java cache', async t => {
  const f = fixture(t);
  const request = await stageCacheInvalidation(f.context, f.vscode);
  assert.equal(f.state.get(pendingKey).id, request.id);
  assert.equal(fs.readFileSync(path.join(f.cache, 'engine', 'index.bin'), 'utf8'), 'owned index');
  await cancelStagedCacheInvalidation(f.context, request.id);
  assert.equal(f.state.has(pendingKey), false);
  assert.equal((await applyPendingCacheInvalidation(f.context, f.vscode)).status, 'none');
  assert.equal(fs.existsSync(f.cache), true);
});

test('Restart removes only the bound project Java index and clears its generation pointer', async t => {
  const f = fixture(t);
  await stageCacheInvalidation(f.context, f.vscode);
  assert.equal(fs.existsSync(f.cache), true, 'the index remains until the next activation');
  const result = await applyPendingCacheInvalidation(f.context, f.vscode);
  assert.deepEqual(result, { status: 'completed', removed: true });
  assert.equal(fs.existsSync(f.cache), false);
  assert.equal(f.state.has(pointerKey), false);
  assert.equal(f.state.has(pendingKey), false);
  fs.mkdirSync(f.cache);
  fs.writeFileSync(path.join(f.cache, 'new-index'), 'rebuilt after restart');
  assert.equal((await applyPendingCacheInvalidation(f.context, f.vscode)).status, 'none');
  assert.equal(fs.readFileSync(path.join(f.cache, 'new-index'), 'utf8'), 'rebuilt after restart');
  for (const file of [path.join(f.global, 'java-engine', 'retained'),
    path.join(f.storage, 'local-history', 'retained'), path.join(f.storage, 'vcs-log', 'retained'),
    path.join(f.storage, 'browser-cookies', 'retained'), path.join(f.other, 'java', 'retained')]) {
    assert.equal(fs.readFileSync(file, 'utf8'), 'do not remove');
  }
});

test('A separate source-only Java index blocks main-cache invalidation', async t => {
  const f = fixture(t);
  f.state.set('rocketbrain.gradleSourceFallback', { reviewId: 'fixture' });
  await assert.rejects(stageCacheInvalidation(f.context, f.vscode), /Detach the source-only Java index/);
  assert.equal(f.state.has(pendingKey), false);
  assert.equal(fs.existsSync(f.cache), true);
});

test('Unreadable pending state leaves the cache intact and allows normal activation', async t => {
  const f = fixture(t);
  f.context.workspaceState.get = () => { throw Error('mock profile read failure'); };
  const result = await applyPendingCacheInvalidation(f.context, f.vscode);
  assert.equal(result.status, 'failed');
  assert.equal(fs.existsSync(f.cache), true);
});

test('Changed profile binding and redirected cache entries fail without deleting their targets', async t => {
  const f = fixture(t);
  const request = await stageCacheInvalidation(f.context, f.vscode);
  f.state.set(pendingKey, { ...request, storage: f.global });
  const rejected = await applyPendingCacheInvalidation(f.context, f.vscode);
  assert.equal(rejected.status, 'failed');
  assert.equal(fs.existsSync(f.cache), true);
  assert.equal(f.state.has(pendingKey), false);
  assert.equal(f.state.has(pointerKey), true);
  const external = path.join(f.base, 'external');
  fs.mkdirSync(external); fs.writeFileSync(path.join(external, 'keep'), 'retained');
  try { fs.symlinkSync(external, path.join(f.cache, 'redirect'), process.platform === 'win32' ? 'junction' : 'dir'); }
  catch (error) { if (['EPERM', 'EACCES'].includes(error.code)) return t.skip('symlink creation unavailable'); throw error; }
  await assert.rejects(stageCacheInvalidation(f.context, f.vscode), /redirected/);
  assert.equal(fs.readFileSync(path.join(external, 'keep'), 'utf8'), 'retained');
});

test('Failed cache rename retains the old index and a failed cleanup leaves a fresh index path', async t => {
  const f = fixture(t);
  await stageCacheInvalidation(f.context, f.vscode);
  const rejected = await applyPendingCacheInvalidation(f.context, f.vscode, {
    renameSync() { throw Error('mock rename failure'); }, rmSync: fs.rmSync
  });
  assert.equal(rejected.status, 'failed');
  assert.equal(f.state.has(pendingKey), false, 'the failed request must not replay on another restart');
  assert.equal(fs.existsSync(f.cache), true, 'the prior cache remains usable after rename failure');
  await stageCacheInvalidation(f.context, f.vscode);
  const partial = await applyPendingCacheInvalidation(f.context, f.vscode, {
    renameSync: fs.renameSync, rmSync() { throw Error('mock cleanup failure'); }
  });
  assert.equal(partial.status, 'partial');
  assert.equal(partial.removed, false);
  assert.equal(fs.existsSync(f.cache), false, 'the next Java engine starts in an empty index path');
  assert.equal(f.state.has(pointerKey), false);
  assert.equal(f.state.has(pendingKey), false);
  assert.equal(fs.readdirSync(f.storage).some(name => name.startsWith('java-invalidation-')), true,
    'the old cache remains visible for review after a failed cleanup');
});

test('Failed restart removes the pending request and keeps the cache; successful restart only stages it', async t => {
  const f = fixture(t);
  const handlers = new Map(), calls = [], errors = [];
  let failReload = true;
  const vscode = { ...f.vscode, ProgressLocation: { Notification: 1 },
    commands: {
      registerCommand(id, handler) { handlers.set(id, handler); return { dispose() { handlers.delete(id); } }; },
      async executeCommand(id) { calls.push(id); if (id === 'workbench.action.reloadWindow' && failReload) throw Error('mock reload failure'); }
    },
    window: { showErrorMessage: async message => { errors.push(message); return undefined; } }
  };
  const service = registerCacheRecovery(f.context, vscode, { java: {}, getMode: () => 'intellij' });
  t.after(() => service.dispose());
  const failed = await handlers.get('rocketbrain.recovery.invalidateAndRestart')();
  assert.equal(failed.status, 'failed');
  assert.match(errors.at(-1), /^Invalidate Caches: mock reload failure/);
  assert.equal(f.state.has(pendingKey), false);
  assert.equal(fs.existsSync(f.cache), true);
  failReload = false;
  const scheduled = await handlers.get('rocketbrain.recovery.invalidateAndRestart')();
  assert.deepEqual(scheduled, { status: 'scheduled', scope: 'current-java-workspace' });
  assert.equal(f.state.has(pendingKey), true);
  assert.equal(fs.existsSync(f.cache), true);
  assert.deepEqual(calls, ['workbench.action.reloadWindow', 'workbench.action.reloadWindow']);
  const update = f.context.workspaceState.update;
  f.context.workspaceState.update = async (key, value) => {
    if (key === pendingKey && value === undefined) throw Error('mock pending cancellation failure');
    return update(key, value);
  };
  const blocked = await handlers.get('rocketbrain.recovery.justRestart')();
  assert.equal(blocked.status, 'failed');
  assert.match(errors.at(-1), /^Restart IDE: mock pending cancellation failure/);
  assert.equal(f.state.has(pendingKey), true);
  assert.equal(calls.length, 2, 'Just Restart must not reload while a deletion request remains');
  f.context.workspaceState.update = update;
  const restarted = await handlers.get('rocketbrain.recovery.justRestart')();
  assert.equal(restarted.status, 'scheduled');
  assert.equal(f.state.has(pendingKey), false);
  assert.equal(fs.existsSync(f.cache), true);
  assert.equal(calls.length, 3);
});

test('a folder that Windows holds for a moment is moved a little later', async t => {
  const f = fixture(t); await stageCacheInvalidation(f.context, f.vscode); let turns = 0;
  const result = await applyPendingCacheInvalidation(f.context, f.vscode, { rmSync: fs.rmSync, renameSync(from, to) { if (++turns < 3) throw Object.assign(Error('held'), { code: 'EPERM' }); fs.renameSync(from, to); } });
  assert.deepEqual(result, { status: 'completed', removed: true }); assert.equal(turns, 3); assert.equal(fs.existsSync(f.cache), false);
});
