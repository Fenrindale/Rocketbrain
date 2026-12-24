'use strict';

// The buttons of the Maven tool window with the real Java engine, soon after a pom.xml was saved or the folder of a module came back. It needs the
// engine of an installed build: ROCKETBRAIN_ENGINE_EXTENSION names the folder of its extension, ROCKETBRAIN_ENGINE_ROUNDS how often each is done.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { setTimeout: wait } = require('node:timers/promises');
const { rootPom, startRealEngine, writeModule } = require('./helpers/engine-real');
const { registerBuildToolWindows, command } = require('../src/java/build-tool-windows-vscode');

const extension = process.env.ROCKETBRAIN_ENGINE_EXTENSION, ROUNDS = Number(process.env.ROCKETBRAIN_ENGINE_ROUNDS) || 4, options = { skip: !extension && 'needs an installed Java engine', timeout: ROUNDS * 60_000 + 120_000 };
const MODULES = ['core', 'web', 'tool'], GAPS = [0, 400, 800, 1200, 1500, 200, 600, 1000];
async function until(check, time = 120_000) { for (const end = Date.now() + time; !check();) { if (Date.now() > end) throw Error('It did not happen.'); await wait(20); } }
/** The engine may have a file of the folder open for a moment. */
async function move(from, to) { for (let left = 50; ; left--) try { fs.renameSync(from, to); return; } catch (error) { if (error.code !== 'EPERM' || !left) throw error; await wait(100); } }
/** An answer within the time in which a user would wait. */
const soon = (answer, time = 60_000) => { let timer; return Promise.race([answer, new Promise((_resolve, reject) => { timer = setTimeout(() => reject(Error('No end after ' + time / 1000 + ' s.')), time); })]).finally(() => clearTimeout(timer)); };

/** A Maven build of three modules in the window, with the Maven tool window open. */
async function opened(t) {
  const run = await startRealEngine(t, { extension, modules: MODULES }), { editor: { vscode, commands, seen }, java, root } = run, errors = [];
  vscode.window.showWarningMessage = async (_text, _options, button) => { await wait(100); return button; }; vscode.window.showErrorMessage = async text => { errors.push(text); };
  const windows = registerBuildToolWindows(vscode, java.workbench, { appendLine() {} }); t.after(() => windows.dispose());
  const names = () => java.workbench.getSnapshot().projects.map(project => project.name).sort();
  await java.start(); await until(() => java.getState().ready && names().length === MODULES.length + 1);
  return { ...run, errors, names, press: name => soon(commands[command('maven', name)]()), touch(name, text) { const file = path.join(root, name, 'pom.xml'); fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace(/<!--.*?-->|$/u, `<!-- ${text} -->`)); seen('Change', file); } };
}

test('Reload All Maven Projects ends each time, however soon after pom.xml was saved', options, async t => {
  const { press, touch, errors, names, engines } = await opened(t);
  for (let round = 0; round < ROUNDS; round++) {
    const name = ['', 'web', 'core'][round % 3], gap = GAPS[round % GAPS.length]; touch(name, round); await wait(gap); const start = Date.now();
    assert.equal((await press('reloadAll'))?.length, MODULES.length + 1, `round ${round}`); assert.deepEqual([errors, names()], [[], ['core', 'shop', 'tool', 'web']], `round ${round}`);
    t.diagnostic(`${name || 'root'} after ${gap} ms: ${Date.now() - start} ms`);
  }
  assert.equal(engines.length, 1, 'the same engine');
});

test('Reload All Maven Projects brings back a module whose folder was away, however soon after it came', options, async t => {
  const { press, errors, names, root, base, editor: { seen }, java, engines } = await opened(t), folder = path.join(root, 'core'), away = path.join(base, 'core');
  for (let round = 0; round < ROUNDS; round++) {
    const gap = GAPS[round % GAPS.length]; await move(folder, away); seen('Delete', folder); await wait(round % 2 ? 4000 : 2000); await move(away, folder); seen('Create', folder); await wait(gap); const start = Date.now();
    assert.ok(await press('reloadAll'), `round ${round}: ${errors}`); assert.deepEqual([errors, names()], [[], ['core', 'shop', 'tool', 'web']], `round ${round}`);
    assert.equal(java.workbench.getSnapshot().projects.find(project => project.name === 'core').sourceRoots.some(item => item.packages.some(one => one.name === 'core')), true);
    t.diagnostic(`after ${gap} ms: ${Date.now() - start} ms`);
  }
  assert.equal(engines.length, 1, 'the same engine');
});

test('Reload All Maven Projects takes in a module that pom.xml names since a moment ago', options, async t => {
  const { press, errors, names, root, editor: { seen } } = await opened(t);
  writeModule(root, 'extra'); fs.writeFileSync(path.join(root, 'pom.xml'), rootPom([...MODULES, 'extra'])); seen('Change', path.join(root, 'pom.xml'));
  assert.ok(await press('reloadAll'), String(errors)); assert.deepEqual([errors, names()], [[], ['core', 'extra', 'shop', 'tool', 'web']]);
});
