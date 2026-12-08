'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { patchSource, patchBody } = require('../desktop/db-ddl-toolbar-row.cjs');

test('DDL toolbar reserves an editor row only for managed object source tabs', () => {
  const original = [
    '\tget height(): number {',
    '\t\treturn this.breadcrumbsControl?.isHidden() === false ? BreadcrumbsControl.HEIGHT : 0;',
    '\t}',
    '\tconstructor() {',
    '\t\tif (this.headerContainer && this.actionsContainer) {',
    '\t\t}',
    '\t}',
    '\tprivate updateBreadcrumbsVisibility() {',
    "\t\tthis.breadcrumbsContainer?.classList.toggle('hidden', !this.breadcrumbsVisible);",
    '\t}',
  ].join('\n');
  const patched = patchBody(original);
  assert.match(patched, /scheme === 'rocketbrain-object-source' && uri\.query\.startsWith\('rbDdlProfile='\)/);
  assert.match(patched, /this\.breadcrumbsContainer && \(this\.breadcrumbsControl\?\.isHidden\(\) === false \|\| this\.isManagedDdl\(\)\)/);
  assert.match(patched, /this\.groupView\.onDidActiveEditorChange/);
  assert.match(patched, /this\.groupView\.relayout\(\)/);
  assert.match(patched, /!this\.breadcrumbsVisible && !this\.isManagedDdl\(\)/);
  assert.throws(() => patchBody(original.replace('get height()', 'get height2()')), /anchor/);
  assert.throws(() => patchSource(original), /Unexpected original/);
});
