'use strict';

// What the Files tree of the DataGrip appearance reads from the disk while editors are switched and statements run
// (src/db/datagrip-files-vscode.js).

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { countedDisk } = require('./helpers/counted-disk');
const { commands, registerDataGripFiles } = require('../src/db/datagrip-files-vscode');

const none = () => ({ dispose() {} }), later = ms => new Promise(resolve => setTimeout(resolve, ms)), ID = '4cd0c83a-629e-4870-852b-98a12f8ca589', OTHER = 'a1e0b951-2515-4f48-9fea-894f97e15f23';
const emitter = () => { const runs = new Set(); return { event: run => { runs.add(run); return { dispose: () => runs.delete(run) }; }, fire: value => { for (const run of [...runs]) run(value); }, dispose() {} }; };
async function setting(t, files, { attached } = {}) {
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'rb-files-reads-'))), project = path.join(root, 'project'), storage = path.join(root, 'storage');
  fs.mkdirSync(project); fs.mkdirSync(storage); t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const view = countedDisk(project), uri = file => ({ ...view.uri(file), toString: () => `file:${file}` }), reads = [], keys = [], changes = [], revealed = [], sessions = new Map(), handlers = new Map(), selected = view.on('editor'), sources = [{ id: ID, revision: 1, profile: { name: 'Shop' } }];
  for (const [name, text] of Object.entries(files)) { fs.mkdirSync(path.dirname(view.at(name)), { recursive: true }); fs.writeFileSync(view.at(name), text); }
  const about = (what, { fsPath }) => reads.push(`${what} ${path.relative(root, fsPath).replaceAll('\\', '/')}`), kindOf = item => item.isDirectory() ? 2 : item.isSymbolicLink() ? 64 : 1;
  Object.assign(view.workspace, { isTrusted: true, textDocuments: [], getWorkspaceFolder: none, fs: {
    async readDirectory(folder) { about('list', folder); return fs.readdirSync(folder.fsPath, { withFileTypes: true }).map(item => [item.name, kindOf(item)]); },
    async stat(file) { about('look', file); const { size, mtimeMs } = fs.statSync(file.fsPath); return { type: fs.lstatSync(file.fsPath).isSymbolicLink() ? 64 | (fs.statSync(file.fsPath).isDirectory() ? 2 : 1) : kindOf(fs.statSync(file.fsPath)), size, mtime: mtimeMs }; } } }, attached && { workspaceFolders: [] });
  // The watchers of the folders beside the project hear what happens there.
  const beside = []; const own = view.workspace.createFileSystemWatcher; class RelativePattern { constructor(base, pattern) { this.base = base.fsPath; this.pattern = pattern; } }
  view.workspace.createFileSystemWatcher = (pattern, ...ignored) => { if (!(pattern instanceof RelativePattern)) return own(pattern, ...ignored); const one = { base: pattern.base, runs: {}, onDidCreate(run) { one.runs.new = run; }, onDidDelete(run) { one.runs.gone = run; }, dispose() { beside.splice(beside.indexOf(one), 1); } }; beside.push(one); return one; };
  const outside = (what, file) => { for (const { base, runs } of beside) if (!path.relative(base, file).startsWith('..')) runs[what](uri(file)); }, watched = () => beside.map(one => path.basename(one.base)).sort();
  const vscode = { EventEmitter: function () { return emitter(); }, RelativePattern, TreeItem: class { constructor(label, state) { Object.assign(this, { label, collapsibleState: state }); } }, ThemeIcon: class {}, TreeItemCollapsibleState: { None: 0, Collapsed: 1, Expanded: 2 }, FileType: { File: 1, Directory: 2, SymbolicLink: 64 },
    Uri: { file: uri, joinPath: (folder, ...names) => uri(path.join(folder.fsPath, ...names)) }, workspace: view.workspace,
    window: { activeTextEditor: undefined, onDidChangeActiveTextEditor: selected, createTreeView: () => ({ visible: true, onDidChangeActiveItem: none, onDidChangeVisibility: none, dispose() {}, async reveal(item) { revealed.push(item.resourceUri.fsPath); } }), showErrorMessage: async message => assert.fail(message) },
    commands: { registerCommand(id, run) { handlers.set(id, run); return { dispose() {} }; }, async executeCommand(id, key, value) { if (id === 'setContext' && key === 'rocketbrain.dbFiles.canSelectOpenedFile') keys.push(value); } } };
  const told = emitter(), projects = emitter(); let directories = attached?.(root) ?? [];
  const api = registerDataGripFiles({ globalStorageUri: uri(storage) }, vscode, { isDataGripMode: () => true, database: { managedConsoleSession: file => sessions.get(file.fsPath) ?? null, onDidChangeProfileSessions: told.event }, dbConnections: { list: () => sources, onDidChange: told.event, onDidChangeSources: told.event },
    defaultProject: attached && { read: async () => { reads.push('read default project'); return { attachedDirectories: directories }; }, onDidChange: projects.event } });
  t.after(() => api.dispose()); api.provider.onDidChangeTreeData(item => changes.push(item?.label ?? 'all'));
  /** Another file comes to the front. Answers whether Select Opened File is on. */
  const show = async file => { vscode.window.activeTextEditor = file && { document: { uri: uri(file) } }; view.fire('editor'); await later(15); return keys.at(-1); };
  const consoleFile = (id, name, text = '') => { const file = path.join(api.managed.profileDirectory(id), name); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); return file; };
  await later(15);
  return { root, view, api, vscode, sources, sessions, revealed, consoleFile, outside, watched, show, scratch: api.specialRoots()[0].uri.fsPath, session: () => told.fire(), attach(next) { directories = next; projects.fire(); }, select: () => handlers.get(commands.selectOpenedFile)(),
    keys, reads: () => reads.splice(0).sort(), changes: () => changes.splice(0) };
}
const FILES = { 'a.sql': '', 'in/deep/b.sql': '', 'in/c.sql': '' };

