'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { sourcePath, originalLine, patchedLine, minimumWidth, minimumHeight, patchText, patchSource } =
  require('../desktop/editor-min-size.cjs');

const fixture = [
  "import { Dimension } from '../../../../base/browser/dom.js';",
  '',
  'export const DEFAULT_EDITOR_MIN_DIMENSIONS = new Dimension(220, 70);',
  'export const DEFAULT_EDITOR_MAX_DIMENSIONS = new Dimension(Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY);',
].join('\n');

test('the editor keeps 30px in each direction like a maximized IntelliJ or DataGrip tool window leaves it', () => {
  assert.equal(sourcePath, 'src/vs/workbench/browser/parts/editor/editor.ts');
  assert.deepEqual([minimumWidth, minimumHeight], [30, 30]);
  const patched = patchText(fixture);
  assert.ok(patched.includes('new Dimension(30, 30);'));
  assert.ok(!patched.includes(originalLine));
  assert.equal(patched.replace(patchedLine, originalLine), fixture, 'only the minimum line changes');
});

test('the editor minimum patch refuses a changed or repeated anchor and an unpinned file', () => {
  assert.throws(() => patchText(fixture.replace('220, 70', '220, 80')), /missing or repeated/);
  assert.throws(() => patchText(fixture + '\n' + originalLine), /missing or repeated/);
  assert.throws(() => patchSource(fixture), /Unexpected original src\/vs\/workbench\/browser\/parts\/editor\/editor\.ts/);
});

test('the source build applies the editor minimum patch after checking the pinned file', () => {
  const patcher = fs.readFileSync(path.join(__dirname, '..', 'desktop', 'patch-workbench.cjs'), 'utf8');
  assert.match(patcher, /require\('\.\/editor-min-size\.cjs'\)/);
  assert.match(patcher, /verify\(editorMinSizePath, digest\(editorMinSize\), editorMinSizeSha256\);/);
  assert.match(patcher, /fs\.writeFileSync\(editorMinSizeFile, patchEditorMinSizeSource\(editorMinSize\)\);/);
});
