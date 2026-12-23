'use strict';

const fs = require('node:fs');
const path = require('node:path');

/** Names every file below `root` that the modules under test read, as they read it, and counts the folders they list. */
function countReads(t, root) {
  const files = [], folders = [], below = value => { const name = typeof value === 'string' ? path.relative(root, value) : '..'; return name.startsWith('..') || path.isAbsolute(name) ? undefined : name.replaceAll('\\', '/'); };
  const count = (owner, method, list) => { const original = owner[method]; t.mock.method(owner, method, function (file, ...rest) { const name = below(file); if (name !== undefined) list.push(name); return original.call(this, file, ...rest); }); };
  for (const [owner, method] of [[fs, 'readFileSync'], [fs.promises, 'readFile'], [fs, 'readFile']]) count(owner, method, files);
  for (const [owner, method] of [[fs, 'opendirSync'], [fs, 'readdirSync'], [fs.promises, 'opendir'], [fs.promises, 'readdir']]) count(owner, method, folders);
  return { files: () => files.splice(0).sort(), folders: () => folders.splice(0) };
}

module.exports = { countReads };
