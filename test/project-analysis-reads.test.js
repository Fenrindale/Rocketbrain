'use strict';

// What the project analysis of the DataGrip appearance reads from the disk: each folder and each SQL file once, and after that only what is
// another one (src/db/project-analysis-vscode.js).

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { countedDisk } = require('./helpers/counted-disk');
const { registerDataGripProjectAnalysis } = require('../src/db/project-analysis-vscode');

const disk = fs.promises, later = ms => new Promise(resolve => setTimeout(resolve, ms));
const emitter = () => { const runs = new Set(); return { event: run => { runs.add(run); return { dispose: () => runs.delete(run) }; }, fire: value => { for (const run of [...runs]) run(value); }, dispose() {} }; };

async function setting(t, { files, defaultProject, folders, isWatched } = {}) {
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'rb-analysis-reads-'))), project = path.join(root, 'project');
  fs.mkdirSync(project); t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const view = countedDisk(project, { isWatched }), commands = new Map(), mode = { current: 'datagrip' }, reads = [];
  for (const [name, text] of Object.entries(files ?? {})) { fs.mkdirSync(path.dirname(view.at(name)), { recursive: true }); fs.writeFileSync(view.at(name), text); }
  for (const name of ['readFile', 'readdir']) {
    const own = disk[name];
    t.mock.method(disk, name, (file, ...rest) => { if (String(file).startsWith(root)) reads.push(`${name === 'readFile' ? 'read' : 'list'} ${path.relative(project, file).replaceAll('\\', '/') || '.'}`); return own.call(disk, file, ...rest); });
  }
  Object.assign(view.workspace, { isTrusted: true, onDidSaveTextDocument: view.on('saved') }, folders && { workspaceFolders: folders });
  const vscode = { EventEmitter: function () { return emitter(); }, StatusBarAlignment: { Right: 2 }, workspace: view.workspace,
    window: { createStatusBarItem: () => ({ show() {}, hide() {}, dispose() {} }), showErrorMessage: async message => assert.fail(message) },
    commands: { registerCommand(id, run) { commands.set(id, run); return { dispose() {} }; }, executeCommand: async () => undefined } };
  const api = registerDataGripProjectAnalysis({ workspaceState: { get: () => undefined, update: async () => {} } }, vscode, { getMode: () => mode.current, defaultProject: defaultProject?.(root) });
  t.after(() => api.dispose());
  // A run begins 450 ms after the last event.
  const settle = async () => { await later(520); while (api.snapshot().active) await later(10); const { files, statements } = api.snapshot(); return [files, statements]; };
  const save = (name, text) => { fs.writeFileSync(view.at(name), text); view.fire('saved', { uri: view.uri(view.at(name)) }); view.fire('disk changed', view.uri(view.at(name))); };
  return { root, view, mode, api, settle, save, run: id => commands.get(`rocketbrain.db.projectAnalysis.${id}`), told: () => reads.splice(0).sort() };
}
const FILES = { 'one.sql': 'SELECT 1;', 'in/two.sql': 'SELECT 2; SELECT 3;', 'in/deep/three.ddl': 'CREATE TABLE a(id INT);', 'note.txt': 'x', '.git/no.sql': 'SELECT 9;' };

test('a save reads the saved file and nothing else', async t => {
  const { view, settle, save, told, run } = await setting(t, { files: FILES });
  assert.deepEqual(await settle(), [3, 4]); assert.deepEqual(told(), ['list .', 'list in', 'list in/deep', 'read in/deep/three.ddl', 'read in/two.sql', 'read one.sql']);
  save('one.sql', 'SELECT 1; SELECT 2;'); assert.deepEqual(await settle(), [3, 5]); assert.deepEqual(told(), ['read one.sql']);
  for (let turn = 0; turn < 5; turn++) save('in/two.sql', `SELECT ${turn};`);
  assert.deepEqual(await settle(), [3, 4]); assert.deepEqual(told(), ['read in/two.sql']);
  save('note.txt', 'y'); view.fire('disk changed', view.uri(view.at('.git/no.sql'))); view.disk.write('.git/index', ''); assert.deepEqual(await settle(), [3, 4]); assert.deepEqual(told(), []);
  await run('restart')(); assert.equal(told().length, 6, 'Restart reads everything');
});

test('files of SQL are counted by every name that is SQL', async t => {
  const { settle } = await setting(t, { files: { 'a.sql': 'SELECT 1;', 'b.pks': 'SELECT 2; SELECT 3;', 'c.VW': 'SELECT 4;', 'd.txt': 'SELECT 5;' } }); assert.deepEqual(await settle(), [3, 4]);
});

