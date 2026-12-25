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

/**
 * The editor of files without its window: the text file service, its models, the file service and a disk in the memory are those of Code OSS with our
 * changes, and so is the window File Cache Conflict. `write` is another program, `isTold: false` one that nobody has told of yet.
 */
async function fileEditors(t) {
  const conflict = fs.readFileSync(path.join(__dirname, '..', 'desktop', 'workbench', 'rocketbrainFileConflict.ts'), 'utf8').replaceAll("'../../", "'./").replaceAll("'../services/", "'./workbench/services/");
  const code = await load(`${conflict}
    export { AbstractTextFileService, EncodingOracle } from './workbench/services/textfile/browser/textFileService.js'; export { TextFileEditorModelManager } from './workbench/services/textfile/common/textFileEditorModelManager.js';
    export { TextFileEditorModel } from './workbench/services/textfile/common/textFileEditorModel.js'; export { TextFileSaveParticipant } from './workbench/services/textfile/common/textFileSaveParticipant.js';
    export { FileService } from './platform/files/common/fileService.js'; export { InMemoryFileSystemProvider } from './platform/files/common/inMemoryFilesystemProvider.js'; export { extUri } from './base/common/resources.js'; export { URI }; export { VSBuffer, bufferToStream } from './base/common/buffer.js';`,
  { own: /^(?:workbench\/services\/textfile\/(?:common|browser)\/\w+|workbench\/common\/editor\/(?:textEditorModel|editorModel)|platform\/files\/common\/(?:files|fileService|inMemoryFilesystemProvider|io))\.ts$/u, given: {
    'editor/common/model/textModel.ts': `const factory = text => ({ text, getFirstLineText: () => text }), snapshot = snap => { let text = '', part; while ((part = snap.read()) !== null) text += part; return factory(text); };
      export const createTextBufferFactoryFromStream = stream => new Promise((done, fail) => { let text = ''; stream.on('data', part => { text += part; }); stream.on('error', fail); stream.on('end', () => done(factory(text))); }), createTextBufferFactoryFromSnapshot = snapshot;`,
    // Two encodings: one with 256 letters, and UTF-8 with a mark at the start.
    'amdX.ts': `const isWide = name => /^utf-?8/u.test(name), toLatin = text => Uint8Array.from(text, letter => letter.charCodeAt(0) > 255 ? 63 : letter.charCodeAt(0));
      const library = { encodingExists: () => true, getDecoder: name => { const wide = new TextDecoder(); return { write: bytes => isWide(name) ? wide.decode(bytes, { stream: true }) : String.fromCharCode(...bytes), end: () => undefined }; },
        getEncoder: (name, { addBOM }) => { let mark = addBOM ? '\\uFEFF' : ''; return { write: text => { const all = mark + text; mark = ''; return isWide(name) ? new TextEncoder().encode(all) : toLatin(all); }, end: () => undefined }; } };
      export const importAMDNodeModule = async () => library;` } });
  const loose = (own = {}) => new Proxy(own, { get: (_, key) => key in own ? own[key] : typeof key !== 'string' || key === 'then' ? undefined : /^on[A-Z]/u.test(key) ? () => ({ dispose() {} }) : () => undefined });
  const event = () => { const list = new Set(); return { on: run => { list.add(run); return { dispose: () => list.delete(run) }; }, fire: value => { for (const run of [...list]) run(value); } }; };
  /** The text of a tab. All its lines get the end that most of them have, and a mark at the start is kept apart. One that is too large is given in pieces only. */
  const pageOf = (uri, first) => {
    const changed = event(), mark = /^\uFEFF?/u.exec(first)[0], even = all => { const text = all.replace(/^\uFEFF/u, ''), ends = text.match(/\r\n|\r|\n/gu) ?? []; return text.replace(/\r\n|\r|\n/gu, ends.filter(end => end !== '\n').length > ends.length / 2 ? '\r\n' : '\n'); }, undone = [];
    let now = { text: even(first), id: 1 }, version = 1; const become = (next, isUndoing = false) => { now = next; version++; changed.fire({ isUndoing, isRedoing: false }); };
    const page = { uri, isHuge: false, isTooLargeForHeapOperation: () => page.isHuge, getValue() { if (page.isHuge) throw new Error('Operation would exceed heap memory limits'); return now.text; }, getVersionId: () => version, getAlternativeVersionId: () => now.id, getLanguageId: () => 'java', isDisposed: () => false, isAttachedToEditor: () => true, dispose() {}, pushStackElement() {}, onWillDispose: () => ({ dispose() {} }), onDidChangeLanguage: () => ({ dispose() {} }), onDidChangeContent: changed.on,
      createSnapshot() { let text = mark + now.text; return { read() { const part = text; text = null; return part; } }; }, put(text) { if (even(text) === now.text) return; undone.push(now); become({ text: even(text), id: version + 1 }); }, undo() { become(undone.pop(), true); } };
    return page;
  };
  let backup; const pages = new Map(), isMuted = { now: false }, provider = new code.InMemoryFileSystemProvider(), told = provider.onDidChangeFile; t.after(() => provider.dispose());
  Object.defineProperty(provider, 'onDidChangeFile', { value: run => told(changes => { if (!isMuted.now) run([...changes]); }) });
  const fileService = new code.FileService(loose()); t.after(() => fileService.dispose()); fileService.registerProvider('file', provider); await provider.mkdir(code.URI.file('/shop'));
  const known = { fileService, uriIdentityService: { extUri: code.extUri, asCanonicalUri: uri => uri }, progressService: { withProgress: (_, run) => run({ report() {} }) }, filesConfigurationService: loose({ preventSaveConflicts: () => true }),
    modelService: loose({ getModel: uri => pages.get(uri.toString()) ?? null, createModel({ text }, _, uri) { const page = pageOf(uri, text); pages.set(uri.toString(), page); return page; }, updateModel(page, { text }) { page.put(text); } }),
    workingCopyService: loose({ registerWorkingCopy: () => ({ dispose() {} }) }), workingCopyBackupService: loose({ resolve: async () => backup }), labelService: loose({ getUriLabel: () => 'Till.java' }), languageService: loose({ createByFilepathOrFirstLine: () => ({ languageId: 'java' }) }), contextService: loose({ getWorkspace: () => ({ folders: [] }) }), environmentService: loose({ userRoamingDataHome: code.URI.file('/user'), untitledWorkspacesHome: code.URI.file('/untitled') }) };
  // The services in the order of the constructor, as its source names them.
  const make = (name, folder, ...own) => {
    const source = fs.readFileSync(path.join(checkout, 'src/vs/workbench/services/textfile', folder, `${name.replace(/^./u, letter => letter.toLowerCase())}.ts`.replace('abstractTextFileService', 'textFileService').replace('encodingOracle', 'textFileService')), 'utf8').replaceAll('\r\n', '\n');
    const from = source.indexOf('\tconstructor(', source.search(RegExp(`class ${name}\\b`, 'u'))), names = [...source.slice(from, source.indexOf('\n\t) {', from)).matchAll(/^\t\t@I\w+ (?:(?:private|protected) )?(?:readonly )?(\w+):/gmu)].map(match => match[1]);
    return new code[name](...own, ...names.map(service => known[service] ?? loose()));
  };
  known.instantiationService = { createInstance: (Class, ...own) => { const name = Object.keys(code).find(key => code[key] === Class); return make(name, name === 'EncodingOracle' ? 'browser' : 'common', ...own); } };
  const textFiles = known.textFileService = make('AbstractTextFileService', 'browser'); t.after(() => textFiles.dispose()); const failed = []; textFiles.files.saveErrorHandler = { onSaveError: error => failed.push(error) };
  /** As much of a page as the window needs. */
  const element = () => { const item = { children: [], listeners: {}, style: {}, setAttribute() {}, append(...parts) { for (const part of parts) { item.children.push(part); part.parent = item; } }, remove() { const { children } = item.parent; children.splice(children.indexOf(item), 1); }, addEventListener(name, run) { item.listeners[name] = run; }, focus() {}, ownerDocument: { createElement: element } }; return item; };
  const root = element(), focus = event(), controller = new code.RocketbrainFileConflictController(root, { onDidActiveEditorChange: () => ({ dispose() {} }) }, textFiles, fileService, { onDidChangeFocus: focus.on }); t.after(() => controller.dispose());
  const bytes = text => Buffer.isBuffer(text) ? text : Buffer.from(text), write = provider.writeFile.bind(provider), pause = (time = 40) => wait(time); let after; const quietly = async run => { isMuted.now = true; await pause(20); await run(); await pause(20); isMuted.now = false; };
  // The editor writes, and `after` runs before it asks for the time of the file.
  provider.writeFile = async (...args) => { await write(...args); const run = after; after = undefined; await run?.(); };
  let count = 0; const how = { create: true, overwrite: true, unlock: false, atomic: false };
  return { code, textFiles, failed, pause, focus: async () => { focus.fire(true); await pause(); }, isAsked: () => root.children.length > 0, async answer(label) { root.children[0].children[0].children.at(-1).children.find(item => item.textContent === label).listeners.click(); await pause(); },
    /** A file and its tab. `kept`: unsaved text of the last session, and the time and the size that the file had then. */
    async open(text, { kept, ...options } = {}) {
      const uri = code.URI.file(`/shop/Till${++count}.java`); await write(uri, bytes(text), how); await pause(); if (kept) backup = { value: code.bufferToStream(code.VSBuffer.fromString(kept.text)), meta: kept }; const model = await textFiles.files.resolve(uri, options), page = pages.get(uri.toString()); backup = undefined;
      return { uri, model, page, disk: async () => Buffer.from(await provider.readFile(uri)).toString(), raw: async () => Buffer.from(await provider.readFile(uri)), text: () => page.getValue(), isDirty: () => model.isDirty(), type: next => page.put(next), write: async (next, { isTold = true } = {}) => { await wait(3); return isTold ? write(uri, bytes(next), how) : quietly(() => write(uri, bytes(next), how)); },
        /** Ctrl+S. `during` runs when the text is on the disk and the editor doesn't know yet. */
        async save({ during, ...more } = {}) { after = during; await model.save({ force: true, ...more }); await pause(); } };
    } };
}

