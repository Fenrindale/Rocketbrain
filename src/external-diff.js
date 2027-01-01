'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { commandLine, findProgram, splitLine } = require('./java/external-tools');
const { gitRead, invokeGit } = require('./vcs/changelist-git');

// Settings > Tools > Diff & Merge > External Diff Tools: programs that compare or merge files in place of the windows of Rocketbrain.
// The settings hold for the user and not for a project, so that a project cannot name a program to run.
// Notes of the original: docs/desktop-05900-external-diff-tools.md

const TOOLS = 200, TEXT = 32768, MOST = 128 * 1024 * 1024, KINDS = ['diff', 'merge'], USUAL = Object.freeze({ diff: '%1 %2 %3', merge: '%1 %2 %3 %4' });
const text = value => typeof value === 'string' && value.length <= TEXT && !value.includes('\0') ? value : '';

// A tool as the setting or the window of a tool gives it. The workbench reads it the same way (rocketbrainExternalDiff.ts).
function readDiffTool(item) {
  const name = text(item?.name).trim(), kind = item?.kind;
  if (!name || !KINDS.includes(kind)) return undefined;
  return { name, kind, program: text(item.program), arguments: typeof item.arguments === 'string' ? text(item.arguments) : USUAL[kind], trustExitCode: kind === 'merge' && item.trustExitCode === true };
}
function readDiffTools(value) {
  const seen = new Set();
  return (Array.isArray(value) ? value : []).slice(0, TOOLS).flatMap(item => {
    const tool = readDiffTool(item), key = `${tool?.kind} ${tool?.name}`;
    if (!tool || seen.has(key)) return [];
    seen.add(key); return [tool];
  });
}

// The pattern is taken apart at its blanks first, so that a path with blanks stays one argument. %1 is the left file, %2 the right one, %3 the
// common one and %4 the result. An argument that is nothing but a file that is not there falls away.
function placeFiles(pattern, files) {
  return splitLine(pattern).flatMap(part => {
    const lone = /^%([1-4])$/u.exec(part);
    if (lone && files[lone[1] - 1] === undefined) return [];
    return [part.replace(/%([1-4])/gu, (_, index) => files[index - 1] ?? '')];
  });
}

// The command line of a tool. It starts in the folder of the program and not in one of the project, whose files the program could take for its own.
function toolLine(tool, files, { env = process.env } = {}) {
  const program = tool.program.trim().replace(/^"(.*)"$/su, '$1');
  if (!program) throw Error(`${tool.name} names no program.`);
  const found = findProgram(program, { cwd: os.homedir(), env });
  if (!found) throw Error(`There is no program ${program}.`);
  const file = path.resolve(found);
  return { cwd: path.dirname(file), ...commandLine(file, placeFiles(tool.arguments, files), { env }) };
}

// The name of a version that is on no disk: where it comes from, and the name of the file with its ending, by which programs know the language.
const versionName = (name, mark) => `${mark}_${(path.basename(String(name)) || 'file').replace(/[<>:"/\\|?*\p{Cc}]+/gu, '_').slice(-120)}`;

// A revision as the working tree would hold it, with the line ends and filters of the repository. Git keeps LF where the files of a Windows
// checkout have CRLF, and a program would call every line different.
async function asCheckedOut(file, bytes) {
  let folder = path.dirname(file), below = path.basename(file);
  while (!await fs.promises.stat(folder).then(stat => stat.isDirectory(), () => false)) {
    const up = path.dirname(folder); if (up === folder) return bytes;
    below = `${path.basename(folder)}/${below}`; folder = up;
  }
  try {
    const [root, prefix = ''] = (await gitRead(folder, ['rev-parse', '--show-toplevel', '--show-prefix'], { localOnly: true })).toString('utf8').split(/\r?\n/u);
    const id = (await invokeGit(root, ['hash-object', '--stdin', '--no-filters'], bytes, { localOnly: true })).stdout.toString('latin1').trim();
    return (await invokeGit(root, ['cat-file', '--filters', `--path=${prefix}${below}`, id], undefined, { localOnly: true, most: MOST })).stdout;
  } catch { return bytes; }
}

// The files that are written for the programs. A program may read them after its first process ended, when it hands them to a window that is open
// already, so they stay until this window closes. What a window left behind goes after some days.
const PREFIX = 'rocketbrain-diff-', OWN = /^rocketbrain-diff-[A-Za-z0-9]{6}$/u, KEPT = 3 * 24 * 60 * 60 * 1000;
const makeFolder = (base = os.tmpdir()) => fs.promises.mkdtemp(path.join(base, PREFIX));
const isOwnFolder = (folder, base = os.tmpdir()) => typeof folder === 'string' && OWN.test(path.basename(folder)) && path.relative(base, path.dirname(folder)) === '';
async function sweepFolders({ base = os.tmpdir(), now = Date.now(), kept = KEPT } = {}) {
  for (const name of await fs.promises.readdir(base).catch(() => [])) {
    if (!OWN.test(name)) continue;
    const folder = path.join(base, name), stat = await fs.promises.lstat(folder).catch(() => undefined);
    if (stat?.isDirectory() && now - stat.mtimeMs > kept) await fs.promises.rm(folder, { recursive: true, force: true }).catch(() => {});
  }
}

module.exports = { KINDS, USUAL, asCheckedOut, isOwnFolder, makeFolder, placeFiles, readDiffTool, readDiffTools, sweepFolders, toolLine, versionName };
