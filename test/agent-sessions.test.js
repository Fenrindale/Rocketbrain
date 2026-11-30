'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { setTimeout: pause } = require('node:timers/promises');
const { registerAgentSessions, viewId, scheme, storageKey } = require('../src/ai/agent-sessions-vscode');

const prefix = 'rocketbrain.agentSessions.';
const peer = path.join(__dirname, 'fixtures', 'acp-agent-sessions-peer.cjs');
const owner = '.rb-agent-sessions-owner';
const journal = '.rb-agent-sessions-fixture.jsonl';

async function fixture(t) {
  const folder = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'rb-agent-session-test-')));
  await fs.writeFile(path.join(folder, owner), 'Rocketbrain local ACP fixture');
  const registrations = [];
  t.after(async () => {
    for (const registration of registrations) await registration.dispose();
    await fs.unlink(path.join(folder, journal)).catch(error => { if (error.code !== 'ENOENT') throw error; });
    await fs.unlink(path.join(folder, owner));
    await fs.rmdir(folder);
  });
  return { folder, track(client) { registrations.push(client.registration); return client; } };
}

function host(folder, storage = new Map(), choice = 'load') {
  const relative = { scheme: 'file', fsPath: folder, toString: () => 'file:' + folder };
  const state = { mode: 'datagrip', prompts: [], errors: [], opened: [], coreCommands: [],
    globalProfiles: [{ label: 'Local test agent', executable: process.execPath, args: [peer, choice] }] };
  const subscriptions = new Map();
  const noOp = () => ({ dispose() {} });
  const view = { selection: [], dispose() {} };
  const vscode = {
    Uri: { from: value => value },
    ThemeIcon: class { constructor(id) { this.id = id; } },
    TreeItem: class { constructor(label) { this.label = label; } },
    EventEmitter: class { event = () => {}; fire() {} dispose() {} },
    env: {},
    commands: {
      registerCommand(id, action) {
        subscriptions.set(id, action);
        return { dispose() { subscriptions.delete(id); } };
      },
      executeCommand(id, ...args) { state.coreCommands.push([id, ...args]); }
    },
    workspace: {
      isTrusted: true,
      workspaceFolders: [{ name: 'Owned fixture', uri: relative }],
      getConfiguration() {
        return { inspect: () => ({ globalValue: state.globalProfiles, workspaceValue: [
          { label: 'Workspace-level peer', executable: process.execPath, args: [peer] }
        ] }) };
      },
      onDidChangeWorkspaceFolders: noOp,
      onDidGrantWorkspaceTrust: noOp,
      onDidChangeConfiguration: noOp,
      registerTextDocumentContentProvider(id, provider) {
        assert.equal(id, scheme);
        state.provider = provider;
        return noOp();
      },
      openTextDocument(uri) { return state.provider.provideTextDocumentContent(uri); }
    },
    window: {
      createTreeView(id, { treeDataProvider }) {
        assert.equal(id, viewId);
        state.tree = treeDataProvider;
        return view;
      },
      showQuickPick(choices) { return choices[0]; },
      showInputBox() { return state.prompts.shift(); },
      showTextDocument(text) { state.opened.push(text); },
      showErrorMessage(text) { state.errors.push(text); }
    }
  };
  const context = { workspaceState: {
    get: (key, fallback) => storage.get(key) ?? fallback,
    async update(key, value) { storage.set(key, structuredClone(value)); }
  } };
  const registration = registerAgentSessions(context, vscode, { getMode: () => state.mode });
  return { state, vscode, storage, registration, rows: () => state.tree.getChildren(),
    invoke: (command, arg) => subscriptions.get(prefix + command)(arg) };
}

