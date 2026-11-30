'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { createHash, randomUUID } = require('node:crypto');
const { agentProgram, runAgent } = require('./acp-process');

const prefix = 'rocketbrain.agentSessions.';
const viewId = prefix + 'view';
const scheme = 'rocketbrain-agent-session';
const storageKey = prefix + 'localHistory';
const historyLimit = 16;
const turnLimit = 4;
const profileLimit = 12;
const titles = { running: 'Running', complete: 'Completed', cancelled: 'Cancelled', failed: 'Failed', interrupted: 'Interrupted' };
const recordId = /^[0-9a-f-]{36}$/;
const peerId = value => typeof value === 'string' && value && Buffer.byteLength(value) <= 256 && !/[\x00-\x1f]/.test(value);
const fingerprint = profile => createHash('sha256').update(JSON.stringify([
  profile.label.trim(), profile.executable, profile.args ?? []
])).digest('hex');
const cleanTitle = text => text.replace(/[\s\x00-\x1f\x7f]+/g, ' ').trim().slice(0, 72) || 'Agent session';
const summarizePrompt = input => typeof input === 'string' && input.trim() && Buffer.byteLength(input) <= 16 * 1024;
const localPath = value => typeof value === 'string' && path.isAbsolute(value) &&
  (process.platform !== 'win32' || !value.startsWith('\\\\'));
const localFolder = uri => uri?.scheme === 'file' && localPath(uri.fsPath);

function restoredHistory(value) {
  if (!Array.isArray(value)) return [];
  return value.slice(0, historyLimit).filter(item => item && recordId.test(item.id) && typeof item.label === 'string' &&
    typeof item.title === 'string' && typeof item.folderUri === 'string' && typeof item.cwd === 'string' &&
    /^[a-f0-9]{64}$/.test(item.profile) && Object.hasOwn(titles, item.status) && Array.isArray(item.turns) &&
    Number.isFinite(item.updatedAt)).map(item => ({
    id: item.id, label: cleanTitle(item.label), title: cleanTitle(item.title), folderUri: item.folderUri, cwd: item.cwd,
    profile: item.profile, updatedAt: item.updatedAt, status: item.status === 'running' ? 'interrupted' : item.status,
    peer: peerId(item.peer) ? item.peer : undefined,
    turns: item.turns.slice(-turnLimit).filter(turn => turn && summarizePrompt(turn.prompt)).map(turn => ({
      prompt: turn.prompt,
      ...(typeof turn.reply === 'string' && Buffer.byteLength(turn.reply) <= 64 * 1024 && { reply: turn.reply }),
      ...(typeof turn.outcome === 'string' && turn.outcome.length <= 240 && { outcome: turn.outcome })
    }))
  }));
}

function transcript(record) {
  const { label, title, status, turns } = record;
  return [title, label + ' · ' + titles[status], ...turns.flatMap(({ prompt, reply, outcome }) => [
    '', 'Prompt', prompt, ...(reply === undefined ? [] : ['', 'Reply', reply]), ...(outcome ? ['', outcome] : [])
  ])].join('\n');
}

function configuredProfiles(vscode) {
  const value = vscode.workspace.getConfiguration('rocketbrain.agentSessions').inspect('profiles')?.globalValue;
  if (!Array.isArray(value)) return [];
  return value.slice(0, profileLimit).filter(profile => profile && typeof profile.label === 'string' && profile.label.trim() &&
    profile.label.length <= 80 && localPath(profile.executable) &&
    (profile.args === undefined || Array.isArray(profile.args) && profile.args.length <= 32 &&
      profile.args.every(item => typeof item === 'string')));
}

function bootstrapEnvironment() {
  return Object.fromEntries(Object.entries(process.env).filter(([key]) =>
    /^(Path|SystemRoot|ComSpec|windir|PATHEXT|HOME|USERPROFILE|APPDATA|LOCALAPPDATA|TEMP|TMP|LANG|LC_ALL|XDG_CONFIG_HOME|XDG_STATE_HOME|XDG_DATA_HOME|XDG_CACHE_HOME)$/i.test(key)));
}

