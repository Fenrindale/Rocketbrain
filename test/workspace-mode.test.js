'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { registerWorkspaceMode } = require('../src/workspace-mode');

const modeKey = 'rocketbrain.workspaceMode';
const intellijCommand = 'rocketbrain.mode.intellij';
const datagripCommand = 'rocketbrain.mode.datagrip';
const allCommand = 'rocketbrain.mode.all';
const captureDesktopLayoutCommand = 'rocketbrain.desktop.captureCurrentLayout';

function host(state = new Map(), write = async (key, value) => state.set(key, value), global = new Map()) {
  const commands = new Map(), items = new Map(), calls = [];
  const context = {
    subscriptions: [],
    workspaceState: { get: key => state.get(key), update: write },
    globalState: { get: key => global.get(key), update: async (key, value) => global.set(key, value) }
  };
  const vscode = {
    StatusBarAlignment: { Left: 1 },
    window: {
      createStatusBarItem(id) {
        const item = { show() { this.visible = true; }, dispose() { items.delete(id); } };
        items.set(id, item);
        return item;
      }
    },
    commands: {
      registerCommand(id, handler) {
        commands.set(id, handler);
        return { dispose: () => commands.delete(id) };
      },
      async executeCommand(id, ...args) {
        if (commands.has(id)) return commands.get(id)(...args);
        calls.push([id, ...args]);
      }
    }
  };
  return { context, vscode, state, global, calls, items, run: vscode.commands.executeCommand };
}

test('status buttons select and focus each mode while restoring all tools from the palette', async () => {
  const h = host();
  await registerWorkspaceMode(h.context, h.vscode);
  const idea = h.items.get(intellijCommand);
  const dataGrip = h.items.get(datagripCommand);
  assert.equal(idea.visible, true);
  assert.equal(dataGrip.visible, true);
  assert.deepEqual(h.calls, [['setContext', modeKey, 'all']]);
  assert.match(idea.accessibilityInformation.label, /^Switch to IntelliJ IDEA/);

  await h.run(idea.command);
  assert.equal(idea.text, '$(check) IntelliJ IDEA');
  assert.match(idea.accessibilityInformation.label, /mode active/);
  assert.equal(h.state.get(modeKey), 'intellij');

  await h.run(dataGrip.command);
  assert.equal(dataGrip.text, '$(check) DataGrip');
  assert.doesNotMatch(idea.text, /\$\(check\)/);
  assert.equal(h.state.get(modeKey), 'datagrip');

  await h.run(allCommand);
  assert.equal(h.state.get(modeKey), 'all');
  assert.doesNotMatch(dataGrip.text, /\$\(check\)/);
  assert.deepEqual(h.calls, [
    ['setContext', modeKey, 'all'],
    ['setContext', modeKey, 'intellij'],
    ['rocketbrain.project.focus'],
    ['setContext', modeKey, 'datagrip'],
    ['rocketbrain.databases.focus'],
    ['setContext', modeKey, 'all']
  ]);
});

test('remembered modes are restored without moving focus and invalid values show all tools', async () => {
  for (const [saved, expected] of [['datagrip', 'datagrip'], ['unknown', 'all'], [['intellij'], 'all']]) {
    const h = host(new Map([[modeKey, saved]]));
    await registerWorkspaceMode(h.context, h.vscode);
    assert.deepEqual(h.calls, [['setContext', modeKey, expected]]);
    assert.equal(h.state.get(modeKey), saved);
  }
});

test('standalone mode buttons preserve the native workbench layout', async () => {
  const h = host();
  h.vscode.env = { appName: 'Rocketbrain' };
  await registerWorkspaceMode(h.context, h.vscode);
  assert.equal(h.items.size, 0);
  assert.deepEqual(h.calls, [['setContext', modeKey, 'intellij']]);

  await h.run(datagripCommand);
  assert.equal(h.state.get(modeKey), 'datagrip');
  await h.run(intellijCommand);
  assert.equal(h.state.get(modeKey), 'intellij');
  assert.deepEqual(h.calls, [
    ['setContext', modeKey, 'intellij'],
    [captureDesktopLayoutCommand],
    ['setContext', modeKey, 'datagrip'],
    [captureDesktopLayoutCommand],
    ['setContext', modeKey, 'intellij'],
  ]);
});

test('Desktop captures the displayed layout before changing its mode or saved workspace state', async () => {
  const state = new Map();
  let h;
  h = host(state, async (key, value) => {
    assert.deepEqual(h.calls.at(-1), [captureDesktopLayoutCommand]);
    state.set(key, value);
  });
  h.vscode.env = { appName: 'Rocketbrain' };
  await registerWorkspaceMode(h.context, h.vscode);
  await h.run(datagripCommand);
  assert.deepEqual(h.calls.slice(-2), [
    [captureDesktopLayoutCommand], ['setContext', modeKey, 'datagrip']
  ]);
  assert.equal(state.get(modeKey), 'datagrip');
});

