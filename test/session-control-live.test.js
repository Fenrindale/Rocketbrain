'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { MysqlService } = require('../src/db/mysql');
const { MODES } = require('../src/db/session-control');
const { identifyConnection } = require('../src/db/connection-security');
const { registerDatabaseWorkbench } = require('../src/database-workbench');
const { workstation } = require('./sql-file-profiles-host');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

async function connectionId(service, id) {
  const result = await service.query('SELECT CONNECTION_ID()', { sessionId: id });
  return String(result.rows[0][0]);
}

test('MySQL and MariaDB distribute clients by explicit mode and protect retained transactions', {
  skip: process.env.ROCKETBRAIN_DB_SERVICES_LIVE !== '1', timeout: 240000
}, async () => {
  const fixtures = [
    ['mariadb', () => require('../scripts/integration-db').startFixture()],
    ['mysql', () => require('../scripts/integration-mysql').startMysqlFixture()]
  ];
  for (const [engine, start] of fixtures) {
    const fixture = await start();
    try {
      for (const mode of [MODES.SINGLE_SHARED, MODES.SHARED_INTROSPECTION, MODES.DEDICATED]) {
        const service = new MysqlService({ ...fixture.config, sessionControl: mode });
        try {
          const consoleA = service.clientSessionId('console', 'console-a');
          const consoleB = service.clientSessionId('console', 'console-b');
          const table = service.clientSessionId('table', 'table-a');
          await service.metadata();
          for (const id of new Set([consoleA, consoleB, table])) {
            await service.openSession(id, { readOnly: true });
          }
          const a = await connectionId(service, consoleA);
          const b = await connectionId(service, consoleB);
          const t = await connectionId(service, table);
          const metadata = String(service.getMetadataSessionState().connectionId);
          assert.equal(a === b, mode !== MODES.DEDICATED, engine + ' ' + mode + ' console ownership');
          assert.equal(a === t, mode !== MODES.DEDICATED, engine + ' ' + mode + ' table ownership');
          assert.equal(a === metadata, mode === MODES.SINGLE_SHARED, engine + ' ' + mode + ' introspection ownership');
          await service.begin({ sessionId: consoleA });
          const before = service.getSessionState(consoleA);
          await service.metadata();
          assert.equal(service.getSessionState(consoleA).connectionId, before.connectionId, engine + ' ' + mode);
          assert.equal(service.getSessionState(consoleA).inTransaction, true, engine + ' ' + mode + ' dirty transaction');
          if (mode === MODES.DEDICATED) assert.equal(service.getSessionState(consoleB).inTransaction, false);
          else assert.equal(service.getSessionState(consoleB).inTransaction, true);
          await service.rollback({ sessionId: consoleA, expectedConnectionId: before.connectionId });
          const old = await connectionId(service, consoleA);
          await service.reconnect(consoleA);
          const fresh = await connectionId(service, consoleA);
          assert.notEqual(old, fresh, engine + ' ' + mode + ' reconnect');
          if (mode === MODES.SINGLE_SHARED) {
            assert.equal(String(service.getMetadataSessionState().connectionId), fresh);
          } else {
            assert.equal(String(service.getMetadataSessionState().connectionId), metadata);
          }
          if (mode !== MODES.DEDICATED) assert.equal(await connectionId(service, table), fresh);
          else assert.equal(await connectionId(service, table), t);
        } finally { await service.dispose(); }
      }

      const service = new MysqlService({ ...fixture.config, sessionControl: MODES.DEDICATED });
      try {
        await service.openSession('console-a', { readOnly: true });
        await service.begin({ sessionId: 'console-a' });
        const current = service.getSessionState('console-a').connectionId;
        const retained = service.applySessionControl(MODES.SINGLE_SHARED, 'keep');
        assert.equal(retained.state, 'retained');
        assert.equal(service.getSessionState('console-a').connectionId, current);
        assert.equal(service.getSessionState('console-a').inTransaction, true);
        const disconnected = service.applySessionControl(MODES.SINGLE_SHARED, 'disconnect');
        assert.equal(disconnected.disconnected.find(row => row.id === 'console-a').hadTransaction, true);
        assert.equal(service.getSessionControl(), MODES.SINGLE_SHARED);
        assert.equal(service.getSessionState('default').connected, false);
        await assert.rejects(service.query('SELECT 1', { sessionId: 'console-a' }), /Open this console session/);
        await service.openSession('default', { readOnly: true });
        assert.notEqual(service.getSessionState('default').connectionId, current);
      } finally { await service.dispose(); }
    } finally { await fixture.stop(); }
  }
});

class Tree { refresh() {} dispose() {} }

