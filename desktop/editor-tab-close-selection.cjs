'use strict';

const crypto = require('node:crypto');

const sourcePath = 'src/vs/workbench/common/editor/editorGroupModel.ts';
const sourceSha256 = 'c72776f936e0d9fd829905c5639b0de534937deb4246fb6ac46ecafced555165';
const settingKey = 'rocketbrain.workbench.editorTabCloseSelection';

function replaceUnique(source, before, after) {
  const first = source.indexOf(before);
  if (first < 0 || source.indexOf(before, first + before.length) >= 0) {
    throw new Error('Pinned editor tab close selection anchor is missing or repeated.');
  }
  return source.slice(0, first) + after + source.slice(first + before.length);
}

function patchSource(source) {
  const normalized = source.replaceAll('\r\n', '\n');
  const received = crypto.createHash('sha256').update(normalized).digest('hex');
  if (received !== sourceSha256) throw new Error(`Unexpected original ${sourcePath} (SHA-256 ${received}).`);
  const before = [
    '\t\t\t\tif (this.focusRecentEditorAfterClose) {',
    '\t\t\t\t\tnewActive = this.mru[1]; // active editor is always first in MRU, so pick second editor after as new active',
    '\t\t\t\t} else {',
    '\t\t\t\t\tif (index === this.editors.length - 1) {',
    '\t\t\t\t\t\tnewActive = this.editors[index - 1]; // last editor is closed, pick previous as new active',
    '\t\t\t\t\t} else {',
    '\t\t\t\t\t\tnewActive = this.editors[index + 1]; // pick next editor as new active',
    '\t\t\t\t\t}',
    '\t\t\t\t}',
  ].join('\n');
  const after = [
    `\t\t\t\tconst closeSelection = this.configurationService.getValue<'left' | 'right' | 'recent'>('${settingKey}');`,
    "\t\t\t\tif (closeSelection === 'left') {",
    '\t\t\t\t\tnewActive = this.editors[index > 0 ? index - 1 : index + 1];',
    "\t\t\t\t} else if (closeSelection === 'right') {",
    '\t\t\t\t\tnewActive = this.editors[index < this.editors.length - 1 ? index + 1 : index - 1];',
    "\t\t\t\t} else if (closeSelection === 'recent' || this.focusRecentEditorAfterClose) {",
    '\t\t\t\t\tnewActive = this.mru[1];',
    '\t\t\t\t} else {',
    '\t\t\t\t\tnewActive = this.editors[index < this.editors.length - 1 ? index + 1 : index - 1];',
    '\t\t\t\t}',
  ].join('\n');
  return replaceUnique(normalized, before, after);
}

function patchCompiled(source) {
  const before = 'let l;this.focusRecentEditorAfterClose?l=this.mru[1]:n===this.editors.length-1?l=this.editors[n-1]:l=this.editors[n+1];';
  const after = `let l,h=this.configurationService.getValue("${settingKey}");h==="left"?l=this.editors[n>0?n-1:n+1]:h==="right"?l=this.editors[n<this.editors.length-1?n+1:n-1]:h==="recent"||this.focusRecentEditorAfterClose?l=this.mru[1]:l=this.editors[n<this.editors.length-1?n+1:n-1];`;
  return replaceUnique(source, before, after);
}

module.exports = { sourcePath, sourceSha256, settingKey, patchSource, patchCompiled };