test('Desktop mode still opens when the workbench capture command has not registered yet', async () => {
  const h = host();
  h.vscode.env = { appName: 'Rocketbrain' };
  const execute = h.vscode.commands.executeCommand;
  h.vscode.commands.executeCommand = (id, ...args) => id === captureDesktopLayoutCommand
    ? Promise.reject(new Error(`command '${id}' not found`)) : execute(id, ...args);
  await registerWorkspaceMode(h.context, h.vscode);
  await h.run(datagripCommand);
  assert.equal(h.state.get(modeKey), 'datagrip');
  assert.deepEqual(h.calls.at(-1), ['setContext', modeKey, 'datagrip']);
});

test('Desktop does not switch modes if layout capture fails after registration', async () => {
  const h = host();
  h.vscode.env = { appName: 'Rocketbrain' };
  const execute = h.vscode.commands.executeCommand;
  h.vscode.commands.executeCommand = (id, ...args) => id === captureDesktopLayoutCommand
    ? Promise.reject(new Error('Layout capture failed')) : execute(id, ...args);
  await registerWorkspaceMode(h.context, h.vscode);
  await assert.rejects(h.run(datagripCommand), /Layout capture failed/);
  assert.equal(h.state.has(modeKey), false);
  assert.deepEqual(h.calls, [['setContext', modeKey, 'intellij']]);
});

test('standalone restores saved workspace modes', async () => {
  const h = host(new Map([[modeKey, 'datagrip']]));
  h.vscode.env = { appName: 'Rocketbrain Desktop' };
  await registerWorkspaceMode(h.context, h.vscode);
  assert.equal(h.items.size, 0);
  assert.deepEqual(h.calls, [['setContext', modeKey, 'datagrip']]);
});

test('a newly opened Desktop project inherits the last product mode while a saved project keeps its own mode', async () => {
  const global = new Map();
  const current = host(new Map(), undefined, global);
  current.vscode.env = { appName: 'Rocketbrain' };
  await registerWorkspaceMode(current.context, current.vscode);
  await current.run(datagripCommand);
  assert.equal(global.get('rocketbrain.desktop.lastMode'), 'datagrip');

  const newProject = host(new Map(), undefined, global);
  newProject.vscode.env = { appName: 'Rocketbrain' };
  await registerWorkspaceMode(newProject.context, newProject.vscode);
  assert.deepEqual(newProject.calls, [['setContext', modeKey, 'datagrip']]);

  const savedJavaProject = host(new Map([[modeKey, 'intellij']]), undefined, global);
  savedJavaProject.vscode.env = { appName: 'Rocketbrain' };
  await registerWorkspaceMode(savedJavaProject.context, savedJavaProject.vscode);
  assert.deepEqual(savedJavaProject.calls, [['setContext', modeKey, 'intellij']]);
});

test('the focused Desktop profile falls back from a legacy all-tools workspace', async () => {
  const h = host(new Map([[modeKey, 'all']]));
  h.vscode.env = { appName: 'Rocketbrain' };
  await registerWorkspaceMode(h.context, h.vscode, undefined, { showAllTools: false });
  assert.deepEqual(h.calls, [['setContext', modeKey, 'intellij']]);
  assert.equal(h.state.get(modeKey), 'all');
  await h.run(allCommand);
  assert.deepEqual(h.calls.at(-1), [allCommand]);
  await h.run(datagripCommand);
  assert.equal(h.state.get(modeKey), 'datagrip');
});

test('rapid selections and a failed workspace write do not overwrite the latest mode', async () => {
  const state = new Map();
  const writes = [];
  const h = host(state, async (key, value) => {
    writes.push(value);
    if (writes.length === 1) throw new Error('Workspace write failed');
    state.set(key, value);
  });
  await registerWorkspaceMode(h.context, h.vscode);
  const failed = h.run(intellijCommand);
  const next = h.run(datagripCommand);
  const final = h.run(intellijCommand);
  await assert.rejects(failed, /Workspace write failed/);
  await Promise.all([next, final]);
  assert.deepEqual(writes, ['intellij', 'datagrip', 'intellij']);
  assert.equal(state.get(modeKey), 'intellij');
  assert.equal(h.items.get(intellijCommand).text, '$(check) IntelliJ IDEA');
  assert.equal(h.items.get(datagripCommand).text, '$(database) DataGrip');
});
