'use strict';

const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const assert = require('node:assert/strict');
const { patchText, patchSource } = require('../desktop/detected-indent.cjs');
const { files: [file] } = require('../desktop/editor-context-keys.cjs');
const textOf = name => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');

/** The keys of an editor as the class of Code OSS keeps them, with its own listener for another file. */
function keysOf(listener) {
  const heard = {}, editor = { selections: [], getSelections: () => editor.selections, onDidChangeModel: run => { heard.model = run; }, onDidChangeCursorSelection: run => { heard.caret = run; } };
  const keys = { hasSelection: false, updates: 0, _editor: editor, _register() {}, _updateFromModel() { this.updates++; }, _updateFromSelection() { this.hasSelection = editor.selections.some(({ isEmpty }) => !isEmpty); } };
  editor.onDidChangeCursorSelection(() => keys._updateFromSelection()); new Function(listener).call(keys);
  return { keys, select(isEmpty) { editor.selections = [{ isEmpty }]; heard.caret(); }, open(isEmpty) { editor.selections = [{ isEmpty }]; heard.model(); } };
}

test('a file that opens with its caret at the start has no selection for the keys, whatever the file before had', () => {
  const [[before, after]] = file.edits; for (const [text, isLeft] of [[before, true], [after, false]]) { const { keys, select, open } = keysOf(text); select(false); assert.equal(keys.hasSelection, true); open(true); assert.equal(keys.hasSelection, isLeft); assert.equal(keys.updates, 1); }
});

test('the patch takes the pinned file alone and is one of those that the build knows', () => {
  assert.throws(() => patchSource(file, 'changed'), /Unexpected original/); const source = file.edits.map(([before]) => before).join('\n// next\n'); assert.equal(patchText(file, source), file.edits.map(([, after]) => after).join('\n// next\n')); assert.throws(() => patchText(file, ''), /missing or repeated/);
  assert.ok(textOf('scripts/source-patch-manifest.cjs').includes(`'${file.sourcePath}'`)); assert.match(textOf('desktop/patch-workbench.cjs'), /\.\.\.editorContextKeyFiles\]\.map/);
});
