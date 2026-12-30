'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { batch, onPath } = require('./run-commands');

// Settings > Tools > External Tools: programs of one's own that the menus run. The setting `rocketbrain.externalTools` holds
// them for the user and not for a project, so that a project cannot name a program to run.
// Notes of the original: docs/desktop-05500-external-tools.md

const TOOLS = 500, FILTERS = 50, TEXT = 32768;
const windows = process.platform === 'win32';
const text = value => typeof value === 'string' && value.length <= TEXT && !value.includes('\0') ? value : '';
const flag = (value, usual) => typeof value === 'boolean' ? value : usual;

// What the setting holds, without what cannot be a tool. The workbench reads it the same way (rocketbrainExternalTools.ts).
function readTools(value) {
  const ids = new Set();
  return (Array.isArray(value) ? value : []).slice(0, TOOLS).flatMap(item => {
    const name = text(item?.name).trim();
    if (!name || typeof item.id !== 'string' || !/^[a-z0-9]{4,40}$/u.test(item.id) || ids.has(item.id)) return [];
    ids.add(item.id);
    return [{ id: item.id, name, group: text(item.group).trim() || 'External Tools', description: text(item.description), program: text(item.program), arguments: text(item.arguments),
      workingDirectory: text(item.workingDirectory), filters: (Array.isArray(item.filters) ? item.filters : []).slice(0, FILTERS).map(text).filter(Boolean),
      enabled: flag(item.enabled, true), synchronize: flag(item.synchronize, true), console: flag(item.console, true), stdout: flag(item.stdout, false), stderr: flag(item.stderr, false) }];
  });
}
// How a run configuration names a tool in its file.
const toolAction = tool => `Tool_${tool.group}_${tool.name}`;

// The arguments of a line. Double quotes keep blanks, \" is a quote, and any other backslash is one, as in the path of a folder.
function splitLine(line) {
  const parts = [];
  let part = '', isPart = false, isQuoted = false;
  for (let at = 0; at < line.length; at++) {
    const char = line[at];
    if (char === '\\' && line[at + 1] === '"') { part += '"'; isPart = true; at++; }
    else if (char === '"') { isQuoted = !isQuoted; isPart = true; }
    else if (/\s/u.test(char) && !isQuoted) { if (isPart) parts.push(part); part = ''; isPart = false; }
    else { part += char; isPart = true; }
  }
  if (isPart) parts.push(part);
  return parts;
}

const isFile = file => fs.statSync(file, { throwIfNoEntry: false })?.isFile() === true;
// A name without a folder is looked for on the PATH alone: a program in the folder of a project does not take its place.
function findProgram(program, { cwd = '', env = process.env } = {}) {
  const names = windows && !/\.(?:exe|com|cmd|bat)$/iu.test(program) ? ['.exe', '.com', '.cmd', '.bat'].map(end => program + end) : [program];
  if (!/[\\/]/u.test(program)) return onPath(names, env);
  return names.map(name => path.resolve(cwd, name)).find(isFile);
}
function commandLine(program, args, options) {
  const found = findProgram(program, options);
  if (!found) throw Error(`There is no program ${program}.`);
  return windows && /\.(?:cmd|bat)$/iu.test(found) ? batch(found, args) : { args: [found, ...args] };
}

module.exports = { commandLine, findProgram, readTools, splitLine, toolAction };
