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