test('what another program writes while a save is running is in the tab, or is asked about', real, async t => {
  const { open, failed, isAsked, answer } = await fileEditors(t);
  for (const other of ['int out;', 'int outside, and longer;']) for (const isTold of [true, false]) {
    const till = await open('int one;'); till.type('int two;'); await till.save({ during: () => till.write(other, { isTold }) });
    assert.deepEqual([till.text(), till.isDirty(), await till.disk(), isAsked()], [other, false, other, false], 'nothing was unsaved, so the tab has the text of the file');
    till.type(`${other} more`); await till.save(); assert.deepEqual([await till.disk(), till.isDirty(), isAsked()], [`${other} more`, false, false]);
    // Somebody types on meanwhile: now there are two versions.
    const typed = await open('int one;'); typed.type('int two;'); await typed.save({ during: async () => { typed.type('int two; int three;'); await typed.write(other, { isTold }); } });
    assert.deepEqual([typed.text(), typed.isDirty(), await typed.disk(), isAsked()], ['int two; int three;', true, other, true]); await typed.save(); assert.equal(await typed.disk(), other, 'not written while the question is open');
    if (isTold) { await answer('Load FS Changes'); assert.deepEqual([typed.text(), typed.isDirty(), await typed.disk()], [other, false, other]); }
    else { await answer('Keep Memory Changes'); assert.deepEqual([typed.text(), typed.isDirty(), await typed.disk()], ['int two; int three;', false, 'int two; int three;']); }
    assert.equal(isAsked(), false);
  }
  assert.deepEqual(failed, []);
});

