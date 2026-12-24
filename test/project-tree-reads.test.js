'use strict';

// What makes the Project view read the disk again, and which rows it draws then (src/project-tree.js, src/java/class-names.js,
// src/project-model-changes.js). The view of the editor is stood in for by one that keeps the rows it was given, as the editor does:
// it draws a single row again only when it is told the very row it has. After each step it has to show what a new tree reads.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const files = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { pathToFileURL } = require('node:url');
const { followDisk } = require('../src/follow-disk');
const { createIgnoredNames } = require('../src/ignored-files');
const { ProjectTree } = require('../src/project-tree');
const { engineOf, modulesInView, onDidChangeModel } = require('../src/project-model-changes');

const uriOf = file => ({ scheme: 'file', fsPath: file, path: file.replaceAll('\\', '/'), toString: () => pathToFileURL(file).href });
const wait = time => new Promise(resolve => setTimeout(resolve, time));
/** Longer than anything the tree waits for before it reads again. */
const QUIET = 700;
const events = () => { const heard = new Set(); return { on: run => { heard.add(run); return { dispose: () => heard.delete(run) }; }, fire: value => { for (const run of [...heard]) run(value); }, heard }; };

/** A symbol as the editor hands it out: made a text, it tells neither its place nor its detail nor its children. */
class EditorSymbol {
  constructor({ children = [], ...own }) { Object.assign(this, own, { children: children.map(child => new EditorSymbol(child)) }); }
  toJSON() { return { name: this.name, kind: String(this.kind), location: {}, containerName: '' }; }
}

class View {
  constructor(tree, open) { Object.assign(this, { tree, open, told: [], lost: 0, asked: 0, done: Promise.resolve() });
    tree.onDidChangeTreeData(rows => { this.told.push(rows); this.done = this.done.then(() => this.draw(rows)); }); }
  async node(element) {
    this.asked++;
    const item = await this.tree.getTreeItem(element), node = { element, item, children: [] };
    if (item.collapsibleState === 2 || item.collapsibleState === 1 && this.open.has(String(item.label))) node.children = await this.nodes(element);
    return node;
  }
  async nodes(parent) { return Promise.all((await this.tree.getChildren(parent)).map(row => this.node(row))); }
  find(element, nodes = this.top) { for (const node of nodes) { const found = node.element === element ? node : this.find(element, node.children); if (found) return found; } return undefined; }
  async draw(rows) {
    if (rows === undefined) { this.top = await this.nodes(); return; }
    for (const row of [rows].flat()) { const node = this.find(row); if (node) Object.assign(node, await this.node(row)); else this.lost++; }
  }
  /** One line for each row on show: how deep it is, its label, kind, description and whether it opens. */
  text(nodes = this.top, depth = 0) {
    return nodes.flatMap(({ item, children }) => [`${'  '.repeat(depth)}${item.label} | ${item.contextValue} | ${item.description ?? ''} | ${item.collapsibleState}`, ...this.text(children, depth + 1)]);
  }
  async quiet() { await wait(QUIET); await this.done; }
}

const LAMP = 'package demo;\n\npublic class Lamp {\n  int level;\n}\n';
const PROJECT = { 'src/main/java/demo/Lamp.java': LAMP, 'src/main/java/demo/Pair.java': 'package demo;\n\nclass One {}\nclass Two {}\n', 'src/main/java/demo/deep/Bulb.java': 'package demo.deep;\n\nclass Bulb {}\n',
  'docs/notes.txt': 'a', 'lib/readme.txt': 'b', 'pom.xml': '<project/>' };

