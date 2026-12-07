'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { test } = require('node:test');
const { registerDatabaseWorkbench } = require('../src/database-workbench');
const { identifyConnection } = require('../src/db/connection-security');
const { createManagedConsoleFiles } = require('../src/db/managed-console-files');
const { workstation } = require('./sql-file-profiles-host');

class Tree { refresh() {} dispose() {} }

const engines = [
  ['mariadb', () => require('../scripts/integration-db').startFixture()],
  ['mysql', () => require('../scripts/integration-mysql').startMysqlFixture()]
];
async function trace(engine, stage) {
  if (process.env.ROCKETBRAIN_MANAGED_TRACE_PATH) await fs.appendFile(
    process.env.ROCKETBRAIN_MANAGED_TRACE_PATH,
    `${new Date().toISOString()} ${engine} ${stage}\n`);
}

for (const [engine, start] of engines) test(`managed SQL file opens in ${engine} and survives a workbench restart`, {
  skip: process.env.ROCKETBRAIN_MANAGED_CONSOLE_LIVE !== '1', timeout: 360000
}, async () => {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'rocketbrain-managed-console-live-'));
  try {
      await trace(engine, 'fixture-start');
      const fixture = await start();
      await trace(engine, 'fixture-ready');
      const values = new Map();
      let first, second;
      try {
        const profileId = randomUUID();
        const config = identifyConnection(fixture.config,
          { ...fixture.config, password: undefined, id: profileId, name: 'Owned ' + engine });
        const storage = { scheme: 'file', fsPath: path.join(folder, 'global-storage') };
        const files = createManagedConsoleFiles(storage);
        const file = await files.createConsole(profileId);
        await fs.writeFile(file, 'SELECT DATABASE() AS current_schema;\n');
        async function open() {
          const shell = workstation(folder, values);
          const api = await registerDatabaseWorkbench(shell.context, shell.vscode, Tree, Tree);
          return { ...shell, api };
        }
        async function run(shell) {
          const address = shell.vscode.Uri.file(file);
          await trace(engine, 'console-open-start');
          const opened = await shell.api.openProfileConsole(config,
            { fileUri: address.toString(), right: true, preview: true });
          await trace(engine, 'console-opened');
          assert.equal(shell.shownOptions.at(-1).viewColumn, shell.vscode.ViewColumn.Beside);
          assert.equal(shell.shownOptions.at(-1).preview, true);
          await shell.api.revealProfileSession({ sessionId: opened.sessionId, profileId, right: true });
          assert.equal(shell.shownOptions.at(-1).viewColumn, shell.vscode.ViewColumn.Beside);
          const document = await shell.vscode.workspace.openTextDocument(address);
          assert.equal(shell.api.isProfileSql(document), true);
          assert.equal(shell.api.managedConsoleSession(address).sessionId, opened.sessionId);
          const connectionId = shell.api.sessions().find(row => row.id === opened.sessionId)?.connectionId;
          assert.ok(connectionId);
          await shell.vscode.window.showTextDocument(document);
          const resultId = await shell.run('rocketbrain.runQuery');
          await trace(engine, 'query-returned');
          const result = shell.api.results().find(row => row.id === resultId);
          assert.ok(result?.result, result?.error || 'Expected a result from the owned database.');
          assert.equal(result.sessionId, opened.sessionId);
          assert.deepEqual(result.result.rows, [[fixture.config.database]]);
          const auto = await shell.run('rocketbrain.consoleToolbar.transactionState');
          assert.equal(auto.id, opened.sessionId);
          assert.equal(auto.autocommit, true);
          assert.equal(auto.transactionIsolationSelection, 'database-default');
          const manual = await shell.run('rocketbrain.consoleToolbar.setAutocommit',
            { observed: auto, enabled: false });
          assert.equal(manual.autocommit, false);
          const manualObserved = await shell.run('rocketbrain.consoleToolbar.transactionState');
          const restored = await shell.run('rocketbrain.consoleToolbar.setAutocommit',
            { observed: manualObserved, enabled: true });
          assert.equal(restored.autocommit, true);
          const beforeIsolation = await shell.run('rocketbrain.consoleToolbar.transactionState');
          const committed = await shell.run('rocketbrain.consoleToolbar.setIsolation',
            { observed: beforeIsolation, level: 'READ COMMITTED' });
          assert.equal(committed.transactionIsolation, 'READ COMMITTED');
          assert.equal(committed.transactionIsolationSelection, 'explicit');
          const beforeDefault = await shell.run('rocketbrain.consoleToolbar.transactionState');
          const defaulted = await shell.run('rocketbrain.consoleToolbar.setIsolation',
            { observed: beforeDefault, level: 'DATABASE DEFAULT' });
          assert.ok(['READ UNCOMMITTED', 'READ COMMITTED', 'REPEATABLE READ', 'SERIALIZABLE']
            .includes(defaulted.transactionIsolation));
          assert.equal(defaulted.transactionIsolationSelection, 'database-default');
          const staleMenu = await shell.run('rocketbrain.consoleToolbar.transactionState');
          await shell.run('rocketbrain.reconnectSession');
          const reconnected = await shell.run('rocketbrain.consoleToolbar.transactionState');
          assert.notEqual(reconnected.connectionId, staleMenu.connectionId);
          assert.equal(reconnected.transactionIsolationSelection, 'database-default');
          assert.equal(await shell.run('rocketbrain.consoleToolbar.setAutocommit',
            { observed: staleMenu, enabled: false }), undefined);
          assert.equal((await shell.run('rocketbrain.consoleToolbar.transactionState')).autocommit, true,
            'a menu opened on the old connection cannot change the replacement');
          shell.close(document);
          assert.equal((await shell.api.releaseManagedConsoleFile(address)).state, 'released');
          assert.equal(await fs.readFile(file, 'utf8'), 'SELECT DATABASE() AS current_schema;\n');
          return connectionId;
        }
        first = await open();
        const oldId = await run(first);
        await first.api.dispose();
        await trace(engine, 'first-disposed');
        second = await open();
        const newId = await run(second);
        assert.notEqual(newId, oldId);
        await trace(engine, 'second-verified');
      } finally {
        await second?.api.dispose();
        await first?.api.dispose();
        await fixture.stop();
        await trace(engine, 'fixture-stopped');
      }
  } finally {
    const actual = await fs.realpath(folder);
    assert.equal(path.dirname(actual), await fs.realpath(os.tmpdir()));
    assert.match(path.basename(actual), /^rocketbrain-managed-console-live-/);
    await fs.rm(actual, { recursive: true, force: true });
  }
});
