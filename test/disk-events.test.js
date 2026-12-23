'use strict';

// What is told of the files and folders of the project (src/disk-events.js).

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { countedDisk } = require('./helpers/counted-disk');
const { OLD, hearDisk, isSkipped, isWithin, keepList } = require('../src/disk-events');

const folder = t => { const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'rb-heard-'))); t.after(() => fs.rmSync(root, { recursive: true, force: true })); return root; };

test('what the app does and what another program does is told, a move as one that went and one that came', t => {
  const view = countedDisk(folder(t)), heard = [], ear = hearDisk({ workspace: view.workspace }, (file, what) => heard.push(`${what} ${path.relative(view.at('.'), file).replaceAll('\\', '/')}`)); assert.equal(ear.isWatching, true);
  for (const by of [view.app, view.disk]) { by.write('a/one.txt'); by.move('a/one.txt', 'b/two.txt'); by.move('b', 'c'); by.remove('c'); }
  const all = ['new a/one.txt', 'gone a/one.txt', 'new b/two.txt', 'gone b', 'new c', 'gone c']; assert.deepEqual(heard.splice(0), [...all, ...all]);
  view.disk.write('d.txt'); view.disk.write('d.txt', 'more'); assert.deepEqual(heard.splice(0), ['new d.txt', 'changed d.txt']);
  view.fire('created', { files: [{ scheme: 'untitled', fsPath: 'x' }] }); assert.deepEqual(heard, []); ear.dispose(); view.disk.write('e.txt'); view.app.remove('e.txt'); assert.deepEqual(heard, []);
});

test('changed texts are not told to who does not ask for them, and an editor without a watcher says so', t => {
  const view = countedDisk(folder(t)), heard = [], hear = (file, what) => heard.push(what); hearDisk({ workspace: view.workspace }, hear, { changes: false }); view.disk.write('d.txt'); view.disk.write('d.txt', 'more'); assert.deepEqual(heard, ['new']);
  assert.equal(hearDisk({ workspace: countedDisk(view.at('.'), { isWatched: false }).workspace }, hear).isWatching, false); assert.equal(hearDisk({ workspace: {} }, hear).isWatching, false);
});

test('a file is passed by when every folder of the project that holds it leaves it out', () => {
  const root = path.resolve('/work/shop'), inner = path.join(root, 'build', 'tool'), at = (...names) => path.join(root, ...names), names = ['build', '.git'];
  assert.equal(isSkipped([root], at('src', 'a.xml'), names), false); assert.equal(isSkipped([root], at('api', 'build', 'a.xml'), names), true); assert.equal(isSkipped([root], at('build'), names), true, 'the folder itself'); assert.equal(isSkipped([root], at('builder', 'a.xml'), names), false);
  assert.equal(isSkipped([root, inner], path.join(inner, 'a.xml'), names), false, 'a folder of the project may stand in a folder of that name'); assert.equal(isSkipped([root], path.resolve('/other/a.xml'), names), true);
});

// The editor watches nothing that files.watcherExclude names, and tells nobody so.
test('what the editor is told not to watch is known as missed, and nothing else', () => {
  const root = path.resolve('/work/shop'), at = name => path.join(root, ...name.split('/'));
  const heard = exclude => hearDisk({ workspace: { workspaceFolders: [{ uri: { scheme: 'file', authority: '', fsPath: root } }], createFileSystemWatcher: () => ({ dispose() {} }), getConfiguration: section => ({ get: key => section === 'files' && key === 'watcherExclude' ? exclude : undefined }) } }, () => {});
  const usual = { '**/.git/objects/**': true, '**/.git/subtree-cache/**': true, '**/.hg/store/**': true };
  for (const exclude of [undefined, {}, usual, { '**/in/**': false }]) { const ear = heard(exclude); assert.deepEqual([ear.isWatching, ear.isMissed(at('in/a.sql')), ear.mayMiss(root), ear.mayMiss(at('in'))], [true, false, false, false]); }
  for (const [pattern, missed, told, away] of [
    ['**/in/**', ['in/a.sql', 'x/in/deep/a.sql'], ['a.sql', 'inner/a.sql'], ['.', 'in', 'x', 'inner']],
    ['**/target', ['target', 'api/target/classes/A.class'], ['targets/A.class'], ['.', 'api']],
    ['build/generated/**', ['build/generated/A.java'], ['build/A.java', 'api/build/generated/A.java'], ['.', 'build', 'build/generated/x']],
    [root.replaceAll('\\', '/') + '/data/**', ['data/a.sql'], ['x/data/a.sql'], ['.', 'data']],
    ['**/{out,dist}/**', ['out/a.js', 'x/dist/a.js'], ['outer/a.js'], ['.']],
    ['**/*.log', ['a.log', 'x/b.log'], ['a.log.sql'], ['.', 'x']],
    ['{**/.git/**,**/target/**}', ['target/a.sql', 'x/target/b.sql'], ['a.sql'], ['.', 'x']],
    ['**/gen?/[ab]/**', ['gen1/a/x.sql'], ['gen/a/x.sql', 'gen1/c/x.sql'], ['.']]
  ]) {
    const ear = heard({ ...usual, [pattern]: true }); assert.equal(ear.isWatching, true, pattern);
    for (const name of missed) assert.equal(ear.isMissed(at(name)), true, `${pattern}: ${name}`); for (const name of told) assert.equal(ear.isMissed(at(name)), false, `${pattern}: ${name}`);
    for (const name of away) assert.equal(ear.mayMiss(at(name)), true, `${pattern}: ${name}`);
  }
  assert.equal(heard({ 'build/generated/**': true }).mayMiss(at('src')), false); assert.equal(heard({ '**/in/**': true }).isMissed(path.resolve('/other/in/a.sql')), false, 'outside of the project');
  // Who passes these folders by himself misses nothing.
  for (const pattern of ['**/node_modules/**', '**/node_modules/*/**', '{node_modules,.git}/**']) assert.deepEqual([heard({ [pattern]: true }).mayMiss(root), heard({ [pattern]: true }).mayMiss(root, ['.git', 'node_modules'])], [true, false], pattern);
  for (const pattern of ['**/{node_modules,in}/**', '{**/node_modules/**,**/in/**}']) assert.equal(heard({ [pattern]: true }).mayMiss(root, ['node_modules']), true, pattern);
  for (const pattern of ['**', '**/*', '*', `${path.dirname(root).replaceAll('\\', '/')}/**`]) assert.equal(heard({ [pattern]: true }).isWatching, false, pattern);
});

