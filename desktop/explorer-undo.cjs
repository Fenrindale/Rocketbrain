'use strict';

const crypto = require('node:crypto');

// Ctrl+Z in the Project tree takes back what the tree itself did to files. What an extension did to them, such as Safe Delete, or a
// renamed or moved class, has no mark of the tree in Code OSS, so the key went on to the editor beside it. In the originals the tree
// takes back every command that changed files; such an edit gets the mark of the tree too. Edits of text alone stay with their editors.
const sourcePath = 'src/vs/workbench/api/browser/mainThreadBulkEdits.ts';
const sourceSha256 = 'bf31b425405065f1c7d14203c157aa0f5aaee9a37dd03ddc8997cdcd2f5c7e05';
const edits = [
  ["import { ResourceNotebookCellEdit } from '../../contrib/bulkEdit/browser/bulkCellEdits.js';\n", "import { ResourceNotebookCellEdit } from '../../contrib/bulkEdit/browser/bulkCellEdits.js';\nimport { UNDO_REDO_SOURCE } from '../../contrib/files/browser/explorerService.js';\n"],
  ['this._bulkEditService.apply(edits, { undoRedoGroupId, respectAutoSaveConfig: isRefactoring })', 'this._bulkEditService.apply(edits, { undoRedoGroupId, respectAutoSaveConfig: isRefactoring, undoRedoSource: edits.edits.some(edit => ResourceFileEdit.is(edit)) ? UNDO_REDO_SOURCE : undefined })'],
];

function patchText(source) {
  for (const [from, to] of edits) {
    const at = source.indexOf(from);
    if (at < 0 || source.indexOf(from, at + from.length) >= 0) throw new Error('Pinned place of the edits of extensions is missing or repeated.');
    source = source.slice(0, at) + to + source.slice(at + from.length);
  }
  return source;
}

function patchSource(source) {
  const normalized = source.replaceAll('\r\n', '\n'), received = crypto.createHash('sha256').update(normalized).digest('hex');
  if (received !== sourceSha256) throw new Error(`Unexpected original ${sourcePath} (SHA-256 ${received}).`);
  return patchText(normalized);
}

module.exports = { edits, patchSource, patchText, sourcePath, sourceSha256 };
