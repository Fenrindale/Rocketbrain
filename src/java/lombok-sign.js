'use strict';

const fs = require('node:fs');
const { namesLombok } = require('./annotation-processing');

// Whether a project uses Lombok. The engine can only load it when it starts, and loading it for nothing makes a start some seconds longer. So
// it is looked for twice: before the start in the files, which is a guess, and afterwards in the class paths of the modules, which is right.

const BUILD_FILES = 200, LARGEST = 1048576, SOURCES = 60, BEGINNING = 4096;

/** The files are those that the walk of the start names (inspectEclipseMetadata). */
function textOf(file) {
  try { return fs.statSync(file).size <= LARGEST ? fs.readFileSync(file, 'utf8') : ''; } catch { return ''; }
}

/** The imports stand at the beginning of a file. */
function importsLombok(file) {
  let handle; try { handle = fs.openSync(file, 'r'); const start = Buffer.alloc(BEGINNING), size = fs.readSync(handle, start, 0, BEGINNING, 0); return /^\s*import\s+(?:static\s+)?lombok\./mu.test(start.toString('utf8', 0, size)); } catch { return false; } finally { if (handle !== undefined) fs.closeSync(handle); }
}

/** So many of a list, from all parts of it. */
const spread = (list, count) => list.length <= count ? list : Array.from({ length: count }, (_, index) => list[Math.floor(index * list.length / count)]);

const isNewer = (file, time) => { try { return fs.statSync(file).mtimeMs > time; } catch { return false; } };

/**
 * Before the start: 'last time', 'build file', 'source' or undefined. `remembered` is what the class paths said the last time, { lombok, seen },
 * where `seen` is the start of the engine that read them. Without Lombok then, the word in a build file counts only when one of these files is newer.
 * The sources find what a build file does not say: Lombok that comes with a parent POM or a plugin from elsewhere.
 */
function signBefore({ buildFiles = [], sources = [] }, remembered) {
  if (remembered?.lombok) return 'last time';
  const files = buildFiles.slice(0, BUILD_FILES);
  if (remembered && !files.some(file => isNewer(file, remembered.seen))) return undefined;
  if (files.some(file => namesLombok(textOf(file)))) return 'build file';
  return spread(sources, SOURCES).some(importsLombok) ? 'source' : undefined;
}

/** After an import: the names of the modules that have Lombok on their class path (usesLombok, workbench-model.js). */
const signAfter = projects => projects.filter(project => project.usesLombok).map(project => project.name);

module.exports = { signAfter, signBefore };
