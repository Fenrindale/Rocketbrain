'use strict';

const fs = require('node:fs');
const path = require('node:path');

// The Java files of the inspector, runtime/java-inspections, and of the layout, runtime/java-layout. The packed extension has each of them in one file beside it
// (scripts/build.js), which is read when the program is first needed: they are several MB, too much for the code that is loaded at every start.
const INSPECTIONS = 'java-inspections', LAYOUT = 'java-layout', folderOf = name => path.join(__dirname, '..', '..', 'runtime', name);

/** The texts by name, with the line ends of one kind: what is compiled out of them is kept under a name made of these texts. */
const readSources = (folder = folderOf(INSPECTIONS)) => Object.fromEntries(fs.readdirSync(folder).filter(name => name.endsWith('.java')).sort().map(name => [name, fs.readFileSync(path.join(folder, name), 'utf8').replaceAll('\r\n', '\n')]));

const kept = new Map();
function sourcesOf(name) {
  const packed = path.join(__dirname, `${name}.json`); if (!kept.has(name)) kept.set(name, fs.existsSync(packed) ? JSON.parse(fs.readFileSync(packed, 'utf8')) : readSources(folderOf(name))); return kept.get(name);
}
const inspectorSources = () => sourcesOf(INSPECTIONS), layoutSources = () => sourcesOf(LAYOUT);

module.exports = { inspectorSources, layoutSources, readLayoutSources: () => readSources(folderOf(LAYOUT)), readSources };
