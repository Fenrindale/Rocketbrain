'use strict';

// Which Git runs (Settings > Version Control > Git, Path to Git executable; docs/desktop-05810-git-settings.md). Every part of Rocketbrain
// that starts Git asks here. Both settings belong to the user: a project that came from elsewhere cannot name a program to run.

const fs = require('node:fs');
const path = require('node:path');
const { configuredGitPath, wslLocation } = require('../git/git-executable');

const SECTION = 'rocketbrain.git', PATH = 'executablePath', OF_PROJECTS = 'projectExecutablePaths';
let program = 'git';
const gitProgram = () => program;
/** Whether it did not start at all: there is no such file, or it is no program. */
const notStarted = error => error?.code === 'ENOENT' || /^spawn/.test(error?.syscall ?? '') && error.code !== 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER';
/** What to say then. */
const missingGit = () => program === 'git' ? 'Git is not on the path of Rocketbrain.' : `Git could not be started as ${program}. Choose it in Settings > Version Control > Git.`;

/** The name of a project among the paths that count for one project only. */
const projectKey = folder => { const place = path.resolve(folder).replace(/\\/g, '/').replace(/\/+$/, ''); return process.platform === 'win32' ? place.toLowerCase() : place; };
/** The path that counts: the one of the project, then the one of all projects. What is no path of a program on this computer is none. */
function chosenGit({ own, all, folder }) {
  const kept = folder && own && typeof own === 'object' ? own[projectKey(folder)] : undefined;
  // The project has a choice of its own, which is the Git that is found.
  if (typeof kept === 'string' && !kept.trim()) return 'git';
  for (const value of [kept, all]) {
    if (typeof value !== 'string' || !value.trim()) continue;
    // A Git inside WSL works for projects in WSL only (src/git/git-executable.js), which clone uses.
    try { const found = configuredGitPath(value); if (found && !wslLocation(found)) return found; } catch { /* the next one */ }
  }
  return 'git';
}
/** Where Git is found when no path is chosen. */
function detectedGit(env = process.env, platform = process.platform) {
  const names = platform === 'win32' ? ['git.exe', 'git.cmd'] : ['git'], folders = String(env.PATH ?? env.Path ?? '').split(path.delimiter);
  for (const folder of folders) for (const name of names) {
    if (!folder || !path.isAbsolute(folder)) continue; const file = path.join(folder, name);
    try { if (fs.statSync(file).isFile()) return file; } catch { /* not here */ }
  }
  return null;
}

/** Keeps to the settings while they change. */
function followGitProgram(vscode, changed = () => {}) {
  const read = () => {
    const section = vscode.workspace.getConfiguration?.(SECTION), folder = vscode.workspace.workspaceFolders?.find(item => item.uri.scheme === 'file')?.uri.fsPath;
    return chosenGit({ own: section?.get?.(OF_PROJECTS), all: section?.get?.(PATH), folder });
  };
  program = read();
  const heard = [vscode.workspace.onDidChangeConfiguration?.(event => {
    if (![PATH, OF_PROJECTS].some(name => event.affectsConfiguration(`${SECTION}.${name}`))) return;
    const now = read(); if (now === program) return; program = now; changed();
  })];
  return { dispose() { for (const item of heard) item?.dispose(); program = 'git'; } };
}

module.exports = { SECTION, PATH, OF_PROJECTS, gitProgram, notStarted, missingGit, projectKey, chosenGit, detectedGit, followGitProgram };
