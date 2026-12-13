'use strict';

// Database | Query Files and Consoles: the editor tab of a query console, or of a SQL file attached to a data source, shows the name
// the template gives (console [MySQL 8.4 QA]). The extension works the names out; this patch lets the Code OSS label service
// return them before its own patterns and tell open editors when they change.

const crypto = require('node:crypto');

const sourcePath = 'src/vs/workbench/services/editor/common/customEditorLabelService.ts';
const sourceSha256 = 'bd0c8ac2280d61123679081956df34750d3db14caf9bdb6836c89ce020ab5cff';

const classAnchor = 'export class CustomEditorLabelService extends Disposable implements ICustomEditorLabelService {\n';
const namesState = [
  '// Rocketbrain: editor names given by the extension, by resource (query consoles and query files).',
  'let rocketbrainEditorNames = new Map<string, string>();',
  '',
  '',
].join('\n');

const getNameAnchor = [
  '\tgetName(resource: URI): string | undefined {',
  '\t\tif (!this.enabled || this.patterns.length === 0) {',
].join('\n');
const patchedGetName = [
  '\tsetRocketbrainNames(names: Iterable<readonly [string, string]>): void {',
  '\t\trocketbrainEditorNames = new Map(names);',
  '\t\tthis._onDidChange.fire();',
  '\t}',
  '',
  '\tgetName(resource: URI): string | undefined {',
  '\t\tconst rocketbrainName = rocketbrainEditorNames.get(resource.toString());',
  '\t\tif (rocketbrainName) {',
  '\t\t\treturn rocketbrainName;',
  '\t\t}',
  '\t\tif (!this.enabled || this.patterns.length === 0) {',
].join('\n');

const interfaceAnchor = '\tgetName(resource: URI): string | undefined;\n}';
const patchedInterface = [
  '\tgetName(resource: URI): string | undefined;',
  '\tsetRocketbrainNames?(names: Iterable<readonly [string, string]>): void;',
  '}',
].join('\n');

function replaceOnce(source, anchor, replacement, name) {
  const first = source.indexOf(anchor);
  if (first < 0 || source.indexOf(anchor, first + anchor.length) >= 0) throw new Error(`${name} anchor is missing or repeated.`);
  return source.slice(0, first) + replacement + source.slice(first + anchor.length);
}

function patchSource(source) {
  const normalized = source.replaceAll('\r\n', '\n');
  const received = crypto.createHash('sha256').update(normalized).digest('hex');
  if (received !== sourceSha256) throw new Error(`Unexpected original ${sourcePath} (SHA-256 ${received}).`);
  let patched = replaceOnce(normalized, classAnchor, namesState + classAnchor, 'Custom editor label class');
  patched = replaceOnce(patched, getNameAnchor, patchedGetName, 'Custom editor label getName');
  return replaceOnce(patched, interfaceAnchor, patchedInterface, 'Custom editor label interface');
}

module.exports = { sourcePath, sourceSha256, namesState, patchedGetName, patchedInterface, patchSource };
