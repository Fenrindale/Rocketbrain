'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { pathToFileURL } = require('node:url');
const { parseJavaFile } = require('../spring/java');
const { verifyProjectReview } = require('./project-import');

const MAX_ENTRIES = 12000;
const MAX_SOURCE_FILES = 512;
const MAX_SOURCE_BYTES = 12 * 1024 * 1024;
const MAX_SINGLE_FILE = 1024 * 1024;
const MAX_EVIDENCE = 16;
const EXCLUDED = new Set(['.git', '.gradle', '.idea', '.rocketbrain', '.settings', 'node_modules',
  'target', 'build', 'bin', 'out', 'dist']);
const decoder = new TextDecoder('utf-8', { fatal: true });
const same = (a, b) => process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b;
const inside = (root, file) => {
  const relative = path.relative(root, file);
  return relative === '' || relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative);
};

function scanExistingSourcesFrameworks(review, selectedRoots) {
  const current = verifyProjectReview(review);
  if (current.available.length || !current.existingSources?.triggerFile) {
    return Object.freeze({ candidates: Object.freeze([]), incomplete: false });
  }
  const availableRoots = current.sourceRoots.length
    ? current.sourceRoots.map(item => item.relative) : ['.'];
  const roots = selectedRoots === undefined ? availableRoots : selectedRoots;
  if (!Array.isArray(roots) || roots.some(root => !availableRoots.includes(root)) ||
      new Set(roots).size !== roots.length) throw Error('Choose reviewed source roots before detecting frameworks.');
  const root = current.root;
  const selected = roots.map(relative => path.resolve(root, relative));
  const pending = [{ directory: root, depth: 0 }];
  const evidence = [];
  let entries = 0, files = 0, bytes = 0, incomplete = false;
  while (pending.length && evidence.length < MAX_EVIDENCE) {
    const { directory, depth } = pending.pop();
    if (depth > 32) { incomplete = true; continue; }
    let physical;
    try { physical = fs.realpathSync.native(directory); } catch { incomplete = true; continue; }
    if (!same(directory, physical) || !inside(root, physical)) { incomplete = true; continue; }
    let children;
    try { children = fs.readdirSync(directory, { withFileTypes: true })
      .sort((left, right) => left.name.localeCompare(right.name)); }
    catch { incomplete = true; continue; }
    for (let index = children.length - 1; index >= 0; index--) {
      if (++entries > MAX_ENTRIES) { incomplete = true; pending.length = 0; break; }
      const child = children[index];
      if (child.isSymbolicLink()) continue;
      const file = path.join(directory, child.name);
      if (child.isDirectory()) {
        if (!EXCLUDED.has(child.name)) pending.push({ directory: file, depth: depth + 1 });
        continue;
      }
      if (!child.isFile() || !/\.(?:java|xml)$/i.test(child.name)) continue;
      const java = /\.java$/i.test(child.name);
      if (java && !selected.some(source => inside(source, file))) continue;
      let stat;
      try { stat = fs.lstatSync(file); } catch { incomplete = true; continue; }
      if (!stat.isFile() || stat.isSymbolicLink() || stat.size > MAX_SINGLE_FILE) continue;
      if (++files > MAX_SOURCE_FILES || (bytes += stat.size) > MAX_SOURCE_BYTES) {
        incomplete = true; pending.length = 0; break;
      }
      let buffer, text;
      try {
        if (!same(fs.realpathSync.native(file), file)) { incomplete = true; continue; }
        buffer = fs.readFileSync(file);
        if (buffer.length > MAX_SINGLE_FILE) { incomplete = true; continue; }
        text = decoder.decode(buffer);
      } catch { incomplete = true; continue; }
      let kind;
      if (java) {
        try {
          const parsed = parseJavaFile({ text, uri: pathToFileURL(file).href });
          if (parsed.types.some(type => type.annotations?.some(annotation => annotation.known &&
            ['org.springframework.context.annotation.Configuration',
              'org.springframework.boot.autoconfigure.SpringBootApplication'].includes(annotation.name)))) {
            kind = 'spring-configuration-java';
          }
        } catch { incomplete = true; }
      } else {
        const uncommented = text.replace(/<!--[\s\S]*?-->/g, '');
        if (/<(?:[A-Za-z_][\w.-]*:)?beans\b/.test(uncommented) &&
            /xmlns(?::[A-Za-z_][\w.-]*)?\s*=\s*['"]http:\/\/www\.springframework\.org\/schema\/beans['"]/.test(uncommented)) {
          kind = 'spring-beans-xml';
        }
      }
      if (kind) evidence.push(Object.freeze({ relative: path.relative(root, file).split(path.sep).join('/'),
        kind, sha256: createHash('sha256').update(buffer).digest('hex') }));
      if (evidence.length === MAX_EVIDENCE) { incomplete = true; pending.length = 0; break; }
    }
  }
  if (!evidence.length) return Object.freeze({ candidates: Object.freeze([]), incomplete });
  evidence.sort((left, right) => left.relative.localeCompare(right.relative));
  return Object.freeze({ candidates: Object.freeze([Object.freeze({ id: 'spring', label: 'Spring',
    files: Object.freeze(evidence), incomplete })]), incomplete });
}

function detectExistingSourcesFrameworks(review, selectedRoots) {
  return scanExistingSourcesFrameworks(review, selectedRoots).candidates;
}

module.exports = { detectExistingSourcesFrameworks, scanExistingSourcesFrameworks };
