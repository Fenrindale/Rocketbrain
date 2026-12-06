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

function sourceKey(source) {
  return createHash('sha256').update(path.normalize(source).toLowerCase()).digest('hex').slice(0, 20);
}

async function migratedScratchPath(source, scratchDirectory) {
  if (!source || !scratchDirectory) return;
  const marker = path.join(path.dirname(scratchDirectory), 'java-scratch-migrations', sourceKey(source) + '.json');
  let record;
  try {
    if (!await regularScratch(marker)) return;
    record = JSON.parse(await fs.readFile(marker, 'utf8'));
  } catch (error) { if (error.code === 'ENOENT') return; throw error; }
  const name = record?.copy;
  if (record.version !== 1 || typeof name !== 'string' || !name.endsWith('.jsh') ||
      !SCRATCH_NAME.test(path.basename(name, '.jsh')) || path.basename(name) !== name) return;
  const target = path.join(scratchDirectory, name);
  try { return await regularScratch(target) ? target : undefined; }
  catch (error) { if (error.code === 'ENOENT') return; throw error; }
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
    const key = sourceKey(source);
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
      const suffix = `-${key.slice(0, 12)}${index ? '-' + (index + 1) : ''}`;
      const candidate = path.join(scratchDirectory, stem.slice(0, 80 - suffix.length) + suffix + '.jsh');
      assertTrusted();
      try {
        await fs.copyFile(source, candidate, constants.COPYFILE_EXCL);
        destination = candidate;
        break;
      } catch (error) {
        if (error.code !== 'EEXIST') throw error;
        const candidateStat = await fs.stat(candidate);
        if (candidateStat.size === before.size && await digest(candidate) === await digest(source)) {
          destination = candidate;
          break;
        }
      }
    }
    if (!destination) throw Error('Too many Java scratches share the same name.');
    const after = await fs.stat(source);
    if (before.size !== after.size || before.mtimeMs !== after.mtimeMs) {
      continue;
    }
    // Keep the old file as a backup. The marker avoids reimporting it after
    // the global copy is edited or intentionally deleted.
    try {
      assertTrusted();
      await fs.writeFile(marker, JSON.stringify({ version: 1, copy: path.basename(destination) }) + '\n',
        { encoding: 'utf8', flag: 'wx' });
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      const info = await fs.lstat(marker);
      if (!info.isFile() || info.isSymbolicLink()) throw Error('Java scratch migration marker is not a plain file.');
      continue;
    }
    copied.push({ source, destination });
  }
  return copied;
}

module.exports = { SCRATCH_NAME, storagePaths, regularScratch, migratedScratchPath,
  migrateLegacyScratchFiles };