async function host(t, { given = PROJECT, open = ['src', 'main', 'java', 'demo', 'docs'], options = {}, symbols, isWatched = true } = {}) {
  const root = await files.realpath(await files.mkdtemp(path.join(os.tmpdir(), 'rb-tree-reads-')));
  t.after(() => files.rm(root, { recursive: true, force: true }));
  const at = name => path.join(root, ...name.split('/')), write = async (name, text) => { await files.mkdir(path.dirname(at(name)), { recursive: true }); await files.writeFile(at(name), text); };
  for (const [name, text] of Object.entries(given)) await write(name, text);
  const typed = events(), saved = events(), closed = events(), settings = events(), watchers = new Set(), asked = [], counts = { folders: [], stats: 0, symbols: 0 };
  let exclude = {}, isBroken = false;
  const vscode = {
    EventEmitter: class { constructor() { this.own = events(); this.event = this.own.on; } fire(value) { this.own.fire(value); } dispose() { this.own.heard.clear(); } },
    TreeItem: class { constructor(label, collapsibleState) { Object.assign(this, { label, collapsibleState }); } }, TreeItemCollapsibleState: { None: 0, Collapsed: 1, Expanded: 2 },
    FileType: { File: 1, Directory: 2, SymbolicLink: 64 }, SymbolKind: { Class: 4, Interface: 10, Enum: 9, Struct: 22 },
    Uri: { file: uriOf, joinPath: (owner, ...parts) => uriOf(path.join(owner.fsPath, ...parts)) }, window: { tabGroups: { all: [] } },
    commands: { executeCommand: async (id, ...args) => { if (id !== 'vscode.executeDocumentSymbolProvider') return undefined; counts.symbols++; return (await symbols?.(args[0]))?.map(symbol => new EditorSymbol(symbol)); } },
    workspace: { workspaceFolders: [{ uri: uriOf(root), name: 'shop' }], textDocuments: [],
      getConfiguration: (section, resource) => ({ get: key => { asked.push([section, key, resource]); return exclude; } }),
      onDidChangeTextDocument: typed.on, onDidSaveTextDocument: saved.on, onDidCloseTextDocument: closed.on, onDidChangeConfiguration: settings.on,
      fs: { async readDirectory({ fsPath }) {
        counts.folders.push(path.relative(root, fsPath).replaceAll('\\', '/')); if (isBroken) throw Error('The folder is busy.');
        return (await files.readdir(fsPath, { withFileTypes: true })).map(entry => [entry.name, entry.isSymbolicLink() ? 64 | 2 : entry.isDirectory() ? 2 : 1]);
      }, async stat({ fsPath }) { counts.stats++; const found = await files.stat(fsPath); return { type: found.isDirectory() ? 2 : 1, size: found.size, mtime: found.mtimeMs }; } } } };
  // The glob is one for all files or one for the files of a kind.
  if (isWatched) vscode.workspace.createFileSystemWatcher = (glob, noCreate, noChange, noDelete) => {
    const own = { fits: file => glob === '**/*' || file.endsWith(glob.slice('**/*'.length)), create: events(), change: events(), remove: events() }; watchers.add(own);
    return { onDidCreate: noCreate ? () => {} : own.create.on, onDidChange: noChange ? () => {} : own.change.on, onDidDelete: noDelete ? () => {} : own.remove.on, dispose: () => watchers.delete(own) };
  };
  const hear = (kind, name) => { for (const own of watchers) if (own.fits(at(name))) own[kind].fire(uriOf(at(name))); };
  const sources = () => [{ path: at('src/main/java') }].filter(source => fs.existsSync(source.path)), tree = new ProjectTree(vscode, { sourceRoots: sources });
  const disk = followDisk(vscode, () => tree.refresh()); if (isWatched) tree.onDidReadFolder = folder => disk.add(folder);
  Object.assign(tree.options, options);
  const view = new View(tree, new Set(open)); await view.draw(); t.after(() => { tree.dispose(); disk.dispose(); });
  const document = (name, text, isDirty = true) => ({ uri: uriOf(at(name)), isClosed: false, isDirty, getText: () => text });
  const h = { root, at, write, vscode, tree, view, counts, asked, hear, typed, saved, closed, settings, watchers, document,
    exclude(value) { exclude = value; settings.fire({ affectsConfiguration: key => key === 'files.exclude' }); }, broken(value) { isBroken = value; },
    /** A folder that comes with the file is told of too. */
    async make(name, text = 'x') {
      const parts = name.split('/'), came = parts.map((part, index) => parts.slice(0, index + 1).join('/')).filter(own => !fs.existsSync(at(own)));
      await write(name, text); for (const own of came) hear('create', own);
    }, async remove(name) { await files.rm(at(name), { recursive: true }); hear('remove', name); },
    /** Counts what is read until the answer is called: the names of the folders, and how often the disk was asked otherwise. */
    reads() {
      const mocks = [[files, 'stat'], [files, 'readFile'], [files, 'readdir'], [fs, 'readdirSync'], [fs, 'readFileSync'], [fs, 'statSync']].map(([owner, name]) => [name, t.mock.method(owner, name)]);
      counts.folders = []; counts.stats = 0;
      return () => { const found = Object.fromEntries(mocks.map(([name, { mock }]) => { const calls = mock.callCount(); mock.restore(); return [name, calls]; })); return { ...found, folders: counts.folders, stats: counts.stats }; };
    },
    /** What a tree shows that has read everything this moment. */
    async anew() {
      const { createFileSystemWatcher, ...workspace } = vscode.workspace, own = new ProjectTree({ ...vscode, workspace }, { sourceRoots: sources }); Object.assign(own.options, tree.options); own.viewMode = tree.viewMode;
      const fresh = new View(own, view.open); await fresh.draw(); own.dispose(); return fresh.text();
    } };
  return h;
}
const NOTHING = { stat: 0, readFile: 0, readdir: 0, readdirSync: 0, readFileSync: 0, statSync: 0, folders: [], stats: 0 };