test('active saved source, its query console, and table editor share one owner where required', {
  skip: process.env.ROCKETBRAIN_DB_SERVICES_LIVE !== '1', timeout: 240000
}, async () => {
  const trace = step => {
    if (process.env.ROCKETBRAIN_SESSION_TRACE === '1') process.stderr.write('[session-control-live] ' + step + '\n');
  };
  for (const [engine, start] of [
    ['mariadb', () => require('../scripts/integration-db').startFixture()],
    ['mysql', () => require('../scripts/integration-mysql').startMysqlFixture()]
  ]) {
    trace(engine + ' fixture start');
    const fixture = await start();
    trace(engine + ' fixture ready');
    try {
      for (const mode of [MODES.SINGLE_SHARED, MODES.SHARED_INTROSPECTION]) {
        trace(engine + ' ' + mode + ' host start');
        const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'rocketbrain-session-mode-'));
        let workbench;
        try {
          const shell = workstation(folder, new Map());
          shell.context.extensionUri = shell.vscode.Uri.file(folder);
          shell.vscode.Uri.joinPath = (base, ...parts) => shell.vscode.Uri.file(path.join(base.fsPath, ...parts));
          const panels = [];
          shell.vscode.window.createWebviewPanel = () => {
            let closed;
            const panel = { visible: true,
              webview: { cspSource: 'vscode-resource:', asWebviewUri: uri => uri,
                postMessage: async () => true, onDidReceiveMessage: () => ({ dispose() {} }) },
              onDidDispose: listener => { closed = listener; return { dispose() {} }; },
              reveal() {}, dispose() { closed?.(); }
            };
            panels.push(panel);
            return panel;
          };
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
          trace(engine + ' ' + mode + ' host ready');
          const profileId = randomUUID();
          const config = identifyConnection({ ...fixture.config, sessionControl: mode },
            { id: profileId, name: engine + ' test', database: fixture.config.database,
              host: fixture.config.host, port: fixture.config.port, user: fixture.config.user,
              tls: { mode: 'disabled' } });
          await workbench.connectMysql(config);
          trace(engine + ' ' + mode + ' catalog connected');
          await shell.run('rocketbrain.openConsole');
          trace(engine + ' ' + mode + ' ordinary console opened first');
          const console = await workbench.openProfileConsole(config);
          trace(engine + ' ' + mode + ' profile console opened');
          const profileSession = workbench.profileSessionList().find(row => row.id === console.sessionId);
          assert.ok(profileSession, engine + ' ' + mode + ' profile console');
          assert.equal(profileSession.linkedEditors, 2, engine + ' ' + mode + ' shared editor bindings');
          assert.equal(profileSession.openEditors, 2, engine + ' ' + mode + ' visible shared editor tabs');
          const table = workbench.schema().find(row => row.kind === 'table' &&
            String(row.engine).toUpperCase() === 'INNODB');
          assert.ok(table, engine + ' needs an InnoDB fixture table');
          await shell.run('rocketbrain.openTable', table.name);
          trace(engine + ' ' + mode + ' table opened');
          const client = workbench.serviceClients().find(row => row.table === table.name);
          assert.ok(client, engine + ' ' + mode + ' table client: ' + JSON.stringify(
            workbench.results().map(row => ({ id: row.id, state: row.state, surface: row.surface,
              sessionId: row.sessionId, error: row.error,
              resultConnectionId: row.result?.state?.connectionId, hasEdit: Boolean(row.result?.edit) }))));
          assert.equal(client.session.connectionId, profileSession.connectionId, engine + ' ' + mode);
          assert.equal(profileSession.connectionId === workbench.introspectionSession().connectionId,
            mode === MODES.SINGLE_SHARED, engine + ' ' + mode + ' metadata owner');
          await shell.run('rocketbrain.beginTransaction');
          trace(engine + ' ' + mode + ' transaction begun');
          const dirty = workbench.profileSessionList().find(row => row.id === console.sessionId);
          assert.equal(dirty.inTransaction, true, engine + ' ' + mode);
          panels.at(-1).dispose();
          trace(engine + ' ' + mode + ' table panel disposed');
          await new Promise(resolve => setImmediate(resolve));
          const retained = workbench.profileSessionList().find(row => row.id === console.sessionId);
          assert.equal(retained.connectionId, dirty.connectionId, engine + ' ' + mode + ' table close');
          assert.equal(retained.inTransaction, true, engine + ' ' + mode + ' dirty transaction retained');
          await shell.run('rocketbrain.rollback');
          trace(engine + ' ' + mode + ' transaction rolled back');
        } finally {
          trace(engine + ' ' + mode + ' host disposal');
          await workbench?.dispose();
          const actual = await fs.realpath(folder);
          assert.equal(path.dirname(actual), await fs.realpath(os.tmpdir()));
          assert.match(path.basename(actual), /^rocketbrain-session-mode-/);
          await fs.rm(actual, { recursive: true, force: true });
        }
      }
    } finally { trace(engine + ' fixture stop'); await fixture.stop(); }
  }
});