test('another files.watcherExclude has the folders of the project looked through again, another setting has not', t => {
  const view = countedDisk(folder(t)), heard = []; let exclude = {}; view.workspace.getConfiguration = () => ({ get: () => exclude });
  const ear = hearDisk({ workspace: view.workspace }, (file, what) => heard.push(`${what} ${path.relative(view.at('.'), file)}`));
  view.fire('configuration', {}); assert.deepEqual(heard, []); exclude = { '**/in/**': true }; view.fire('configuration', {}); assert.deepEqual(heard.splice(0), ['new ']); assert.equal(ear.isMissed(view.at('in/a.sql')), true);
  exclude = { '**/in/**': true, '**/on/**': false }; view.fire('configuration', {}); assert.deepEqual(heard, []); exclude = {}; view.fire('configuration', {}); assert.deepEqual(heard, ['new ']); assert.equal(ear.isMissed(view.at('in/a.sql')), false);
});

test('of a network share something is told, but nobody may rely on it', t => {
  const view = countedDisk(folder(t)), heard = [], ear = hearDisk({ workspace: view.workspace }, (file, what) => heard.push(what)), share = { ...view.uri(view.at('a.sql')), authority: 'server' }; assert.equal(ear.isWatching, true);
  view.workspace.workspaceFolders.push({ name: 'far', uri: { ...view.uri('\\\\server\\far'), authority: 'server' }, index: 1 }); assert.equal(ear.isWatching, false); view.fire('disk new', share); assert.deepEqual(heard, ['new']);
});

test('a list is made once, and once more behind the answer when it is some seconds old', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: 1e9 }); let made = 0, fails = false, held; const disk = { isWatching: true };
  const list = keepList(disk, () => { const number = ++made; if (fails) throw Error('no'); return held ? new Promise(resolve => { held = () => resolve(number); }) : number; });
  assert.equal(list.isKept, false); assert.deepEqual([await list.now(), await list.now(), list.isKept], [1, 1, true]);
  t.mock.timers.tick(OLD - 1); assert.equal(await list.now(), 1); assert.equal(made, 1);
  // Nobody waits for the next one, and it is made once.
  held = true; t.mock.timers.tick(1); assert.deepEqual([await list.now(), await list.now(), made], [1, 1, 2]); held(); held = undefined; await new Promise(setImmediate); assert.equal(await list.now(), 2);
  fails = true; t.mock.timers.tick(OLD); assert.equal(await list.now(), 2); await new Promise(setImmediate); assert.equal(await list.now(), 2, 'a failure takes nothing away'); assert.equal(made, 3);
  list.forget(); assert.equal(list.isKept, false); await assert.rejects(list.now()); await new Promise(setImmediate); fails = false; assert.equal(await list.now(), 5, 'and is not kept');
  // What is forgotten while it is made is not the list afterwards.
  held = true; t.mock.timers.tick(OLD); await list.now(); list.forget(); const late = held; held = undefined; assert.equal(await list.now(), 7); late(); await new Promise(setImmediate); assert.equal(await list.now(), 7);
  disk.isWatching = false; assert.deepEqual([await list.now(), await list.now()], [8, 9]);
});

test('the names of folders that are passed by count below the project only', () => {
  const root = path.resolve('/work/build/shop'), workspace = { workspaceFolders: [{ uri: { fsPath: root } }] }, at = name => path.join(root, ...name.split('/')), names = ['build', '.git'];
  assert.deepEqual([at('src/A.java'), at('api/build/A.java'), at('Build/A.java'), at('builder/A.java'), at('.git'), path.resolve('/work/.git/index'), path.resolve('/work/A.java')].map(file => isWithin(workspace, file, names)), [false, true, true, false, true, true, false]);
  workspace.workspaceFolders.push({ uri: { fsPath: at('build/tool') } }); assert.equal(isWithin(workspace, at('build/tool/A.java'), names), false); assert.equal(isWithin({}, at('src/A.java'), names), true);
});
