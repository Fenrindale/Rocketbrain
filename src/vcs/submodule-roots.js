'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { inside, inspectRepository } = require('./changelist-git');
const { gitProgram } = require('./git-program');

const run = promisify(execFile);
const decoder = new TextDecoder('utf-8', { fatal: true });
const same = (left, right) => process.platform === 'win32'
  ? path.resolve(left).toLowerCase() === path.resolve(right).toLowerCase()
  : path.resolve(left) === path.resolve(right);

async function configuredPaths(directory, fileSystem = fs, gitConfig = async file => {
  const { stdout } = await run(gitProgram(), ['config', '--null', '--file', file, '--get-regexp', '^submodule\\..*\\.path$'], {
    cwd: directory, encoding: 'buffer', windowsHide: true, timeout: 5000, maxBuffer: 128 * 1024,
    env: Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^GIT_/i.test(key)))
  });
  return stdout;
}) {
  const marker = path.join(directory, '.gitmodules');
  try {
    const real = await fileSystem.realpath(marker);
    if (!inside(directory, real) || !(await fileSystem.stat(real)).isFile()) return [];
    const records = decoder.decode(await gitConfig(real)).split('\0');
    if (records.pop() !== '') return [];
    return records.map(record => {
      const separator = record.indexOf('\n');
      return separator === -1 ? '' : record.slice(separator + 1);
    }).filter(Boolean);
  } catch { return []; }
}

async function discoverSubmoduleRoots(projectRoot, {
  fileSystem = fs, inspect = inspectRepository, gitConfig
} = {}) {
  const workspace = await fileSystem.realpath(projectRoot);
  const pending = [workspace], visited = new Set(), discovered = [];
  for (let index = 0; index < pending.length && index < 100; index++) {
    const parent = pending[index];
    const key = process.platform === 'win32' ? parent.toLowerCase() : parent;
    if (visited.has(key)) continue;
    visited.add(key);
    const paths = await configuredPaths(parent, fileSystem, gitConfig);
    for (const relative of paths) {
      if (!relative || path.isAbsolute(relative) || /^[A-Za-z]:/.test(relative)) continue;
      try {
        const candidate = await fileSystem.realpath(path.resolve(parent, relative));
        if (!inside(parent, candidate) || !inside(workspace, candidate) || same(parent, candidate) ||
            discovered.some(item => same(item, candidate))) continue;
        const repo = await inspect(candidate, workspace);
        if (!repo?.root || !same(repo.root, candidate)) continue;
        discovered.push(candidate);
        if (pending.length < 100) pending.push(candidate);
        if (discovered.length >= 100) return discovered;
      } catch { /* An uninitialized or inaccessible submodule is not an active Git root. */ }
    }
  }
  return discovered;
}

module.exports = { discoverSubmoduleRoots };
