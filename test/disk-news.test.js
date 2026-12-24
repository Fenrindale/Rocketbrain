'use strict';

// What the window shows after much has changed on the disk at once (desktop/disk-news.cjs). With a checkout of the pinned Code OSS in
// ROCKETBRAIN_CODEOSS_SOURCE the patched classes run themselves; what they do not need for it is empty.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { setTimeout: wait } = require('node:timers/promises');
const test = require('node:test');
const esbuild = require('esbuild');
const { browserRuntime } = require('./helpers/browser-runtime');
const { files, patchText, patchSource } = require('../desktop/disk-news.cjs');

const checkout = process.env.ROCKETBRAIN_CODEOSS_SOURCE, real = { skip: checkout ? false : 'set ROCKETBRAIN_CODEOSS_SOURCE to a checkout of the pinned Code OSS' }, runtime = browserRuntime();
// A module that has any name and does nothing. As a decorator it leaves the class and the method as they are.
const EMPTY = `const own = Symbol.for('empty'), any = () => new Proxy(function () {}, {
  get: (target, key) => key === 'prototype' ? target.prototype : key === own ? true : key === Symbol.toPrimitive ? () => '' : key === 'then' || typeof key === 'symbol' ? undefined : any(),
  apply: (target, self, args) => args.length === 3 || typeof args[0] === 'function' && !args[0][own] ? undefined : any() }); module.exports = Object.create(any());`;
