'use strict';

// Ctrl+Z of the Project tree takes back what an extension did to files (desktop/explorer-undo.cjs). With a checkout of the pinned Code OSS
// in ROCKETBRAIN_CODEOSS_SOURCE the patched class runs with the real kinds of edits.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { codeOssBundle, missingCheckout } = require('./helpers/code-oss-bundle');
const { edits, patchQuestion, patchSource, patchText, questionEdits, questionPath, sourcePath } = require('../desktop/explorer-undo.cjs');

test('the class is changed where the pinned text has the places once', () => {
  const source = edits.map(([from]) => from).join('\n');
  assert.equal(patchText(source), edits.map(([, to]) => to).join('\n'));
  assert.throws(() => patchText('x'), /missing or repeated/u); assert.throws(() => patchText(source + source), /missing or repeated/u); assert.throws(() => patchSource(source), /Unexpected original/u);
  const read = name => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');
  assert.ok(read('scripts/source-patch-manifest.cjs').includes(`'${sourcePath}'`));
  assert.match(read('desktop/patch-workbench.cjs'), /verify\(explorerUndoPath, digest\(explorerUndo\), explorerUndoSha256\);/u);
  assert.match(read('desktop/patch-workbench.cjs'), /fs\.writeFileSync\(explorerUndoFile, patchExplorerUndoSource\(explorerUndo\)\);/u);
  assert.equal(patchText(questionEdits.map(([from]) => from).join('\n'), questionEdits), questionEdits.map(([, to]) => to).join('\n')); assert.throws(() => patchQuestion('x'), /Unexpected original/u);
  assert.ok(read('scripts/source-patch-manifest.cjs').includes(`'${questionPath}'`)); assert.match(read('desktop/patch-workbench.cjs'), /fs\.writeFileSync\(undoQuestionFile, patchUndoQuestionSource\(undoQuestion\)\);/u);
});

test('a step on files is told by what it did', () => {
  const module_ = { exports: {} }; new Function('module', 'exports', require('esbuild').transformSync(fs.readFileSync(path.join(__dirname, '../desktop/workbench/rocketbrainFileStep.ts'), 'utf8'), { loader: 'ts', format: 'cjs' }).code)(module_, module_.exports);
  const uri = path_ => ({ path: path_ }), gone = (file, folder) => ({ oldResource: uri(file), options: { folder } }), made = file => ({ newResource: uri(file) }), moved = (from, to) => ({ oldResource: uri(from), newResource: uri(to) }), text = { resource: uri('/a/Use.java'), textEdit: {} };
  for (const [parts, label] of [[[gone('/a/Shape.java')], 'Deleting file Shape.java'], [[gone('/a/shapes/', true)], 'Deleting directory shapes'], [[text, gone('/a/A.java'), gone('/a/B.java')], 'Deleting 2 files'],
    [[text, moved('/a/A.java', '/a/B.java')], 'Renaming file A.java to B.java'], [[made('/b'), moved('/a/A.java', '/b/A.java')], 'Moving file A.java'], [[moved('/a/A.java', '/b/A.java'), moved('/a/B.java', '/b/B.java')], 'Moving 2 files'], [[made('/a/New.java'), text], 'Creating file New.java']])
    assert.equal(module_.exports.fileStepLabel(parts), label);
});

// The module of Rocketbrain stands beside those of the checkout only in a build.
const ownStep = { name: 'file-step', setup: build => { build.onResolve({ filter: /rocketbrainFileStep\.js$/ }, () => ({ path: path.join(__dirname, '../desktop/workbench/rocketbrainFileStep.ts') })); } };

test('such a step is asked about in the words of the originals, once, and goes back only with OK', { skip: missingCheckout ?? false }, async () => {
  const text = await codeOssBundle("export { UndoRedoService } from './platform/undoRedo/common/undoRedoService.js'; export { UndoRedoSource } from './platform/undoRedo/common/undoRedo.js'; export { URI } from './base/common/uri.js';",
    { own: /^(?:nls|platform\/undoRedo\/common\/undoRedo(?:Service)?)\.ts$/u, patches: { [questionPath]: patchQuestion }, format: 'cjs', globalName: undefined });
  const module_ = { exports: {} }; new Function('module', 'exports', text)(module_, module_.exports); const { UndoRedoService, UndoRedoSource, URI } = module_.exports;
  const asked = [], done = []; let answer = false;
  const service = new UndoRedoService({ confirm: async question => { asked.push(question); return { confirmed: answer }; } }, { error() {}, warn() {}, info() {} }), tree = new UndoRedoSource();
  const element = { type: 1, resources: [URI.file('/a/Shape.java')], label: 'Deleting file Shape.java', code: 'x', confirmBeforeUndo: true, undo: async () => { done.push('undo'); }, redo: async () => { done.push('redo'); } };
  service.pushElement(element, undefined, tree);
  await service.undo(tree); assert.deepEqual([asked.length, done.length, service.canUndo(tree)], [1, 0, true]);
  assert.deepEqual([asked[0].message, asked[0].primaryButton, asked[0].cancelButton], ['Undo Deleting file Shape.java?', 'OK', 'Cancel']);
  answer = true; await service.undo(tree); assert.deepEqual([asked.length, done, service.canUndo(tree), service.canRedo(tree)], [2, ['undo'], false, true]);
});

test('an edit that changes files has the mark of the tree, an edit of text alone has none', { skip: missingCheckout ?? false }, async () => {
  const text = await codeOssBundle("export { MainThreadBulkEdits } from './workbench/api/browser/mainThreadBulkEdits.js';", { own: /^(?:workbench\/api\/browser\/mainThreadBulkEdits|workbench\/contrib\/bulkEdit\/browser\/bulkCellEdits|workbench\/services\/extensions\/common\/extHostCustomers|editor\/browser\/services\/bulkEditService)\.ts$/u, patches: { [sourcePath]: patchSource }, plugins: [ownStep], format: 'cjs', globalName: undefined });
  const module_ = { exports: {} }; new Function('module', 'exports', text)(module_, module_.exports);
  const asked = [], service = { async apply(edit, options) { asked.push(options); return { isApplied: true }; } }, uri = path_ => ({ $mid: 1, scheme: 'file', path: path_ });
  const bulk = new module_.exports.MainThreadBulkEdits({}, service, { warn() {} }, { asCanonicalUri: value => value });
  const run = list => bulk.$tryApplyWorkspaceEdit({ value: { edits: list } }, 7, true), change = { resource: uri('/a.java'), textEdit: { range: { startLineNumber: 1, startColumn: 1, endLineNumber: 1, endColumn: 1 }, text: 'x' }, versionId: undefined };
  assert.deepEqual([await run([change]), await run([{ oldResource: uri('/a.java'), options: {} }]), await run([change, { oldResource: uri('/a.java'), newResource: uri('/b.java') }])], [true, true, true]);
  assert.deepEqual(asked.map(options => [options.undoRedoGroupId, options.respectAutoSaveConfig, options.undoRedoSource !== undefined, options.label, options.confirmBeforeUndo]),
    [[7, true, false, undefined, undefined], [7, true, true, 'Deleting file a.java', true], [7, true, true, 'Renaming file a.java to b.java', true]]);
});
