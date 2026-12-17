'use strict';

const crypto = require('node:crypto');

// What nothing uses is grey in IntelliJ IDEA and what is deprecated is struck through, both without a wavy line. Code OSS draws them like that
// only when they are hints; here they are warnings as well, so that Problems and the widget of the editor count them. An error keeps its line.
const sourcePath = 'src/vs/editor/common/services/markerDecorationsService.ts';
const sourceSha256 = '0c7d9d955b2b195874784a07ec33841c6d2e154954a95d3a351a153ef93921c5';
const edits = [
  ['\t\t\t\tinlineClassName = ClassName.EditorUnnecessaryInlineDecoration;\n',
    '\t\t\t\tinlineClassName = ClassName.EditorUnnecessaryInlineDecoration;\n\t\t\t\tif (marker.severity !== MarkerSeverity.Error) {\n\t\t\t\t\tclassName = ClassName.EditorUnnecessaryDecoration;\n\t\t\t\t}\n'],
  ['\t\t\t\tinlineClassName = ClassName.EditorDeprecatedInlineDecoration;\n',
    '\t\t\t\tinlineClassName = ClassName.EditorDeprecatedInlineDecoration;\n\t\t\t\tif (marker.severity !== MarkerSeverity.Error) {\n\t\t\t\t\tclassName = undefined;\n\t\t\t\t}\n'],
];

function patchText(source) {
  for (const [before, after] of edits) {
    const first = source.indexOf(before);
    if (first < 0 || source.indexOf(before, first + before.length) >= 0) throw new Error(`Pinned marker look anchor is missing or repeated: ${before.trim().slice(0, 60)}`);
    source = source.slice(0, first) + after + source.slice(first + before.length);
  }
  return source;
}

function patchSource(source) {
  const normalized = source.replaceAll('\r\n', '\n');
  const received = crypto.createHash('sha256').update(normalized).digest('hex');
  if (received !== sourceSha256) throw new Error(`Unexpected original ${sourcePath} (SHA-256 ${received}).`);
  return patchText(normalized);
}

module.exports = { sourcePath, sourceSha256, edits, patchText, patchSource };
