'use strict';

const fs = require('node:fs');
const path = require('node:path');

// The Java files of the inspector, runtime/java-inspections. The packed extension has them in one file beside it (scripts/build.js), which is
// read when the inspector is first needed: they are several MB, too much for the code that is loaded at every start.
const PACKED = path.join(__dirname, 'java-inspections.json'), FOLDER = path.join(__dirname, '..', '..', 'runtime', 'java-inspections');

/** The texts by name, with the line ends of one kind: what is compiled out of them is kept under a name made of these texts. */
const readSources = (folder = FOLDER) => Object.fromEntries(fs.readdirSync(folder).filter(name => name.endsWith('.java')).sort().map(name => [name, fs.readFileSync(path.join(folder, name), 'utf8').replaceAll('\r\n', '\n')]));

let kept;
function inspectorSources() {
  return kept ??= fs.existsSync(PACKED) ? JSON.parse(fs.readFileSync(PACKED, 'utf8')) : readSources();
}

module.exports = { inspectorSources, readSources };