test('typing, saving, another editor and a project model that is the same read nothing again', async t => {
  const h = await host(t), model = events(); let projects = [{ root: h.root, sourceRoots: [{ path: h.at('src/main/java'), packages: [{ files: ['Lamp.java'] }] }] }];
  const told = []; onDidChangeModel({ getSnapshot: () => ({ projects: structuredClone(projects) }), onDidChange: model.on }, modulesInView, () => { told.push('model'); h.tree.refresh(); });
  assert.match(h.view.text().join('\n'), /^ {10}Lamp \| rocketbrain\.project\.file\.java\.source/mu, 'the row has the name of the class');
  await h.tree.findFile(uriOf(h.at('src/main/java/demo/Lamp.java')));
  const before = h.view.text(), end = h.reads(), document = h.document('src/main/java/demo/Lamp.java', LAMP); h.view.told.length = 0;
  h.vscode.workspace.textDocuments.push(document);
  for (let count = 0; count < 40; count++) {
    document.getText = () => LAMP.replace('level', 'level' + count); h.typed.fire({ document, contentChanges: [{}] }); model.fire();
    if (count % 20 === 0) await wait(300);
    const name = ['src/main/java/demo/Lamp.java', 'src/main/java/demo/Pair.java', 'docs/notes.txt'][count % 3];
    assert.equal((await h.tree.findFile(uriOf(h.at(name))))?.resourceUri.fsPath, h.at(name));
  }
  await h.view.quiet();
  assert.deepEqual([end(), h.view.told, told], [NOTHING, [], []]); assert.deepEqual(h.view.text(), before);
  // The files of a package are read from the folders, another module is not.
  projects[0].sourceRoots[0].packages[0].files.push('Shade.java'); model.fire(); assert.deepEqual(told, []);
  projects = [...projects, { root: h.at('lib'), sourceRoots: [] }]; model.fire(); model.fire(); assert.deepEqual(told, ['model']);
});

test('a save reads the one file, and the row is drawn again only for another name', async t => {
  const h = await host(t), name = 'src/main/java/demo/Lamp.java', document = h.document(name, LAMP); h.view.told.length = 0;
  const save = async text => { document.getText = () => text; document.isDirty = true; h.typed.fire({ document, contentChanges: [{}] }); await wait(20); await files.writeFile(h.at(name), text); document.isDirty = false; h.saved.fire(document); h.hear('change', name); await h.view.quiet(); };
  h.vscode.workspace.textDocuments.push(document);
  let end = h.reads(); await save(LAMP.replace('level', 'brightness')); assert.deepEqual([end(), h.view.told], [{ ...NOTHING, stat: 1, readFile: 1 }, []]);
  end = h.reads(); await save(LAMP + 'class Shade {}\n'); const read = end(); assert.deepEqual(read.folders, []); assert.equal(read.readFile, 1);
  assert.deepEqual(h.view.told.map(row => row?.resourceUri.fsPath), [h.at(name)], 'this row alone'); assert.equal(h.view.lost, 0);
  assert.match(h.view.text().join('\n'), / Lamp\.java \|/u); assert.deepEqual(h.view.text(), await h.anew());
  // Without a save, and back.
  h.view.told.length = 0; document.isDirty = true; document.getText = () => LAMP; h.typed.fire({ document, contentChanges: [{}] }); await h.view.quiet();
  assert.equal(h.view.told.length, 1); assert.deepEqual(h.view.text(), await h.anew()); assert.match(h.view.text().join('\n'), / Lamp \|/u);
  h.vscode.workspace.textDocuments.length = 0; document.isClosed = true; h.closed.fire(document); await h.view.quiet(); assert.deepEqual(h.view.text(), await h.anew()); assert.match(h.view.text().join('\n'), / Lamp\.java \|/u);
  // Another program writes a file that no editor has open.
  h.view.told.length = 0; await files.writeFile(h.at('src/main/java/demo/Pair.java'), 'package demo;\n\nclass Pair {}\n'); h.hear('change', 'src/main/java/demo/Pair.java'); await h.view.quiet();
  assert.deepEqual(h.view.told.map(row => row?.resourceUri.fsPath), [h.at('src/main/java/demo/Pair.java')]); assert.deepEqual(h.view.text(), await h.anew());
});