async function observations(folder) {
  try {
    return (await fs.readFile(path.join(folder, journal), 'utf8')).split('\n').slice(0, -1).map(line => JSON.parse(line));
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
}

async function waitForEvent(folder, predicate) {
  const deadline = Date.now() + 6000;
  do {
    const event = (await observations(folder)).find(predicate);
    if (event) return event;
    await pause(20);
  } while (Date.now() < deadline);
  throw Error('Owned local ACP peer did not receive the prompt.');
}

test('DataGrip Agent Sessions persists, opens and continues an ACP v1 peer session and can cancel its own prompt',
  { timeout: 15000 }, async t => {
    const { folder, track } = await fixture(t);
    const first = track(host(folder));
    first.state.prompts.push('Review the fixture');
    await first.invoke('start');
    assert.deepEqual(first.state.errors, []);
    const original = first.rows()[0];
    assert.equal(original.label, 'Review the fixture');
    assert.equal(original.contextValue, prefix + 'continuable');
    await first.invoke('open', original.sessionId);
    assert.match(first.state.opened[0], /Owned fixture answer: Review the fixture/);
    const initialEvents = await observations(folder);
    const created = initialEvents.find(event => event.method === 'session/new');
    assert.ok(initialEvents.some(event => event.method === 'permission-denied' && event.sessionId === created.sessionId));
    const snapshot = first.storage.get(storageKey)[0];
    assert.equal(snapshot.peer, created.sessionId);
    assert.ok(!JSON.stringify(snapshot).includes(process.execPath));
    await first.registration.dispose();

    const reopened = track(host(folder, first.storage));
    assert.equal(reopened.rows()[0].sessionId, original.sessionId);
    reopened.state.prompts.push('Follow up on the fixture');
    await reopened.invoke('continue', original);
    assert.equal(reopened.rows().length, 1);
    await reopened.invoke('open', original.sessionId);
    const transcript = reopened.state.opened[0];
    assert.match(transcript, /Owned fixture answer: Review the fixture/);
    assert.match(transcript, /Owned fixture answer: Follow up on the fixture/);
    assert.doesNotMatch(transcript, /Fixture replay marker/);
    const observed = await observations(folder);
    assert.equal(observed.filter(event => event.method === 'session/new').length, 1);
    assert.equal(observed.find(event => event.method === 'session/load').sessionId, created.sessionId);

    reopened.state.prompts.push('Hold the fixture prompt');
    const pending = reopened.invoke('start');
    const held = await waitForEvent(folder, event => event.method === 'session/prompt' && event.text === 'Hold the fixture prompt');
    const current = reopened.rows().find(row => row.label === 'Hold the fixture prompt');
    assert.equal(current.contextValue, prefix + 'running');
    assert.notEqual(held.sessionId, created.sessionId);
    await reopened.invoke('cancel', current);
    await pending;
    assert.match(reopened.rows().find(row => row.id === current.id).description, /^Cancelled/);
    assert.ok((await observations(folder)).some(event => event.method === 'session/cancel' && event.sessionId === held.sessionId));
    assert.equal(reopened.storage.get(storageKey).find(item => item.id === current.id).status, 'cancelled');
  });

test('Agent Sessions respects mode, trust, user settings, configured peer identity and the load capability',
  { timeout: 15000 }, async t => {
    const { folder, track } = await fixture(t);
    const client = track(host(folder, new Map(), 'new-only'));
    client.state.mode = 'intellij';
    await client.invoke('start');
    assert.deepEqual(client.rows(), []);
    assert.match(client.state.errors.at(-1), /Open Database mode/);
    client.state.mode = 'datagrip';
    client.vscode.workspace.isTrusted = false;
    await client.invoke('start');
    assert.match(client.state.errors.at(-1), /trusted local workspace/);
    client.vscode.workspace.isTrusted = true;
    const profiles = client.state.globalProfiles;
    client.state.globalProfiles = [];
    await client.invoke('start');
    assert.deepEqual(await observations(folder), []);
    assert.deepEqual(client.state.coreCommands.at(-1), ['workbench.action.openSettings', '@id:rocketbrain.agentSessions.profiles']);

    client.state.globalProfiles = profiles;
    client.state.prompts.push('New session only');
    await client.invoke('start');
    const row = client.rows()[0];
    assert.equal(row.contextValue, prefix + 'finished');
    await client.invoke('continue', row);
    assert.match(client.state.errors.at(-1), /supports continuation/);
    const events = await observations(folder);
    assert.equal(events.filter(event => event.method === 'session/prompt').length, 1);
    assert.equal(events.some(event => event.method === 'session/load'), false);

    client.state.globalProfiles = [{ ...profiles[0], args: [peer] }];
    client.state.prompts.push('Session with a stable peer');
    await client.invoke('start');
    const stable = client.rows().find(item => item.label === 'Session with a stable peer');
    assert.equal(stable.contextValue, prefix + 'continuable');
    client.state.globalProfiles = profiles;
    client.state.prompts.push('This message must stay local');
    await client.invoke('continue', stable);
    assert.match(client.state.errors.at(-1), /Restore the original agent profile/);
    assert.equal((await observations(folder)).some(event => event.text === 'This message must stay local'), false);
  });