test('no save writes over the text of another program without the question', real, async t => {
  const { open, failed, isAsked, answer } = await fileEditors(t);
  for (const other of ['int out;', 'int outside, and longer;']) for (const more of [{}, { reason: 2 }, { skipSaveParticipants: true }]) {
    const till = await open('int one;'); await till.write(other, { isTold: false }); till.type('int two;');
    for (let round = 0; round < 2; round++) { await till.save(more); assert.deepEqual([await till.disk(), till.text(), till.isDirty(), isAsked()], [other, 'int two;', true, true], 'asked at each save'); await answer('Cancel'); assert.equal(isAsked(), false); }
    // Who has chosen to write over it is not asked once more.
    await till.save({ ...more, ignoreModifiedSince: true }); assert.deepEqual([await till.disk(), till.isDirty(), isAsked()], ['int two;', false, false]);
    // Ctrl+S in a tab without changes writes the file as well. There is nothing to choose.
    await till.write(other, { isTold: false }); assert.equal(till.text(), 'int two;'); await till.save(more); assert.deepEqual([await till.disk(), till.text(), till.isDirty(), isAsked()], [other, other, false, false]);
  }
  // Unsaved text that was kept over a restart. Its file is another one since, or still the same.
  for (const mtime of [1, Date.now() + 60_000]) {
    const till = await open('int out;', { kept: { text: 'int two;', mtime, ctime: 1, size: 8, etag: 'old' } }); assert.deepEqual([till.text(), till.isDirty()], ['int two;', true]); await till.save();
    assert.deepEqual([await till.disk(), isAsked()], mtime === 1 ? ['int out;', true] : ['int two;', false]); if (isAsked()) { await answer('Load FS Changes'); assert.deepEqual([till.text(), till.isDirty()], ['int out;', false]); }
  }
  assert.deepEqual(failed, []);
});