/** The patched sources in one script. `own`: the modules that are taken as they are, besides those of base/common; `given`: modules of the test. */
async function bundle(contents, { own, given = {}, ...options }) {
  const vs = path.join(path.resolve(checkout), 'src', 'vs'), patched = new Map(files.map(file => [path.join(path.resolve(checkout), file.sourcePath), file]));
  const code = { name: 'code-oss', setup(build) {
    build.onResolve({ filter: /^\.{1,2}\/.*\.js$/ }, args => {
      const file = path.join(args.resolveDir, args.path).replace(/\.js$/u, '.ts'), name = path.relative(vs, file).replaceAll('\\', '/');
      // Two libraries stand there as scripts.
      return given[name] ? { path: name, namespace: 'given' } : (/^base\/common\//u.test(name) || own.test(name)) && !/\/(?:marked|dompurify)\.ts$/u.test(name) ? { path: file } : { path: name, namespace: 'empty' };
    });
    build.onResolve({ filter: /\.css$/ }, args => ({ path: args.path, namespace: 'empty' }));
    build.onLoad({ filter: /.*/, namespace: 'given' }, args => ({ contents: given[args.path], loader: 'js' }));
    build.onLoad({ filter: /.*/, namespace: 'empty' }, () => ({ contents: EMPTY, loader: 'js' }));
    build.onLoad({ filter: /\.ts$/ }, args => { const file = patched.get(path.normalize(args.path)); return file && { contents: patchSource(file, fs.readFileSync(args.path, 'utf8')), loader: 'ts' }; });
  } };
  const { outputFiles: [{ text }] } = await esbuild.build({ stdin: { contents, resolveDir: vs, loader: 'ts' }, bundle: true, write: false, logLevel: 'silent', plugins: [code],
    tsconfigRaw: { compilerOptions: { experimentalDecorators: true, useDefineForClassFields: false, target: 'ES2022' } }, ...options });
  return text;
}
async function load(contents, options) {
  const text = await bundle(contents, { ...options, format: 'cjs', platform: 'node' }), module = { exports: {} };
  Function('module', 'exports', 'require', text)(module, module.exports, require); return module.exports;
}

test('each source is changed where the pinned text has the place once', () => {
  assert.deepEqual(files.map(file => path.basename(file.sourcePath)), ['extHostDecorations.ts', 'textFileEditorModel.ts', 'asyncDataTree.ts', 'listCommands.ts']);
  for (const file of files) {
    const source = file.edits.map(([before]) => before).join('\n// next\n'); assert.equal(patchText(file, source), file.edits.map(([, after]) => after).join('\n// next\n'));
    assert.throws(() => patchText(file, source + source), /missing or repeated/u); assert.throws(() => patchSource(file, source), /Unexpected original/u);
  }
  // The build writes all four, and its record of the changed sources names them.
  const read = name => fs.readFileSync(path.join(__dirname, '..', name), 'utf8'), manifest = read('scripts/source-patch-manifest.cjs');
  for (const file of files) assert.ok(manifest.includes(`'${file.sourcePath}'`), file.sourcePath);
  assert.match(read('desktop/patch-workbench.cjs'), /for \(const \{ name, text \} of diskNews\) fs\.writeFileSync\(name, text\);/u);
});

test('a file that is drawn gets its new colour however many others have changed', real, async t => {
  const { ExtHostDecorations, MainThreadDecorations, DecorationsService, URI, extUri } = await load(`export { ExtHostDecorations } from './workbench/api/common/extHostDecorations.js'; export { MainThreadDecorations } from './workbench/api/browser/mainThreadDecorations.js';
    export { DecorationsService } from './workbench/services/decorations/browser/decorationsService.js'; export { URI } from './base/common/uri.js'; export { extUri } from './base/common/resources.js';`,
  { own: /^workbench\/(?:api\/common\/extHostDecorations|api\/browser\/mainThreadDecorations|services\/decorations\/browser\/decorationsService)\.ts$/u,
    given: { 'workbench/api/common/extHostTypes.ts': `export const FileDecoration = { validate() {} }; export class Disposable { constructor(end) { this.dispose = end; } }` } });
  const window = new DecorationsService({ extUri: { ignorePathCasing: () => true } }, {}), told = []; let main, host;
  main = new MainThreadDecorations({ getProxy: () => ({ $provideDecorations: (...args) => host.$provideDecorations(...args) }) }, window);
  host = new ExtHostDecorations({ getProxy: () => ({ $registerDecorationProvider: (...args) => main.$registerDecorationProvider(...args), $unregisterDecorationProvider: (...args) => main.$unregisterDecorationProvider(...args),
    $onDidChange(handle, uris) { told.push(uris?.length ?? 0); main.$onDidChange(handle, uris && JSON.parse(JSON.stringify(uris))); } }) }, { warn() {}, error(error) { throw error; } });
  // A stand-in for Git: what is new is green, and every change tells all of its files.
  const fresh = new Set(), root = 'd:/shop', uri = name => URI.file(`${root}/${name}`), listeners = [], change = names => listeners.forEach(run => run(names && names.map(uri)));
  const provider = host.registerFileDecorationProvider({ onDidChangeFileDecorations: run => { listeners.push(run); return { dispose() {} }; }, provideFileDecoration: file => fresh.has(file.path.slice(root.length + 2)) ? { badge: 'U', tooltip: 'Untracked', propagate: true } : undefined },
    { identifier: { value: 'vscode.git' } }); t.after(() => { provider.dispose(); window.dispose(); main.dispose(); });
  // A row asks each time it is told that something of it may have changed.
  const rows = ['src/main/java/shop/deep/Thing001.java', 'src/main/java/shop/deep/Thing999.java', 'src/main/java/shop', 'notes.txt', 'docs', 'src/main/java/till'], drawn = {};
  const draw = name => { drawn[name] = window.getDecoration(uri(name), !/\./u.test(name)) ? 'green' : 'plain'; };
  window.onDidChangeDecorations(event => { for (const name of rows) if (event.affectsResource(uri(name))) draw(name); });
  rows.forEach(draw); await wait(150); const now = () => rows.map(name => drawn[name]);
  assert.deepEqual(now(), Array(6).fill('plain'));
  // git init outside, with 1000 files in the deepest folder and more folders above it than are told. One of them is drawn closed.
  const all = [...Array.from({ length: 300 }, (_, at) => `src/part${at}/One.txt`), 'notes.txt', ...Array.from({ length: 1000 }, (_, at) => `src/main/java/shop/deep/Thing${String(at).padStart(3, '0')}.java`), ...[1, 2, 3].map(at => `src/main/java/till/deep/Till${at}.java`)];
  all.forEach(name => fresh.add(name)); change(all); await wait(250);
  assert.deepEqual(now(), ['green', 'green', 'green', 'green', 'plain', 'green'], 'after git init');
  assert.ok(told.at(-1) < 300, 'the files nobody has seen are not asked for');
  // git commit outside: one file is left, which is not the first of its folder.
  fresh.clear(); fresh.add('src/main/java/shop/deep/Thing999.java'); change(all); await wait(250);
  assert.deepEqual(now(), ['plain', 'green', 'green', 'plain', 'plain', 'plain'], 'after git commit');
  // The same with a path that Git writes in another case, and with a change that names nothing.
  fresh.clear(); change(all.map(name => name.replace('java/shop', 'Java/Shop'))); await wait(250); assert.deepEqual(now(), Array(6).fill('plain'));
  fresh.add('notes.txt'); change(undefined); rows.forEach(draw); await wait(250); assert.deepEqual(now(), ['plain', 'plain', 'plain', 'green', 'plain', 'plain']);
});

test('a tab is no longer struck through when the folder of its file is back', real, async t => {
  const { TextFileEditorModel, FileChangesEvent, FileChangeType, NotModifiedSinceFileOperationError, FileOperationError, FileOperationResult, URI } = await load(`export { TextFileEditorModel } from './workbench/services/textfile/common/textFileEditorModel.js';
    export { FileChangesEvent, FileChangeType, NotModifiedSinceFileOperationError, FileOperationError, FileOperationResult } from './platform/files/common/files.js'; export { URI } from './base/common/uri.js';`,
  { own: /^(?:workbench\/services\/textfile\/common\/(?:textFileEditorModel|textfiles)|workbench\/common\/editor\/(?:textEditorModel|editorModel)|platform\/files\/common\/files)\.ts$/u });
  const loose = (own = {}) => new Proxy(own, { get: (_, key) => key in own ? own[key] : typeof key !== 'string' || key === 'then' ? undefined : /^on[A-Z]/u.test(key) ? () => ({ dispose() {} }) : () => undefined });
  const open = async (text = 'one') => {
    const disk = { text, etag: 'a', isThere: true }, listeners = [], reads = [], resource = URI.file('d:/shop/src/moved/Till.java'), shown = { text: '' };
    const page = { getValue: () => shown.text, isDisposed: () => false, uri: resource, onWillDispose: () => ({ dispose() {} }), onDidChangeContent: () => ({ dispose() {} }), onDidChangeLanguage: () => ({ dispose() {} }), getAlternativeVersionId: () => 1, getVersionId: () => 1, getLanguageId: () => 'java', isAttachedToEditor: () => false, dispose() {} };
    let made; const models = loose({ createModel: ({ text }) => { shown.text = text; made = page; return page; }, getModel: () => made, updateModel: (_, { text }) => { shown.text = text; } });
    const fileService = loose({ onDidFilesChange: run => { listeners.push(run); return { dispose() {} }; }, exists: async () => disk.isThere });
    const textFileService = loose({ encoding: { validateDetectedEncoding: async value => value }, async readStream(_, { etag }) {
      reads.push(etag); if (!disk.isThere) throw new FileOperationError('gone', FileOperationResult.FILE_NOT_FOUND); if (etag === disk.etag) throw new NotModifiedSinceFileOperationError('same', { resource, etag, mtime: 1, size: 3 }, {});
      return { resource, name: 'Till.java', value: { text: disk.text, getFirstLineText: () => disk.text }, etag: disk.etag, mtime: 1, ctime: 1, size: 3, encoding: 'utf8' }; } });
    const byName = { fileService, textFileService, modelService: models, workingCopyService: loose({ registerWorkingCopy: () => ({ dispose() {} }) }), labelService: loose({ getUriLabel: () => 'Till.java' }), workingCopyBackupService: loose({ resolve: async () => undefined }), languageService: loose({ createByFilepathOrFirstLine: () => ({ languageId: 'java' }) }) };
    // The services in the order of the constructor, as its source names them.
    const source = fs.readFileSync(path.join(checkout, files[1].sourcePath), 'utf8'), names = [...source.slice(source.indexOf('\tconstructor('), source.indexOf('\t) {\n\t\tsuper(') < 0 ? source.indexOf('\t) {\r\n\t\tsuper(') : source.indexOf('\t) {\n\t\tsuper(')).matchAll(/^\t\t@I\w+ (?:private readonly )?(\w+):/gmu)].map(match => match[1]);
    const model = new TextFileEditorModel(resource, undefined, undefined, ...names.map(name => byName[name] ?? loose())); t.after(() => model.dispose());
    await model.resolve(); assert.equal(shown.text, 'one');
    const change = async (type, name) => { const event = new FileChangesEvent([{ type, resource: URI.file(name) }], true); listeners.forEach(run => run(event)); await wait(180); };
    return { model, disk, reads, shown, change, isStruck: () => model.hasState(4) };
  };
  // The disk tells of the folder and never of the file, once in another case.
  for (const [name, isRead] of [['d:/shop/src/moved', true], ['d:/shop/src', true], ['D:/Shop/SRC', true], ['d:/shop/src/moved2', false], ['d:/shop/src/moved/Other.java', false]]) {
    const { disk, change, isStruck, reads } = await open();
    disk.isThere = false; await change(FileChangeType.DELETED, 'd:/shop/src/moved'); assert.equal(isStruck(), true); const before = reads.length;
    disk.isThere = true; await change(FileChangeType.ADDED, name); assert.deepEqual([isStruck(), reads.length - before], [!isRead, isRead ? 1 : 0], name);
  }
  // Another file with this name came back, or none.
  const other = await open(); other.disk.isThere = false; await other.change(FileChangeType.DELETED, 'd:/shop/src'); await other.change(FileChangeType.ADDED, 'd:/shop/src'); assert.equal(other.isStruck(), true);
  Object.assign(other.disk, { isThere: true, text: 'two', etag: 'b' }); await other.change(FileChangeType.ADDED, 'd:/shop/src'); assert.deepEqual([other.isStruck(), other.shown.text], [false, 'two']);
  // What is typed meanwhile stays.
  const typed = await open(); typed.disk.isThere = false; await typed.change(FileChangeType.DELETED, 'd:/shop/src'); typed.model.dirty = true;
  Object.assign(typed.disk, { isThere: true, text: 'two', etag: 'b' }); await typed.change(FileChangeType.ADDED, 'd:/shop/src'); assert.deepEqual([typed.isStruck(), typed.shown.text], [false, 'one']);
});

test('Right on a row is not lost while the tree is read anew', { skip: real.skip || runtime.skip || false }, async t => {
  const script = await bundle(`export { AsyncDataTree } from './base/browser/ui/tree/asyncDataTree.js'; import './workbench/browser/actions/listCommands.js'; export { rules } from './platform/keybinding/common/keybindingsRegistry.js';`,
    { own: /^(?:base\/browser\/|workbench\/browser\/actions\/listCommands\.ts$)/u, given: { 'platform/keybinding/common/keybindingsRegistry.ts': 'export const rules = [], KeybindingWeight = {}, KeybindingsRegistry = { registerCommandAndKeybindingRule: rule => { rules.push(rule); } };' }, format: 'iife', globalName: 'code', platform: 'browser' });
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true }); t.after(() => browser.close());
  const page = await browser.newPage(), errors = []; page.on('pageerror', error => errors.push(error.message));
  await page.setContent('<!doctype html><div class="tree" style="height:300px;width:300px"></div>'); await page.addScriptTag({ content: script });
  await page.evaluate(() => {
    // Every read makes new objects, as the trees of an extension do. While `held` is there a read of the top waits for it.
    const names = { '': ['src', 'main', 'pom.xml'], src: ['src/a', 'src/b'], main: ['main/a'] }, rows = name => names[name].map(name => ({ name })); let held, top;
    const hold = () => { let go; const promise = new Promise(resolve => { go = resolve; }); held = { promise, go }; };
    const tree = new code.AsyncDataTree('test', document.querySelector('.tree'), { getHeight: () => 20, getTemplateId: () => 'row' }, [{ templateId: 'row', renderTemplate: host => host, renderElement: (node, _, host) => { host.textContent = node.element.name; }, disposeTemplate() {} }],
      { hasChildren: row => row.name in names, getChildren: async row => { const found = rows(row.name); if (row.name === '') { top = found; await held?.promise; } return found; } }, { identityProvider: { getId: row => row.name }, accessibilityProvider: { getAriaLabel: row => row.name, getWidgetAriaLabel: () => 'Tree' } });
    tree.layout(300, 300); const { handler } = code.rules.find(rule => rule.id === 'list.expand'), at = name => tree.getNode().children.map(node => node.element).find(row => row.name === name), pause = time => new Promise(resolve => { setTimeout(resolve, time); });
    window.press = async (name, { isRead = true, isGone = false, isOpen = false } = {}) => {
      names[''] = ['src', 'main', 'pom.xml']; await tree.setInput({ name: '' }); tree.collapseAll(); if (isOpen) await tree.expand(at(name)); tree.setFocus([at(name)]); tree.domFocus();
      let read; if (isRead) { hold(); if (isGone) names[''] = names[''].filter(row => row !== name); read = tree.updateChildren(); }
      await pause(20); handler({ get: () => ({ lastFocusedList: tree }) }); await pause(60); held?.go(); held = undefined; await read; await pause(120);
      const row = at(name); return [Boolean(row) && !tree.isCollapsed(row), tree.getFocus()[0]?.name];
    };
    window.openNew = async () => {
      tree.collapseAll(); hold(); const read = tree.updateChildren(); await pause(20); const opened = tree.expand(top[0]); held.go(); held = undefined; await read; return opened;
    };
  });
  const press = (...args) => page.evaluate(args => window.press(...args), args);
  assert.deepEqual(await press('src', { isRead: false }), [true, 'src']); assert.deepEqual(await press('src'), [true, 'src'], 'a closed row opens when the tree is there again');
  assert.deepEqual(await press('src', { isRead: false, isOpen: true }), [true, 'src/a']); assert.deepEqual(await press('src', { isOpen: true }), [true, 'src/a'], 'an open one gives the focus to its first row');
  assert.equal((await press('src', { isGone: true }))[0], false);
  // What the running read brings can be opened as well: a file that was just made is shown that way.
  assert.equal(await page.evaluate(() => window.openNew()), true); assert.deepEqual(errors, []);
});