test('files and folders that come, go or move are counted, whoever did it', async t => {
  const { root, view, settle, told } = await setting(t, { files: FILES });
  assert.deepEqual(await settle(), [3, 4]); told();
  for (const by of [view.disk, view.app]) {
    by.write('in/new.sql', 'SELECT 1;'); assert.deepEqual(await settle(), [4, 5]); assert.deepEqual(told(), ['list in', 'read in/new.sql']);
    by.move('in/new.sql', 'new.sql'); assert.deepEqual(await settle(), [4, 5]); assert.deepEqual(told(), ['list .', 'list in', 'read new.sql']);
    by.remove('new.sql'); assert.deepEqual(await settle(), [3, 4]); assert.deepEqual(told(), ['list .']);
    // A folder is told without the files in it.
    by.move('in', 'moved'); assert.deepEqual(await settle(), [3, 4]); assert.deepEqual(told(), ['list .', 'list moved', 'list moved/deep', 'read moved/deep/three.ddl', 'read moved/two.sql']);
    by.move('moved', '../away'); assert.deepEqual(await settle(), [1, 1]); told();
    by.move('../away', 'in'); assert.deepEqual(await settle(), [3, 4]); told();
  }
  assert.ok(fs.existsSync(root));
});

test('a folder among the many files that a build makes is found, and the files start no run', async t => {
  const { view, settle, told, api } = await setting(t, { files: FILES }); assert.deepEqual(await settle(), [3, 4]); told(); const { generation } = api.snapshot(), own = disk.lstat; let looks = 0;
  t.mock.method(disk, 'lstat', (...given) => { looks++; return own.apply(disk, given); });
  for (let number = 0; number < 200; number++) view.disk.write(`made/${number}.txt`); for (let turn = 0; turn < 100 && looks < 200; turn++) await later(50); await settle(); assert.deepEqual([told(), api.snapshot().generation, looks], [[], generation, 200]);
  fs.mkdirSync(view.at('../away')); fs.writeFileSync(view.at('../away/four.sql'), 'SELECT 4;'); for (let number = 0; number < 200; number++) { view.disk.write(`note${number}.txt`); if (number === 100) view.disk.move('../away', 'late'); }
  for (let turn = 0; turn < 100 && api.snapshot().generation === generation; turn++) await later(50);
  assert.deepEqual(await settle(), [4, 5]); assert.equal(api.snapshot().generation, generation + 1); assert.deepEqual(told(), ['list .', 'list late', 'list made', 'read late/four.sql']);
});

test('a run over what is kept lets others work between the files', async t => {
  const { view, settle, told, api } = await setting(t, { files: Object.fromEntries(Array.from({ length: 500 }, (_, number) => [`in/${number}.sql`, 'SELECT 1;'])) });
  assert.deepEqual(await settle(), [500, 500]); told(); const seen = new Set(); let isOver = false; const other = () => { const { phase, percent } = api.snapshot(); if (phase === 'analyzing') seen.add(percent); if (!isOver) setImmediate(other); }; setImmediate(other);
  view.fire('disk gone', view.uri(view.at('none/no.sql'))); assert.deepEqual(await settle(), [500, 500]); isOver = true; assert.deepEqual(told(), []); assert.ok([...seen].filter(percent => percent > 0 && percent < 100).length >= 3, [...seen].join());
});

test('what changed while the Java appearance was shown is counted when the DataGrip appearance returns', async t => {
  const { view, mode, api, settle, told } = await setting(t, { files: FILES });
  assert.deepEqual(await settle(), [3, 4]); told(); mode.current = 'intellij'; api.refreshMode();
  view.app.write('new.sql', 'SELECT 1;'); await later(520); assert.deepEqual(told(), []);
  mode.current = 'datagrip'; api.refreshMode(); assert.deepEqual(await settle(), [4, 5]); assert.deepEqual(told(), ['list .', 'read new.sql']);
});

test('an attached directory is not watched: its folders are listed at each run, and only a file that differs is read again', async t => {
  const changed = emitter(), { root, view, settle, told } = await setting(t, { files: { '../beside/one.sql': 'SELECT 1;', '../beside/in/two.sql': 'SELECT 2;' }, folders: [],
    defaultProject: base => ({ read: async () => ({ attachedDirectories: [path.join(base, 'beside')] }), onDidChange: changed.event }) });
  assert.deepEqual(await settle(), [2, 2]); assert.deepEqual(told(), ['list ../beside', 'list ../beside/in', 'read ../beside/in/two.sql', 'read ../beside/one.sql']);
  fs.writeFileSync(path.join(root, 'beside', 'one.sql'), 'SELECT 1; SELECT 2;'); fs.writeFileSync(path.join(root, 'beside', 'in', 'new.sql'), 'SELECT 1;'); changed.fire();
  assert.deepEqual(await settle(), [3, 4]); assert.deepEqual(told(), ['list ../beside', 'list ../beside/in', 'read ../beside/in/new.sql', 'read ../beside/one.sql']);
  assert.deepEqual(view.searches, []);
});