test('a file that was made, removed or renamed is there at the next request', async t => {
  const h = await host(t), found = async name => (await h.tree.findPath(uriOf(h.at(name))))?.resourceUri.fsPath;
  const steps = [() => h.make('src/main/java/demo/Shade.java', 'package demo;\n\nclass Shade {}\n'), () => h.remove('src/main/java/demo/Pair.java'), () => h.make('docs/more/plan.txt'), () => h.make('top.txt'),
    async () => { await files.rename(h.at('docs'), h.at('papers')); h.view.open.add('papers'); h.hear('remove', 'docs'); h.hear('create', 'papers'); },
    async () => { await files.rename(h.at('src/main/java/demo/Shade.java'), h.at('src/main/java/demo/Cover.java')); h.hear('remove', 'src/main/java/demo/Shade.java'); h.hear('create', 'src/main/java/demo/Cover.java'); }];
  for (const step of steps) { const before = h.view.text(); await step(); await h.view.quiet(); assert.notDeepEqual(h.view.text(), before); assert.deepEqual(h.view.text(), await h.anew()); }
  // The rows are asked for before the disk was heard, and before the tree is told to read again.
  await h.write('papers/new.txt', 'x'); assert.equal(await found('papers/new.txt'), h.at('papers/new.txt'));
  await h.make('papers/next.txt'); assert.equal(await found('papers/next.txt'), h.at('papers/next.txt'));
  await h.remove('papers/next.txt'); assert.equal(await found('papers/next.txt'), undefined);
  await h.view.quiet(); assert.deepEqual(h.view.text(), await h.anew());
  // A file of a folder that nobody opened makes nothing to draw, and the folder has it when it is opened.
  h.view.told.length = 0; await h.make('src/main/java/demo/deep/Socket.java'); await h.view.quiet(); assert.deepEqual(h.view.told, []);
  h.view.open.add('deep'); await h.view.draw(); assert.match(h.view.text().join('\n'), /Socket/u); assert.deepEqual(h.view.text(), await h.anew());
});

test('a file the view leaves out is looked for once', async t => {
  const h = await host(t), hidden = uriOf(h.at('target/x.txt')); await h.write('target/x.txt', 'x');
  assert.equal(await h.tree.findFile(hidden), undefined); const end = h.reads(); h.view.told.length = 0;
  for (let count = 0; count < 5; count++) assert.equal(await h.tree.findFile(hidden), undefined);
  assert.deepEqual([end(), h.view.told], [NOTHING, []]);
  h.tree.setOption('excludedFiles', true); assert.equal((await h.tree.findFile(hidden))?.resourceUri.fsPath, hidden.fsPath);
});

test('a folder that could not be read is read again', async t => {
  const h = await host(t); h.broken(true); h.tree.refresh(); await h.view.done; assert.equal(h.view.text().length, 1);
  h.broken(false); await h.view.draw(); assert.deepEqual(h.view.text(), await h.anew()); assert.ok(h.view.text().length > 5);
});

test('a linked folder, which nobody watches, is read each time', async t => {
  const h = await host(t, { given: { ...PROJECT, 'docs/inner/a.txt': 'a' }, open: ['docs', 'linked', 'inner'] }), away = await files.mkdtemp(path.join(os.tmpdir(), 'rb-tree-away-')); t.after(() => files.rm(away, { recursive: true, force: true }));
  await files.mkdir(path.join(away, 'inner')); await files.symlink(away, h.at('linked'), 'junction'); h.hear('create', 'linked'); await h.view.quiet();
  const linked = (await h.tree.getChildren((await h.tree.getChildren())[0])).find(row => row.label === 'linked'), inner = (await h.tree.getChildren(linked))[0];
  assert.deepEqual(await h.tree.getChildren(inner), []); await files.writeFile(path.join(away, 'inner', 'b.txt'), 'b'); assert.deepEqual((await h.tree.getChildren(inner)).map(row => row.label), ['b.txt']);
});

