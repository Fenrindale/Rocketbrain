'use strict';

const crypto = require('node:crypto');

const sourcePath = 'src/vs/workbench/browser/parts/editor/editorHeaderControl.ts';
const sourceSha256 = '028bc963cf2bd2839b861122b0c42da61fdecd36544f9a173b016da2f93fea83';

function replaceOnce(source, before, after) {
  const first = source.indexOf(before);
  if (first < 0 || source.indexOf(before, first + before.length) >= 0) {
    throw Error('Pinned DDL toolbar row anchor is missing or repeated.');
  }
  return source.slice(0, first) + after + source.slice(first + before.length);
}

function patchSource(source) {
  const text = source.replaceAll('\r\n', '\n');
  const received = crypto.createHash('sha256').update(text).digest('hex');
  if (received !== sourceSha256) throw Error(`Unexpected original ${sourcePath} (SHA-256 ${received}).`);
  return patchBody(text);
}

function patchBody(original) {
  let text = original;
  text = replaceOnce(text, '\tget height(): number {', [
    '\tprivate isManagedDdl(): boolean {',
    '\t\tconst uri = EditorResourceAccessor.getOriginalUri(this.groupView.activeEditor, { supportSideBySide: SideBySideEditor.PRIMARY });',
    "\t\treturn (uri?.scheme === 'rocketbrain-object-source' || uri?.scheme === 'rocketbrain-object-edit') && uri.query.startsWith('rbDdlProfile=');",
    '\t}',
    '',
    '\tget height(): number {',
  ].join('\n'));
  text = replaceOnce(text,
    '\t\treturn this.breadcrumbsControl?.isHidden() === false ? BreadcrumbsControl.HEIGHT : 0;',
    [
      '\t\tif (this.breadcrumbsContainer && this.isManagedDdl()) return 35;',
      '\t\treturn this.breadcrumbsControl?.isHidden() === false ? BreadcrumbsControl.HEIGHT : 0;',
    ].join('\n'));
  text = replaceOnce(text,
    '\t\tif (this.headerContainer && this.actionsContainer) {', [
      '\t\tlet wasManagedDdl = this.isManagedDdl();',
      '\t\tthis._register(this.groupView.onDidActiveEditorChange(() => {',
      '\t\t\tconst managedDdl = this.isManagedDdl();',
      '\t\t\tif (managedDdl === wasManagedDdl) return;',
      '\t\t\twasManagedDdl = managedDdl;',
      "\t\t\tthis.breadcrumbsContainer?.classList.toggle('hidden', !this.breadcrumbsVisible && !managedDdl);",
      '\t\t\tthis.groupView.relayout();',
      '\t\t}));',
      '',
      '\t\tif (this.headerContainer && this.actionsContainer) {',
    ].join('\n'));
  text = replaceOnce(text,
    "\t\tthis.breadcrumbsContainer?.classList.toggle('hidden', !this.breadcrumbsVisible);",
    "\t\tthis.breadcrumbsContainer?.classList.toggle('hidden', !this.breadcrumbsVisible && !this.isManagedDdl());");
  return text;
}

module.exports = { sourcePath, sourceSha256, patchSource, patchBody };
