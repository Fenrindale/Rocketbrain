'use strict';
// The tests of the workbench join its modules into one scope, where a module sees the names of all the others. In the application each is a
// module of its own, and a name it uses without importing it ends the action with a ReferenceError.
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const esbuild = require('esbuild'), { freeNames, options } = require('./helpers/free-names');
const folder = path.join(__dirname, '../desktop/workbench'), own = fs.readdirSync(folder).filter(name => name.endsWith('.ts'));

// What the window of the application has by itself: the names of JavaScript, and those of the browser that the modules use.
const known = new Set([...vm.runInNewContext('Object.getOwnPropertyNames(globalThis)'), ...`AbortController atob Blob crypto CSS
 CustomEvent document Element Event HTMLButtonElement HTMLElement HTMLInputElement KeyboardEvent MouseEvent MutationObserver Node ResizeObserver TextEncoder URL
 clearTimeout console navigator queueMicrotask requestAnimationFrame setTimeout structuredClone window`.split(/\s+/u)]);
test('a name that a module neither has nor imports is found', async () => {
  const found = Object.fromEntries(await freeNames({
    'whole.ts': `import { URI } from '../uri.js'; import type { Kind } from './kind.js'; const one = (path: string, kind?: Kind) => { const { length: size } = path; return URI.file(path).with({ size, kind }); }; export { one };`,
    'lacking.ts': `import { URI } from '../uri.js'; import type { Event } from '../event.js'; export class Two { isMac = 1; run(isLinux: boolean) { return isWindows ? URI.isWindows : isLinux && this.isMac && Event.None; } }`,
  }));
  assert.deepEqual(found, { 'whole.ts': [], 'lacking.ts': ['Event', 'isWindows'] });
});

test('every workbench module imports the names that it uses', async () => {
  const found = await freeNames(Object.fromEntries(own.map(name => [name, fs.readFileSync(path.join(folder, name), 'utf8')])));
  assert.equal(found.length, own.length);
  const missing = found.flatMap(([file, names]) => names.filter(name => !known.has(name)).map(name => `${file}: ${name}`));
  assert.deepEqual(missing, []);
});

// The modules stand beside those of Code OSS, such as ./editor.js, which are not here.
test('every name that a workbench module imports from another one is exported there', async () => {
  const outside = { name: 'outside', setup(build) { build.onResolve({ filter: /^\./ }, asked => asked.path.startsWith('./rocketbrain') ? { path: path.join(folder, asked.path.replace(/\.js$/u, '.ts')) } : { path: asked.path, external: true }); } };
  const made = await esbuild.build({ ...options, entryPoints: own.map(name => path.join(folder, name)), plugins: [outside] }).catch(error => error);
  assert.deepEqual([...made.errors, ...made.warnings].map(item => `${item.location?.file.split('/').at(-1)}:${item.location?.line} ${item.text}`), []);
});
