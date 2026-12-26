'use strict';

// The source files a line of a stack trace from elsewhere may mean (src/java/stack-trace.js).

const assert = require('node:assert/strict');
const test = require('node:test');
const { COMMAND, registerStackTrace } = require('../src/java/stack-trace');

const uri = value => { const text = /^[a-z]+:/u.test(value) ? value : `file://${value}`; return { scheme: text.slice(0, text.indexOf(':')), path: text.replace(/^[a-z]+:(?:\/\/)?/u, '').replace(/\?.*$/u, ''), toString: () => text }; };
function project(files, { trusted = true, state = 'running', source } = {}) {
  const asked = [], read = [], commands = new Map();
  const vscode = { Uri: { parse: uri, file: uri }, commands: { registerCommand(name, run) { commands.set(name, run); return { dispose: () => commands.delete(name) }; } },
    workspace: { isTrusted: trusted, asRelativePath: target => target.path.replace(/^\/shop\//u, ''), fs: { async readFile(target) { read.push(target.path); if (files[target.path] === null) throw Error('gone'); return new TextEncoder().encode(files[target.path]); } },
      async findFiles(pattern, leftOut, most) { asked.push(pattern); assert.ok(most <= 20); const out = new RegExp(`(?:^|/)(?:${/\{(.*)\}/u.exec(leftOut)[1].replaceAll('.', '\\.').replaceAll(',', '|')})/`, 'u'); return Object.keys(files).filter(name => name.endsWith(pattern.replace('**/', '/')) && !out.test(name.replace(/^\/shop\//u, ''))).map(uri); } } };
  const java = { getState: () => ({ state }), async executeWorkspaceCommand(name, text) { asked.push(text); if (source instanceof Error) throw source; return source; } };
  const registered = registerStackTrace(vscode, { java });
  return { asked, read, commands, registered, places: async (type, file) => (await commands.get(COMMAND)({ type, file })).map(place => [place.uri, place.where, place.isLibrary]) };
}

test('one class in two modules has two places, and the one the engine knows is told once', async () => {
  const files = { '/shop/a/src/demo/box/Box.java': '', '/shop/b/src/demo/box/Box.java': '', '/shop/b/src/other/box/Box.java': '' }, app = project(files, { source: 'file:///shop/b/src/demo/box/Box.java' });
  assert.deepEqual(await app.places('demo.box.Box$Lid', 'Box.java'), [['file:///shop/b/src/demo/box/Box.java', 'b/src/demo/box/Box.java', false], ['file:///shop/a/src/demo/box/Box.java', 'a/src/demo/box/Box.java', false]]);
  assert.deepEqual([app.asked, app.read], [['demo.box.Box$Lid.call(Box.java:1)', '**/demo/box/Box.java'], []]);
  assert.deepEqual((await app.commands.get(COMMAND)({ type: 'demo.box.Box$Lid', file: 'Box.java' }))[0], { uri: 'file:///shop/b/src/demo/box/Box.java', label: 'Box$Lid', detail: '(demo.box)', where: 'b/src/demo/box/Box.java', isLibrary: false });
  // Without the engine the files of the project are left, also when it answers with an error.
  assert.equal((await project(files, { state: 'stopped' }).places('demo.box.Box', 'Box.java')).length, 2); assert.equal((await project(files, { source: Error('no') }).places('demo.box.Box', 'Box.java')).length, 2);
});

test('a class of a library stands in its archive', async () => {
  const app = project({}, { source: 'jdt://contents/box-1.2.jar/demo.box/Box.class?=shop/x' });
  assert.deepEqual(await app.places('demo.box.Box', 'Box.java'), [['jdt://contents/box-1.2.jar/demo.box/Box.class?=shop/x', 'box-1.2.jar', true]]); assert.deepEqual(app.read, []);
  assert.deepEqual(await project({}).places('demo.box.Box', 'Box.java'), []);
});

test('a file that does not stand in the folder of its package is known by its text', async () => {
  const files = { '/shop/kt/Box.kt': '// first\npackage demo.`box`\n\nclass Box', '/shop/other/Box.kt': 'package demo\nclass Box', '/shop/gone/Box.kt': null, '/shop/Main.java': 'class Main { }', '/shop/x/Main.java': 'package x;' };
  const app = project(files); assert.deepEqual((await app.places('demo.box.BoxKt', 'Box.kt')).map(([, where]) => where), ['kt/Box.kt']); assert.ok(!app.asked.some(text => text.includes('.call(')), 'the Java engine knows no Kotlin');
  assert.deepEqual((await app.places('Main', 'Main.java')).map(([, where]) => where), ['Main.java']);
  // In Java the folder is the package.
  assert.deepEqual(await app.places('y.Main', 'Main.java'), []);
});

test('what a build wrote is no source, but a package may have the name of such a folder', async () => {
  const files = { '/shop/a/src/demo/port/out/Box.java': '', '/shop/a/build/made/demo/port/out/Box.java': '', '/shop/target/demo/port/out/Box.java': '', '/shop/a/build/Main.java': 'class Main { }', '/shop/a/build/Lid.kt': 'package demo.build', '/shop/a/src/build/Lid.kt': 'package demo.build', '/shop/node_modules/x/demo/port/out/Box.java': '' };
  const where = async (type, file) => (await project(files).places(type, file)).map(([, place]) => place);
  assert.deepEqual(await where('demo.port.out.Box', 'Box.java'), ['a/src/demo/port/out/Box.java']); assert.deepEqual(await where('Main', 'Main.java'), []); assert.deepEqual(await where('demo.build.LidKt', 'Lid.kt'), []);
  assert.deepEqual((await project({ '/shop/a/src/demo/build/Lid.kt': 'package demo.build' }).places('demo.build.LidKt', 'Lid.kt')).map(([, place]) => place), ['a/src/demo/build/Lid.kt']);
});

test('nothing but a class and a file of its language is looked for, and nothing before the workspace is trusted', async () => {
  const app = project({ '/shop/a.txt': '' });
  for (const [type, file] of [['demo.Box', '../Box.java'], ['demo.Box', 'a.txt'], ['demo Box', 'Box.java'], ['demo/*', 'Box.java'], [undefined, 'Box.java'], ['demo.Box', undefined], ['a'.repeat(600), 'Box.java']]) assert.deepEqual(await app.places(type, file), []);
  assert.deepEqual([await app.commands.get(COMMAND)(), app.asked], [[], []]);
  const closed = project({ '/shop/demo/Box.java': '' }, { trusted: false }); await assert.rejects(closed.places('demo.Box', 'Box.java'), /Trust this workspace/u); assert.deepEqual(closed.asked, []);
  app.registered.dispose(); assert.equal(app.commands.size, 0);
});
