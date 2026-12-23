'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { registerDataGripProjectAnalysis } = require('../src/db/project-analysis-vscode');
const manifest = require('../package.json');

class EventEmitter {
  constructor() { this.handlers = new Set(); this.event = handler => {
    this.handlers.add(handler); return { dispose: () => this.handlers.delete(handler) };
  }; }
  fire(value) { for (const handler of this.handlers) handler(value); }
  dispose() { this.handlers.clear(); }
}
const uri = fsPath => ({ scheme: 'file', authority: '', fsPath,
  toString: () => `file:${fsPath}` });
function fixture(root, store, mode = { current: 'datagrip' }) {
  const commands = new Map(), errors = [], status = { shown: false,
    show() { this.shown = true; }, hide() { this.shown = false; }, dispose() {} };
  const fileChanges = new EventEmitter();
  const context = { workspaceState: { get(key) { return store.get(key); },
    async update(key, value) { store.set(key, value); } } };
  const vscode = {
    EventEmitter, StatusBarAlignment: { Right: 2 },
    window: { createStatusBarItem() { return status; },
      async showErrorMessage(message) { errors.push(message); } },
    workspace: { isTrusted: true, workspaceFolders: [{ uri: uri(root), name: 'project' }],
      onDidCreateFiles: fileChanges.event },
    commands: { registerCommand(id, action) { commands.set(id, action);
      return { dispose: () => commands.delete(id) }; },
    async executeCommand(id) { if (id === 'workbench.action.reloadWindow') return true;
      return commands.get(id)?.(); } }
  };
  const api = registerDataGripProjectAnalysis(context, vscode, { getMode: () => mode.current });
  return { api, commands, errors, status, context, vscode, fileChanges, mode };
}

test('DataGrip project analysis indexes real SQL files, persists Files exclusions, and keeps source paths out of status', async t => {
  const base = await fs.mkdtemp(path.join(os.tmpdir(), 'rb-dg-analysis-'));
  const root = path.join(base, 'project'), nested = path.join(root, 'nested');
  await fs.mkdir(nested, { recursive: true });
  await fs.mkdir(path.join(root, '.git'));
  await fs.writeFile(path.join(root, 'first.sql'), 'SELECT 1; SELECT 2;');
  await fs.writeFile(path.join(nested, 'second.ddl'), 'CREATE TABLE sample(id INT);');
  await fs.writeFile(path.join(root, '.git', 'hidden.sql'), 'SELECT private_token;');
  t.after(async () => {
    assert.equal(await fs.realpath(path.dirname(base)), await fs.realpath(os.tmpdir()));
    assert.match(path.basename(base), /^rb-dg-analysis-/);
    await fs.rm(base, { recursive: true, force: true });
  });
  const store = new Map();
  const first = fixture(root, store);
  try {
    const completed = await first.commands.get('rocketbrain.db.projectAnalysis.restart')();
    assert.equal(completed.phase, 'ready');
    assert.deepEqual([completed.files, completed.analyzedFiles, completed.statements], [2, 2, 3]);
    assert.equal(first.api.sourceIndex().size, 2);
    assert.equal(first.status.shown, false);
    assert.equal(first.status.command, 'rocketbrain.desktop.projectAnalysisDialog');
    assert.doesNotMatch(JSON.stringify(first.api.snapshot()), /private_token|first\.sql/);
    await first.commands.get('rocketbrain.db.projectAnalysis.excludeFolder')(uri(nested));
    const afterExclusion = await first.commands.get('rocketbrain.db.projectAnalysis.restart')();
    assert.deepEqual([afterExclusion.files, afterExclusion.statements], [1, 2]);
    assert.equal(first.api.exclusionState(nested), 'folder');
    assert.equal(first.api.isExcluded(path.join(nested, 'second.ddl')), true);
    const savedFolders = store.get('rocketbrain.datagripProjectAnalysis.exclusions.v1').folders;
    assert.equal(savedFolders.length, 1);
    assert.ok(path.isAbsolute(savedFolders[0]));
    assert.equal(first.api.exclusionState(savedFolders[0]), 'folder');
  } finally { first.api.dispose(); }
  const restored = fixture(root, store);
  try {
    const result = await restored.commands.get('rocketbrain.db.projectAnalysis.restart')();
    assert.equal(result.files, 1);
    await restored.commands.get('rocketbrain.db.projectAnalysis.includeFolder')(uri(nested));
    const included = await restored.commands.get('rocketbrain.db.projectAnalysis.restart')();
    assert.equal(included.files, 2);
    const outside = path.join(base, 'outside.sql');
    await fs.writeFile(outside, 'SELECT 9;');
    await restored.commands.get('rocketbrain.db.projectAnalysis.excludeFile')(uri(outside));
    assert.equal(restored.errors.length, 1);
    assert.equal(restored.api.isExcluded(outside), false);
  } finally { restored.api.dispose(); }
});

test('DataGrip folder exclusion and restore are exposed in the Files context menu', () => {
  const menu = manifest.contributes.menus['view/item/context'];
  // A row may name its item, or match it with a pattern (a file whose file type is overridden says ".typed",
  // docs/desktop-04030-files-override-file-type.md).
  const matches = (when, item) => when.includes(`viewItem == ${item}`) ||
    [...when.matchAll(/viewItem =~ \/((?:[^/\\]|\\.)+)\//gu)].some(([, pattern]) => new RegExp(pattern, 'u').test(item));
  const has = (command, viewItem) => menu.some(row => row.command === command && matches(row.when, `rocketbrain.dbFiles.${viewItem}`));
  assert.equal(has('rocketbrain.db.projectAnalysis.excludeFolder', 'directory'), true);
  assert.equal(has('rocketbrain.db.projectAnalysis.includeFolder', 'excludedDirectory'), true);
  assert.equal(has('rocketbrain.db.projectAnalysis.excludeFile', 'file'), true);
  assert.equal(has('rocketbrain.db.projectAnalysis.includeFile', 'excludedFile'), true);
});

test('file changes while Java mode is open are analyzed when DataGrip mode returns', async t => {
  const base = await fs.mkdtemp(path.join(os.tmpdir(), 'rb-dg-analysis-mode-'));
  t.after(async () => {
    assert.equal(await fs.realpath(path.dirname(base)), await fs.realpath(os.tmpdir()));
    assert.match(path.basename(base), /^rb-dg-analysis-mode-/);
    await fs.rm(base, { recursive: true, force: true });
  });
  await fs.writeFile(path.join(base, 'one.sql'), 'SELECT 1;');
  const host = fixture(base, new Map());
  try {
    await host.commands.get('rocketbrain.db.projectAnalysis.restart')();
    assert.equal(host.api.snapshot().files, 1);
    host.mode.current = 'intellij';
    host.api.refreshMode();
    await fs.writeFile(path.join(base, 'two.sql'), 'SELECT 2;');
    // The editor gives the addresses themselves (vscode.d.ts, FileCreateEvent).
    host.fileChanges.fire({ files: [uri(path.join(base, 'two.sql'))] });
    host.mode.current = 'datagrip';
    host.api.refreshMode();
    await new Promise(resolve => setTimeout(resolve, 510));
    assert.equal(host.api.snapshot().phase, 'ready');
    assert.equal(host.api.snapshot().files, 2);
  } finally { host.api.dispose(); }
});
