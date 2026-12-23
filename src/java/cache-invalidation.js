'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { resolveJavaStorage } = require('./local-storage');
const { indexScope, pointerKey } = require('./workspace-index');

const pendingKey = 'rocketbrain.java.pendingCacheInvalidation.v1';
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/u;
const same = (left, right) => {
  const normalize = value => process.platform === 'win32' ? path.resolve(value).toLowerCase() : path.resolve(value);
  return normalize(left) === normalize(right);
};
const inside = (root, child) => {
  const relative = path.relative(root, child);
  return relative !== '' && relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
};

function physicalDirectory(directory) {
  if (!path.isAbsolute(directory || '') || directory.startsWith('\\\\')) {
    throw Error('A physical local Rocketbrain workspace storage directory is required.');
  }
  const stat = fs.lstatSync(directory);
  const real = fs.realpathSync.native(directory);
  if (!stat.isDirectory() || stat.isSymbolicLink() || !same(real, directory)) {
    throw Error('Rocketbrain workspace storage must not be redirected. Cache files were retained.');
  }
  return real;
}

function cacheLocation(context, vscode) {
  if (context.workspaceState?.get?.('rocketbrain.gradleSourceFallback')) {
    throw Error('Detach the source-only Java index before invalidating the main Java cache.');
  }
  const storage = resolveJavaStorage(context, vscode);
  if (!storage.hasWorkspaceStorage || !vscode.workspace.isTrusted || vscode.env?.remoteName) {
    throw Error('Open a trusted local Java project with separate workspace storage before invalidating its cache.');
  }
  const scope = indexScope(vscode.workspace.workspaceFolders, storage.workspaceUri);
  const base = physicalDirectory(storage.workspacePath);
  const candidate = path.join(base, 'java');
  if (!inside(base, candidate) || !same(path.dirname(candidate), base)) {
    throw Error('The Java cache is outside Rocketbrain workspace storage. Cache files were retained.');
  }
  return { base, candidate, scope: scope.key };
}

function inspectOwnedTree(base, candidate) {
  if (!inside(base, candidate) || !same(path.dirname(candidate), base)) {
    throw Error('The Java cache target changed. Cache files were retained.');
  }
  let rootStat;
  try { rootStat = fs.lstatSync(candidate); }
  catch (error) { if (error.code === 'ENOENT') return false; throw error; }
  if (!rootStat.isDirectory() || rootStat.isSymbolicLink()) {
    throw Error('The Java cache target is not a physical directory. Cache files were retained.');
  }
  const pending = [candidate];
  let entries = 0;
  while (pending.length) {
    const current = pending.pop();
    if (++entries > 250000 || !inside(base, current) || !same(fs.realpathSync.native(current), current)) {
      throw Error('The Java cache contains too many or redirected entries. Cache files were retained.');
    }
    const stat = fs.lstatSync(current);
    if (stat.isSymbolicLink()) throw Error('The Java cache contains a redirected entry. Cache files were retained.');
    if (stat.isDirectory()) {
      for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
        pending.push(path.join(current, entry.name));
      }
    } else if (!stat.isFile()) {
      throw Error('The Java cache contains a special entry. Cache files were retained.');
    }
  }
  return true;
}

async function stageCacheInvalidation(context, vscode) {
  if (context.workspaceState.get(pendingKey)) {
    throw Error('A Java cache invalidation is already waiting for restart.');
  }
  const { base, candidate, scope } = cacheLocation(context, vscode);
  inspectOwnedTree(base, candidate);
  const request = { format: 1, id: randomUUID(), scope, storage: base };
  await context.workspaceState.update(pendingKey, request);
  return request;
}

async function cancelStagedCacheInvalidation(context, id) {
  const saved = context.workspaceState.get(pendingKey);
  if (saved?.id === id) await context.workspaceState.update(pendingKey, undefined);
}

/** Windows can hold a folder for a moment after its files were closed. */
async function renameHeld(io, from, to) {
  for (let turn = 0; ; turn++) {
    try { return io.renameSync(from, to); }
    catch (error) {
      if (turn === 5 || !['EPERM', 'EACCES', 'EBUSY'].includes(error.code)) throw error;
      await new Promise(resolve => setTimeout(resolve, 50 << turn));
    }
  }
}

async function applyPendingCacheInvalidation(context, vscode, io = fs) {
  let request;
  try { request = context.workspaceState?.get?.(pendingKey); }
  catch { return { status: 'failed', message: 'The saved Java cache request could not be read. The cache was retained. Use Repair IDE or retry after the profile is available.' }; }
  if (!request) return { status: 'none' };
  try {
    const { base, candidate, scope } = cacheLocation(context, vscode);
    if (request.format !== 1 || typeof request.id !== 'string' || !uuid.test(request.id) ||
        typeof request.storage !== 'string' || !path.isAbsolute(request.storage) ||
        request.scope !== scope || !same(request.storage, base)) {
      throw Error('The pending Java cache request no longer matches this project and profile.');
    }
    const exists = inspectOwnedTree(base, candidate);
    // Clear the request before changing disk state, so a failed delete cannot repeat on a later start.
    await context.workspaceState.update(pendingKey, undefined);
    if (!exists) {
      await context.workspaceState.update(pointerKey, undefined);
      return { status: 'completed', removed: false };
    }
    const quarantine = path.join(base, `java-invalidation-${request.id}`);
    let quarantineExists = false;
    try { fs.lstatSync(quarantine); quarantineExists = true; }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
    if (!inside(base, quarantine) || quarantineExists) {
      throw Error('A Java cache recovery folder already exists. The active cache was retained.');
    }
    await renameHeld(io, candidate, quarantine);
    let pointerCleared = true, removed = true;
    try { await context.workspaceState.update(pointerKey, undefined); }
    catch { pointerCleared = false; }
    try {
      inspectOwnedTree(base, quarantine);
      io.rmSync(quarantine, { recursive: true, force: false });
    } catch { removed = false; }
    return pointerCleared && removed ? { status: 'completed', removed: true }
      : { status: 'partial', removed, message: 'A fresh Java index can start, but old cache cleanup or its saved pointer needs review. Use Repair IDE if navigation is affected.' };
  } catch (error) {
    try { await context.workspaceState.update(pendingKey, undefined); } catch { /* A later start may retry preflight. */ }
    return { status: 'failed', message: `${error instanceof Error ? error.message : String(error)} The previous cache was retained where possible. Retry Invalidate Caches or use Repair IDE.` };
  }
}

module.exports = { pendingKey, cacheLocation, inspectOwnedTree, stageCacheInvalidation,
  cancelStagedCacheInvalidation, applyPendingCacheInvalidation };