test('the question stays away where nobody else has written', real, async t => {
  const { open, failed, isAsked, focus } = await fileEditors(t); const quiet = async (till, text, disk = text) => { await focus(); assert.deepEqual([till.text(), await till.disk(), isAsked()], [text, disk, false]); };
  // Typing goes on during each of the saves, and they follow each other at once.
  const till = await open('0'); for (let round = 1; round < 6; round++) { till.type(`${round}`); await till.save({ during: () => till.type(`${round}, typed`) }); assert.deepEqual([till.isDirty(), await till.disk()], [true, `${round}`]); await focus(); assert.equal(isAsked(), false); }
  const saves = []; for (let round = 0; round < 5; round++) { till.type(`fast ${round}`); saves.push(till.save()); await Promise.resolve(); } await Promise.all(saves); await quiet(till, 'fast 4');
  // Undo during a save: the file has the newer text, and the older one is unsaved.
  till.type('newer'); await till.save({ during: () => { till.page.undo(); assert.equal(till.isDirty(), true); } }); assert.deepEqual([till.text(), await till.disk(), till.isDirty()], ['fast 4', 'newer', true]); await focus(); assert.equal(isAsked(), false); await till.save(); await quiet(till, 'fast 4'); assert.equal(till.isDirty(), false);
  // Who throws the changes away during a save, and closes the tab with that, has nothing unsaved after it. A tab would come back for it.
  for (const soft of [true, false]) { const left = await open('int one;'); left.type('int two;'); await left.save({ during: async () => { left.type('int two; int three;'); await left.model.revert({ soft }); } }); assert.deepEqual([left.isDirty(), await left.disk()], [false, 'int two;']); }
  // The other program wrote what the tab has. What comes after that is a change of it.
  till.type('the same and longer'); await till.write('the same and longer'); await focus(); till.type('the same, typed on'); await focus(); assert.equal(isAsked(), false); await till.save(); await quiet(till, 'the same, typed on');
  // Lines that end in two ways, a mark at the start, and letters that the encoding lacks.
  const mixed = await open('int one;\r\nint two;\nint three;\r\n'); mixed.type(`${mixed.text()}int four;`); await focus(); assert.equal(isAsked(), false); await mixed.save(); await quiet(mixed, 'int one;\r\nint two;\r\nint three;\r\nint four;');
  const marked = await open('\uFEFFint one;'); assert.equal(marked.text(), 'int one;'); marked.type('int two;'); await focus(); assert.equal(isAsked(), false); await marked.save(); await quiet(marked, 'int two;', '\uFEFFint two;');
  const twice = await open('\uFEFF\uFEFFint one;'); assert.equal(twice.text(), 'int one;'); for (const text of ['int two;', 'int three;']) { twice.type(text); await focus(); assert.equal(isAsked(), false); await twice.save(); await quiet(twice, text, `\uFEFF\uFEFF${text}`); }
  const latin = await open(Buffer.from('caf\u00E9', 'latin1'), { encoding: 'windows1252' }); assert.equal(latin.text(), 'caf\u00E9'); latin.type('caf\u00E9 \uAC00'); await focus(); assert.equal(isAsked(), false); await latin.save(); latin.type('caf\u00E9 \uAC00!'); await focus(); await latin.save();
  assert.deepEqual([latin.text(), (await latin.raw()).toString('latin1'), isAsked(), latin.isDirty()], ['caf\u00E9 \uAC00!', 'caf\u00E9 ?!', false, false]);
  // The same text in another encoding, chosen for the file.
  await latin.model.setEncoding('utf8', 0); await wait(40); assert.deepEqual([await latin.disk(), isAsked(), latin.isDirty()], ['caf\u00E9 \uAC00!', false, false]);
  assert.deepEqual(failed, []);
});

