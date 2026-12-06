'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs/promises');
const fsSync = require('node:fs');
const os = require('node:os');
const { randomUUID } = require('node:crypto');
const { registerConnectionProfiles } = require('../src/db/connection-profiles-vscode');
const { createDeclarationOrUsages } = require('../src/declaration-or-usages');
const { storageKey, driverClass } = require('../src/db/clickhouse-dialog-adapter');

test('central ClickHouse tree actions route Connect, Edit, Duplicate, console and table result', async () => {
  const storage = await fs.mkdtemp(path.join(os.tmpdir(), 'rb-clickhouse-default-'));
  const id = randomUUID(), revision = randomUUID(), jar = path.resolve('test', 'fixtures', 'approved-clickhouse.jar');
  const object = { catalog: 'fixture', schema: '', name: 'events', kind: 'TABLE' };
  const saved = { id, revision, name: 'ClickHouse fixture', user: 'sa', jar, connectionType: 'default',
    host: '127.0.0.1', port: 8123, database: 'fixture',
    approved: { jar, sha256: 'a'.repeat(64), size: 1200, driverClass,
      libraries: [], classpathFingerprint: 'b'.repeat(64) } };
  const values = new Map([[storageKey, { version: 1, profiles: [saved] }]]);
  const commands = new Map(), dialogs = [], documents = [], published = [], errors = [], destinations = [],
    contentProviders = new Map(), fileDocuments = new Map();
  const openOptions = [];
  let passwordPrompts = 0;
  const noop = () => ({ dispose() {} });
  let tree, queryRunner, focused, opened, tableRequest, definitionProvider, projectionRequest, disconnected = false;
  const vscode = {
    Position: class { constructor(line, character) { this.line = line; this.character = character; } },
    Location: class { constructor(uri, position) { this.uri = uri; this.range = { start: position, end: position }; } },
    Uri: { file: file => ({ scheme: 'file', fsPath: file, toString: () => 'file:' + file }),
      parse: value => ({ scheme: value.split(':')[0], path: value.slice(value.indexOf(':') + 1),
        toString: () => value }) },
    workspace: { isTrusted: true, onDidCloseTextDocument: noop,
      registerTextDocumentContentProvider(scheme, provider) { contentProviders.set(scheme, provider); return noop(); },
      async openTextDocument(input) {
        if (input.scheme === 'file') {
          let document = fileDocuments.get(input.fsPath);
          if (!document) {
            document = { uri: input, languageId: 'sql', version: 1,
              offsetAt: position => position.character,
              getText: () => fsSync.readFileSync(input.fsPath, 'utf8') };
            fileDocuments.set(input.fsPath, document); documents.push(document);
          }
          return document;
        }
        if (input.scheme === 'rocketbrain-clickhouse-projection') {
          const document = { uri: input, getText: () => contentProviders.get(input.scheme)
            .provideTextDocumentContent(input) };
          documents.push(document); return document;
        }
        const { language, content } = input;
        assert.equal(language, 'sql');
        const document = { uri: { scheme: 'untitled', toString: () => 'untitled:clickhouse-' + documents.length },
          languageId: language, version: 1, text: content,
          offsetAt: position => position.character, getText() { return this.text; } };
        documents.push(document); return document;
      } },
    EventEmitter: class { event = noop; fire() {} dispose() {} },
    languages: { registerDefinitionProvider(selector, provider) {
      assert.deepEqual(selector, [{ language: 'sql', scheme: 'untitled' }, { language: 'sql', scheme: 'file' }]);
      definitionProvider = provider; return noop();
    } },
    TreeItem: class { constructor(label, state) { this.label = label; this.collapsibleState = state; } },
    ThemeIcon: class { constructor(name) { this.id = name; } },
    TreeItemCollapsibleState: { None: 0, Collapsed: 1, Expanded: 2 },
    commands: { registerCommand(name, handler) { commands.set(name, handler); return noop(); },
      executeCommand(name, ...args) {
        if (name === 'rocketbrain.desktop.dataSourcesDialog') { dialogs.push(args[0]); return 'central-dialog'; }
        if (name === 'vscode.executeDefinitionProvider') {
          const document = documents.find(item => item.uri.toString() === args[0].toString());
          return definitionProvider.provideDefinition(document, args[1], {}).then(value => value ? [value] : []);
        }
        if (name === 'editor.action.goToLocations') { destinations.push(args[2]); return; }
        return commands.get(name)?.(...args);
      } },
    window: { registerTreeDataProvider: noop, createTreeView: () => ({ visible: true,
      onDidChangeActiveItem: noop, onDidChangeVisibility: noop, dispose() {} }),
      async showErrorMessage(message) { errors.push(message); },
      async showInputBox() { passwordPrompts++; return ''; },
      async showTextDocument(document, options) { openOptions.push(options); this.activeTextEditor = {
        document, selection: { isEmpty: true } }; } }
  };
  const context = { subscriptions: [], globalStorageUri: vscode.Uri.file(storage), workspaceState: {
    get: (key, fallback) => values.get(key) ?? fallback,
    async update(key, value) { values.set(key, structuredClone(value)); }
  }, secrets: { async get() {}, async store() {}, async delete() {} } };
  const database = { connectMysql() { assert.fail('ClickHouse must not connect through MySQL'); },
    disconnectMysql() {}, activeConnectionProfile: () => null, onDidChangeDatabase: noop,
    attachClickHouseSource(source) { tree = source; },
    attachClickHouseQueryRunner(handler) { queryRunner = handler; },
    selectedDatabaseExplorerItem: () => focused,
    refreshDatabaseExplorer() {},
    openJdbcTableData(request) { tableRequest = request; return 'central-table'; },
    publishJdbcResult(value) { published.push(value); return 'bottom-result'; } };
  const api = registerConnectionProfiles(context, vscode, { database, desktop: true,
    getMode: () => 'datagrip' });
  try {
    const adapter = api.clickhouseDialogAdapter;
    adapter.openSaved = async input => {
      assert.equal(input.password, '');
      opened = { profileId: id, revision, connectionId: randomUUID(),
        connection: { product: 'ClickHouse', catalog: 'fixture' }, objects: [object] };
      return opened;
    };
    adapter.session = () => opened || null;
    adapter.objectRequest = target => {
      assert.equal(target.connectionId, opened.connectionId);
      return { key: 'table', table: 'events', sql: 'SELECT * FROM "fixture"."events"',
        source: 'ClickHouse fixture', load: async () => ({ columns: [{ name: 'ID' }], rows: [['1']] }) };
    };
    adapter.querySaved = async request => {
      assert.equal(request.connectionId, opened.connectionId);
      return { columns: [{ name: 'ID' }], rows: [['1']], truncated: false };
    };
    adapter.describeObject = async () => ({ columns: [{ name: 'id', typeName: 'UInt64' }] });
    adapter.listProjections = async () => [{ name: 'by_day', type: 'Normal' }];
    adapter.projectionDefinition = async target => {
      projectionRequest = target;
      assert.equal(target.projectionName, 'by_day');
      assert.equal(target.profileId, id);
      assert.equal(target.revision, revision);
      assert.equal(target.objectIndex, 0);
      assert.deepEqual(target.object, object);
      return '-- Read-only projection definition\nPROJECTION "by_day" (SELECT id ORDER BY day)\n';
    };
    adapter.closeSaved = () => { disconnected = true; opened = undefined; };
    focused = tree.getChildren()[0];
    assert.equal(await vscode.commands.executeCommand('rocketbrain.connections.editSelectedSource', focused), 'central-dialog');
    assert.deepEqual(dialogs.at(-1), { selectedId: id });
    assert.equal(await vscode.commands.executeCommand('rocketbrain.connections.duplicateSelectedSource', focused), 'central-dialog');
    assert.deepEqual(dialogs.at(-1), { selectedId: id, startDuplicate: true });
    assert.equal(await vscode.commands.executeCommand('rocketbrain.clickhouse.openSaved', focused), opened);
    assert.equal(passwordPrompts, 1);
    values.set(storageKey, { version: 1, profiles: [{ ...saved, user: '', authMode: 'no-auth' }] });
    assert.equal(await vscode.commands.executeCommand('rocketbrain.clickhouse.openSaved', focused), opened);
    assert.equal(passwordPrompts, 1);
    focused = tree.getChildren()[0];
    const children = tree.getChildren(focused);
    assert.equal(children.find(node => node.kind === 'clickhouse-object').label, 'events');
    assert.equal(await vscode.commands.executeCommand('rocketbrain.clickhouse.openObject',
      children.find(node => node.kind === 'clickhouse-object')), 'central-table');
    assert.equal(tableRequest.table, 'events');
    await vscode.commands.executeCommand('rocketbrain.clickhouse.newQuery');
    assert.equal(documents.length, 1);
    assert.equal(documents[0].getText(), 'SELECT * FROM "fixture"."events";\n');
    assert.deepEqual(await queryRunner(vscode.window.activeTextEditor),
      { handled: true, result: 'bottom-result' });
    assert.equal(published[0].source, 'ClickHouse fixture');
    const clickhouseDocument = documents[0];
    clickhouseDocument.text = 'ALTER TABLE fixture.events MATERIALIZE PROJECTION by_day';
    clickhouseDocument.version++;
    const point = { line: 0, character: clickhouseDocument.text.indexOf('by_day') + 2 };
    const definition = await definitionProvider.provideDefinition(clickhouseDocument, point, {});
    assert.equal(projectionRequest.connectionId, opened.connectionId);
    assert.match(definition.uri.toString(), /^rocketbrain-clickhouse-projection:\//);
    assert.match(contentProviders.get(definition.uri.scheme).provideTextDocumentContent(definition.uri),
      /PROJECTION "by_day"/);
    assert.equal(definition.range.start.line, 3);
    assert.equal(definition.range.start.character, 0);
    vscode.window.activeTextEditor = { document: clickhouseDocument, selection: { active: point } };
    await createDeclarationOrUsages(vscode)();
    assert.equal(destinations.at(-1)[0].uri.toString().split('/')[0],
      'rocketbrain-clickhouse-projection:');
    assert.equal(await definitionProvider.provideDefinition({ ...clickhouseDocument,
      uri: { scheme: 'untitled', toString: () => 'untitled:other-sql' } }, point, {}), undefined,
    'an unrelated SQL editor must keep its own definition route');
    assert.equal(await definitionProvider.provideDefinition(clickhouseDocument, point,
      { isCancellationRequested: true }), undefined);
    opened = { ...opened, revision: randomUUID() };
    assert.equal(await definitionProvider.provideDefinition(clickhouseDocument, point, {}), undefined,
      'a changed saved source revision must not return a definition');
    opened = { ...opened, revision };
    const projectionDefinition = adapter.projectionDefinition;
    let finishLookup;
    adapter.projectionDefinition = () => new Promise(resolve => { finishLookup = resolve; });
    const pendingDefinition = definitionProvider.provideDefinition(clickhouseDocument, point, {});
    const priorSession = opened;
    opened = { ...opened, connectionId: randomUUID() };
    finishLookup('-- Read-only projection definition\nPROJECTION "by_day" (SELECT id)\n');
    assert.equal(await pendingDefinition, undefined,
      'a connection change during metadata lookup must discard the answer');
    opened = priorSession;
    adapter.projectionDefinition = async () => { throw Error('system.projections unavailable'); };
    assert.equal(await definitionProvider.provideDefinition(clickhouseDocument, point, {}), undefined,
      'unavailable metadata must not fabricate a target');
    adapter.projectionDefinition = projectionDefinition;
    focused = tree.getChildren()[0];
    const firstDefault = await vscode.commands.executeCommand('rocketbrain.db.explorer.openSelectedDefaultConsole');
    const secondDefault = await vscode.commands.executeCommand('rocketbrain.db.explorer.openSelectedDefaultConsole');
    assert.equal(secondDefault, firstDefault);
    assert.equal(documents.length, 2, 'F4 reopens one ClickHouse default editor');
    assert.equal(fileDocuments.size, 1);
    assert.deepEqual(await queryRunner(vscode.window.activeTextEditor),
      { handled: true, result: 'bottom-result' });
    const defaultDocument = vscode.window.activeTextEditor.document;
    const defaultSql = 'ALTER TABLE fixture.events MATERIALIZE PROJECTION by_day';
    await fs.writeFile(defaultDocument.uri.fsPath, defaultSql);
    assert.match((await definitionProvider.provideDefinition(defaultDocument,
      { line: 0, character: defaultSql.indexOf('by_day') + 2 }, {})).uri.toString(),
    /^rocketbrain-clickhouse-projection:\//,
    'the F4 default console is bound to the same saved source');
    await fs.writeFile(defaultDocument.uri.fsPath, 'SELECT * FROM "fixture"."events";\n');
    opened = { ...opened, connectionId: randomUUID() };
    await assert.rejects(queryRunner(vscode.window.activeTextEditor), /connection changed/);
    await vscode.commands.executeCommand('rocketbrain.db.explorer.openSelectedDefaultConsole');
    const table = children.find(node => node.kind === 'clickhouse-object');
    const tableChildren = await tree.getChildren(table);
    const group = tableChildren.find(node => node.kind === 'clickhouse-projections');
    const projection = tree.getChildren(group)[0];
    const definitionUri = await vscode.commands.executeCommand(projection.command.command,
      ...projection.command.arguments);
    assert.deepEqual(errors, []);
    assert.match(definitionUri, /^rocketbrain-clickhouse-projection:\//);
    assert.match(documents.at(-1).getText(), /PROJECTION "by_day"/);
    assert.deepEqual(openOptions.at(-1), { preview: false });
    await vscode.commands.executeCommand('rocketbrain.clickhouse.disconnect');
    assert.equal(disconnected, true);
  } finally { await api.dispose(); await fs.rm(storage, { recursive: true, force: true }); }
});
