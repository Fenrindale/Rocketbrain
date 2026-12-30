'use strict';

// Sources of the pinned Code OSS in one script, for tests that need its real classes. The checkout stands in ROCKETBRAIN_CODEOSS_SOURCE;
// without it such a test is skipped.

const fs = require('node:fs');
const path = require('node:path');
const esbuild = require('esbuild');

const checkout = process.env.ROCKETBRAIN_CODEOSS_SOURCE;
const missingCheckout = checkout ? undefined : 'set ROCKETBRAIN_CODEOSS_SOURCE to a checkout of the pinned Code OSS';
// A module that has any name and does nothing. As a decorator it leaves the class and the method as they are.
const EMPTY = `const any = () => new Proxy(function () {}, { get: (target, key) => key === 'prototype' ? target.prototype : key === Symbol.toPrimitive ? () => '' : key === 'then' || typeof key === 'symbol' ? undefined : any(),
  apply: (target, self, args) => args.length === 3 ? undefined : any() }); module.exports = Object.create(any());`;

/** `contents`: a script that stands in src/vs. `own`: the modules taken as they are, besides those of base; `patches`: what changes a source, by its path in the checkout. */
async function codeOssBundle(contents, { own = /^$/u, patches = {}, plugins = [], ...options } = {}) {
  const root = path.resolve(checkout), vs = path.join(root, 'src', 'vs'), patched = new Map(Object.entries(patches).map(([name, patch]) => [path.join(root, name), patch]));
  const code = { name: 'code-oss', setup(build) {
    build.onResolve({ filter: /^\.{1,2}\/.*\.js$/ }, args => {
      const file = path.join(args.resolveDir, args.path).replace(/\.js$/u, '.ts'), name = path.relative(vs, file).replaceAll('\\', '/'); if (name.startsWith('..')) return undefined;
      // Two libraries stand there as scripts.
      return (/^base\/(?:common|browser)\//u.test(name) || own.test(name)) && !/\/(?:marked|dompurify)\.ts$/u.test(name) && fs.existsSync(file) ? { path: file } : { path: name, namespace: 'empty' };
    });
    build.onResolve({ filter: /\.css$/ }, args => ({ path: args.path, namespace: 'empty' }));
    build.onLoad({ filter: /.*/, namespace: 'empty' }, () => ({ contents: EMPTY, loader: 'js' }));
    build.onLoad({ filter: /\.ts$/ }, args => { const patch = patched.get(path.normalize(args.path)); return patch && { contents: patch(fs.readFileSync(args.path, 'utf8')), loader: 'ts' }; });
  } };
  const { outputFiles: [{ text }] } = await esbuild.build({ stdin: { contents, resolveDir: vs, loader: 'ts' }, bundle: true, write: false, logLevel: 'silent', plugins: [...plugins, code], format: 'iife', globalName: 'code',
    tsconfigRaw: { compilerOptions: { experimentalDecorators: true, useDefineForClassFields: false, target: 'ES2022' } }, ...options });
  return text;
}

/**
 * Functions of the modules in desktop/workbench as `globalName` in a page. Of Code OSS nothing is there for them but a registry that takes
 * their commands and what `loose` adds, or, with `isReal`, the modules of base in the checkout.
 */
async function workbenchBundle(contents, globalName = 'made', { loose = '', isReal = false } = {}) {
  const real = name => isReal && /^\.\.\/\.\.\/base\//u.test(name) && path.join(path.resolve(checkout), 'src', 'vs', name.slice(6).replace(/\.js$/u, '.ts'));
  const { outputFiles: [{ text }] } = await esbuild.build({ stdin: { contents, resolveDir: path.join(__dirname, '..', '..', 'desktop', 'workbench'), loader: 'ts' }, bundle: true, format: 'iife', globalName, write: false, logLevel: 'silent', tsconfigRaw: { compilerOptions: { experimentalDecorators: true } }, plugins: [{ name: 'around', setup(build) {
    build.onResolve({ filter: /^\.\.\// }, args => { const file = real(args.path); return file ? { path: file } : args.resolveDir.endsWith('workbench') ? { path: args.path, namespace: 'loose' } : undefined; }); build.onLoad({ filter: /.*/, namespace: 'loose' }, () => ({ contents: 'module.exports = { CommandsRegistry: { registerCommand: () => ({ dispose() {} }) }, ' + loose + ' };', loader: 'js' }));
  } }] });
  return text;
}

module.exports = { missingCheckout, codeOssBundle, workbenchBundle };
