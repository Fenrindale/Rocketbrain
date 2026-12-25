'use strict';

const crypto = require('node:crypto');

// A press beside an open context menu lands on the block that Code OSS lays behind the menu. Nothing there can have the focus, so the
// browser takes it from the menu first, and only then the menu hides. Code OSS gives the focus back only while the menu still has it,
// so the editor, the tree or the field the menu was opened on was left without the keys: typed letters went nowhere until another click.
const sourcePath = 'src/vs/platform/contextview/browser/contextMenuHandler.ts';
const sourceSha256 = '0b2d64597b9ac66752ebc291b40270ff3b92459625373cf2c76c0ecfb046c20d';
const originalLine = '\t\t\t\tif (!!this.lastContainer && (getActiveElement() === this.lastContainer || isAncestor(getActiveElement(), this.lastContainer))) {';
const patchedLine = [
  '// The press that closed the menu may have left the focus on nothing. What had it before the menu gets it back then, too.',
  'const isLost = !!didCancel && !!this.focusToReturn && getActiveElement() === this.focusToReturn.ownerDocument.body;',
  'if (!!this.lastContainer && (isLost || getActiveElement() === this.lastContainer || isAncestor(getActiveElement(), this.lastContainer))) {',
].map(line => '\t\t\t\t' + line).join('\n');

function patchText(source) {
  const first = source.indexOf(originalLine);
  if (first < 0 || source.indexOf(originalLine, first + originalLine.length) >= 0) throw new Error('Pinned context menu focus anchor is missing or repeated.');
  return source.slice(0, first) + patchedLine + source.slice(first + originalLine.length);
}

function patchSource(source) {
  const normalized = source.replaceAll('\r\n', '\n');
  const received = crypto.createHash('sha256').update(normalized).digest('hex');
  if (received !== sourceSha256) throw new Error(`Unexpected original ${sourcePath} (SHA-256 ${received}).`);
  return patchText(normalized);
}

module.exports = { sourcePath, sourceSha256, originalLine, patchedLine, patchText, patchSource };
