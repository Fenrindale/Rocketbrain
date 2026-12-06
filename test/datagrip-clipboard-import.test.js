'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { parseDataSourceSnippet, serializeDataSourceSnippet } = require('../src/db/datagrip-project-files');
const { createDataSourceDialogSession } = require('../src/db/data-source-dialog-session');
const { createDatabaseExplorerActions, registerDatabaseExplorerActions } =
  require('../src/db/database-explorer-actions-vscode');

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
    source().replace('<driver-ref>mysql.8</driver-ref>',
      '<driver-ref>mysql.8</driver-ref><jdbc-driver>com.acme.CustomDriver</jdbc-driver>'),
    source().replace('<driver-ref>mysql.8</driver-ref>',
      '<driver-ref>mysql.custom</driver-ref>'),
    source().replace('<user-name>dev</user-name>',
      '<user-name>dev</user-name><schema-mapping><schema name="private"/></schema-mapping>'),
    source().replace('<user-name>dev</user-name>',
      '<user-name>dev</user-name><working-dir>/other</working-dir>'),
    '<!DOCTYPE data-source [<!ENTITY leak SYSTEM "file:///secret">]>' + source(),
    'x'.repeat(256 * 1024 + 1)
  ]) assert.throws(() => parseDataSourceSnippet(invalid), /DataGrip|copied|Copy|XML|source/i);
  const standard = source().replace('<driver-ref>mysql.8</driver-ref>',
    '<driver-ref>mysql.8</driver-ref><jdbc-driver>com.mysql.cj.jdbc.Driver</jdbc-driver>')
    .replace('<user-name>dev</user-name>', '<user-name>dev</user-name><schema-mapping/>');
  assert.equal(parseDataSourceSnippet(standard).provider, 'mysql');
});

test('Copy Data Source XML restores only canonical MySQL/MariaDB fields and never includes saved passwords', () => {
  for (const [driver, url] of [
    ['mysql.8', 'jdbc:mysql://localhost:3306/orders'],
    ['mariadb', 'jdbc:mariadb://127.0.0.1:3307/orders']
  ]) {
    const profile = parseDataSourceSnippet(source().replace('mysql.8', driver)
      .replace('jdbc:mysql://localhost:3306/orders', url));
    profile.sessionControl = 'single-shared';
    profile.name = 'Orders & <North> "Q"';
    profile.group = 'Team & Partners';
    const xml = serializeDataSourceSnippet({ id: profile.id, profile, scope: 'project',
      passwordPolicy: 'forever', hasSavedPassword: true });
    assert.match(xml, /&amp; &lt;North&gt; &quot;Q&quot;/);
    assert.doesNotMatch(xml, /password|secret-storage|master_key|forever/iu);
    const restored = parseDataSourceSnippet(xml);
    for (const key of ['id', 'name', 'group', 'host', 'port', 'user', 'database', 'provider']) {
      assert.equal(restored[key], profile[key]);
    }
  }
});

test('Copy Data Source refuses lossy settings and invalid XML text before writing', () => {
  const profile = parseDataSourceSnippet(source());
  const variants = [
    { ...profile, color: 'red' },
    { ...profile, comment: 'operator note' },
    { ...profile, tls: { mode: 'verify', serverName: 'db.example.com' } },
    { ...profile, tls: { mode: 'disabled', caPath: 'C:\\cert.pem' } },
    { ...profile, ssh: { host: 'bastion.example.com' } },
    { ...profile, auth: { kind: 'password-free' } },
    { ...profile, transport: { kind: 'unix-socket', address: '/tmp/mysql.sock' } },
    { ...profile, connectionType: 'url-only', jdbcUrl: 'jdbc:mysql://localhost:3306/orders' },
    { ...profile, sessionControl: 'dedicated' },
    { ...profile, sessionLifecycle: { runLifetime: 'manual' } },
    { ...profile, writeProtection: { connectionReadOnly: true, tables: [] } },
    { ...profile, password: 'must-stay-private' },
    { ...profile, name: 'Bad\ud800' }
  ];
  for (const candidate of variants) {
    assert.throws(() => serializeDataSourceSnippet({ id: candidate.id, scope: 'project',
      profile: candidate }), /data source|XML|clipboard|canonical/i);
  }
  assert.equal(parseDataSourceSnippet(serializeDataSourceSnippet({ id: profile.id,
    scope: 'global', profile })).provider, 'mysql');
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
  assert.equal(preview.selected.profile.sessionControl, 'single-shared');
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

test('Database Explorer Copy Data Source writes one safe XML snippet from the selected profile', async () => {
  const profile = parseDataSourceSnippet(source());
  const row = { id: profile.id, profile, revision: 3, scope: 'project',
    passwordPolicy: 'forever', hasSavedPassword: true };
  const selected = { kind: 'profile', profileId: row.id, profileRevision: row.revision,
    profileDatabase: profile.database };
  const copied = [];
  const vscode = { workspace: { isTrusted: true },
    env: { clipboard: { async writeText(value) { copied.push(value); } } } };
  const database = { selectedDatabaseExplorerItem: () => selected };
  const dbConnections = { list: () => [row] };
  const actions = createDatabaseExplorerActions(vscode, { database, dbConnections,
    getMode: () => 'datagrip' });
  await actions.copyDataSource();
  assert.equal(copied.length, 1);
  assert.equal(parseDataSourceSnippet(copied[0]).name, profile.name);
  assert.doesNotMatch(copied[0], /secret-storage|password|forever/iu);
  row.revision++;
  await assert.rejects(actions.copyDataSource(), /changed/);
  assert.equal(copied.length, 1);
  selected.profileRevision = row.revision;
  row.scope = 'global';
  await actions.copyDataSource();
  assert.equal(copied.length, 2);
  assert.equal(parseDataSourceSnippet(copied[1]).name, profile.name);
  const manifest = require('../package.json').contributes;
  assert.ok(manifest.menus['rocketbrain.db.explorer.copyPasteMenu'].some(item =>
    item.command === 'rocketbrain.db.explorer.copyDataSource'));
  assert.ok(manifest.keybindings.some(item => item.key === 'ctrl+c' &&
    item.command === 'rocketbrain.db.explorer.copyDataSource' &&
    item.when.includes('rocketbrain.db.explorer.profileSelected')));
});

test('Database Explorer Ctrl+C selection context follows profile selection only', () => {
  const contexts = [];
  let active = { kind: 'table' }, fireSelection;
  const database = { selectedDatabaseExplorerItem: () => active,
    onDidChangeDatabaseTreeSelection(listener) { fireSelection = listener; return { dispose() {} }; } };
  const vscode = { commands: { registerCommand() { return { dispose() {} }; },
    executeCommand(...args) { contexts.push(args); } } };
  const context = { subscriptions: [] };
  const registration = registerDatabaseExplorerActions(context, vscode,
    { database, dbConnections: { list: () => [] }, getMode: () => 'datagrip' });
  active = { kind: 'profile' }; fireSelection();
  active = { kind: 'table' }; fireSelection();
  assert.deepEqual(contexts, [
    ['setContext', 'rocketbrain.db.explorer.profileSelected', false],
    ['setContext', 'rocketbrain.db.explorer.profileSelected', true],
    ['setContext', 'rocketbrain.db.explorer.profileSelected', false]
  ]);
  registration.dispose();
});
