'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { hookName, patchTreeRows, patchEditorTabs } = require('../desktop/file-color-rows.cjs');
const { treeViews } = require('../desktop/file-color-rows.cjs');
const views = Object.values(require('../package.json').contributes.views).flat().map(view => view.id);

const tree = [
  '\t\ttemplateData.actionBar.context = { $treeViewId: this.treeViewId, $treeItemHandle: node.handle } satisfies TreeViewItemHandleArg;',
  '',
  '\t\tconst menuActions = this.menus.getResourceActions([node]);',
].join('\n');
const tabs = [
  '\t\tif (resource) {',
  "\t\t\ttabContainer.setAttribute('data-resource-name', basenameOrAuthority(resource));",
  '\t\t} else {',
  "\t\t\ttabContainer.removeAttribute('data-resource-name');",
  '\t\t}',
  '\t}',
].join('\n');

test('the tree renderer notes the item, view and parent of a Project, Files or Database Explorer row and hands the row over', () => {
  for (const view of treeViews) assert.ok(views.includes(view), view);
  const body = patchTreeRows(tree).replace(' satisfies TreeViewItemHandleArg', '').replace('<HTMLElement>', '')
    .replaceAll(/\(globalThis as unknown as \{[^}]+\}\)/gu, 'globalThis');
  const render = new Function('templateData', 'node', body);
  const seen = [];
  globalThis[hookName] = row => seen.push(row.dataset.rocketbrainItem);
  try {
    const row = { dataset: {} }, templateData = { actionBar: {}, container: { closest: selector => selector === '.monaco-list-row' ? row : null } };
    const renderer = treeViewId => ({ treeViewId, menus: { getResourceActions: () => [] } });
    render.call(renderer('rocketbrain.project'), templateData, { handle: '1/file:///demo/App.java' });
    assert.deepEqual(seen, ['1/file:///demo/App.java']); assert.equal(templateData.actionBar.context.$treeItemHandle, '1/file:///demo/App.java');
    render.call(renderer('rocketbrain.databases'), templateData, { handle: '1/table', parentHandle: '1/sqlite-profile:s1', contextValue: 'rocketbrain.table' });
    assert.deepEqual([row.dataset.rocketbrainView, row.dataset.rocketbrainParent, row.dataset.rocketbrainContext], ['rocketbrain.databases', '1/sqlite-profile:s1', 'rocketbrain.table']);
    render.call(renderer('rocketbrain.databases'), templateData, { handle: '1/sqlite-profile:s1' });
    assert.deepEqual([row.dataset.rocketbrainParent, row.dataset.rocketbrainContext], ['', ''], 'a top row has no parent');
    render.call(renderer('rocketbrain.services'), templateData, { handle: '1/service' });
    assert.deepEqual(seen, ['1/file:///demo/App.java', '1/table', '1/sqlite-profile:s1'], 'other trees are left alone');
    templateData.container.closest = () => null;
    render.call(renderer('rocketbrain.dbFiles'), templateData, { handle: '1/other' });
    assert.equal(seen.length, 3);
  } finally { delete globalThis[hookName]; }
});

test('the tab renderer notes the editor of a tab, also when it has none, and works without the workbench module', () => {
  const body = patchEditorTabs(tabs).replace(/\n\t\}$/u, '').replaceAll(/\(globalThis as unknown as \{[^}]+\}\)/gu, 'globalThis');
  const redraw = new Function('tabContainer', 'resource', 'basenameOrAuthority', body);
  const tab = { dataset: {}, setAttribute() {}, removeAttribute() {} };
  redraw(tab, 'file:///demo/App.java', value => value); assert.equal(tab.dataset.rocketbrainResource, 'file:///demo/App.java');
  const seen = [];
  globalThis[hookName] = element => seen.push(element.dataset.rocketbrainResource);
  try { redraw(tab, undefined, value => value); } finally { delete globalThis[hookName]; }
  assert.deepEqual(seen, ['']);
});

test('a renderer without its insertion point is refused', () => {
  assert.throws(() => patchTreeRows('class TreeRenderer {}'), /not unique/u);
  assert.throws(() => patchTreeRows(`${tree}\n${tree}`), /not unique/u);
  assert.throws(() => patchEditorTabs('class Tabs {}'), /not unique/u);
});
