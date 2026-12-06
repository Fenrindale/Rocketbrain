'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { transformSync } = require('esbuild');
const test = require('node:test');

const source = fs.readFileSync(path.join(__dirname, '../desktop/workbench/rocketbrainSettingsCatalog.ts'), 'utf8');
const registration = transformSync(source, { loader: 'ts', format: 'cjs', target: 'es2022' }).code;
const moduleScope = { module: { exports: {} } };
moduleScope.exports = moduleScope.module.exports;
vm.runInNewContext(registration, moduleScope);
const catalog = moduleScope.module.exports;

test('Settings catalog retains the actual tree paths and caller-owned layout keys', () => {
  const pages = catalog.createSettingsPages({
    mainMenuPlacementStorageKey: 'layout.mainMenu',
    keepPopupsOpenForToggleItemsStorageKey: 'layout.popupToggles',
    hideToolWindowsOnEditorTabDoubleClickStorageKey: 'layout.doubleClick',
  });
  const byId = id => pages.find(page => page.id === id);
  assert.deepEqual(Array.from(byId('file-types').path), ['Editor', 'File Types']);
  assert.deepEqual(Array.from(byId('menus-toolbars').path), ['Appearance & Behavior', 'Menus and Toolbars']);
  assert.deepEqual(Array.from(byId('file-colors').path), ['Appearance & Behavior', 'File Colors']);
  assert.equal(byId('appearance').fields.find(field => field.label === 'Main menu').key, 'layout.mainMenu');
  assert.equal(byId('appearance').fields.find(field => field.label === 'Keep popups open for toggle items').key,
    'layout.popupToggles');
  assert.equal(byId('advanced-settings').fields.find(field => field.label.includes('Hide All Tool Windows')).key,
    'layout.doubleClick');
});

test('Quick Lists and File Colors keep normalization and reject ambiguous stored state', () => {
  const quick = catalog.readQuickLists([{ id: 'ql-test-1234', name: '  Review  ', description: '  Tools  ', items: [
    { command: 'workbench.action.files.save' },
    { command: `${catalog.quickListCommandPrefix}ql-test-1234` },
    { separator: true },
  ] }]);
  assert.equal(quick.length, 1);
  assert.equal(quick[0].name, 'Review');
  assert.deepEqual(Array.from(quick[0].items, item => item.command || 'separator'),
    ['workbench.action.files.save', 'separator']);
  const stored = { enabled: true, editorTabs: true,
    associations: [{ scopeId: 'scope:api', color: '#AABBCC' }] };
  const colors = catalog.readFileColors(JSON.stringify(stored));
  assert.equal(colors.associations[0].color, '#aabbcc');
  stored.associations.push({ scopeId: 'scope:api', color: '#112233' });
  assert.equal(catalog.readFileColors(JSON.stringify(stored)).associations.length, 0);
});
