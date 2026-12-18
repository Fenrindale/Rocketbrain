'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { sourcePath, removedBlock, patchText, patchSource } = require('../desktop/editor-line-number-menu.cjs');

// The part of the pinned Code OSS file the patch works on: its import and the block in the menu.
const fixture = [
  "import { IContextMenuService } from '../../../../platform/contextview/browser/contextView.js';",
  "import { TextEditorSelectionSource } from '../../../../platform/editor/common/editor.js';",
  "import { Registry } from '../../../../platform/registry/common/platform.js';",
  '',
  '			allActions.push(...menuActions);',
  '',
  removedBlock + '			this.contextMenuService.showContextMenu({',
].join('\n');

test('the menu of the line numbers leaves the caret where it is, as IntelliJ IDEA does', () => {
  assert.equal(sourcePath, 'src/vs/workbench/contrib/codeEditor/browser/editorLineNumberMenu.ts');
  const patched = patchText(fixture);
  assert.ok(!patched.includes('setSelection') && !patched.includes('TextEditorSelectionSource'));
  assert.ok(patched.includes("import { IContextMenuService }") && patched.includes("import { Registry }"));
  assert.ok(patched.includes('allActions.push(...menuActions);') && patched.includes('this.contextMenuService.showContextMenu({'));
});

test('the line number menu patch refuses a changed or repeated block and an unpinned file', () => {
  assert.throws(() => patchText(fixture.replace('getSelections()', 'getSelection()')), /missing or repeated/);
  assert.throws(() => patchText(fixture + '\n' + removedBlock), /missing or repeated/);
  assert.throws(() => patchSource(fixture), /Unexpected original src\/vs\/workbench\/contrib\/codeEditor\/browser\/editorLineNumberMenu\.ts/);
});

test('the source build applies the line number menu patch after checking the pinned file', () => {
  const patcher = fs.readFileSync(path.join(__dirname, '..', 'desktop', 'patch-workbench.cjs'), 'utf8');
  assert.match(patcher, /require\('\.\/editor-line-number-menu\.cjs'\)/);
  assert.match(patcher, /verify\(lineNumberMenuPath, digest\(lineNumberMenu\), lineNumberMenuSha256\);/);
  assert.match(patcher, /fs\.writeFileSync\(lineNumberMenuFile, patchLineNumberMenuSource\(lineNumberMenu\)\);/);
});
