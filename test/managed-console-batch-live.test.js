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
const { startFixture } = require('../scripts/integration-db');

class Tree {
  onDidDraw() { return { dispose() {} }; }
  setScopes() {}
  constructor() { this.onDidChangeTreeData = () => ({ dispose() {} }); this.options = {}; this.viewMode = 'project'; }
  refresh() {} dispose() {} restoreState() {} setActivateCommand() {}
  getState() { return { scopes: [], fileNesting: {} }; }
  views() { return [{ id: 'project', label: 'Project' }]; }
  getChildren() { return []; }
}

test('managed batch stops on parameter cancellation and server failure; a console keeps its values', {
  skip: process.env.ROCKETBRAIN_MANAGED_CONSOLE_LIVE !== '1', timeout: 180000
}, async () => {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'rocketbrain-batch-stop-'));
  let fixture, api;
  try {
    fixture = await startFixture();
    const shell = workstation(folder, new Map());
    shell.vscode.window.createStatusBarItem = () => ({ show() {}, hide() {}, dispose() {} });
    shell.vscode.window.createTreeView = () => ({ visible: true, selection: [], activeItem: undefined,
      onDidChangeActiveItem: () => ({ dispose() {} }),
      onDidChangeVisibility: () => ({ dispose() {} }), dispose() {} });
    api = await registerDatabaseWorkbench(shell.context, shell.vscode, Tree, Tree, undefined, undefined,
      { desktop: true, sampleData: false });
    const profileId = randomUUID();
    const config = identifyConnection(fixture.config,
      { ...fixture.config, password: undefined, id: profileId, name: 'Owned batch stop' });
    const files = createManagedConsoleFiles({ scheme: 'file', fsPath: path.join(folder, 'global-storage') });
    const file = await files.createConsole(profileId);
    await fs.writeFile(file, 'SELECT 1;\n');
    const address = shell.vscode.Uri.file(file);
    await api.openProfileConsole(config, { fileUri: address.toString() });
    const document = await shell.vscode.workspace.openTextDocument(address);
    const editor = await shell.vscode.window.showTextDocument(document);
    const select = text => {
      document.text = text; document.version++;
      editor.selection = { isEmpty: false, start: 0, end: text.length, active: text.length };
    };
    let dialogOpens = 0;
    shell.vscode.commands.registerCommand('rocketbrain.desktop.parametersDialog', () => {
      dialogOpens++;
      return false;
    });

    select('SELECT :cancelled AS value; SELECT 2 AS value;');
    assert.equal(await shell.run('rocketbrain.runQuery'), undefined);
    assert.equal(dialogOpens, 1);
    assert.equal(api.results().length, 0, 'canceling the first statement must not run the second');

    select('SELECT definitely_missing_batch_column; SELECT 2 AS value;');
    assert.equal(await shell.run('rocketbrain.runQuery'), undefined);
    assert.equal(api.results().length, 1, 'server failure in the first statement must stop the batch');
    assert.match(api.results()[0].error, /column|field|unknown/i);

    select('SELECT :rb_mode_probe AS value;');
    editor.selection = { isEmpty: true, start: 5, end: 5, active: 5 };
    const review = await shell.run('rocketbrain.sql.inspectParameters', address);
    assert.deepEqual(review.rows.map(row => row.name), ['rb_mode_probe']);
    assert.equal(await shell.run('rocketbrain.sql.setParameterValue',
      { reviewId: review.reviewId, key: 'rb_mode_probe', value: "'kept'" }), true);
    assert.equal(await shell.run('rocketbrain.sql.confirmParameters', { reviewId: review.reviewId }), true);
    const given = await shell.run('rocketbrain.sql.inspectParameters', address);
    assert.deepEqual(given.rows.map(row => row.displayValue), ["'kept'"], 'the console keeps the value it was given');
    await shell.run('rocketbrain.sql.cancelParameters', { reviewId: given.reviewId });
    assert.equal(api.results().length, 1, 'a value alone runs nothing');

    select('SELECT :rb_mode_probe AS value;');
    editor.selection = { isEmpty: true, start: 5, end: 5, active: 5 };
    const displays = [];
    shell.vscode.commands.registerCommand('rocketbrain.desktop.parametersDialog', async request => {
      assert.equal(request.purpose, 'execute');
      const pending = await shell.run('rocketbrain.sql.inspectParameters', request);
      displays.push(pending.rows[0].displayValue);
      if (displays.length === 2) {
        await shell.run('rocketbrain.sql.cancelParameters', { reviewId: pending.reviewId });
        return false;
      }
      if (displays.length === 1) await shell.run('rocketbrain.sql.setParameterValue',
        { reviewId: pending.reviewId, key: 'rb_mode_probe', value: '42' });
      await shell.run('rocketbrain.sql.confirmParameters', { reviewId: pending.reviewId });
      return true;
    });
    const firstId = await shell.run('rocketbrain.runQuery');
    assert.deepEqual(api.results().find(row => row.id === firstId)?.result?.rows, [[42]]);
    const countAfterFirst = api.results().length;
    assert.equal(await shell.run('rocketbrain.runQuery'), undefined);
    assert.equal(api.results().length, countAfterFirst, 'Close must not run the SQL');
    const repeatedId = await shell.run('rocketbrain.runQuery');
    assert.deepEqual(api.results().find(row => row.id === repeatedId)?.result?.rows, [[42]]);
    assert.deepEqual(displays, ["'kept'", '42', '42']);
  } finally {
    await api?.dispose();
    await fixture?.stop();
    const actual = await fs.realpath(folder);
    assert.equal(path.dirname(actual), await fs.realpath(os.tmpdir()));
    assert.match(path.basename(actual), /^rocketbrain-batch-stop-/);
    await fs.rm(actual, { recursive: true, force: true });
  }
});
