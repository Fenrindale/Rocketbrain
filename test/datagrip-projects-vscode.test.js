'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const { test } = require('node:test');
const { commands, validProjectName, registerDataGripProjects } = require('../src/db/datagrip-projects-vscode');

const root = path.resolve('DgProjectsFixture');
const project = path.join(root, 'existing');
const attached = path.join(root, 'attached');

function host({ folders = [], picks = [], dialogs = [], inputs = [], dataGrip = true } = {}) {
  const files = new Set([root, project, attached]);
  const state = new Map(), commandsRegistered = new Map();
  const calls = { opened: [], attached: [], created: [], pickTitles: [], errors: [], information: [] };
  const uri = value => ({ scheme: 'file', authority: '', query: '', fragment: '', fsPath: value,
    toString() { return 'file:///' + value.replaceAll('\\', '/'); } });
  const vscode = {
    Uri: { file: uri },
    workspace: {
      workspaceFolders: folders.map(value => ({ uri: uri(value), name: path.basename(value) })),
      updateWorkspaceFolders(start, remove, entry) {
        calls.attached.push({ start, remove, entry });
        this.workspaceFolders.push(entry);
        return true;
      }
    },
    window: {
      async showOpenDialog(options) {
        assert.equal(options.canSelectFolders, true);
        assert.equal(options.canSelectFiles, false);
        return dialogs.shift();
      },
      async showInputBox(options) {
        const value = inputs.shift();
        if (value !== undefined) assert.equal(options.validateInput(value), validProjectName(value) ? undefined :
          'Enter a valid project folder name.');
        return value;
      },
      async showQuickPick(items, options) {
        calls.pickTitles.push(options.title);
        const next = picks.shift();
        if (next === undefined) return;
        const item = items.find(value => value.mode === next || value.description === next || value.label === next);
        assert.ok(item, `${next} is unavailable from ${options.title}`);
        return item;
      },
      async showErrorMessage(message) { calls.errors.push(message); },
      async showInformationMessage(message) { calls.information.push(message); }
    },
    commands: {
      registerCommand(id, action) { commandsRegistered.set(id, action); return { dispose() { commandsRegistered.delete(id); } }; },
      async executeCommand(id, ...args) { calls.opened.push({ id, args }); }
    }
  };
  const context = { globalState: { get(key, fallback) { return state.get(key) ?? fallback; },
    async update(key, value) { state.set(key, value); } } };
  const fileSystem = {
    async stat(value) {
      if (!files.has(value)) throw Object.assign(Error('missing'), { code: 'ENOENT' });
      return { isDirectory: () => true };
    },
    async mkdir(value) {
      calls.created.push(value);
      if (files.has(value)) throw Object.assign(Error('exists'), { code: 'EEXIST' });
      files.add(value);
    }
  };
  const api = registerDataGripProjects(context, vscode, { fileSystem, isDataGripMode: () => dataGrip });
  return { api, context, vscode, uri, files, calls, commandsRegistered };
}

test('Open offers This Window and New Window with real vscode.openFolder placement', async () => {
  const current = host({ folders: [root], dialogs: [[{ scheme: 'file', fsPath: project, toString: () => project }]], picks: ['thisWindow'] });
  const first = await current.api.openProject();
  assert.equal(first.state, 'this-window');
  assert.deepEqual(current.calls.opened[0], { id: 'vscode.openFolder', args: [current.calls.opened[0].args[0], { forceNewWindow: false }] });
  assert.deepEqual(current.api.recentUris(), [project]);
  assert.equal(current.context.globalState.get('rocketbrain.desktop.lastMode'), 'datagrip');
  const separate = host({ folders: [root], dialogs: [[{ scheme: 'file', fsPath: project, toString: () => project }]], picks: ['newWindow'] });
  assert.equal((await separate.api.openProject()).state, 'new-window');
  assert.equal(separate.calls.opened[0].args[1].forceNewWindow, true);
});

test('Attach adds a workspace folder in the current window and does not list it as a separate recent project', async () => {
  const ui = host({ folders: [root], dialogs: [[{ scheme: 'file', fsPath: attached, toString: () => attached }]] });
  const result = await ui.api.attachDirectory();
  assert.equal(result.state, 'attached');
  assert.equal(ui.calls.attached.length, 1);
  assert.equal(ui.calls.attached[0].start, 1);
  assert.equal(ui.calls.attached[0].entry.uri.fsPath, attached);
  assert.deepEqual(ui.calls.opened, []);
  assert.deepEqual(ui.api.recentUris(), []);
  assert.equal((await ui.api.openProjectUri(ui.uri(attached), 'attach')).state, 'already-attached');
});

test('New Project creates one empty directory only after a valid location, name and placement', async () => {
  const cancelled = host({ folders: [root], dialogs: [[{ scheme: 'file', fsPath: root, toString: () => root }]],
    inputs: ['fresh'], picks: [] });
  assert.equal(await cancelled.api.newProject(), undefined);
  assert.deepEqual(cancelled.calls.created, []);
  const ui = host({ folders: [root], dialogs: [[{ scheme: 'file', fsPath: root, toString: () => root }]],
    inputs: ['fresh'], picks: ['newWindow'] });
  const result = await ui.api.newProject();
  assert.equal(result.state, 'new-window');
  assert.deepEqual(ui.calls.created, [path.join(root, 'fresh')]);
  assert.equal(ui.calls.opened[0].args[1].forceNewWindow, true);
  assert.deepEqual(ui.api.recentUris(), [path.join(root, 'fresh')]);
});

test('Recent Projects reuses the same placement flow and missing folders never open', async () => {
  const ui = host({ folders: [root], dialogs: [[{ scheme: 'file', fsPath: project, toString: () => project }]],
    picks: ['thisWindow', project, 'newWindow'] });
  await ui.api.openProject();
  const result = await ui.api.recentProjects();
  assert.equal(result.state, 'new-window');
  assert.deepEqual(ui.calls.pickTitles, ['Open Project', 'Recent Projects', 'Open Project']);
  assert.equal(ui.calls.opened.length, 2);
  await assert.rejects(ui.api.openProjectUri(ui.uri(path.join(root, 'missing')), 'newWindow'), /missing/);
  assert.equal(ui.calls.opened.length, 2);
});

test('invalid project names, duplicate names, remote paths and inactive mode fail without replacing a window', async () => {
  for (const name of ['..', 'CON', 'name.', 'x/y', 'x\\y', '']) assert.equal(validProjectName(name), false);
  const ui = host({ folders: [root], dialogs: [[{ scheme: 'file', fsPath: root, toString: () => root }]],
    inputs: ['existing'], picks: ['newWindow'] });
  await assert.rejects(ui.api.newProject(), /already exists/);
  assert.deepEqual(ui.calls.opened, []);
  await assert.rejects(ui.api.openProjectUri({ scheme: 'file', authority: 'remote', fsPath: project }, 'newWindow'), /local project/);
  const javaMode = host({ dataGrip: false });
  await assert.rejects(javaMode.api.openProjectUri(javaMode.uri(project), 'newWindow'), /DataGrip mode/);
  assert.deepEqual(javaMode.calls.opened, []);
});

test('commands are registered for integration and disposed cleanly', async () => {
  const ui = host();
  assert.deepEqual([...ui.commandsRegistered.keys()].sort(), Object.values(commands).sort());
  ui.api.dispose();
  assert.deepEqual([...ui.commandsRegistered], []);
});
