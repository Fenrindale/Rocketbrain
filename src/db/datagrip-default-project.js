'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { renameOver } = require('../replace-file');

const fileName = 'datagrip-default-project.json';
const maximumBytes = 64 * 1024;
const maximumAttachments = 30;

function sameDirectory(left, right) {
  const normalize = value => process.platform === 'win32' ? path.resolve(value).toLowerCase() : path.resolve(value);
  return normalize(left) === normalize(right);
}

function withinDirectory(root, candidate) {
  const normalize = value => process.platform === 'win32' ? path.resolve(value).toLowerCase() : path.resolve(value);
  const relative = path.relative(normalize(root), normalize(candidate));
  return Boolean(relative) && relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative);
}

function validAttachment(value) {
  return typeof value === 'string' && path.isAbsolute(value) && value !== path.parse(value).root &&
    value.length <= 4096 && !/[\x00-\x1f\x7f]/u.test(value) && path.normalize(value) === value;
}

function parseProject(contents) {
  if (Buffer.byteLength(contents, 'utf8') > maximumBytes) throw Error('The default project record is too large.');
  let data;
  try { data = JSON.parse(contents); }
  catch { throw Error('The default project record is invalid.'); }
  if (data?.schemaVersion !== 1 || data.name !== 'default' ||
      !Array.isArray(data.attachedDirectories) || data.attachedDirectories.length > maximumAttachments ||
      !data.attachedDirectories.every(validAttachment) ||
      new Set(data.attachedDirectories.map(value => process.platform === 'win32' ? value.toLowerCase() : value)).size !==
        data.attachedDirectories.length) {
    throw Error('The default project record is invalid.');
  }
  return { schemaVersion: 1, name: 'default', attachedDirectories: [...data.attachedDirectories] };
}

async function realDirectoryWithoutLinks(fileSystem, directory) {
  const absolute = path.resolve(directory);
  const volume = path.parse(absolute).root;
  let current = volume;
  for (const segment of absolute.slice(volume.length).split(path.sep).filter(Boolean)) {
    current = path.join(current, segment);
    const info = await fileSystem.lstat(current);
    if (info.isSymbolicLink()) throw Error('Choose a directory without a link or junction.');
    if (!info.isDirectory()) throw Error('Choose a regular local directory.');
  }
  // realpath also expands Windows 8.3 aliases. A different spelling alone is
  // not evidence of a link; lstat above checks each actual path component.
  return fileSystem.realpath(absolute);
}

function createDefaultProject(storageDirectory, { fileSystem = fs } = {}) {
  if (typeof storageDirectory !== 'string' || !path.isAbsolute(storageDirectory)) {
    throw Error('Local application storage is required for the default project.');
  }
  const root = path.resolve(storageDirectory);
  if (root === path.parse(root).root) throw Error('Choose application storage below a drive root.');
  const recordPath = path.join(root, fileName);
  const listeners = new Set();
  let pending = Promise.resolve();

  async function ensureRoot() {
    await fileSystem.mkdir(root, { recursive: true });
    const info = await fileSystem.lstat(root);
    if (!info.isDirectory() || info.isSymbolicLink()) throw Error('The default project storage must be a regular directory.');
  }

  async function read() {
    await ensureRoot();
    let info;
    try { info = await fileSystem.lstat(recordPath); }
    catch (error) {
      if (error.code !== 'ENOENT') throw error;
      const initial = { schemaVersion: 1, name: 'default', attachedDirectories: [] };
      try { await fileSystem.writeFile(recordPath, JSON.stringify(initial, null, 2) + '\n', { flag: 'wx' }); }
      catch (created) { if (created.code !== 'EEXIST') throw created; }
      info = await fileSystem.lstat(recordPath);
    }
    if (!info.isFile() || info.isSymbolicLink() || info.size > maximumBytes) {
      throw Error('The default project record must be a regular file up to 64 KiB.');
    }
    const project = parseProject(await fileSystem.readFile(recordPath, 'utf8'));
    const realRoot = await fileSystem.realpath(root);
    for (const directory of project.attachedDirectories) {
      if (sameDirectory(directory, root) || withinDirectory(root, directory)) {
        throw Error('Application storage cannot be attached to its own default project.');
      }
      let realDirectory;
      try { realDirectory = await realDirectoryWithoutLinks(fileSystem, directory); }
      catch (error) {
        if (error.code === 'ENOENT') continue; // A detached drive or deleted folder remains visible in Files.
        throw error;
      }
      if (sameDirectory(realDirectory, realRoot) || withinDirectory(realRoot, realDirectory)) {
        throw Error('Application storage cannot be attached to its own default project.');
      }
    }
    return project;
  }

  async function save(data) {
    await ensureRoot();
    const temp = path.join(root, `.${fileName}.${randomUUID()}.tmp`);
    const contents = JSON.stringify(parseProject(JSON.stringify(data)), null, 2) + '\n';
    await fileSystem.writeFile(temp, contents, { flag: 'wx' });
    try {
      const current = await fileSystem.lstat(recordPath);
      if (!current.isFile() || current.isSymbolicLink()) throw Error('The default project record changed type.');
      await renameOver(temp, recordPath, { rename: (from, to) => fileSystem.rename(from, to) });
    } finally { await fileSystem.unlink(temp).catch(error => { if (error.code !== 'ENOENT') throw error; }); }
  }

  function mutate(action) {
    const next = pending.then(action);
    pending = next.catch(() => {});
    return next;
  }

  async function attach(directory) {
    if (!validAttachment(directory)) throw Error('Choose a local directory below a drive root.');
    return mutate(async () => {
      const resolved = await realDirectoryWithoutLinks(fileSystem, directory);
      await ensureRoot();
      const realRoot = await fileSystem.realpath(root);
      if (sameDirectory(resolved, realRoot) || withinDirectory(realRoot, resolved)) {
        throw Error('Application storage cannot be attached to its own default project.');
      }
      const project = await read();
      if (project.attachedDirectories.some(value => sameDirectory(value, resolved))) {
        return { state: 'already-attached', directory: resolved };
      }
      if (project.attachedDirectories.length >= maximumAttachments) throw Error('The default project has too many attached directories.');
      project.attachedDirectories.push(resolved);
      await save(project);
      for (const listener of listeners) listener();
      return { state: 'attached-default', directory: resolved };
    });
  }

  async function detach(directory) {
    if (!validAttachment(directory)) throw Error('Choose an attached directory.');
    return mutate(async () => {
      const project = await read();
      let resolved = directory;
      try { resolved = await realDirectoryWithoutLinks(fileSystem, directory); }
      catch (error) {
        if (error.code !== 'ENOENT') throw error; // Deleted directories still need to be detachable.
      }
      const next = project.attachedDirectories.filter(value => !sameDirectory(value, resolved));
      if (next.length === project.attachedDirectories.length) throw Error('The directory is not attached to the default project.');
      project.attachedDirectories = next;
      await save(project);
      for (const listener of listeners) listener();
      return { state: 'detached-default', directory };
    });
  }

  return {
    root, recordPath, read, attach, detach,
    onDidChange(listener) { listeners.add(listener); return { dispose() { listeners.delete(listener); } }; }
  };
}

module.exports = { createDefaultProject, parseProject, validAttachment, sameDirectory };
