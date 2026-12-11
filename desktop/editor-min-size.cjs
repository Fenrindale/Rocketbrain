'use strict';

const crypto = require('node:crypto');

// IntelliJ IDEA and DataGrip let a maximized tool window squeeze the editor to about 30px in either
// direction. Code OSS keeps every editor group at least 220x70, so the editor stayed 216px wide or
// 70px high. The pinned constant is the only place that sets that minimum.
const sourcePath = 'src/vs/workbench/browser/parts/editor/editor.ts';
const sourceSha256 = 'c42a73e03939905d5d2c655eb114f6db22bc2d2169276c36e3c9f76822c8bbe1';
const originalLine = 'export const DEFAULT_EDITOR_MIN_DIMENSIONS = new Dimension(220, 70);';
const minimumWidth = 30;
const minimumHeight = 30;
const patchedLine = `export const DEFAULT_EDITOR_MIN_DIMENSIONS = new Dimension(${minimumWidth}, ${minimumHeight});`;

function patchText(source) {
  const first = source.indexOf(originalLine);
  if (first < 0 || source.indexOf(originalLine, first + originalLine.length) >= 0) {
    throw new Error('Pinned editor minimum size anchor is missing or repeated.');
  }
  return source.slice(0, first) + patchedLine + source.slice(first + originalLine.length);
}

function patchSource(source) {
  const normalized = source.replaceAll('\r\n', '\n');
  const received = crypto.createHash('sha256').update(normalized).digest('hex');
  if (received !== sourceSha256) throw new Error(`Unexpected original ${sourcePath} (SHA-256 ${received}).`);
  return patchText(normalized);
}

module.exports = { sourcePath, sourceSha256, originalLine, patchedLine, minimumWidth, minimumHeight, patchText, patchSource };
