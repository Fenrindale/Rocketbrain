'use strict';

const { execFile } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { gitProgram } = require('./git-program');

/** Whether the repository leaves this folder out. Git says so with its exit code; nothing is written. */
function ignored(git, root, folder) {
  return new Promise(resolve => execFile(git, ['-C', root, 'check-ignore', '-q', '--', folder], { windowsHide: true, timeout: 10_000 },
    error => resolve(!error || error.code !== 1)));
}

/** The folder above a project folder that holds its repository. A project folder the repository ignores belongs to none. */
async function repositoryAbove(folder, { git = gitProgram(), exists = fs.existsSync, isIgnored = ignored } = {}) {
  if (exists(path.join(folder, '.git'))) return undefined;
  for (let root = path.dirname(folder), last = folder; root !== last; last = root, root = path.dirname(root)) {
    if (exists(path.join(root, '.git'))) return await isIgnored(git, root, folder) ? undefined : root;
  }
  return undefined;
}

module.exports = { repositoryAbove };
