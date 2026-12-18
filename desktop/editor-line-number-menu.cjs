'use strict';

const crypto = require('node:crypto');

// IntelliJ IDEA 2026.3 opens the menu of the line numbers without touching the caret or the selection
// (orig-idea/pages-0340/br0.png and br3.png: the caret stayed at 61:38). Code OSS selects the clicked line
// first when the selection does not cover it, so the pinned block that does that leaves.
const sourcePath = 'src/vs/workbench/contrib/codeEditor/browser/editorLineNumberMenu.ts';
const sourceSha256 = 'c89c427dfbe1bb4a7eb933137a86cf9022e2b04480e39ad935912119344cb92f';
const removedBlock = `			// if the current editor selections do not contain the target line number,
			// set the selection to the clicked line number
			if (e.target.type === MouseTargetType.GUTTER_LINE_NUMBERS) {
				const currentSelections = this.editor.getSelections();
				const lineRange = {
					startLineNumber: lineNumber,
					endLineNumber: lineNumber,
					startColumn: 1,
					endColumn: model.getLineLength(lineNumber) + 1
				};
				const containsSelection = currentSelections?.some(selection => !selection.isEmpty() && selection.intersectRanges(lineRange) !== null);
				if (!containsSelection) {
					this.editor.setSelection(lineRange, TextEditorSelectionSource.PROGRAMMATIC);
				}
			}
`;
const keptNote = `			// Rocketbrain: the menu leaves the caret and the selection as they are, as IntelliJ IDEA does.
`;

function patchText(source) {
  const first = source.indexOf(removedBlock);
  if (first < 0 || source.indexOf(removedBlock, first + removedBlock.length) >= 0) {
    throw new Error('Pinned line number menu selection block is missing or repeated.');
  }
  const patched = source.slice(0, first) + keptNote + source.slice(first + removedBlock.length);
  // The import is used only by the removed block; an unused import would fail the compile.
  return patched.replace(/import \{ TextEditorSelectionSource \} from '[^']+';\n/u, '');
}

function patchSource(source) {
  const normalized = source.replaceAll('\r\n', '\n');
  const received = crypto.createHash('sha256').update(normalized).digest('hex');
  if (received !== sourceSha256) throw new Error(`Unexpected original ${sourcePath} (SHA-256 ${received}).`);
  return patchText(normalized);
}

module.exports = { sourcePath, sourceSha256, removedBlock, patchText, patchSource };