function registerAgentSessions(context, vscode, { getMode }) {
  const events = new vscode.EventEmitter();
  const documents = new vscode.EventEmitter();
  const sessions = new Map(restoredHistory(context.workspaceState.get(storageKey, [])).map(item => [item.id, item]));
  const active = new Map();
  let disposed = false;
  let closing;
  let writes = Promise.resolve();
  let storageFailed = false;
  const folderChoices = () => (vscode.workspace.workspaceFolders || []).filter(folder => localFolder(folder.uri));
  const isAvailable = () => !disposed && getMode() === 'datagrip' && vscode.workspace.isTrusted && !vscode.env.remoteName;
  const newest = () => [...sessions.values()].sort((a, b) => b.updatedAt - a.updatedAt);
  const resource = record => vscode.Uri.from({ scheme, path: '/Agent Session ' + record.id + '.txt' });

  function requireAvailability() {
    if (!isAvailable()) throw Error('Open Database mode in a trusted local workspace to use Agent Sessions.');
  }

  function makeItem(record) {
    const item = new vscode.TreeItem(record.title);
    item.id = record.id;
    item.sessionId = record.id;
    item.description = titles[record.status] + ' · ' + record.label;
    item.tooltip = record.title + '\n' + item.description;
    item.contextValue = prefix + (record.status === 'running' ? 'running' : record.peer ? 'continuable' : 'finished');
    item.iconPath = new vscode.ThemeIcon(record.status === 'running' ? 'loading~spin' : 'comment-discussion');
    item.command = { command: prefix + 'open', title: 'Open Session Transcript', arguments: [record.id] };
    return item;
  }

  const view = vscode.window.createTreeView(viewId, {
    treeDataProvider: {
      onDidChangeTreeData: events.event,
      getTreeItem: item => item,
      getChildren: () => isAvailable() ? newest().map(makeItem) : []
    }
  });

  function refresh() {
    if (disposed) return;
    view.message = getMode() !== 'datagrip' ? undefined : !isAvailable() || !folderChoices().length
      ? 'Open a trusted local workspace folder to start a session.'
      : storageFailed ? 'Session history could not be saved.'
      : configuredProfiles(vscode).length ? undefined : 'Configure a local ACP executable to start a session.';
    events.fire();
  }

  function publish(record) {
    refresh();
    if (!disposed && record) documents.fire(resource(record));
    const snapshot = structuredClone(newest());
    writes = writes.then(async () => {
      await context.workspaceState.update(storageKey, snapshot);
      if (storageFailed) {
        storageFailed = false;
        refresh();
      }
    }).catch(() => {
      storageFailed = true;
      refresh();
    });
    return writes;
  }

  async function workspaceLocation(uri) {
    requireAvailability();
    const folder = folderChoices().find(item => item.uri.toString() === uri);
    if (!folder) throw Error('Choose an open local workspace folder.');
    const cwd = await fs.realpath(folder.uri.fsPath);
    if (!localPath(cwd)) throw Error('Choose a workspace folder on this computer.');
    requireAvailability();
    if (!folderChoices().some(item => item.uri.toString() === uri)) throw Error('The workspace folder changed. Start again.');
    return cwd;
  }

  async function chooseFolder() {
    const choices = folderChoices().map(folder => ({ label: folder.name, description: folder.uri.fsPath, uri: folder.uri.toString() }));
    if (!choices.length) throw Error('Open a local workspace folder before starting a session.');
    if (choices.length === 1) return choices[0].uri;
    const chosen = await vscode.window.showQuickPick(choices, { title: 'Agent Session Workspace' });
    return choices.includes(chosen) ? chosen.uri : undefined;
  }

  function configuredPeer(profile) {
    return configuredProfiles(vscode).find(item => fingerprint(item) === profile);
  }

  async function execute(record, text) {
    requireAvailability();
    if (active.has(record.id)) throw Error('Wait for the active session or cancel its current prompt.');
    if (active.size >= 3) throw Error('Finish one of the three active sessions first.');
    const profile = configuredPeer(record.profile);
    if (!profile) throw Error('Restore the original agent profile in user settings to continue this session.');
    const controller = new AbortController();
    const task = { controller, done: undefined };
    active.set(record.id, task);
    const sessionId = record.peer;
    const turn = { prompt: text };
    record.turns = [...record.turns.slice(-(turnLimit - 1)), turn];
    record.status = 'running';
    record.updatedAt = Date.now();
    void publish(record);

    task.done = (async () => {
      try {
        const cwd = await workspaceLocation(record.folderUri);
        if (cwd !== record.cwd) throw Error('The workspace folder location changed. Start a new session.');
        const verified = await agentProgram(profile);
        if (!localPath(verified.executable)) throw Error('Choose an ACP executable on this computer.');
        requireAvailability();
        if (!configuredPeer(record.profile)) throw Error('The configured agent changed. Start again.');
        const result = await runAgent(verified, {
          cwd, text, env: bootstrapEnvironment(), signal: controller.signal,
          agentSession: { sessionId, onReady: ({ sessionId, canLoad }) => {
            if (canLoad && record.peer !== sessionId) {
              record.peer = sessionId;
              void publish(record);
            }
          } }
        });
        record.status = controller.signal.aborted || result.stopReason === 'cancelled' ? 'cancelled' : 'complete';
        turn.reply = result.output;
        turn.outcome = result.stopReason;
      } catch (error) {
        record.status = controller.signal.aborted || error.code === 'ACP_CANCELLED' ? 'cancelled' : 'failed';
        turn.outcome = record.status === 'cancelled' ? 'Prompt cancelled.' : (error.message || 'The agent session failed.').slice(0, 240);
      } finally {
        active.delete(record.id);
        record.updatedAt = Date.now();
        await publish(record);
      }
    })();
    return task.done;
  }

  function choosePrompt(title) {
    return vscode.window.showInputBox({
      title, prompt: 'Message for the selected local agent',
      validateInput: text => summarizePrompt(text) ? undefined : 'Enter a message of up to 16 KiB.'
    });
  }

  async function start() {
    requireAvailability();
    const choices = configuredProfiles(vscode).map(profile => ({
      label: profile.label.trim(), description: profile.executable, id: fingerprint(profile)
    }));
    if (!choices.length) return vscode.commands.executeCommand('workbench.action.openSettings', '@id:rocketbrain.agentSessions.profiles');
    const selected = await vscode.window.showQuickPick(choices, { title: 'Choose a Local Agent' });
    if (!choices.includes(selected)) return;
    const folderUri = await chooseFolder();
    if (!folderUri) return;
    const text = await choosePrompt('Start Agent Session');
    if (!summarizePrompt(text)) return;
    const cwd = await workspaceLocation(folderUri);
    const configured = configuredPeer(selected.id);
    if (!configured) throw Error('The configured agent changed. Start again.');
    if (active.size >= 3) throw Error('Finish one of the three active sessions first.');
    if (sessions.size >= historyLimit) {
      const oldest = newest().reverse().find(record => !active.has(record.id));
      sessions.delete(oldest.id);
      documents.fire(resource(oldest));
    }
    const record = { id: randomUUID(), label: configured.label.trim(), profile: selected.id, cwd, folderUri,
      title: cleanTitle(text), updatedAt: Date.now(), turns: [] };
    sessions.set(record.id, record);
    return execute(record, text);
  }

  function chooseSession(arg) {
    const id = typeof arg === 'string' ? arg : arg?.sessionId ?? view.selection[0]?.sessionId;
    const record = sessions.get(id);
    if (!record) throw Error('Choose an agent session in this workspace.');
    return record;
  }

  const subscriptions = [view, events, documents,
    vscode.workspace.registerTextDocumentContentProvider(scheme, {
      onDidChange: documents.event,
      provideTextDocumentContent(uri) {
        if (!isAvailable()) return 'Open Agent Sessions in a trusted local workspace.';
        const id = /^\/Agent Session ([0-9a-f-]{36})\.txt$/.exec(uri.path)?.[1];
        const record = sessions.get(id);
        return record ? transcript(record) : 'This session is no longer in the recent history.';
      }
    }),
    vscode.workspace.onDidChangeWorkspaceFolders(refresh),
    vscode.workspace.onDidGrantWorkspaceTrust(refresh),
    vscode.workspace.onDidChangeConfiguration(event => { if (event.affectsConfiguration(prefix + 'profiles')) refresh(); })
  ];

  function command(name, action) {
    subscriptions.push(vscode.commands.registerCommand(prefix + name, async arg => {
      try {
        requireAvailability();
        return await action(arg);
      } catch (error) {
        if (!disposed) void vscode.window.showErrorMessage(error.message || 'Agent Sessions could not complete this action.');
      }
    }));
  }

  command('start', start);
  command('configure', () => vscode.commands.executeCommand('workbench.action.openSettings', '@id:rocketbrain.agentSessions.profiles'));
  command('open', async arg => {
    const record = chooseSession(arg);
    const document = await vscode.workspace.openTextDocument(resource(record));
    requireAvailability();
    return vscode.window.showTextDocument(document, { preview: true });
  });
  command('continue', async arg => {
    const record = chooseSession(arg);
    if (!record.peer || active.has(record.id)) throw Error('Choose an idle session that supports continuation.');
    const text = await choosePrompt('Continue Agent Session');
    if (summarizePrompt(text) && sessions.get(record.id) === record) return execute(record, text);
  });
  command('cancel', async arg => {
    const task = active.get(chooseSession(arg).id);
    if (task) {
      task.controller.abort();
      await task.done;
    }
  });
  refresh();

  return { refresh, dispose() {
    if (closing) return closing;
    disposed = true;
    const pending = [...active.values()];
    for (const task of pending) task.controller.abort();
    for (const subscription of subscriptions.reverse()) subscription.dispose();
    closing = Promise.allSettled(pending.map(task => task.done)).then(() => writes);
    return closing;
  } };
}

module.exports = { registerAgentSessions, viewId, scheme, storageKey };
