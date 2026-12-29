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
  assert.match(patched, /scheme === 'rocketbrain-object-source' \|\| uri\?\.scheme === 'rocketbrain-object-edit'\) && uri\.query\.startsWith\('rbDdlProfile='\)/);
  const getter = patched.slice(patched.indexOf('get height()'), patched.indexOf('constructor()')).replace('height(): number', 'height()');
  const height = Function('BreadcrumbsControl', 'return Object.getOwnPropertyDescriptor({' + getter + '}, "height").get;')({ HEIGHT: 22 });
  const context = { breadcrumbsContainer: {}, isManagedDdl: () => true, breadcrumbsControl: { isHidden: () => true } };
  assert.equal(height.call(context), 35);
  assert.equal(height.call({ ...context, isManagedDdl: () => false }), 0);
  assert.equal(height.call({ ...context, isManagedDdl: () => false, breadcrumbsControl: { isHidden: () => false } }), 22);
  assert.match(patched, /this\.groupView\.onDidActiveEditorChange/);
  assert.match(patched, /this\.groupView\.relayout\(\)/);
  assert.match(patched, /!this\.breadcrumbsVisible && !this\.isManagedDdl\(\)/);
  assert.throws(() => patchBody(original.replace('get height()', 'get height2()')), /anchor/);
  assert.throws(() => patchSource(original), /Unexpected original/);
});
