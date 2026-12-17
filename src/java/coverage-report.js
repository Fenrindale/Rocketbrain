'use strict';

const path = require('node:path');
const { fileURLToPath, pathToFileURL } = require('node:url');

// What the reader of JaCoCo's data says (runtime/java-coverage/CoverageReader.java), as classes of the project: how many of the
// classes, methods, lines and branches ran, and how each line of a file did (docs/desktop-03280-coverage.md).

// A line ran in full, in part or not at all.
const LINE = Object.freeze({ none: 0, part: 1, full: 2 });
const LIMIT = 500_000;
const fail = message => Object.assign(Error(message), { code: 'ROCKETBRAIN_COVERAGE' });
const count = value => { if (!/^\d{1,9}$/u.test(value ?? '')) throw fail('The coverage data could not be read.'); return Number(value); };

// The classes as they were compiled. A line that belongs to several methods, such as one with a lambda, counts as the last of them did.
function readClasses(text) {
  const classes = [];
  let type, rows = 0, ended = false;
  for (const line of String(text).split('\n')) {
    const [kind, ...parts] = line.split('\t');
    if (++rows > LIMIT * 4) throw fail('The coverage data is too large.');
    if (kind === 'class') { type = { name: parts[0].replaceAll('/', '.'), source: parts[1] || '', changed: parts[2] === '1', methods: [0, 0], lines: new Map() }; classes.push(type); }
    else if (kind === 'method' && type) { type.methods[0] += parts[2] === '1' ? 1 : 0; type.methods[1]++; }
    else if (kind === 'line' && type) type.lines.set(count(parts[0]), [Math.min(count(parts[1]), LINE.full), count(parts[2]), count(parts[3])]);
    else if (kind === 'end') ended = true;
  }
  if (!ended) throw fail('The coverage data could not be read.');
  return classes;
}

/** What a run started from a class measures: the classes of its package. */
const packagePattern = name => { const found = packageOf(name ?? ''); return found ? [{ name: `${found}.*`, enabled: true }] : []; };
const packageOf = name => name.includes('.') ? name.slice(0, name.lastIndexOf('.')) : '';
// The class of a file that a class stands in: its own name up to the first $, when there is such a class.
function outerName(name, known) {
  for (let at = name.indexOf('$', name.lastIndexOf('.') + 2); at > 0; at = name.indexOf('$', at + 1)) if (known.has(name.slice(0, at))) return name.slice(0, at);
  return name;
}

/** The classes that stand on their own, each with the ones inside it. `locate` finds the file of a class. */
function projectClasses(classes, locate = () => undefined) {
  const known = new Set(classes.map(item => item.name)), found = new Map(), files = new Map();
  for (const item of classes) {
    // A class without lines, such as a plain interface, is not measured.
    if (!item.lines.size) continue;
    const name = outerName(item.name, known), file = item.source && locate(`${packageOf(item.name).replaceAll('.', '/')}/${item.source}`.replace(/^\//u, '')), uri = file && pathToFileURL(file).href;
    let row = found.get(name);
    if (!row) found.set(name, row = { name, counts: [0, 0, 0, 0, 0, 0, 0, 0] });
    if (uri) row.uri ??= uri;
    const { counts } = row, lines = [...item.lines.values()];
    counts[0] += lines.some(([state]) => state) ? 1 : 0; counts[1]++;
    counts[2] += item.methods[0]; counts[3] += item.methods[1];
    counts[4] += lines.filter(([state]) => state).length; counts[5] += lines.length;
    for (const [, covered, total] of lines) { counts[6] += covered; counts[7] += total; }
    if (!uri) continue;
    if (!files.has(uri)) files.set(uri, new Map());
    for (const [number, state] of item.lines) files.get(uri).set(number, state);
  }
  return {
    classes: [...found.values()].sort((a, b) => a.name.localeCompare(b.name)),
    files: Object.fromEntries([...files].map(([uri, lines]) => [uri, [...lines].sort((a, b) => a[0] - b[0]).map(([number, state]) => [number, ...state])]))
  };
}

// 66 of 66.7: a part that did not run never counts as run.
const percent = (covered, total) => total ? Math.floor(covered * 100 / total) : 100;

/** What the Project view says beside the source folders, the packages and the classes. */
function projectNotes(classes, roots) {
  const folders = new Map(), files = new Map();
  for (const { name, uri, counts } of classes) {
    if (!uri) continue;
    const file = fileURLToPath(uri), root = roots.find(item => { const relative = path.relative(item, file); return relative && !relative.startsWith('..') && !path.isAbsolute(relative); });
    files.set(file, files.has(file) ? null : { name, counts });
    if (!root) continue;
    for (let folder = path.dirname(file); ; folder = path.dirname(folder)) {
      const sum = folders.get(folder) ?? folders.set(folder, [0, 0, 0, 0]).get(folder);
      sum[0] += counts[0]; sum[1] += counts[1]; sum[2] += counts[4]; sum[3] += counts[5];
      if (path.relative(root, folder) === '' || path.dirname(folder) === folder) break;
    }
  }
  const notes = new Map();
  for (const [folder, sum] of folders) notes.set(folder, `${percent(sum[0], sum[1])}% classes, ${percent(sum[2], sum[3])}% lines covered`);
  // A file with several classes of its own says nothing.
  for (const [file, item] of files) if (item) notes.set(file, `${percent(item.counts[2], item.counts[3])}% methods, ${percent(item.counts[4], item.counts[5])}% lines covered`);
  return notes;
}

/** The names a run measures, as JaCoCo writes them: a class brings the ones inside it along. */
function patterns(rows = []) {
  return [...new Set(rows.filter(row => row?.enabled !== false && typeof row?.name === 'string').flatMap(({ name }) => {
    const clean = name.trim();
    return !/^[\p{L}\p{N}_$.*]+$/u.test(clean) ? [] : clean.includes('*') ? [clean] : [clean, `${clean}$*`];
  }))];
}

module.exports = { LINE, packageOf, packagePattern, patterns, percent, projectClasses, projectNotes, readClasses };