test('the key of Select Opened File looks at the file and the folders above it, and lists no folder', async t => {
  const h = await setting(t, FILES), { at } = h.view; h.reads();
  const scratch = path.join(h.scratch, 'scratch.sql'); fs.mkdirSync(h.scratch, { recursive: true }); fs.writeFileSync(scratch, ''); const own = h.consoleFile(ID, 'console.sql');
  assert.equal(await h.show(at('in/deep/b.sql')), true); assert.deepEqual(h.reads(), ['look project/in', 'look project/in/deep', 'look project/in/deep/b.sql']);
  for (const [file, wanted] of [[at('a.sql'), true], [scratch, true], [own, true], [path.join(h.root, 'outside.sql'), false], [at('none.sql'), false], [path.dirname(own), false], [at('in/c.sql'), true]]) assert.equal(await h.show(file), wanted, file);
  assert.deepEqual(h.reads().filter(line => !line.startsWith('look ')), []); assert.equal(await h.show(undefined), false);
  // The button itself goes down the tree.
  for (const file of [at('in/deep/b.sql'), scratch, own]) { await h.show(file); await h.select(); assert.equal(h.revealed.at(-1), file); }
  assert.deepEqual(h.changes(), [], 'a switch of the editor draws no row');
});

test('the key follows a file that comes, goes or moves with its folder', async t => {
  const h = await setting(t, FILES), { at } = h.view;
  for (const by of [h.view.disk, h.view.app]) {
    assert.equal(await h.show(at('in/deep/b.sql')), true);
    by.move('in', 'away'); await later(15); assert.equal(h.keys.at(-1), false); by.move('away', 'in'); await later(15); assert.equal(h.keys.at(-1), true);
    by.remove('in/deep/b.sql'); await later(15); assert.equal(h.keys.at(-1), false); by.write('in/deep/b.sql'); await later(15); assert.equal(h.keys.at(-1), true);
  }
});

test('nothing below a link is in the tree', async t => {
  const h = await setting(t, FILES); try { fs.symlinkSync(h.view.at('in'), h.view.at('link'), 'junction'); } catch { return t.skip('no links here'); }
  assert.deepEqual([await h.show(h.view.at('in/c.sql')), await h.show(h.view.at('link/c.sql')), await h.show(h.view.at('a.sql'))], [true, false, true]);
});

