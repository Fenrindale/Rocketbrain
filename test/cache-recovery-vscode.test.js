'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { registerCacheRecovery } = require('../src/java/cache-recovery-vscode');

function harness(mode = 'intellij', more = {}) {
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
  const service = registerCacheRecovery({}, vscode, { java, getMode: () => mode, ...more });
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

test('Repair IDE on File reads the project again at once and offers the second step of Repair IDE', async () => {
  const app = harness();
  const file = { resourceUri: { scheme: 'file', fsPath: 'C:/work/src/demo/App.java' } };
  app.answers.information.push('Everything Works Now');
  assert.equal((await app.handlers.get('rocketbrain.recovery.repairFile')(file)).status, 'completed');
  assert.deepEqual(app.calls, ['workbench.files.action.refreshFilesExplorer', 'refresh-java']);
  app.calls.length = 0;
  app.answers.information.push('Rescan Project Indexes', undefined);
  app.answers.warning.push('Rebuild Index');
  assert.equal((await app.handlers.get('rocketbrain.recovery.repairFile')(file)).status, 'dismissed');
  assert.deepEqual(app.calls, ['workbench.files.action.refreshFilesExplorer', 'refresh-java', 'review-index', 'apply-index']);
});

test('the Project view rows of a file and a folder have Repair IDE on File', () => {
  const { createWorkbench } = require('./support/desktop-workbench-harness.js');
  const workbench = createWorkbench('intellij', false, 1, [], { externalCommands: { 'rocketbrain.recovery.repairFile': () => undefined } });
  const title = item => item.command?.title ?? (typeof item.title === 'string' ? item.title : item.title?.value);
  for (const viewItem of ['rocketbrain.project.file', 'rocketbrain.project.directory.mark-plain']) {
    const context = { getValue: key => ({ view: 'rocketbrain.project', viewItem })[key] ?? workbench.contextValue(key) };
    const row = workbench.menuRegistry.getMenuItems('view-item-context').filter(item => !item.when || item.when.evaluate(context)).find(item => title(item) === 'Repair IDE on File');
    assert.equal(row.command.id, 'rocketbrain.recovery.repairFile');
    assert.ok(!row.command.precondition || row.command.precondition.evaluate(context));
  }
});

test('in DataGrip mode Repair IDE on File reads the file again in the Files window, and Rescan reads the SQL files again', async () => {
  let refreshed = 0;
  const app = harness('datagrip', { refreshFiles: () => { refreshed++; } });
  const file = { resourceUri: { scheme: 'file', fsPath: 'C:/work/sql/notes.sql' } };
  const messages = [];
  const shown = app.vscode.window.showInformationMessage;
  app.vscode.window.showInformationMessage = async (message, ...rows) => { messages.push([message, ...rows]); return shown(); };
  app.answers.information.push('Everything Works Now');
  assert.equal((await app.handlers.get('rocketbrain.recovery.repairFile')(file)).status, 'completed');
  assert.equal(refreshed, 1);
  assert.deepEqual(app.calls, [], 'nothing of the Java engine runs');
  assert.deepEqual(messages, [['Repair IDE: step 1 is done. The chosen file was read again.', 'Everything Works Now', 'Rescan Project Indexes']]);
  app.answers.information.push('Rescan Project Indexes', 'Everything Works Now');
  assert.equal((await app.handlers.get('rocketbrain.recovery.repairFile')(file)).status, 'completed');
  assert.equal(refreshed, 2);
  assert.deepEqual(app.calls, ['rocketbrain.db.projectAnalysis.restart']);
  assert.deepEqual(messages.at(-1), ['Repair IDE: the SQL files of the project were read again. Check the problem again.', 'Everything Works Now']);
  const refused = await app.handlers.get('rocketbrain.recovery.repairFile')({ resourceUri: { scheme: 'untitled' } });
  assert.equal(refused.status, 'failed');
  assert.equal(refreshed, 2);
});

test('the Files window rows of a file and a folder in DataGrip mode have Repair IDE on File', () => {
  const fs = require('node:fs'), path = require('node:path');
  const source = fs.readFileSync(path.join(__dirname, '../desktop/workbench/rocketbrainTitlebarMenu.ts'), 'utf8');
  const start = source.indexOf('export const datagripContextMenuSpec'), line = source.slice(start, source.indexOf('\n', start));
  const spec = JSON.parse(line.slice(line.indexOf(' = [') + 3).replace(/;\s*$/u, ''));
  for (const place of ['files-file', 'files-directory']) {
    const row = spec.find(item => item.place === place).items.find(item => item !== '-' && item.t === 'Repair IDE on File');
    assert.deepEqual(row, { t: 'Repair IDE on File', c: 'rocketbrain.recovery.repairFile' }, place);
  }
  // That the refresh reaches the Files window is checked on the bundle below.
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

// 0.405.0 installed check: Repair IDE on File in the Files window failed with "dataGripFiles is not defined". The closure named the
// Files window, which extension.js makes later inside the try block of the database part, out of the closure's reach; the bundle of
// the extension gave that declaration another name and left the closure's name unbound (docs/desktop-04060-compare-file-with-editor.md).
test('the extension as bundled hands Repair IDE on File a refresh that reaches the Files window', () => {
  const { buildSync } = require('esbuild');
  const path = require('node:path');
  const text = buildSync({ entryPoints: [path.join(__dirname, '..', 'src', 'extension.js')], bundle: true, platform: 'node', format: 'cjs', write: false,
    external: ['vscode', '*.node'], logLevel: 'silent' }).outputFiles[0].text;
  const call = /refreshFiles: \(\) => (\w+)\(\)/u.exec(text)?.[1];
  const files = /const (\w+) = require_datagrip_files_vscode\(\)\.registerDataGripFiles\(/u.exec(text)?.[1];
  assert.ok(call && files, 'the refresh and the Files window are in the bundle');
  assert.match(text, new RegExp(`let ${call} = \\(\\) => void 0;`, 'u'), 'the refresh is declared where the closure sees it');
  assert.match(text, new RegExp(`\\b${call} = \\(\\) => ${files}\\.refresh\\(\\);`, 'u'), 'and set to the Files window once it is made');
});
