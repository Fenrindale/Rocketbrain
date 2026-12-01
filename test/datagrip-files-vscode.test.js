'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const { test } = require('node:test');
const { commands, viewId, registerDataGripFiles } = require('../src/db/datagrip-files-vscode');

class EventEmitter {
  constructor() { this.handlers = new Set(); this.event = handler => { this.handlers.add(handler); return { dispose: () => this.handlers.delete(handler) }; }; }
  fire() { for (const handler of this.handlers) handler(); }
  dispose() { this.handlers.clear(); }
}
class TreeItem {
  constructor(label, collapsibleState) { this.label = label; this.collapsibleState = collapsibleState; }
}

function host({ select = 'SQL', profiles = [{ id: 'profile-1', revision: 1, profile: { name: 'Local', database: 'app' } }],
  sessions = [{ id: 'session-1', profileId: 'profile-1', connected: true }] } = {}) {
  const root = path.resolve('DataGripFilesFixture'), attached = path.join(root, 'shared'), storage = path.resolve('DataGripStorageFixture');
  const scratch = path.join(storage, 'scratches');
  const uri = fsPath => ({ scheme: 'file', fsPath, toString: () => fsPath });
  const entries = new Map([
    [root, [['queries', 2], ['notes.sql', 1]]],
    [attached, [['extra.sql', 1]]],
    [path.join(root, 'queries'), [['monthly.sql', 1]]],
    [scratch, [['old.sql', 1]]]
  ]);
  const calls = { view: [], created: [], written: [], shown: [], executed: [], errors: [], picks: [] };
  const commandsRegistered = new Map();
  let selected = select;
  const vscode = {
    EventEmitter, TreeItem, TreeItemCollapsibleState: { None: 0, Collapsed: 1, Expanded: 2 }, FileType: { File: 1, Directory: 2 },
    Uri: { joinPath(base, ...parts) { return uri(path.join(base.fsPath, ...parts)); } },
    workspace: {
      isTrusted: true,
      workspaceFolders: [{ uri: uri(root), name: 'project' }, { uri: uri(attached), name: 'shared' }],
      fs: {
        async readDirectory(folder) {
          if (!entries.has(folder.fsPath)) throw Object.assign(Error('missing'), { code: 'FileNotFound' });
          return entries.get(folder.fsPath);
        },
        async createDirectory(folder) { calls.created.push(folder.fsPath); entries.set(folder.fsPath, entries.get(folder.fsPath) || []); },
        async writeFile(file) {
          calls.written.push(file.fsPath);
          const parent = path.dirname(file.fsPath);
          entries.get(parent).push([path.basename(file.fsPath), 1]);
        }
      }
    },
    window: {
      registerTreeDataProvider(id, provider) { calls.view.push({ id, provider }); return { dispose() {} }; },
      async showQuickPick(items, options) {
        calls.picks.push(options.title);
        return items.find(item => item.label === selected);
      },
      async showTextDocument(document) { calls.shown.push(document); },
      async showErrorMessage(message) { calls.errors.push(message); }
    },
    commands: {
      registerCommand(id, action) { commandsRegistered.set(id, action); return { dispose() { commandsRegistered.delete(id); } }; },
      async executeCommand(id, argument) { calls.executed.push({ id, argument }); }
    }
  };
  vscode.workspace.openTextDocument = async file => ({ uri: file, languageId: 'sql' });
  const database = { profileSessionList: () => sessions };
  const dbConnections = { list: () => profiles };
  const api = registerDataGripFiles({ globalStorageUri: uri(storage) }, vscode, { database, dbConnections });
  return { api, vscode, calls, root, attached, scratch, entries, sessions, profiles, commandsRegistered,
    select(value) { selected = value; } };
}

test('Files tree shows project and attached roots plus real scratch files and active console sessions', async () => {
  const ui = host();
  assert.equal(ui.calls.view[0].id, viewId);
  const roots = await ui.api.provider.getChildren();
  assert.deepEqual(roots.map(item => item.label), ['project', 'shared', 'Scratches and Consoles']);
  assert.equal(roots[0].contextValue, 'rocketbrain.dbFiles.projectRoot');
  assert.equal(roots[1].contextValue, 'rocketbrain.dbFiles.attachedRoot');
  const projectChildren = await ui.api.provider.getChildren(roots[0]);
  assert.deepEqual(projectChildren.map(item => item.label), ['queries', 'notes.sql']);
  assert.equal(projectChildren[1].command.command, 'vscode.open');
  const [scratches, consoles] = await ui.api.provider.getChildren(roots[2]);
  assert.deepEqual((await ui.api.provider.getChildren(scratches)).map(item => item.label), ['old.sql']);
  const active = await ui.api.provider.getChildren(consoles);
  assert.equal(active.length, 1);
  assert.equal(active[0].description, 'Connected');
  assert.equal(active[0].profileId, 'profile-1');
  assert.equal(active[0].sessionId, 'session-1');
  assert.deepEqual(active[0].command.arguments[0], { profileId: 'profile-1', sessionId: 'session-1' });
});

test('new SQL scratch is stored outside the project and appears under Scratch Files', async () => {
  const ui = host();
  const created = await ui.api.newScratch();
  assert.ok(created.fsPath.startsWith(ui.scratch + path.sep));
  assert.match(created.fsPath, /\.sql$/);
  assert.deepEqual(ui.calls.created, [ui.scratch]);
  assert.deepEqual(ui.calls.written, [created.fsPath]);
  assert.equal(ui.calls.shown[0].uri, created);
  const special = (await ui.api.provider.getChildren()).at(-1);
  const scratches = (await ui.api.provider.getChildren(special))[0];
  assert.ok((await ui.api.provider.getChildren(scratches)).some(item => item.resourceUri.fsPath === created.fsPath));
});

test('new console chooses an existing source; stale profile and closed console are refused', async () => {
  const ui = host({ select: 'Local' });
  await ui.api.newConsole();
  assert.deepEqual(ui.calls.executed[0], { id: 'rocketbrain.connections.openDedicatedConsole', argument: 'profile-1' });
  await ui.api.openConsole({ profileId: 'profile-1', sessionId: 'session-1' });
  assert.deepEqual(ui.calls.executed[1], { id: 'rocketbrain.connections.revealSession',
    argument: { profileId: 'profile-1', sessionId: 'session-1' } });
  ui.sessions.splice(0);
  await assert.rejects(ui.api.openConsole({ profileId: 'profile-1', sessionId: 'session-1' }), /no longer open/);
  assert.equal(ui.calls.executed.length, 2);
  const stale = host({ select: 'Local' });
  const picker = stale.vscode.window.showQuickPick;
  stale.vscode.window.showQuickPick = async (...args) => {
    const choice = await picker(...args);
    stale.profiles[0].revision++;
    return choice;
  };
  await assert.rejects(stale.api.newConsole(), /data source changed/);
  assert.deepEqual(stale.calls.executed, []);
});

test('Cancel and missing data source never create a scratch or console', async () => {
  const cancelled = host({ select: null });
  assert.equal(await cancelled.api.newScratch(), undefined);
  assert.deepEqual(cancelled.calls.written, []);
  const empty = host({ profiles: [] });
  await assert.rejects(empty.api.newConsole(), /Add a data source/);
  assert.deepEqual(empty.calls.executed, []);
});

test('Files commands are registered for integration and disposed cleanly', () => {
  const ui = host();
  assert.deepEqual([...ui.commandsRegistered.keys()].sort(), Object.values(commands).sort());
  ui.api.dispose();
  assert.deepEqual([...ui.commandsRegistered], []);
});