test('a statement of a console draws only what says something else, and reads no folder of the project', async t => {
  const h = await setting(t, FILES), own = h.consoleFile(ID, 'console.sql');
  const rows = async () => { const [, special] = await h.api.provider.getChildren(), [, consoles] = await h.api.provider.getChildren(special), [shop] = await h.api.provider.getChildren(consoles); return (await h.api.provider.getChildren(shop)).map(item => `${item.label} ${item.description}`); };
  assert.deepEqual(await rows(), ['console.sql Offline file']); h.reads(); h.changes();
  for (let turn = 0; turn < 10; turn++) h.session(); assert.deepEqual([h.changes(), h.reads()], [[], []]);
  h.sessions.set(own, { connected: true }); h.session(); h.session(); assert.deepEqual(h.changes(), ['Database Consoles']); assert.deepEqual(await rows(), ['console.sql Connected']);
  h.sessions.set(own, { connected: true, outcomeUnknown: true }); h.session(); assert.deepEqual(h.changes(), ['Database Consoles']); assert.deepEqual(await rows(), ['console.sql Outcome unknown']);
  h.sessions.delete(own); h.session(); assert.deepEqual(h.changes(), ['Database Consoles']); assert.deepEqual(await rows(), ['console.sql Offline file']);
  // Another data source, or another name of one, is another tree.
  h.sources.push({ id: OTHER, revision: 1, profile: { name: 'Second' } }); h.session(); assert.deepEqual(h.changes(), ['all']); h.sources[1] = { ...h.sources[1], profile: { name: 'Store' } }; h.session(); h.session(); assert.deepEqual(h.changes(), ['all']);
});

test('scratches and consoles that another window or program makes are shown', async t => {
  const h = await setting(t, FILES), rows = async () => { const [, special] = await h.api.provider.getChildren(), [scratches, consoles] = await h.api.provider.getChildren(special), [shop] = await h.api.provider.getChildren(consoles); return [scratches, shop].map(async item => (await h.api.provider.getChildren(item)).map(row => row.label)); };
  const shown = async () => Promise.all(await rows()); fs.mkdirSync(h.scratch, { recursive: true }); h.consoleFile(ID, 'one.sql'); assert.deepEqual(await shown(), [[], ['one.sql']]); h.changes();
  const file = h.consoleFile(ID, 'two.sql'); h.outside('new', file); await later(380); assert.deepEqual(h.changes(), ['Scratches and Consoles']); assert.deepEqual(await shown(), [[], ['one.sql', 'two.sql']]);
  const scratch = path.join(h.scratch, 's.sql'); fs.writeFileSync(scratch, ''); h.outside('new', scratch); await later(380); assert.deepEqual(h.changes(), ['Scratches and Consoles']); assert.deepEqual(await shown(), [['s.sql'], ['one.sql', 'two.sql']]);
  fs.rmSync(file); h.outside('gone', file); await later(380); assert.deepEqual(await shown(), [['s.sql'], ['one.sql']]);
});

test('what another program makes in an attached directory of the project without a folder is shown', async t => {
  const h = await setting(t, { '../beside/x.sql': '', '../other/y.sql': '' }, { attached: root => [path.join(root, 'beside')] });
  const rows = async () => { const [project] = await h.api.provider.getChildren(), [folder] = await h.api.provider.getChildren(project); return (await h.api.provider.getChildren(folder)).map(item => item.label); };
  assert.deepEqual(await rows(), ['x.sql']); h.changes();
  const file = path.join(h.root, 'beside', 'new.sql'); fs.writeFileSync(file, ''); h.outside('new', file); await later(380); assert.deepEqual(h.changes(), ['all']); assert.deepEqual(await rows(), ['new.sql', 'x.sql']);
  assert.equal(await h.show(file), true); fs.rmSync(file); h.outside('gone', file); await later(380); assert.equal(h.keys.at(-1), false); assert.deepEqual(await rows(), ['x.sql']); h.changes();
  // Another directory takes its place, and the one before is not listened to any more.
  h.attach([path.join(h.root, 'other')]); await later(15); assert.deepEqual(await rows(), ['y.sql']); h.changes(); assert.deepEqual(h.watched().filter(name => /^(?:beside|other)$/u.test(name)), ['other']);
  h.outside('new', path.join(h.root, 'other', 'z.sql')); await later(380); assert.deepEqual(h.changes(), ['all']); h.api.dispose(); assert.deepEqual(h.watched(), []);
});

test('the attached directories of the project without a folder are read once until they are others', async t => {
  const h = await setting(t, { '../beside/x.sql': '', '../other/y.sql': '' }, { attached: root => [path.join(root, 'beside')] }), x = path.join(h.root, 'beside', 'x.sql'), y = path.join(h.root, 'other', 'y.sql');
  h.reads(); assert.deepEqual([await h.show(x), await h.show(y), await h.show(x)], [true, false, true]); assert.ok(h.reads().filter(line => line === 'read default project').length <= 1);
  await h.show(y); h.reads(); h.attach([path.join(h.root, 'other')]); await later(15); assert.equal(h.keys.at(-1), true); assert.equal(await h.show(x), false); assert.deepEqual(h.reads().filter(line => /default|list/u.test(line)), ['read default project']);
});