test('JAR files and what the module files say of them', async t => {
  const module = libraries => `<module type="JAVA_MODULE" version="4">\n  <component name="NewModuleRootManager">\n    <content url="file://$MODULE_DIR$" />\n${libraries}  </component>\n</module>\n`;
  const library = '<component name="libraryTable">\n  <library name="tools">\n    <CLASSES>\n      <root url="jar://$PROJECT_DIR$/kept/tools.jar!/" />\n    </CLASSES>\n  </library>\n</component>\n';
  const h = await host(t, { given: { 'lib/readme.txt': 'b', 'kept/tools.jar': 'jar', 'shop.iml': module(''), '.idea/modules.xml': '<project version="4" />' }, open: ['kept'] });
  const line = label => h.view.text().find(own => own.trim().startsWith(`${label} |`)).split(' | ')[1];
  assert.deepEqual([line('lib'), line('kept'), line('tools.jar')], ['rocketbrain.project.directory', 'rocketbrain.project.directory.jars.iml', 'rocketbrain.project.file.jar.iml']);
  // Nothing on the thread stands still for the folders, and what is known is not asked again.
  let end = h.reads(); await h.view.draw(); const again = end(); assert.deepEqual([again.folders, again.readdir, again.readdirSync], [[], 0, 0]);
  end = h.reads(); h.tree.refresh(); await h.view.done; const anew = end(); assert.ok(anew.readdir > 0); assert.equal(anew.readdirSync, 0);
  // A folder that is closed gets its first JAR file, and loses it.
  h.view.told.length = 0; await h.make('lib/x.jar', 'jar'); await h.view.quiet(); assert.equal(line('lib'), 'rocketbrain.project.directory.jars.iml'); assert.deepEqual(h.view.told.map(row => row?.label), ['lib']);
  await h.remove('lib/x.jar'); await h.view.quiet(); assert.equal(line('lib'), 'rocketbrain.project.directory');
  // The module takes a library that has the JAR file.
  await h.make('.idea/libraries/tools.xml', library); await h.write('shop.iml', module('    <orderEntry type="library" name="tools" level="project" />\n')); h.hear('change', 'shop.iml'); await h.view.quiet();
  assert.equal(line('tools.jar'), 'rocketbrain.project.file'); assert.deepEqual(h.view.text(), await h.anew());
  await h.remove('shop.iml'); await h.view.quiet(); assert.equal(line('kept'), 'rocketbrain.project.directory.jars'); assert.deepEqual(h.view.text(), await h.anew());
});

test('a usual folder of sources that comes makes its files Java files of the project', async t => {
  const h = await host(t, { given: { 'src/main/other.txt': 'x' }, open: ['src', 'main', 'java'] }); await h.make('src/main/java/Lamp.java', LAMP.replace('package demo;\n', '')); await h.view.quiet();
  assert.match(h.view.text().join('\n'), / Lamp \| rocketbrain\.project\.file\.java\.source/u); assert.deepEqual(h.view.text(), await h.anew());
});

const at = line => ({ start: { line, character: 0 }, end: { line, character: 4 } });
test('the members of the file that is written are renewed, not the tree', async t => {
  let names = ['level']; const symbols = uri => [{ name: path.basename(uri.fsPath, '.java'), kind: 4, selectionRange: at(2), children: uri.fsPath.endsWith('Lamp.java') ? names.map((name, index) => ({ name, kind: 8, selectionRange: at(3 + index) })) : [] }];
  const h = await host(t, { options: { members: true }, open: ['src', 'main', 'java', 'demo', 'Lamp', 'Lamp.java'], symbols }), name = 'src/main/java/demo/Lamp.java', document = h.document(name, LAMP);
  await h.view.quiet(); assert.match(h.view.text().join('\n'), /^ +level \|/mu); assert.deepEqual(h.view.told.filter(row => row === undefined), [], 'the first members are drawn in the rows of their files');
  const type = async () => { h.view.told.length = 0; h.counts.symbols = 0; const end = h.reads(); for (let count = 0; count < 5; count++) { h.typed.fire({ document, contentChanges: [{}] }); await wait(20); assert.match(h.view.text().join('\n'), /^ +level \|/mu, 'they stay on show'); } await h.view.quiet(); return [end().folders, h.counts.symbols, h.view.told.map(row => row?.resourceUri?.fsPath)]; };
  h.vscode.workspace.textDocuments.push(document); assert.deepEqual(await type(), [[], 1, []], 'the same members');
  names = ['level', 'shade']; assert.deepEqual(await type(), [[], 1, [h.at(name)]]); assert.match(h.view.text().join('\n'), /^ +shade \|/mu); assert.equal(h.view.lost, 0);
  // Written by another program while no editor has it.
  h.vscode.workspace.textDocuments.length = 0; names = ['glow']; h.hear('change', name); await h.view.quiet(); assert.match(h.view.text().join('\n'), /^ +glow \|/mu); assert.doesNotMatch(h.view.text().join('\n'), /^ +level \|/mu);
});

