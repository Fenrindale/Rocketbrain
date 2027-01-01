'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { MysqlService } = require('../src/db/mysql');
const { servicesSnapshot } = require('../src/db/services-model');
const { registerDatabaseWorkbench } = require('../src/database-workbench');
const { workstation } = require('./sql-file-profiles-host');

class Tree { refresh() {} dispose() {} }

test('Services reflects distinct real MySQL and MariaDB console, default, and introspection connections', {
  skip: process.env.ROCKETBRAIN_DB_SERVICES_LIVE !== '1', timeout: 240000
}, async () => {
  const fixtures = [
    ['mariadb', () => require('../scripts/integration-db').startFixture()],
    ['mysql', () => require('../scripts/integration-mysql').startMysqlFixture()]
  ];
  for (const [engine, start] of fixtures) {
    const fixture = await start();
    const service = new MysqlService(fixture.config);
    const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'rocketbrain-services-live-'));
    let workbench;
    try {
      assert.equal(service.getSessionState('default').connected, false);
      assert.equal(service.getMetadataSessionState().connected, false);
      await service.openSession('console-1');
      await service._metadataQuery('SELECT DATABASE()');
      const consoleSession = service.getSessionState('console-1');
      const introspection = service.getMetadataSessionState();
      assert.equal(consoleSession.connected, true, engine);
      assert.equal(introspection.connected, true, engine);
      assert.notEqual(consoleSession.connectionId, introspection.connectionId, engine);
      const common = { trusted: true, showInternalSessions: true,
        activeProfile: { id: engine, name: engine, database: fixture.config.database },
        activeCatalog: { connection: engine, epoch: 1, database: fixture.config.database },
        profiles: [{ id: engine, revision: 1, profile: { id: engine, name: engine,
          database: fixture.config.database } }] };
      const before = servicesSnapshot({ ...common, sessions: [{ ...consoleSession, editorCount: 1,
        openEditors: 1 }], introspectionSession: introspection,
      documents: [{ binding: 'console-1', uri: 'untitled:SQL-1', scheme: 'untitled', open: true }] });
      assert.deepEqual(before.sources[0].sessions.map(row => row.kind).sort(), ['editor', 'introspection'], engine);
      await service.openSession('default');
      const admin = service.getSessionState('default');
      assert.notEqual(admin.connectionId, consoleSession.connectionId, engine);
      assert.notEqual(admin.connectionId, introspection.connectionId, engine);
      const withAdmin = servicesSnapshot({ ...common, sessions: [{ ...consoleSession, editorCount: 1,
        openEditors: 1 }], defaultSession: admin, introspectionSession: introspection });
      assert.equal(withAdmin.sources[0].sessions.find(row => row.id === 'default').kind, 'admin', engine);
      await service.begin({ sessionId: 'console-1' });
      const currentId = service.getSessionState('console-1').connectionId;
      assert.notEqual(currentId, introspection.connectionId, engine);
      await assert.rejects(service.commit({ sessionId: 'console-1', expectedConnectionId: admin.connectionId }),
        /reconnected/, engine);
      assert.equal(service.getSessionState('console-1').inTransaction, true, engine);
      await service.rollback({ sessionId: 'console-1', expectedConnectionId: currentId });

      const shell = workstation(folder, new Map());
      // The table editor now opens a central webview. Give this headless host
      // the panel surface so the real server session can be checked.
      shell.context.extensionUri = shell.vscode.Uri.file(folder);
      shell.vscode.Uri.joinPath = (base, ...parts) => shell.vscode.Uri.file(path.join(base.fsPath, ...parts));
      shell.vscode.window.createWebviewPanel = () => ({
        visible: true,
        webview: {
          cspSource: 'vscode-resource:',
          asWebviewUri: uri => uri,
          postMessage: async () => true,
          onDidReceiveMessage: () => ({ dispose() {} })
        },
        onDidDispose: () => ({ dispose() {} }),
        reveal() {},
        dispose() {}
      });
      const openDocument = shell.vscode.workspace.openTextDocument.bind(shell.vscode.workspace);
      let draftNumber = 0;
      shell.vscode.workspace.openTextDocument = async address => {
        if (!address?.language || typeof address.content !== 'string') return openDocument(address);
        const document = { uri: shell.vscode.Uri.parse('untitled:SQL-' + ++draftNumber),
          languageId: address.language, text: address.content, version: 1, isClosed: false,
          getText(selection) { return selection ? this.text.slice(selection.start, selection.end) : this.text; },
          offsetAt(position) { return position; } };
        shell.vscode.workspace.textDocuments.push(document);
        return document;
      };
      workbench = await registerDatabaseWorkbench(shell.context, shell.vscode, Tree, Tree);
      await workbench.connectMysql(fixture.config);
      const table = workbench.schema().find(row => row.kind === 'table' &&
        String(row.engine).toUpperCase() === 'INNODB');
      assert.ok(table, engine + ' fixture needs an InnoDB table');
      await shell.run('rocketbrain.openTable', table.name);
      const [client] = workbench.serviceClients();
      assert.ok(client, engine + ' table editor client: ' + JSON.stringify(workbench.results().map(row => ({
        state: row.state, hasEdit: Boolean(row.result?.edit),
        resultConnectionId: row.result?.state?.connectionId, sessionId: row.sessionId,
        errorCode: row.error?.code
      }))));
      assert.equal(client.kind, 'table');
      assert.equal(client.table, table.name);
      assert.equal(client.session.connectionId,
        workbench.sessions().find(row => row.id === client.sessionId)?.connectionId);
      // As services-vscode.js asks: each connected source stands for itself, also one that was not saved.
      const tableTree = servicesSnapshot({ trusted: true, showInternalSessions: true, activeProfile: workbench.activeConnectionProfile(),
        activeCatalog: workbench.liveCatalogIdentity(), connections: workbench.serviceConnections(), sessions: workbench.sessions(),
        tableClients: workbench.serviceClients() });
      assert.equal(tableTree.sources.length, 1, engine);
      assert.equal(tableTree.sources[0].sessions.flatMap(row => row.clients)
        .some(row => row.kind === 'table' && row.table === table.name), true, engine);
    } finally {
      await workbench?.dispose();
      await service.dispose();
      await fixture.stop();
      const actual = await fs.realpath(folder);
      assert.equal(path.dirname(actual), await fs.realpath(os.tmpdir()));
      assert.match(path.basename(actual), /^rocketbrain-services-live-/);
      await fs.rm(actual, { recursive: true, force: true });
    }
  }
});
