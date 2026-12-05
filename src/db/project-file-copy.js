'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

function inside(root, target) {
  const relative = path.relative(root, target);
  return relative === '' || (relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative));
}

function validateCopyName(name) {
  if (typeof name !== 'string' || !name || name.length > 255 || name === '.' || name === '..' ||
      /[<>:"/\\|?*\u0000-\u001f]/u.test(name) || /[. ]$/u.test(name) ||
      /^(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\.|$)/iu.test(name)) {
    throw Error('Enter a valid file or directory name.');
  }
  return name;
}

async function noSymlinks(source) {
  const stat = await fs.lstat(source);
  if (stat.isSymbolicLink()) throw Error('Copying symbolic links is not supported.');
  if (!stat.isDirectory()) {
    if (!stat.isFile()) throw Error('Choose a regular file or directory to copy.');
    return;
  }
  for (const entry of await fs.readdir(source)) await noSymlinks(path.join(source, entry));
}

async function copyProjectFile({ source, directory, name, roots, allowExternalDirectory = false }) {
  validateCopyName(name);
  if (typeof source !== 'string' || typeof directory !== 'string' || !Array.isArray(roots) || !roots.length) {
    throw Error('Choose a project file and target directory.');
  }
  const realRoots = await Promise.all(roots.map(root => fs.realpath(root)));
  const realSource = await fs.realpath(source);
  const realDirectory = await fs.realpath(directory);
  if (!realRoots.some(root => inside(root, realSource)) ||
      !allowExternalDirectory && !realRoots.some(root => inside(root, realDirectory))) {
    throw Error('The source must be in an open or attached project directory. Choose the external target with Browse.');
  }
  const directoryStat = await fs.stat(realDirectory);
  if (!directoryStat.isDirectory()) throw Error('Choose a target directory.');
  const sourceStat = await fs.lstat(source);
  if (sourceStat.isSymbolicLink()) throw Error('Copying symbolic links is not supported.');
  if (sourceStat.isDirectory() && inside(realSource, realDirectory)) {
    throw Error('A directory cannot be copied into itself or a child directory.');
  }
  await noSymlinks(source);
  const destination = path.join(realDirectory, name);
  if (inside(realSource, destination) && sourceStat.isDirectory()) {
    throw Error('A directory cannot be copied into itself or a child directory.');
  }
  try {
    await fs.lstat(destination);
    const error = Error('A file or directory with that name already exists.');
    error.code = 'EEXIST';
    throw error;
  } catch (error) { if (error.code !== 'ENOENT') throw error; }
  const staging = path.join(realDirectory, `.rocketbrain-copy-${randomUUID()}`);
  try {
    await fs.cp(source, staging, { recursive: true, force: false, errorOnExist: true, dereference: false });
    await fs.rename(staging, destination);
    return destination;
  } catch (error) {
    await fs.rm(staging, { recursive: true, force: true });
    throw error;
  }
}

module.exports = { copyProjectFile, validateCopyName };