test('a member with another detail, another place or members of its own is drawn anew', async t => {
  let inner = { name: 'level', kind: 8, detail: 'int', selectionRange: at(3) }; const symbols = uri => [{ name: path.basename(uri.fsPath, '.java'), kind: 4, selectionRange: at(2), children: [inner] }];
  const h = await host(t, { given: { 'src/main/java/demo/Lamp.java': LAMP }, options: { members: true }, open: ['src', 'main', 'java', 'demo', 'Lamp', 'level'], symbols }), name = 'src/main/java/demo/Lamp.java', document = h.document(name, LAMP); h.vscode.workspace.textDocuments.push(document);
  await h.view.quiet(); const type = async next => { inner = next; h.view.told.length = 0; h.typed.fire({ document, contentChanges: [{}] }); await h.view.quiet(); return [h.view.told.length, h.view.text().filter(row => /project\.member/u.test(row)).slice(1).map(row => row.split(' | ').filter((_, index) => index !== 1).join('|').trim())]; };
  assert.deepEqual(await type({ ...inner }), [0, ['level|int|0']]); assert.deepEqual(await type({ ...inner, detail: 'long' }), [1, ['level|long|0']]);
  assert.equal((await type({ ...inner, selectionRange: at(5) }))[0], 1); assert.deepEqual(await type({ ...inner, children: [{ name: 'deep', kind: 8, selectionRange: at(6) }] }), [1, ['level|long|1', 'deep||0']]);
});

test('a row that changes while the rows of its folder are drawn is told of when the editor has them all', async t => {
  const type = uri => [{ name: path.basename(uri.fsPath, '.java'), kind: 4, selectionRange: at(2), children: [] }], h = await host(t, { options: { members: true }, open: ['src', 'main', 'java'], symbols: async uri => { await wait(120); return type(uri); } });
  // One file of the folder is slow to read, so that the others are drawn long before it.
  const read = files.readFile; t.mock.method(files, 'readFile', async (...args) => { if (String(args[0]).endsWith('Pair.java')) await wait(300); return read(...args); });
  const folder = await h.tree.findPath(uriOf(h.at('src/main/java/demo'))), rows = await h.tree.getChildren(folder), known = new Set(), lost = [], told = []; h.tree.onDidChangeTreeData(found => { for (const row of [found].flat()) (known.has(row) ? told : lost).push(row?.label); });
  const drawn = await Promise.all(rows.map(row => h.tree.getTreeItem(row))); for (const row of rows) known.add(row); const lamp = rows.find(row => row.label === 'Lamp.java');
  assert.equal(drawn[rows.indexOf(lamp)].collapsibleState, 0, 'drawn before its members came'); await wait(QUIET); assert.deepEqual([lost, told.sort()], [[], ['Lamp.java', 'Pair.java']]); assert.equal((await h.tree.getTreeItem(lamp)).collapsibleState, 1);
});

test('the members stay on show while an answer is late and the text goes on', async t => {
  let version = 0; const h = await host(t, { given: { 'src/main/java/demo/Lamp.java': LAMP }, options: { members: true }, open: ['src', 'main', 'java', 'demo', 'Lamp'],
    // The engine answers with nothing when the text is another one by then.
    symbols: async uri => { const own = version; await wait(200); return own === version ? [{ name: path.basename(uri.fsPath, '.java') + (own || ''), kind: 4, selectionRange: at(2), children: [] }] : []; } });
  await h.view.quiet(); const document = h.document('src/main/java/demo/Lamp.java', LAMP), shown = () => h.view.text().filter(row => /project\.member/u.test(row)).map(row => row.trim().split(' ')[0]); h.vscode.workspace.textDocuments.push(document); assert.deepEqual(shown(), ['Lamp']);
  h.view.told.length = 0; for (let count = 0; count < 5; count++) { version++; h.typed.fire({ document, contentChanges: [{}] }); await wait(320); assert.deepEqual(shown(), ['Lamp']); }
  await h.view.quiet(); assert.deepEqual([shown(), h.view.told.length], [['Lamp5'], 1]);
});

