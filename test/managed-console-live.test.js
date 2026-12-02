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

test('managed SQL file keeps its source across live MySQL/MariaDB sessions and a workbench restart', {
  skip: process.env.ROCKETBRAIN_MANAGED_CONSOLE_LIVE !== '1', timeout: 240000
}, async () => {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'rocketbrain-managed-console-live-'));
  const engines = [
    ['mariadb', () => require('../scripts/integration-db').startFixture()],
    ['mysql', () => require('../scripts/integration-mysql').startMysqlFixture()]
  ];
  try {
    for (const [engine, start] of engines) {
      const fixture = await start();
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
          const opened = await shell.api.openProfileConsole(config, { fileUri: address.toString() });
          const document = await shell.vscode.workspace.openTextDocument(address);
          assert.equal(shell.api.isProfileSql(document), true);
          assert.equal(shell.api.managedConsoleSession(address).sessionId, opened.sessionId);
          const connectionId = shell.api.sessions().find(row => row.id === opened.sessionId)?.connectionId;
          assert.ok(connectionId);
          await shell.vscode.window.showTextDocument(document);
          const resultId = await shell.run('rocketbrain.runQuery');
          const result = shell.api.results().find(row => row.id === resultId);
          assert.ok(result?.result, result?.error || 'Expected a result from the owned database.');
          assert.equal(result.sessionId, opened.sessionId);
          assert.deepEqual(result.result.rows, [[fixture.config.database]]);
          shell.close(document);
          assert.equal((await shell.api.releaseManagedConsoleFile(address)).state, 'released');
          assert.equal(await fs.readFile(file, 'utf8'), 'SELECT DATABASE() AS current_schema;\n');
          return connectionId;
        }
        first = await open();
        const oldId = await run(first);
        await first.api.dispose();
        second = await open();
        const newId = await run(second);
        assert.notEqual(newId, oldId);
      } finally {
        await second?.api.dispose();
        await first?.api.dispose();
        await fixture.stop();
      }
    }
  } finally {
    const actual = await fs.realpath(folder);
    assert.equal(path.dirname(actual), await fs.realpath(os.tmpdir()));
    assert.match(path.basename(actual), /^rocketbrain-managed-console-live-/);
    await fs.rm(actual, { recursive: true, force: true });
  }
});
