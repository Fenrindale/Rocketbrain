'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { registerCacheRecovery } = require('../src/java/cache-recovery-vscode');

function harness(mode = 'intellij') {
  const handlers = new Map(), calls = [];
  const answers = { information: [], warning: [], pick: [], error: [] };
  const vscode = {
    ProgressLocation: { Notification: 1 },
    workspace: { isTrusted: true, workspaceFolders: [{ uri: { scheme: 'file' } }],
      getWorkspaceFolder: uri => uri?.scheme === 'file' ? {} : undefined },
    commands: {
      registerCommand(id, handler) { handlers.set(id, handler); return { dispose() { handlers.delete(id); } }; },
      async executeCommand(id) { calls.push(id); return undefined; }
    },
    window: {
      withProgress(_, action) { return action({}, { isCancellationRequested: false }); },
      showInformationMessage: async () => answers.information.shift(),
      showWarningMessage: async () => answers.warning.shift(),
      showErrorMessage: async () => answers.error.shift(),
      showQuickPick: async rows => answers.pick.shift() === 'first' ? rows[0] : undefined
    }
  };
  const java = {
    getState: () => ({ state: 'running' }),
    workspaceIndex: {
      review: async () => { calls.push('review-index'); return { id: 'reviewed', projects: [{}], inputFiles: 2 }; },
      apply: async id => { assert.equal(id, 'reviewed'); calls.push('apply-index'); }
    },
    workbench: {
      refresh: async () => { calls.push('refresh-java'); },
      getSnapshot: () => ({ projects: [{ name: 'sample', tool: 'maven', uri: 'file:///sample', root: 'sample' }] }),
      resyncProject: async options => { assert.equal(options.projectUri, 'file:///sample'); calls.push('resync'); }
    }
  };
  const service = registerCacheRecovery({}, vscode, { java, getMode: () => mode });
  return { handlers, calls, answers, vscode, java, service };
}

test('Repair IDE only advances after each chosen step and reuses a reviewed index plan', async () => {
  const app = harness();
  app.answers.information.push('Rescan Project Indexes', 'Re-sync Project', 'Everything Works Now');
  app.answers.warning.push('Rebuild Index');
  app.answers.pick.push('first');
  const result = await app.handlers.get('rocketbrain.recovery.repairIde')();
  assert.equal(result.status, 'completed');
  assert.deepEqual(app.calls, ['workbench.files.action.refreshFilesExplorer', 'refresh-java',
    'review-index', 'apply-index', 'resync']);
  app.service.dispose();
  assert.equal(app.handlers.size, 0);
});

test('dismissal and declined index review leave the existing index intact', async () => {
  const app = harness();
  app.answers.information.push('Rescan Project Indexes');
  app.answers.warning.push(undefined);
  const result = await app.handlers.get('rocketbrain.recovery.repairIde')();
  assert.equal(result.status, 'cancelled');
  assert.ok(app.calls.includes('review-index'));
  assert.ok(!app.calls.includes('apply-index'));
  assert.ok(!app.calls.includes('resync'));
});

test('Just Restart is separate from the reviewed index rebuild command', async () => {
  const app = harness();
  app.answers.warning.push(undefined);
  const declined = await app.handlers.get('rocketbrain.recovery.rebuildAndRestart')();
  assert.equal(declined.status, 'cancelled');
  assert.ok(!app.calls.includes('workbench.action.reloadWindow'));
  app.answers.warning.push('Rebuild Index');
  const completed = await app.handlers.get('rocketbrain.recovery.rebuildAndRestart')();
  assert.equal(completed.status, 'completed');
  assert.deepEqual(app.calls.slice(-3), ['review-index', 'apply-index', 'workbench.action.reloadWindow']);
});

test('file action refuses a stale or non-project selection before showing recovery', async () => {
  const app = harness();
  const result = await app.handlers.get('rocketbrain.recovery.repairFile')({ resourceUri: { scheme: 'untitled' } });
  assert.equal(result.status, 'failed');
  assert.deepEqual(app.calls, []);
});

test('database mode cannot start Java recovery and a failed refresh can be retried', async () => {
  const database = harness('datagrip');
  const rejected = await database.handlers.get('rocketbrain.recovery.repairIde')();
  assert.equal(rejected.status, 'failed');
  assert.deepEqual(database.calls, []);
  const java = harness();
  let attempts = 0;
  java.java.workbench.refresh = async () => { attempts++;
    if (attempts === 1) throw Error('Temporary Java metadata failure'); };
  java.answers.error.push('Retry');
  java.answers.information.push('Everything Works Now');
  const result = await java.handlers.get('rocketbrain.recovery.repairIde')();
  assert.equal(result.status, 'completed');
  assert.equal(attempts, 2);
  assert.ok(!java.calls.includes('apply-index'));
});