test('a file under another one has its members although they came, or changed, while that was closed', async t => {
  let names = ['level']; const text = 'package demo;\n\nclass LampTest {}\n', h = await host(t, { given: { 'src/main/java/demo/Lamp.java': LAMP, 'src/main/java/demo/LampTest.java': text }, options: { members: true }, open: ['src', 'main', 'java', 'demo'],
    symbols: async uri => { await wait(20); return [{ name: path.basename(uri.fsPath, '.java'), kind: 4, selectionRange: at(2), children: names.map((name, index) => ({ name, kind: 8, selectionRange: at(3 + index) })) }]; } });
  h.tree.setFileNesting({ enabled: true, rules: [{ parentSuffix: '.java', childSuffixes: ['Test.java'] }] }); await h.view.quiet(); assert.doesNotMatch(h.view.text().join('\n'), /LampTest/u);
  const name = 'src/main/java/demo/LampTest.java', document = h.document(name, text); h.vscode.workspace.textDocuments.push(document); names = ['glow']; h.typed.fire({ document, contentChanges: [{}] }); await h.view.quiet();
  h.view.open.add('Lamp').add('LampTest'); const end = h.reads(); await h.view.draw(); assert.deepEqual(end().folders, []); assert.match(h.view.text().join('\n'), / LampTest \| \S+ \|  \| 1\n +LampTest \| rocketbrain\.project\.member \|  \| 1\n +glow \|/u);
});

test('a file the engine had no members for is asked again, and not for ever', async t => {
  let isBusy = true, count = 0; const h = await host(t, { given: { 'src/main/java/demo/Lamp.java': LAMP }, options: { members: true }, open: ['src', 'main', 'java', 'demo', 'Lamp'], symbols: uri => { count++; return isBusy ? undefined : [{ name: path.basename(uri.fsPath, '.java'), kind: 4, selectionRange: at(2), children: [] }]; } });
  await h.view.quiet(); assert.equal(count, 1); assert.doesNotMatch(h.view.text().join('\n'), /project\.member/u); isBusy = false; h.view.told.length = 0;
  await wait(2000); await h.view.done; assert.equal(count, 2); assert.match(h.view.text().join('\n'), /project\.member/u); assert.deepEqual(h.view.told.map(row => row?.label), ['Lamp.java']); await wait(2300); assert.equal(count, 2);
});

test('File Details and the order by time follow a save', async t => {
  const h = await host(t, { options: { fileDetails: true }, open: ['docs'] }); await h.make('docs/zebra.txt', 'z'); await h.view.quiet(); h.view.told.length = 0;
  const end = h.reads(); await files.writeFile(h.at('docs/notes.txt'), 'twelve bytes'); h.hear('change', 'docs/notes.txt'); await h.view.quiet();
  assert.deepEqual(end().folders, []); assert.match(h.view.text().join('\n'), /notes\.txt \| [^|]* \| 12 B/u); assert.deepEqual(h.view.told.map(row => row?.label), ['notes.txt']); assert.deepEqual(h.view.text(), await h.anew());
  h.tree.setOption('sortBy', 'modifiedNewest'); await h.view.done; await files.utimes(h.at('docs/zebra.txt'), new Date(), new Date(Date.now() + 60_000)); h.view.told.length = 0; h.counts.folders = []; h.hear('change', 'docs/zebra.txt'); await h.view.quiet();
  assert.deepEqual([h.counts.folders, h.view.told.flat().map(row => row?.label)], [['docs'], ['docs']]); assert.deepEqual(h.view.text(), await h.anew()); assert.ok(h.view.text().findIndex(row => /zebra/u.test(row)) < h.view.text().findIndex(row => /notes/u.test(row)));
});