test('a file with unsaved text takes the place of another one, whose tab is open', real, async t => {
  const { open, failed, isAsked, answer, focus, pause, textFiles } = await fileEditors(t);
  // Code OSS moves the file and gives the tab that is there the unsaved text. The disk tells of it at any time.
  const moved = async isTold => { const till = await open('int target;'); await till.write('int source;', { isTold: false }); await textFiles.files.resolve(till.uri, { reload: { async: false }, contents: { text: 'int source; int typed;' } }); if (isTold) await till.write('int source;'); return till; };
  for (const isTold of [false, true]) {
    const till = await moved(isTold); await pause(); await focus(); assert.deepEqual([till.text(), till.isDirty(), await till.disk(), isAsked()], ['int source; int typed;', true, 'int source;', false]);
    await till.save(); assert.deepEqual([await till.disk(), till.isDirty(), isAsked()], ['int source; int typed;', false, false]);
    const other = await moved(isTold); await pause(); await other.write('int out;', { isTold }); await other.save(); assert.deepEqual([await other.disk(), isAsked()], ['int out;', true], 'somebody else has written since'); await answer('Load FS Changes'); assert.deepEqual([other.text(), other.isDirty()], ['int out;', false]);
  }
  assert.deepEqual(failed, []);
});

test('a text that is too large to be read as a whole is written all the same', real, async t => {
  const { open, failed, isAsked, focus } = await fileEditors(t), till = await open('int one;');
  till.page.isHuge = true; for (const text of ['int two;', 'int three;']) { till.type(text); await focus(); await till.save(); assert.deepEqual([await till.disk(), till.isDirty(), isAsked()], [text, false, false]); }
  // Most of it is taken away again.
  till.page.isHuge = false; till.type('int four;'); await focus(); assert.equal(isAsked(), false); await till.save(); assert.deepEqual([await till.disk(), till.isDirty(), isAsked()], ['int four;', false, false]); assert.deepEqual(failed, []);
});

test('Keep Memory Changes writes the file in its encoding', real, async t => {
  const { open, isAsked, answer } = await fileEditors(t), latin = await open(Buffer.from('caf\u00E9', 'latin1'), { encoding: 'windows1252' });
  latin.type('caf\u00E9, two'); await latin.write(Buffer.from('caf\u00E9, out', 'latin1')); await wait(40); assert.equal(isAsked(), true); await answer('Keep Memory Changes');
  assert.deepEqual([latin.text(), (await latin.raw()).toString('latin1'), latin.isDirty(), isAsked()], ['caf\u00E9, two', 'caf\u00E9, two', false, false]);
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
