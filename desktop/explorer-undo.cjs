'use strict';

const crypto = require('node:crypto');

// Ctrl+Z in the Project tree takes back what the tree itself did to files. What an extension did to them, such as Safe Delete, or a
// renamed or moved class, has no mark of the tree in Code OSS, so the key went on to the editor beside it. In the originals the tree
// takes back every command that changed files; such an edit gets the mark of the tree too. Edits of text alone stay with their editors.
const sourcePath = 'src/vs/workbench/api/browser/mainThreadBulkEdits.ts';
const sourceSha256 = 'bf31b425405065f1c7d14203c157aa0f5aaee9a37dd03ddc8997cdcd2f5c7e05';
const edits = [
  ["import { ResourceNotebookCellEdit } from '../../contrib/bulkEdit/browser/bulkCellEdits.js';\n", "import { ResourceNotebookCellEdit } from '../../contrib/bulkEdit/browser/bulkCellEdits.js';\nimport { UNDO_REDO_SOURCE } from '../../contrib/files/browser/explorerService.js';\nimport { fileStepLabel } from '../../browser/rocketbrainFileStep.js';\n"],
  ['this._bulkEditService.apply(edits, { undoRedoGroupId, respectAutoSaveConfig: isRefactoring })', 'this._bulkEditService.apply(edits, { undoRedoGroupId, respectAutoSaveConfig: isRefactoring, ...edits.edits.some(edit => ResourceFileEdit.is(edit)) && { undoRedoSource: UNDO_REDO_SOURCE, label: fileStepLabel(edits.edits), confirmBeforeUndo: true } })'],
];

// The question before such a step is taken back, from the tree and from an editor, in the words of the originals.
const questionPath = 'src/vs/platform/undoRedo/common/undoRedoService.ts';
const questionSha256 = 'ed8b339df6af0f0cf3e70dadcb4000df429073ede510aeb4029a3243ac11aced';
const questionEdits = [
  [`nls.localize('confirmDifferentSource', "Would you like to undo '{0}'?", element.label)`, `nls.localize('confirmDifferentSource', "Undo {0}?", element.label)`],
  [`nls.localize({ key: 'confirmDifferentSource.yes', comment: ['&& denotes a mnemonic'] }, "&&Yes")`, `nls.localize({ key: 'confirmDifferentSource.yes', comment: ['&& denotes a mnemonic'] }, "OK")`],
  [`nls.localize('confirmDifferentSource.no', "No")`, `nls.localize('confirmDifferentSource.no', "Cancel")`],
];

function patchText(source, places = edits) {
  for (const [from, to] of places) {
    const at = source.indexOf(from);
    if (at < 0 || source.indexOf(from, at + from.length) >= 0) throw new Error('Pinned place of the edits of files is missing or repeated.');
    source = source.slice(0, at) + to + source.slice(at + from.length);
  }
  return source;
}

function patched(source, name, sha256, places) {
  const normalized = source.replaceAll('\r\n', '\n'), received = crypto.createHash('sha256').update(normalized).digest('hex');
  if (received !== sha256) throw new Error(`Unexpected original ${name} (SHA-256 ${received}).`);
  return patchText(normalized, places);
}
const patchSource = source => patched(source, sourcePath, sourceSha256, edits);
const patchQuestion = source => patched(source, questionPath, questionSha256, questionEdits);

module.exports = { edits, patchQuestion, patchSource, patchText, questionEdits, questionPath, questionSha256, sourcePath, sourceSha256 };
