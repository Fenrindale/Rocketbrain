'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { constants } = require('node:fs');

const profileIdPattern = /^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i;
const forbiddenName = /[<>:"/\\|?*\x00-\x1f]/;
const reservedName = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i;

function validateName(name, { sql = false } = {}) {
  if (typeof name !== 'string' || !name || name.length > 100 || name === '.' || name === '..' ||
      name.trim() !== name || /[. ]$/.test(name) || forbiddenName.test(name) || reservedName.test(name) ||
      sql && !/\.sql$/i.test(name)) {
    throw Error(sql ? 'Enter a local .sql console file name without path separators.' :
      'Enter a directory name without path separators.');
  }
  return name;
}

function within(root, candidate) {
  const relative = path.relative(root, candidate);
  return relative && relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative);
}

function createManagedConsoleFiles(storageUri) {
  if (storageUri?.scheme !== 'file' || !storageUri.fsPath) throw Error('Local application storage is required for query consoles.');
  const root = path.resolve(storageUri.fsPath, 'query-consoles');

  function profileDirectory(profileId) {
    if (!profileIdPattern.test(profileId || '')) throw Error('Choose a saved database profile.');
    return path.join(root, profileId);
  }
  function inspectFile(uri, expectedProfileId) {
    if (uri?.scheme !== 'file' || !uri.fsPath || uri.query || uri.fragment) throw Error('Choose an application-owned SQL console file.');
    const file = path.resolve(uri.fsPath);
    if (!within(root, file)) throw Error('The SQL console is outside application storage.');
    const parts = path.relative(root, file).split(path.sep);
    const profileId = parts.shift();
    if (!profileIdPattern.test(profileId) || parts.length < 1 || parts.some(part => !part || part === '.' || part === '..')) {
      throw Error('The SQL console has an invalid data source path.');
    }
    if (expectedProfileId && profileId.toLowerCase() !== expectedProfileId.toLowerCase()) {
      throw Error('The SQL console belongs to a different data source.');
    }
    validateName(parts.at(-1), { sql: true });
    for (const part of parts.slice(0, -1)) validateName(part);
    return { file, profileId, relative: parts.join(path.sep), directory: path.dirname(file) };
  }
  function inspectDirectory(directory, expectedProfileId) {
    const value = typeof directory === 'string' ? directory : directory?.fsPath;
    if (!value) throw Error('Choose a console directory.');
    const target = path.resolve(value);
    if (!within(root, target)) throw Error('The console directory is outside application storage.');
    const parts = path.relative(root, target).split(path.sep);
    const profileId = parts.shift();
    if (!profileIdPattern.test(profileId) || expectedProfileId && profileId.toLowerCase() !== expectedProfileId.toLowerCase() ||
        parts.some(part => { try { validateName(part); return false; } catch { return true; } })) {
      throw Error('The console directory belongs to a different data source.');
    }
    return { directory: target, profileId };
  }
  async function ensureRoot() {
    await fs.mkdir(root, { recursive: true });
    const info = await fs.lstat(root);
    if (!info.isDirectory() || info.isSymbolicLink()) throw Error('The application console directory is not a regular directory.');
  }
  async function noLinks(target, { file = false } = {}) {
    if (!within(root, target) && target !== root) throw Error('The console path escaped application storage.');
    let current = root;
    const parts = path.relative(root, target).split(path.sep).filter(Boolean);
    for (const [index, part] of parts.entries()) {
      current = path.join(current, part);
      const info = await fs.lstat(current);
      if (info.isSymbolicLink() || (file && index === parts.length - 1 ? !info.isFile() : !info.isDirectory())) {
        throw Error('Console paths must not contain links or non-file entries.');
      }
    }
  }
  async function assertFile(uri, expectedProfileId) {
    const target = inspectFile(uri, expectedProfileId);
    await ensureRoot();
    await noLinks(target.file, { file: true });
    return target;
  }
  async function assertDirectory(directory, expectedProfileId) {
    const target = inspectDirectory(directory, expectedProfileId);
    await ensureRoot();
    await noLinks(target.directory);
    return target;
  }
  async function ensureProfileDirectory(profileId) {
    await ensureRoot();
    const directory = profileDirectory(profileId);
    await fs.mkdir(directory, { recursive: true });
    await noLinks(directory);
    return directory;
  }
  async function listSources() {
    try {
      await ensureRoot();
      const entries = await fs.readdir(root, { withFileTypes: true });
      return entries.filter(entry => entry.isDirectory() && !entry.isSymbolicLink() && profileIdPattern.test(entry.name))
        .map(entry => ({ profileId: entry.name, directory: profileDirectory(entry.name) }));
    } catch (error) {
      if (error.code === 'ENOENT') return [];
      throw error;
    }
  }
  async function listDirectory(directory, profileId) {
    const target = await assertDirectory(directory, profileId);
    const entries = await fs.readdir(target.directory, { withFileTypes: true });
    return entries.filter(entry => {
      try { validateName(entry.name, { sql: entry.isFile() }); }
      catch { return false; }
      return !entry.isSymbolicLink() && (entry.isDirectory() || entry.isFile() && /\.sql$/i.test(entry.name));
    }).map(entry => ({ name: entry.name,
      directory: entry.isDirectory(), path: path.join(target.directory, entry.name), profileId: target.profileId }));
  }
  // New consoles are named after Database | Query Files and Consoles: Default file name, then _1, _2 and so on.
  async function createConsole(profileId, directory = profileDirectory(profileId), base = 'console') {
    validateName(`${base}.sql`, { sql: true });
    await ensureProfileDirectory(profileId);
    const target = await assertDirectory(directory, profileId);
    for (let index = 0; index < 128; index++) {
      const name = index ? `${base}_${index}.sql` : `${base}.sql`;
      const file = path.join(target.directory, name);
      try {
        const handle = await fs.open(file, 'wx');
        await handle.close();
        return file;
      } catch (error) { if (error.code !== 'EEXIST') throw error; }
    }
    throw Error('Rename or move an unused console before creating another one here.');
  }
  /** A SQL file by its whole name. */
  async function createFile(profileId, parent, name) {
    validateName(name, { sql: true });
    await ensureProfileDirectory(profileId);
    const target = await assertDirectory(parent, profileId), file = path.join(target.directory, name);
    try { await (await fs.open(file, 'wx')).close(); } catch (error) { throw error.code === 'EEXIST' ? Error(`'${name}' is already there.`) : error; }
    return file;
  }
  /** Removes a directory of consoles that is empty. One with something in it stays, also with a file the tree does not show. */
  async function removeEmptyDirectory(directory, profileId) {
    const target = await assertDirectory(directory, profileId);
    try { await fs.rmdir(target.directory); return true; } catch (error) { if (['ENOTEMPTY', 'EEXIST', 'ENOENT', 'EPERM'].includes(error.code)) return false; throw error; }
  }
  async function createDirectory(profileId, parent, name) {
    validateName(name);
    await ensureProfileDirectory(profileId);
    const target = await assertDirectory(parent, profileId);
    const directory = path.join(target.directory, name);
    await fs.mkdir(directory);
    await noLinks(directory);
    return directory;
  }
  async function copyConsole(uri, destination, name) {
    const source = await assertFile(uri);
    const target = await assertDirectory(destination, source.profileId);
    validateName(name, { sql: true });
    const file = path.join(target.directory, name);
    if (path.resolve(file) === source.file) throw Error('Choose a different console name or directory.');
    await fs.copyFile(source.file, file, constants.COPYFILE_EXCL);
    return file;
  }
  async function moveConsole(uri, destination, name) {
    const source = await assertFile(uri);
    const target = await assertDirectory(destination, source.profileId);
    validateName(name, { sql: true });
    const file = path.join(target.directory, name);
    if (path.resolve(file) === source.file) return file;
    await fs.copyFile(source.file, file, constants.COPYFILE_EXCL);
    try { await fs.unlink(source.file); }
    catch (error) { throw new Error('The console was copied, but its old file could not be removed. Review both files before retrying.', { cause: error }); }
    return file;
  }
  async function deleteConsole(uri) {
    const source = await assertFile(uri);
    await fs.unlink(source.file);
  }

  return { root, profileDirectory, inspectFile, inspectDirectory, assertFile, assertDirectory,
    ensureProfileDirectory, listSources, listDirectory, createConsole, createFile, createDirectory, removeEmptyDirectory,
    copyConsole, moveConsole, deleteConsole };
}

module.exports = { createManagedConsoleFiles, validateName };
