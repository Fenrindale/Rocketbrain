'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { constants } = require('node:fs');
const { createReadStream } = require('node:fs');
const { createHash } = require('node:crypto');
const { physicalDirectory } = require('./file-templates');

const SCRATCH_NAME = /^[A-Za-z][A-Za-z0-9_-]{0,79}$/;

function storagePaths(context) {
  const globalRoot = (context.globalStorageUri || context.storageUri)?.fsPath;
  if (!globalRoot || !path.isAbsolute(globalRoot)) throw Error('Java Scratch needs local application storage.');
  const workspaceRoot = context.storageUri?.fsPath;
  const sameRoot = workspaceRoot && path.normalize(workspaceRoot).toLowerCase() ===
    path.normalize(globalRoot).toLowerCase();
  return {
    scratchDirectory: path.join(globalRoot, 'java-scratch'),
    legacyDirectory: workspaceRoot && !sameRoot ? path.join(workspaceRoot, 'java-scratch') : undefined,
    runDirectory: path.join(workspaceRoot || globalRoot, 'java-scratch-runs')
  };
}

async function regularScratch(file) {
  const info = await fs.lstat(file);
  return info.isFile() && !info.isSymbolicLink() &&
    path.relative(await fs.realpath(file), file) === '';
}

async function digest(file) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}

async function removeUnchangedRaceCopy(source, destination) {
  try {
    const [sourceBefore, copyBefore] = await Promise.all([fs.stat(source), fs.stat(destination)]);
    if (sourceBefore.size !== copyBefore.size || await digest(source) !== await digest(destination)) return;
    const copyAfter = await fs.stat(destination);
    if (copyAfter.size === copyBefore.size && copyAfter.mtimeMs === copyBefore.mtimeMs) {
      await fs.unlink(destination);
    }
  } catch (error) { if (error.code !== 'ENOENT') throw error; }
}

async function migrateLegacyScratchFiles({ legacyDirectory, scratchDirectory,
  isOpen = () => false, assertTrusted = () => {} }) {
  if (!legacyDirectory || !path.isAbsolute(legacyDirectory) || !path.isAbsolute(scratchDirectory) ||
      path.normalize(legacyDirectory).toLowerCase() === path.normalize(scratchDirectory).toLowerCase()) return [];
  try { await physicalDirectory(legacyDirectory); }
  catch (error) { if (error.code === 'ENOENT') return []; throw error; }
  assertTrusted();
  await fs.mkdir(path.dirname(scratchDirectory), { recursive: true });
  await physicalDirectory(path.dirname(scratchDirectory));
  await fs.mkdir(scratchDirectory, { recursive: true });
  await physicalDirectory(scratchDirectory);
  const migrationDirectory = path.join(path.dirname(scratchDirectory), 'java-scratch-migrations');
  await fs.mkdir(migrationDirectory, { recursive: true });
  await physicalDirectory(migrationDirectory);
  const copied = [];
  for (const entry of (await fs.readdir(legacyDirectory, { withFileTypes: true })).sort((a, b) =>
    a.name.localeCompare(b.name))) {
    if (!entry.isFile() || !entry.name.endsWith('.jsh') ||
        !SCRATCH_NAME.test(path.basename(entry.name, '.jsh'))) continue;
    const source = path.join(legacyDirectory, entry.name);
    if (isOpen(source) || !await regularScratch(source)) continue;
    const key = createHash('sha256').update(path.normalize(source).toLowerCase()).digest('hex').slice(0, 20);
    const marker = path.join(migrationDirectory, key + '.json');
    try {
      const info = await fs.lstat(marker);
      if (!info.isFile() || info.isSymbolicLink()) throw Error('Java scratch migration marker is not a plain file.');
      continue;
    } catch (error) { if (error.code !== 'ENOENT') throw error; }
    const before = await fs.stat(source);
    const stem = path.basename(entry.name, '.jsh');
    let destination;
    for (let index = 0; index < 1000; index++) {
      const suffix = index ? `-${key.slice(0, 8)}${index === 1 ? '' : '-' + index}` : '';
      const candidate = path.join(scratchDirectory, stem.slice(0, 80 - suffix.length) + suffix + '.jsh');
      assertTrusted();
      try {
        await fs.copyFile(source, candidate, constants.COPYFILE_EXCL);
        destination = candidate;
        break;
      } catch (error) { if (error.code !== 'EEXIST') throw error; }
    }
    if (!destination) throw Error('Too many Java scratches share the same name.');
    const after = await fs.stat(source);
    if (before.size !== after.size || before.mtimeMs !== after.mtimeMs) {
      await fs.unlink(destination);
      continue;
    }
    // Keep the old file as a backup. The marker avoids reimporting it after
    // the global copy is edited or intentionally deleted.
    try {
      assertTrusted();
      await fs.writeFile(marker, JSON.stringify({ version: 1, copy: path.basename(destination) }) + '\n',
        { encoding: 'utf8', flag: 'wx' });
    } catch (error) {
      if (error.code !== 'EEXIST') {
        await removeUnchangedRaceCopy(source, destination);
        throw error;
      }
      const info = await fs.lstat(marker);
      if (!info.isFile() || info.isSymbolicLink()) throw Error('Java scratch migration marker is not a plain file.');
      await removeUnchangedRaceCopy(source, destination);
      continue;
    }
    copied.push({ source, destination });
  }
  return copied;
}

module.exports = { SCRATCH_NAME, storagePaths, regularScratch, migrateLegacyScratchFiles };
