'use strict';
// A name that a module of the extension uses and neither has nor requires ends the action with a ReferenceError: New | Java Class with a copyright
// profile of one's own did so. Tests that hand the module a function of their own do not see it.
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const { freeNames } = require('./helpers/free-names');
const root = path.join(__dirname, '..');

const node = `require module exports __dirname __filename process Buffer console setTimeout clearTimeout setInterval clearInterval setImmediate queueMicrotask
 AbortController AbortSignal Blob Event FormData Headers MessageChannel Request Response TextDecoder TextEncoder URL URLSearchParams atob btoa crypto fetch performance structuredClone`;
// Files that are the script of a page have the names of the browser instead.
const page = `acquireVsCodeApi document window FileReader HTMLInputElement MutationObserver Node Option Path2D ResizeObserver getComputedStyle getSelection innerHeight innerWidth requestAnimationFrame`;
const own = vm.runInNewContext('Object.getOwnPropertyNames(globalThis)');
const known = new Set([...own, ...node.split(/\s+/u)]), knownInPage = new Set([...known, ...page.split(/\s+/u)]);

function files(folder) {
  return fs.readdirSync(path.join(root, folder), { withFileTypes: true }).flatMap(entry => entry.isDirectory() ? files(`${folder}/${entry.name}`) : /\.c?js$/u.test(entry.name) ? [`${folder}/${entry.name}`] : []);
}

test('a name that a module of the extension neither has nor requires is found', async () => {
  const found = Object.fromEntries(await freeNames({
    'whole.js': "const { header } = require('./one'); module.exports = { run: ({ header: other }) => other + header(1) };",
    'lacking.js': "const { other } = require('./one'); module.exports = { run: item => item.header + other(header) };",
  }, 'js'));
  assert.deepEqual(found['whole.js'].filter(name => !known.has(name)), []);
  assert.deepEqual(found['lacking.js'].filter(name => !known.has(name)), ['header']);
});

test('every module of the extension has or requires the names that it uses', async () => {
  const all = files('src'), missing = [];
  assert.ok(all.length > 1000);
  for (let at = 0; at < all.length; at += 15) {
    const sources = Object.fromEntries(all.slice(at, at + 15).map(name => [name, fs.readFileSync(path.join(root, name), 'utf8').replace(/^#!.*/u, '')]));
    for (const [file, names] of await freeNames(sources, 'js')) missing.push(...names.filter(name => !(sources[file].includes('acquireVsCodeApi') ? knownInPage : known).has(name)).map(name => `${file}: ${name}`));
  }
  assert.deepEqual(missing, []);
});
