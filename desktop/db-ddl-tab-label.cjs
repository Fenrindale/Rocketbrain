'use strict';

const crypto = require('node:crypto');

const sourcePath = 'src/vs/workbench/common/editor/textResourceEditorInput.ts';
const sourceSha256 = '2e0f415ad7cb0e6790581d7492c1ef978bef9c59c3cf927c81e2b14bf05911a7';
const queryPrefix = 'rbDdlProfile=';

const originalMethod = [
  '\toverride getName(): string {',
  '\t\treturn this.name || super.getName();',
  '\t}',
].join('\n');

const patchedMethod = [
  '\toverride getName(): string {',
  `\t\tif (this.resource.scheme === 'rocketbrain-object-source' && this.resource.query.startsWith('${queryPrefix}')) {`,
  `\t\t\tconst profile = this.resource.query.slice('${queryPrefix}'.length);`,
  "\t\t\tconst objectName = this.resource.path.slice(this.resource.path.lastIndexOf('/') + 1);",
  '\t\t\tif (profile && objectName && (!this.name || this.name === objectName)) {',
  // The extension knows the other open objects and the data sources (src/db/object-tab-names.js). Its name comes a moment later.
  '\t\t\t\tconst given = this.customEditorLabelService?.getName(this.resource);',
  '\t\t\t\tif (given) { return given; }',
  // The definition of a view or a routine is its source, so its tab has the name alone. A trigger with a source is the file of its own editor.
  "\t\t\t\tconst title = /\\/(?:views|routines)\\/[^/]+$/.test(this.resource.path) ? objectName : `${objectName} (DDL)`;",
  "\t\t\t\treturn this.resource.fragment.endsWith('.plain') ? title : `${title} [${profile}]`;",
  '\t\t\t}',
  '\t\t}',
  '\t\treturn this.name || super.getName();',
  '\t}',
].join('\n');

function patchSource(source) {
  const normalized = source.replaceAll('\r\n', '\n');
  const received = crypto.createHash('sha256').update(normalized).digest('hex');
  if (received !== sourceSha256) throw new Error(`Unexpected original ${sourcePath} (SHA-256 ${received}).`);
  const first = normalized.indexOf(originalMethod);
  if (first < 0 || normalized.indexOf(originalMethod, first + originalMethod.length) >= 0) {
    throw new Error('Pinned text resource editor label anchor is missing or repeated.');
  }
  return normalized.slice(0, first) + patchedMethod + normalized.slice(first + originalMethod.length);
}

module.exports = { sourcePath, sourceSha256, queryPrefix, originalMethod, patchedMethod, patchSource };
