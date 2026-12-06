'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { parseDataSourceSnippet } = require('../src/db/datagrip-project-files');
const { createDataSourceDialogSession } = require('../src/db/data-source-dialog-session');
const { createDatabaseExplorerActions } = require('../src/db/database-explorer-actions-vscode');

const UUID = '00000000-0000-4000-8000-000000000143';
const source = (name = 'Orders', url = 'jdbc:mysql://localhost:3306/orders') =>
  `<data-source source="LOCAL" name="${name}" group="Team" uuid="${UUID}">` +
  `<driver-ref>mysql.8</driver-ref><jdbc-url>${url}</jdbc-url>` +
  '<user-name>dev</user-name><secret-storage>master_key</secret-storage></data-source>';

function manager(initial = []) {
  const rows = new Map(initial.map(row => [row.id, structuredClone(row)]));
  const saves = [];
  return {
    saves,
    list: () => [...rows.values()].map(row => structuredClone(row)),
    async test() { throw Error('No connection should open during import review.'); },
    async save(request) {
      saves.push(structuredClone(request));
      const row = { id: request.profile.id, profile: structuredClone(request.profile),
        revision: 1, passwordPolicy: request.passwordPolicy, hasSavedPassword: false };
      rows.set(row.id, row);
      return structuredClone(row);
    },
    async remove() { throw Error('Clipboard import must not remove a source.'); }
  };
}

test('one local MySQL or MariaDB DataGrip snippet is parsed without credentials', () => {
  for (const [driver, url, provider] of [
    ['mysql.8', 'jdbc:mysql://localhost:3306/orders', 'mysql'],
    ['mariadb', 'jdbc:mariadb://127.0.0.1:3307/orders', 'mariadb']
  ]) {
    const xml = source().replace('mysql.8', driver)
      .replace('jdbc:mysql://localhost:3306/orders', url);
    const parsed = parseDataSourceSnippet('<?xml version="1.0" encoding="UTF-8"?>' + xml);
    assert.equal(parsed.provider, provider);
    assert.equal(parsed.name, 'Orders');
    assert.equal(parsed.group, 'Team');
    assert.equal(parsed.user, 'dev');
    assert.equal(Object.hasOwn(parsed, 'password'), false);
  }
  for (const invalid of [
    '', '<project/>', '<data-source>',
    source().replace('</data-source>', '<password>secret</password></data-source>'),
    source('Orders', 'jdbc:mysql://dev:secret@localhost:3306/orders'),
    source('Orders', 'jdbc:mysql://localhost:3306/orders?password=secret'),
    source().replace('source="LOCAL"', 'source="GLOBAL"'),
    '<!DOCTYPE data-source [<!ENTITY leak SYSTEM "file:///secret">]>' + source(),
    'x'.repeat(256 * 1024 + 1)
  ]) assert.throws(() => parseDataSourceSnippet(invalid), /DataGrip|copied|Copy|XML|source/i);
});

test('clipboard review creates a new password-free draft; Cancel preserves sources, Apply survives restart', async () => {
  const copied = parseDataSourceSnippet(source());
  const existingProfile = { ...copied, name: 'Orders', id: UUID };
  const store = manager([{ id: UUID, profile: existingProfile, revision: 1,
    passwordPolicy: 'forever', hasSavedPassword: true }]);
  const cancelled = createDataSourceDialogSession(store, { clipboardProfile: copied });
  const preview = cancelled.snapshot();
  assert.equal(preview.clipboardImport, true);
  assert.equal(preview.dataSources.length, 2);
  assert.equal(preview.selected.profile.name, 'Orders [2]');
  assert.notEqual(preview.selectedId, UUID);
  assert.equal(preview.selected.passwordPolicy, 'never');
  assert.equal(preview.selected.hasSavedPassword, false);
  await cancelled.dispatch({ action: 'cancel' });
  assert.equal(store.list().length, 1);
  assert.equal(store.saves.length, 0);
  assert.equal(store.list()[0].hasSavedPassword, true);

  const imported = createDataSourceDialogSession(store, { clipboardProfile: copied });
  const stagedId = imported.snapshot().selectedId;
  const applied = await imported.dispatch({ action: 'apply' });
  assert.equal(applied.appliedChanges, 1);
  assert.equal(applied.clipboardImport, false);
  assert.equal(store.saves.length, 1);
  assert.equal(store.saves[0].passwordPolicy, 'never');
  assert.equal(store.saves[0].rememberPassword, false);
  assert.equal(store.saves[0].password, undefined);
  assert.equal(store.list().length, 2);
  const reopened = createDataSourceDialogSession(store, { selectedId: stagedId });
  assert.equal(reopened.snapshot().selected.profile.name, 'Orders [2]');
  assert.equal(reopened.snapshot().clipboardImport, false);
  assert.equal(store.list().find(row => row.id === UUID).hasSavedPassword, true);
  await reopened.dispatch({ action: 'cancel' });
  await imported.dispatch({ action: 'cancel' });
});

test('Database Explorer New route and context/keyboard contributions reach Paste Data Source', async () => {
  const invoked = [];
  let choices;
  const vscode = { workspace: { isTrusted: true },
    window: { async showQuickPick(items) { choices = items; return items.find(item =>
      item.label === 'Import from Clipboard'); } },
    commands: { async executeCommand(id) { invoked.push(id); } } };
  const actions = createDatabaseExplorerActions(vscode, {
    database: { selectedDatabaseExplorerItem: () => null,
      liveCatalogIdentity: () => null, activeConnectionProfile: () => null },
    dbConnections: { list: () => [] }, getMode: () => 'datagrip'
  });
  await actions.newObject();
  assert.ok(choices.some(item => item.label === 'Import from Clipboard'));
  assert.deepEqual(invoked, ['rocketbrain.desktop.importDataSourceFromClipboard']);
  const manifest = require('../package.json').contributes;
  assert.ok(manifest.menus['view/title'].some(item => item.command === 'rocketbrain.db.explorer.newObject' &&
    item.when.includes('rocketbrain.databases')));
  assert.ok(manifest.menus['rocketbrain.db.explorer.copyPasteMenu'].some(item =>
    item.command === 'rocketbrain.desktop.importDataSourceFromClipboard'));
  assert.ok(manifest.menus['view/item/context'].some(item =>
    item.submenu === 'rocketbrain.db.explorer.copyPasteMenu'));
  assert.ok(manifest.keybindings.some(item => item.key === 'ctrl+v' &&
    item.command === 'rocketbrain.desktop.importDataSourceFromClipboard' &&
    item.when.includes('focusedView == rocketbrain.databases')));
});
