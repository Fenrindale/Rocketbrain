'use strict';

const crypto = require('node:crypto');

// Code OSS makes one edit out of a thousand and more of the same step. Everything that stands in between moves to its end then: Reformat Code, or an undo of it, threw the caret, the folds, the
// bookmarks and the breakpoints of a long file to its last line. The reason for it are lines of a very great length that are broken at many places, so only as much as those cost is joined here,
// and what lies far apart never.
const files = [{
  sourcePath: 'src/vs/editor/common/model/pieceTreeTextBuffer/pieceTreeTextBuffer.ts',
  sourceSha256: 'cd2a3d450443dd9fbcd073213095dd8a0895976ab7097076c4474e8da7f21c8d',
  edits: [
    ['\t\t// Therefore, the strategy is to collapse all the operations into a huge single edit operation\n\t\treturn [this._toSingleEditOperation(operations)];\n',
      '\t\t// Therefore, the strategy is to collapse all the operations into a huge single edit operation\n' +
      '\t\t// Rocketbrain: only when they cost that much. An edit looks at its line, and one that adds or takes lines at all of them.\n' +
      '\t\tconst added = operations.map(op => op.eolCount - (op.range.endLineNumber - op.range.startLineNumber)), lines = Math.max(this.getLineCount(), added.reduce((sum, count) => sum + count, this.getLineCount()));\n' +
      '\t\tif (operations.reduce((sum, op, index) => sum + this.getLineLength(op.range.startLineNumber) + (added[index] ? lines : 0), 0) <= 100_000_000) {\n\t\t\treturn operations;\n\t\t}\n' +
      '\t\tconst size = Math.ceil(operations.length / 999), joined: IValidatedEditOperation[] = [];\n' +
      '\t\tfor (let from = 0; from < operations.length; from += size) {\n\t\t\tjoined.push({ ...this._toSingleEditOperation(operations.slice(from, from + size)), sortIndex: joined.length });\n\t\t}\n' +
      '\t\treturn joined;\n'],
  ],
}, {
  // Token and state batches from TextMate can both arrive while the same large edit is
  // pending. A left fold copies the entire prefix for each change, for every batch.
  sourcePath: 'src/vs/editor/common/model/textModelStringEdit.ts',
  sourceSha256: 'c94f46ad0db4a8c2e2fd37ee5b120036e8563d1626abc5bbc4ba033623ae0451',
  edits: [
    ['export function linesLengthEditFromModelContentChange(c: IModelContentChange[]): LengthEdit {\n\tconst contentChanges = c.slice().reverse();\n',
      `const pendingLineEdits = new WeakMap<readonly IModelContentChange[], LengthEdit>();

export function linesLengthEditFromModelContentChange(contentChanges: IModelContentChange[]): LengthEdit {
	const cached = pendingLineEdits.get(contentChanges);
	if (cached) { return cached; }
`],
    ['\tconst lengthEdit = LengthEdit.compose(lengthEdits);\n\treturn lengthEdit;\n',
      `	// Model events are in application order, from the end of the document. Reversing
	// them would shift the ranges of later edits when the first one adds or removes lines.
	// Compose adjacent groups, retaining that order even for merged events.
	for (let width = 1; width < lengthEdits.length; width *= 2) {
		for (let i = 0; i + width < lengthEdits.length; i += 2 * width) {
			lengthEdits[i] = lengthEdits[i].compose(lengthEdits[i + width]);
		}
	}
	const result = lengthEdits[0] ?? LengthEdit.empty;
	if (contentChanges.length >= 1000) { pendingLineEdits.set(contentChanges, result); }
	return result;
`],
  ],
}, {
  sourcePath: 'src/vs/workbench/services/textMate/browser/backgroundTokenization/textMateWorkerTokenizerController.ts',
  sourceSha256: '9397fb2eb5414ff5c340427aee2ef638a86e87246a7246d82979edd41c2be992',
  edits: [
    ["import { StringEdit } from '../../../../../editor/common/core/edits/stringEdit.js';",
      "import { StringEdit, StringReplacement } from '../../../../../editor/common/core/edits/stringEdit.js';"],
    ['\t\t\tfontTokensUpdate.rebase(this._stringEditFromChanges(this._model, this._pendingChanges));',
      '\t\t\tif (fontTokensUpdate.annotations.length) { fontTokensUpdate.rebase(this._stringEditFromChanges(this._pendingChanges)); }'],
    [`	private _stringEditFromChanges(model: ITextModel, pendingChanges: IModelContentChangedEvent[]): StringEdit {
		const edits: StringEdit[] = [];
		for (const change of pendingChanges) {
			for (const innerChanges of change.changes) {
				const range = Range.lift(innerChanges.range);
				const text = innerChanges.text;
				const offsetEditStart = model.getOffsetAt(range.getStartPosition());
				const offsetEditEnd = model.getOffsetAt(range.getEndPosition());
				edits.push(StringEdit.replace(new OffsetRange(offsetEditStart, offsetEditEnd), text));
			}
		}
		return StringEdit.compose(edits);
	}`,
      `	private _stringEditFromChanges(pendingChanges: IModelContentChangedEvent[]): StringEdit {
		// Every offset belongs to the version just before its edit. The current model
		// can already have a different number of lines when the worker answers.
		const edits: StringReplacement[] = [];
		for (const event of pendingChanges) {
			for (const change of event.changes) {
				edits.push(new StringReplacement(OffsetRange.ofStartAndLength(change.rangeOffset, change.rangeLength), change.text));
			}
		}
		return StringEdit.composeSequentialReplacements(edits);
	}`],
  ],
}];

function patchText(file, source) {
  return file.edits.reduce((text, [before, after]) => {
    const first = text.indexOf(before);
    if (first < 0 || text.indexOf(before, first + before.length) >= 0) throw new Error(`Pinned text buffer anchor is missing or repeated in ${file.sourcePath}.`);
    return text.slice(0, first) + after + text.slice(first + before.length);
  }, source);
}

function patchSource(file, source) {
  const normalized = source.replaceAll('\r\n', '\n'), received = crypto.createHash('sha256').update(normalized).digest('hex');
  if (received !== file.sourceSha256) throw new Error(`Unexpected original ${file.sourcePath} (SHA-256 ${received}).`);
  return patchText(file, normalized);
}

module.exports = { files, patchText, patchSource };