test('scratch files draw their own row', async t => {
  const h = await host(t), scratches = events(), rows = [{ label: 'first.sql', kind: 'file', id: 's1', collapsibleState: 0 }]; h.view.open.add('Scratches and Consoles');
  h.tree.setSpecialFilesProvider({ onDidChangeTreeData: scratches.on, getChildren: async () => [...rows] }); await h.view.done; assert.match(h.view.text().join('\n'), /first\.sql/u);
  const end = h.reads(); rows.push({ label: 'second.sql', kind: 'file', id: 's2', collapsibleState: 0 }); scratches.fire(); await h.view.done; assert.match(h.view.text().join('\n'), /second\.sql/u); assert.deepEqual([end().folders, h.view.lost], [[], 0]);
  h.tree.setViewMode('scratches'); await h.view.done; rows.push({ label: 'third.sql', kind: 'file', id: 's3', collapsibleState: 0 }); scratches.fire(); await h.view.done; assert.match(h.view.text().join('\n'), /^third\.sql/mu);
});

test('the ignored names are asked for the folder they are for, once until they change', async t => {
  const h = await host(t); assert.ok(h.asked.length > 0); assert.ok(h.asked.every(([section, key, resource]) => section === 'files' && key === 'exclude' && resource?.fsPath === h.root), 'never without a resource');
  h.asked.length = 0; h.tree.refresh(); await h.view.done; assert.equal(h.asked.length, 0);
  h.exclude({ '**/docs': true }); h.tree.refresh(); await h.view.done; assert.equal(h.asked.length, 1); assert.doesNotMatch(h.view.text().join('\n'), /docs/u); assert.deepEqual(h.view.text(), await h.anew());
  // Two folders of one workspace, each with its own setting.
  const own = { workspace: { onDidChangeConfiguration: () => ({ dispose() {} }), getConfiguration: (section, resource) => ({ get: () => ({ [path.basename(resource.fsPath)]: true }) }) } }, names = createIgnoredNames(own), one = { uri: uriOf(path.resolve('one')) }, two = { uri: uriOf(path.resolve('two')) };
  assert.deepEqual([names.of(one)('one'), names.of(one)('two'), names.of(two)('one'), names.of(two)('two')], [true, false, false, true]);
});

test('without somebody who follows the disk each request reads the folder', async t => {
  const h = await host(t, { isWatched: false }), [top] = await h.tree.getChildren(); await h.write('new.txt', 'x'); assert.ok((await h.tree.getChildren(top)).some(row => row.label === 'new.txt'));
  h.tree.dispose(); assert.equal(h.watchers.size, 0);
});

test('nothing listens after the tree is closed', async t => {
  const h = await host(t); assert.ok(h.watchers.size > 1); h.tree.dispose(); assert.equal(h.watchers.size, 1, 'the one of the disk follower stays'); assert.deepEqual([h.typed.heard.size, h.saved.heard.size, h.closed.heard.size, h.settings.heard.size], [0, 0, 0, 0]);
});

test('code vision and the tree are told of another model, another engine and one that got ready', () => {
  const model = events(); let state = { ready: false }, pid = 1, projects = [], told = 0;
  const workbench = { getSnapshot: () => ({ projects }), onDidChange: model.on }, java = { getState: () => state, engineProcess: () => ({ pid }) }, heard = onDidChangeModel(workbench, found => [engineOf(java), found], () => { told++; }), fire = () => { model.fire(); return told; };
  let drawn = 0; onDidChangeModel(workbench, found => [engineOf(java), modulesInView(found)], () => { drawn++; });
  assert.equal(fire(), 0); projects = [{ root: 'a', sourceRoots: [{ path: 'b', packages: [] }] }]; assert.equal(fire(), 1); assert.equal(fire(), 1);
  projects = [{ root: 'a', sourceRoots: [{ path: 'b', packages: [{ files: ['C.java'] }] }] }]; assert.equal(fire(), 2); assert.equal(drawn, 1); state = { ready: true }; assert.equal(fire(), 3); pid = 2; assert.equal(fire(), 4); assert.equal(fire(), 4); assert.equal(drawn, 3);
  // The extension asks this way.
  const extension = fs.readFileSync(path.join(__dirname, '../src/extension.js'), 'utf8'); assert.ok(extension.includes('onDidChangeModel(java.workbench, projects => [engineOf(java), projects], codeVision.changed)'));
  assert.ok(extension.includes('onDidChangeModel(java.workbench, projects => [engineOf(java), modulesInView(projects)], () => database.refreshProjectTree())')); assert.doesNotMatch(extension, /workbench\.onDidChange\((?:codeVision|\(\) => database)/u);
  // A model that cannot be compared is another one.
  workbench.getSnapshot = () => { throw Error('closed'); }; assert.equal(fire(), 5); assert.equal(fire(), 6); heard.dispose(); assert.equal(fire(), 6);
});
