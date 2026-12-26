'use strict';

// Ctrl+Z of the Project tree takes back what an extension did to files (desktop/explorer-undo.cjs). With a checkout of the pinned Code OSS
// in ROCKETBRAIN_CODEOSS_SOURCE the patched class runs with the real kinds of edits.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { codeOssBundle, missingCheckout } = require('./helpers/code-oss-bundle');
const { edits, patchSource, patchText, sourcePath } = require('../desktop/explorer-undo.cjs');

test('the class is changed where the pinned text has the places once', () => {
  const source = edits.map(([from]) => from).join('\n');
  assert.equal(patchText(source), edits.map(([, to]) => to).join('\n'));
  assert.throws(() => patchText('x'), /missing or repeated/u); assert.throws(() => patchText(source + source), /missing or repeated/u); assert.throws(() => patchSource(source), /Unexpected original/u);
  const read = name => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');
  assert.ok(read('scripts/source-patch-manifest.cjs').includes(`'${sourcePath}'`));
  assert.match(read('desktop/patch-workbench.cjs'), /verify\(explorerUndoPath, digest\(explorerUndo\), explorerUndoSha256\);/u);
  assert.match(read('desktop/patch-workbench.cjs'), /fs\.writeFileSync\(explorerUndoFile, patchExplorerUndoSource\(explorerUndo\)\);/u);
});

test('an edit that changes files has the mark of the tree, an edit of text alone has none', { skip: missingCheckout ?? false }, async () => {
  const text = await codeOssBundle("export { MainThreadBulkEdits } from './workbench/api/browser/mainThreadBulkEdits.js';", { own: /^(?:workbench\/api\/browser\/mainThreadBulkEdits|workbench\/contrib\/bulkEdit\/browser\/bulkCellEdits|workbench\/services\/extensions\/common\/extHostCustomers|editor\/browser\/services\/bulkEditService)\.ts$/u, patches: { [sourcePath]: patchSource }, format: 'cjs', globalName: undefined });
  const module_ = { exports: {} }; new Function('module', 'exports', text)(module_, module_.exports);
  const asked = [], service = { async apply(edit, options) { asked.push(options); return { isApplied: true }; } }, uri = path_ => ({ $mid: 1, scheme: 'file', path: path_ });
  const bulk = new module_.exports.MainThreadBulkEdits({}, service, { warn() {} }, { asCanonicalUri: value => value });
  const run = list => bulk.$tryApplyWorkspaceEdit({ value: { edits: list } }, 7, true), change = { resource: uri('/a.java'), textEdit: { range: { startLineNumber: 1, startColumn: 1, endLineNumber: 1, endColumn: 1 }, text: 'x' }, versionId: undefined };
  assert.deepEqual([await run([change]), await run([{ oldResource: uri('/a.java'), options: {} }]), await run([change, { oldResource: uri('/a.java'), newResource: uri('/b.java') }])], [true, true, true]);
  assert.deepEqual(asked.map(options => [options.undoRedoGroupId, options.respectAutoSaveConfig, options.undoRedoSource !== undefined]), [[7, true, false], [7, true, true], [7, true, true]]);
});
