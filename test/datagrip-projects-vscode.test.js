'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const { test } = require('node:test');
const { commands, validProjectName, registerDataGripProjects } = require('../src/db/datagrip-projects-vscode');

const root = path.resolve('DgProjectsFixture');
const project = path.join(root, 'existing');
const attached = path.join(root, 'attached');

function host({ folders = [], picks = [], dialogs = [], inputs = [], dataGrip = true,
  trusted = true, openFolderResult, onOpenFolder, gitAvailable = true, gitInitFailure,
  withDefaultProject = false, detachAnswer = 'Detach', trustResults = [], openProjectIn = 'ask', usualDirectory } = {}) {
  let currentDataGripMode = dataGrip;
  const files = new Set([root, project, attached, path.join(attached, '.git')]);
  const state = new Map(), workspaceState = new Map(), commandsRegistered = new Map();
  const calls = { opened: [], trust: [], attached: [], created: [], removed: [], initialized: [], pickTitles: [], dialogOptions: [],
    errors: [], information: [], gitOpened: [], detachWarnings: [] };
  const defaultDirectories = [];
  const defaultProject = withDefaultProject ? {
    async read() { return { attachedDirectories: [...defaultDirectories] }; },
    async attach(directory) {
      if (defaultDirectories.includes(directory)) return { state: 'already-attached', directory };
      defaultDirectories.push(directory);
      return { state: 'attached-default', directory };
    },
    async detach(directory) {
      defaultDirectories.splice(defaultDirectories.indexOf(directory), 1);
      return { state: 'detached-default', directory };
    }
  } : undefined;
  const mapped = new Set();
  const uri = value => ({ scheme: 'file', authority: '', query: '', fragment: '', fsPath: value,
    toString() { return 'file:///' + value.replaceAll('\\', '/'); } });
  const vscode = {
    Uri: { file: uri },
    workspace: {
      isTrusted: trusted,
      getConfiguration(section) { return { get(key, fallback) {
        return section !== 'rocketbrain.datagrip' ? fallback : key === 'openProjectIn' ? openProjectIn : key === 'newProject.defaultParent' ? usualDirectory ?? fallback : fallback;
      } }; },
      workspaceFolders: folders.map(value => ({ uri: uri(value), name: path.basename(value) })),
      updateWorkspaceFolders(start, remove, entry) {
        calls.attached.push({ start, remove, entry });
        if (remove) this.workspaceFolders = this.workspaceFolders.filter((_, at) => at < start || at >= start + remove);
        if (entry) this.workspaceFolders.push(entry);
        return true;
      }
    },
    window: {
      async showOpenDialog(options) {
        assert.equal(options.canSelectFolders, true);
        assert.equal(options.canSelectFiles, false);
        calls.dialogOptions.push(options);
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
      async showInformationMessage(message) { calls.information.push(message); },
      async showWarningMessage(message) { calls.detachWarnings.push(message); return detachAnswer; }
    },
    commands: {
      registerCommand(id, action) { commandsRegistered.set(id, action); return { dispose() { commandsRegistered.delete(id); } }; },
      async executeCommand(id, ...args) {
        if (id === 'rocketbrain.desktop.projectTrustDialog') {
          calls.trust.push(args[0]);
          return { status: trustResults.shift() || 'trusted', path: args[0].path };
        }
        calls.opened.push({ id, args });
        if (id === 'vscode.openFolder') {
          if (onOpenFolder) await onOpenFolder({ context, uri: args[0] });
          return openFolderResult;
        }
      }
    },
    extensions: { getExtension(id) {
      if (id !== 'vscode.git' || !gitAvailable) return;
      const api = {
        getRepository(target) { return mapped.has(target.fsPath) ? { rootUri: target } : null; },
        async openRepository(target) { calls.gitOpened.push(target.fsPath); mapped.add(target.fsPath); return { rootUri: target }; }
      };
      return { isActive: true, exports: { getAPI: () => api } };
    } }
  };
  const context = { globalState: { get(key, fallback) { return state.get(key) ?? fallback; },
    async update(key, value) { state.set(key, value); } },
  workspaceState: { get(key, fallback) { return workspaceState.get(key) ?? fallback; },
    async update(key, value) { workspaceState.set(key, value); } } };
  const fileSystem = {
    async stat(value) {
      if (!files.has(value)) throw Object.assign(Error('missing'), { code: 'ENOENT' });
      return { isDirectory: () => true };
    },
    async mkdir(value) {
      calls.created.push(value);
      if (files.has(value)) throw Object.assign(Error('exists'), { code: 'EEXIST' });
      files.add(value);
    },
    async rmdir(value) {
      calls.removed.push(value);
      if (!files.has(value)) throw Object.assign(Error('missing'), { code: 'ENOENT' });
      if ([...files].some(file => file.startsWith(value + path.sep))) {
        throw Object.assign(Error('not empty'), { code: 'ENOTEMPTY' });
      }
      files.delete(value);
    }
  };
  const api = registerDataGripProjects(context, vscode, { fileSystem, defaultProject,
    isDataGripMode: () => currentDataGripMode,
    async gitInit(directory) {
      calls.initialized.push(directory);
      if (gitInitFailure) throw gitInitFailure;
      files.add(path.join(directory, '.git'));
    } });
  return { api, context, vscode, uri, files, fileSystem, defaultProject, calls, mapped,
    commandsRegistered, defaultDirectories,
    setDataGripMode(value) { currentDataGripMode = value; } };
}

function delayGitActivation(ui) {
  const original = ui.vscode.extensions.getExtension('vscode.git');
  let release, started;
  const activation = new Promise(resolve => { release = resolve; });
  const startedPromise = new Promise(resolve => { started = resolve; });
  ui.vscode.extensions.getExtension = () => ({ isActive: false, activate() {
    started(); return activation;
  } });
  return { started: startedPromise, release: () => release(original.exports) };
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

test('Open and New Project start in the default project directory of System Settings while it is there', async () => {
  const start = async directory => { const ui = host({ folders: [root], dialogs: [], usualDirectory: directory }); await ui.api.openProject(); return ui.calls.dialogOptions[0].defaultUri?.fsPath; };
  assert.equal(await start(__dirname), __dirname); assert.equal(await start(''), undefined); assert.equal(await start(__dirname + '-gone'), undefined); assert.equal(await start('queries'), undefined);
});

test('Open and Recent review trust before opening; Safe Mode opens and Do not Open leaves state untouched', async () => {
  const safe = host({ folders: [root], dialogs: [[{ scheme: 'file', fsPath: project,
    toString: () => project }]], picks: ['newWindow', project, 'newWindow'], trustResults: ['safe-mode'] });
  assert.deepEqual(await safe.api.openProject(), { state: 'new-window', uri: project, safeMode: true });
  assert.deepEqual(safe.calls.trust, [{ path: project }]);
  assert.equal(safe.calls.opened.length, 1);
  assert.deepEqual(safe.api.recentUris(), [project]);
  const declined = host({ folders: [root], dialogs: [[{ scheme: 'file', fsPath: project,
    toString: () => project }]], picks: ['thisWindow'], trustResults: ['cancelled'] });
  assert.equal((await declined.api.openProject()).state, 'cancelled');
  assert.deepEqual(declined.calls.opened, []);
  assert.deepEqual(declined.api.recentUris(), []);
  assert.equal(declined.context.globalState.get('rocketbrain.desktop.lastMode'), undefined);
  safe.calls.trust.length = 0;
  assert.equal((await safe.api.recentProjects()).state, 'new-window');
  assert.deepEqual(safe.calls.trust, [{ path: project }]);
});

test('configured project window policy skips Ask for later projects while explicit Attach still wins', async () => {
  const separate = host({ folders: [root], openProjectIn: 'newWindow',
    dialogs: [[{ scheme: 'file', fsPath: project, toString: () => project }]] });
  assert.equal((await separate.api.openProject()).state, 'new-window');
  assert.deepEqual(separate.calls.pickTitles, []);
  assert.equal(separate.calls.opened[0].args[1].forceNewWindow, true);
  const current = host({ folders: [root], openProjectIn: 'thisWindow',
    dialogs: [[{ scheme: 'file', fsPath: project, toString: () => project }]] });
  assert.equal((await current.api.openProject()).state, 'this-window');
  assert.deepEqual(current.calls.pickTitles, []);
  assert.equal(current.calls.opened[0].args[1].forceNewWindow, false);
  assert.equal((await current.api.openProjectUri(current.uri(attached), 'attach')).state, 'attached');
  assert.equal(current.calls.trust.length, 1, 'Attach does not open an independent project');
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

test('blank DataGrip default attaches a directory into its persisted project instead of opening another window', async () => {
  const ui = host({ withDefaultProject: true, dialogs: [[{ scheme: 'file', fsPath: project,
    toString: () => project }]], picks: ['attach'] });
  const result = await ui.api.openProject();
  assert.equal(result.state, 'attached-default');
  assert.deepEqual(ui.defaultDirectories, [project]);
  assert.deepEqual(ui.calls.opened, []);
  assert.deepEqual(ui.calls.attached, []);
  assert.deepEqual(ui.api.recentUris(), []);
  const selected = { kind: 'defaultAttachedRoot', resourceUri: ui.uri(project) };
  assert.deepEqual(await ui.api.detachDefaultDirectory(selected), { state: 'detached-default', directory: project });
  assert.deepEqual(ui.defaultDirectories, []);
  assert.equal(ui.files.has(project), true, 'detaching keeps the directory on disk');
});

test('default attachment cancellation and stale detach leave the project untouched', async () => {
  const ui = host({ withDefaultProject: true, detachAnswer: null, dialogs: [[{ scheme: 'file',
    fsPath: project, toString: () => project }]], picks: ['attach'] });
  assert.equal((await ui.api.openProject()).state, 'attached-default');
  const target = { kind: 'defaultAttachedRoot', resourceUri: ui.uri(project) };
  assert.deepEqual(await ui.api.detachDefaultDirectory(target), { state: 'cancelled' });
  assert.deepEqual(ui.defaultDirectories, [project]);
  await assert.rejects(ui.api.detachDefaultDirectory({ kind: 'defaultAttachedRoot',
    resourceUri: ui.uri(attached) }), /no longer attached/);
  assert.deepEqual(ui.defaultDirectories, [project]);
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

test('New Project trust and window cancellation remove only the new empty folder', async () => {
  const destination = path.join(root, 'fresh');
  const declined = host({ folders: [root], dialogs: [[{ scheme: 'file', fsPath: root,
    toString: () => root }]], inputs: ['fresh'], picks: ['thisWindow'], trustResults: ['cancelled'] });
  assert.equal((await declined.api.newProject()).state, 'cancelled');
  assert.deepEqual(declined.calls.created, [destination]);
  assert.deepEqual(declined.calls.removed, [destination]);
  assert.equal(declined.files.has(destination), false);
  assert.deepEqual(declined.calls.opened, []);
  assert.deepEqual(declined.api.recentUris(), []);
  assert.equal(declined.context.globalState.get('rocketbrain.desktop.lastMode'), undefined);
  assert.deepEqual(declined.vscode.workspace.workspaceFolders.map(folder => folder.uri.fsPath), [root]);

  const windowCancelled = host({ folders: [root], dialogs: [[{ scheme: 'file', fsPath: root,
    toString: () => root }]], inputs: ['fresh'], picks: ['newWindow'], openFolderResult: false });
  assert.equal((await windowCancelled.api.newProject()).state, 'cancelled');
  assert.deepEqual(windowCancelled.calls.removed, [destination]);
  assert.equal(windowCancelled.files.has(destination), false);
  assert.deepEqual(windowCancelled.api.recentUris(), []);
  assert.equal(windowCancelled.context.globalState.get('rocketbrain.desktop.lastMode'), undefined);

  const withContent = host({ folders: [root], dialogs: [[{ scheme: 'file', fsPath: root,
    toString: () => root }]], inputs: ['fresh'], picks: ['newWindow'], openFolderResult: false,
    onOpenFolder() { withContent.files.add(path.join(destination, 'note.sql')); } });
  assert.equal((await withContent.api.newProject()).state, 'cancelled');
  assert.deepEqual(withContent.calls.removed, [destination]);
  assert.equal(withContent.files.has(destination), true, 'a directory containing new user content is retained');
  assert.equal(withContent.files.has(path.join(destination, 'note.sql')), true);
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

test('a cloned directory stays outside the current DataGrip project until Files Attach is explicitly chosen', async () => {
  const ui = host({ folders: [root], dialogs: [undefined, [{ scheme: 'file', fsPath: attached,
    toString: () => attached }]] });
  assert.deepEqual(await ui.api.noteClonedDirectory({ path: attached }), { status: 'noted' });
  assert.equal(ui.calls.attached.length, 0);
  assert.equal(ui.calls.gitOpened.length, 0);
  assert.equal(await ui.api.attachDirectory(), undefined, 'cancel leaves the current project untouched');
  assert.equal(ui.calls.attached.length, 0);
  assert.equal(ui.calls.dialogOptions[0].defaultUri.fsPath, attached);
  assert.equal((await ui.api.attachDirectory()).state, 'attached');
  assert.equal(ui.calls.attached.length, 1);
  assert.equal(ui.calls.gitOpened.length, 0, 'Attach does not explicitly map Git');
  assert.equal(ui.calls.dialogOptions[1].defaultUri.fsPath, attached);
});

test('Clone placement Attach adds the verified clone to the current DataGrip project without another chooser', async () => {
  const ui = host({ folders: [root] });
  assert.deepEqual(await ui.api.noteClonedDirectory({ path: attached }), { status: 'noted' });
  assert.deepEqual(await ui.api.openClonedDirectory({ path: attached, placement: 'attach' }),
    { status: 'attached', path: attached, model: 'datagrip' });
  assert.equal(ui.calls.attached.length, 1);
  assert.equal(ui.calls.dialogOptions.length, 0);
  assert.equal(ui.calls.trust.length, 0);
  assert.equal(ui.calls.opened.length, 0);
  await assert.rejects(ui.api.openClonedDirectory({ path: attached, placement: 'unknown' }),
    /supported cloned project placement/);
});

test('the current project kind identifies a virtual default project without opening or attaching a folder', async () => {
  for (const [options, expected] of [
    [{ withDefaultProject: true }, 'default'],
    [{ folders: [root] }, 'folder'],
    [{}, 'none'],
  ]) {
    const ui = host(options);
    assert.deepEqual(ui.api.currentProjectKind(), { status: 'listed', projectKind: expected });
    assert.deepEqual(await ui.commandsRegistered.get(commands.currentKind)(),
      { status: 'listed', projectKind: expected });
    assert.deepEqual(ui.calls.attached, []);
    assert.deepEqual(ui.calls.opened, []);
    assert.deepEqual(ui.defaultDirectories, []);
  }
});

test('Clone Attach in a zero-folder default project changes only its Files attachment', async () => {
  const ui = host({ withDefaultProject: true });
  assert.equal((await ui.api.noteClonedDirectory({ path: attached })).status, 'noted');
  assert.deepEqual(await ui.api.openClonedDirectory({ path: attached, placement: 'attach' }),
    { status: 'attached', path: attached, model: 'datagrip' });
  assert.deepEqual(ui.defaultDirectories, [attached]);
  assert.deepEqual(ui.vscode.workspace.workspaceFolders, []);
  assert.deepEqual(ui.calls.attached, []);
  assert.deepEqual(ui.calls.opened, []);
  assert.deepEqual(ui.calls.dialogOptions, []);
});

test('Directory Mappings maps a selected attached Git root only after the explicit Add action', async () => {
  const ui = host({ folders: [root, attached], picks: [undefined, attached] });
  ui.mapped.add(attached); // Code OSS may detect an attached repository before the explicit mapping.
  const before = await ui.api.directoryMappings();
  assert.equal(before.gitAvailable, true);
  assert.deepEqual(before.mappings.map(row => row.vcs), ['', '']);
  assert.equal(before.mappings[1].detected, true);
  assert.deepEqual(await ui.api.mapGitDirectory(), { status: 'cancelled' });
  assert.deepEqual(ui.calls.gitOpened, []);
  assert.deepEqual(await ui.api.mapGitDirectory(), { status: 'mapped', path: attached, vcs: 'Git' });
  assert.deepEqual(ui.calls.gitOpened, [attached]);
  assert.deepEqual((await ui.api.directoryMappings()).mappings.map(row => row.vcs), ['', 'Git']);
  assert.deepEqual(ui.context.workspaceState.get('rocketbrain.datagripGitDirectoryMappings.v1'), [attached]);
  const untrusted = host({ folders: [root, attached], trusted: false, picks: [attached] });
  await assert.rejects(untrusted.api.mapGitDirectory(), /Trust the project/);
  assert.deepEqual(untrusted.calls.gitOpened, []);
  const missingGit = host({ folders: [root, attached], gitAvailable: false, picks: [attached] });
  assert.equal((await missingGit.api.directoryMappings()).gitAvailable, false);
  await assert.rejects(missingGit.api.mapGitDirectory(), /Git integration is unavailable/);
});

test('Clone then Files Attach in the default DataGrip project can map Git and restore it', async () => {
  const ui = host({ withDefaultProject: true,
    dialogs: [[{ scheme: 'file', fsPath: attached, toString: () => attached }]],
    picks: [undefined, attached] });
  assert.deepEqual(await ui.api.noteClonedDirectory({ path: attached }), { status: 'noted' });
  assert.deepEqual((await ui.api.directoryMappings()).mappings, [],
    "Don't Open must leave the default project unchanged");
  assert.equal((await ui.api.attachDirectory()).state, 'attached-default');
  const before = await ui.api.directoryMappings();
  assert.equal(before.projectKind, 'default');
  assert.deepEqual(before.mappings.map(row => [row.path, row.vcs]), [[attached, '']]);
  assert.deepEqual(await ui.api.mapGitDirectory(), { status: 'cancelled' });
  assert.deepEqual(ui.calls.gitOpened, []);
  assert.deepEqual(await ui.api.mapGitDirectory(), { status: 'mapped', path: attached, vcs: 'Git' });
  assert.deepEqual(ui.context.globalState.get('rocketbrain.datagripDefaultGitDirectoryMappings.v1'), [attached]);
  assert.equal(ui.context.workspaceState.get('rocketbrain.datagripGitDirectoryMappings.v1'), undefined,
    'the default project must not write another workspace mapping');
  assert.equal((await ui.api.directoryMappings()).mappings[0].vcs, 'Git');
  ui.api.dispose();
  ui.mapped.clear(); // A new extension host has no open Git repository in memory.
  const restarted = registerDataGripProjects(ui.context, ui.vscode,
    { fileSystem: ui.fileSystem, defaultProject: ui.defaultProject });
  assert.equal((await restarted.directoryMappings()).mappings[0].vcs, 'Git');
  assert.deepEqual(ui.calls.gitOpened, [attached, attached]);
  ui.files.delete(path.join(attached, '.git'));
  ui.mapped.clear();
  assert.equal((await restarted.directoryMappings()).mappings[0].vcs, '',
    'a removed repository must not appear active merely because its mapping was saved');
  const unavailable = await restarted.directoryMappings();
  assert.equal(unavailable.mappings[0].configuredVcs, 'Git',
    'Settings keeps the saved choice visible when the repository is temporarily unavailable');
  ui.vscode.workspace.workspaceFolders = [{ name: 'existing', uri: ui.uri(project) }];
  const unrelated = await restarted.directoryMappings();
  assert.equal(unrelated.projectKind, 'folder');
  assert.deepEqual(unrelated.mappings.map(row => [row.path, row.vcs]), [[project, '']],
    'another workspace cannot inherit the default project mapping');
  restarted.dispose();
});

test('default project Git mapping refuses an attachment removed while Git activates', async () => {
  const ui = host({ withDefaultProject: true, dialogs: [[{ scheme: 'file', fsPath: attached,
    toString: () => attached }]], picks: [attached] });
  assert.equal((await ui.api.attachDirectory()).state, 'attached-default');
  const delayed = delayGitActivation(ui);
  const pending = ui.api.mapGitDirectory();
  await delayed.started;
  ui.defaultDirectories.splice(0);
  delayed.release();
  await assert.rejects(pending, /no longer attached/);
  assert.equal(ui.context.globalState.get('rocketbrain.datagripDefaultGitDirectoryMappings.v1'), undefined);
  assert.deepEqual(ui.calls.gitOpened, []);
});

test('default project detach clears Git approval before the same directory can be reattached', async () => {
  const selection = { scheme: 'file', fsPath: attached, toString: () => attached };
  const ui = host({ withDefaultProject: true, dialogs: [[selection], [selection]], picks: [attached] });
  assert.equal((await ui.api.attachDirectory()).state, 'attached-default');
  assert.equal((await ui.api.mapGitDirectory()).status, 'mapped');
  assert.deepEqual(ui.context.globalState.get('rocketbrain.datagripDefaultGitDirectoryMappings.v1'), [attached]);
  assert.deepEqual(await ui.api.detachDefaultDirectory({ kind: 'defaultAttachedRoot',
    resourceUri: ui.uri(attached) }), { state: 'detached-default', directory: attached });
  assert.deepEqual(ui.context.globalState.get('rocketbrain.datagripDefaultGitDirectoryMappings.v1'), []);
  assert.equal((await ui.api.attachDirectory()).state, 'attached-default');
  const reattached = await ui.api.directoryMappings();
  assert.equal(reattached.mappings[0].detected, true);
  assert.equal(reattached.mappings[0].vcs, '', 'reattachment needs a new explicit Add');

  const failed = host({ withDefaultProject: true, dialogs: [[selection]], picks: [attached] });
  await failed.api.attachDirectory();
  await failed.api.mapGitDirectory();
  const save = failed.context.globalState.update.bind(failed.context.globalState);
  failed.context.globalState.update = async (key, value) => {
    if (key === 'rocketbrain.datagripDefaultGitDirectoryMappings.v1' && !value.length) {
      throw Error('storage unavailable');
    }
    return save(key, value);
  };
  await assert.rejects(failed.api.detachDefaultDirectory({ kind: 'defaultAttachedRoot',
    resourceUri: failed.uri(attached) }), /storage unavailable/);
  assert.deepEqual(failed.defaultDirectories, [attached], 'a failed approval write cannot detach the folder');
  assert.deepEqual(failed.context.globalState.get('rocketbrain.datagripDefaultGitDirectoryMappings.v1'), [attached]);

  const notificationFailure = host({ withDefaultProject: true, dialogs: [[selection]], picks: [attached] });
  await notificationFailure.api.attachDirectory();
  await notificationFailure.api.mapGitDirectory();
  const detach = notificationFailure.defaultProject.detach.bind(notificationFailure.defaultProject);
  notificationFailure.defaultProject.detach = async directory => {
    await detach(directory);
    throw Error('post-save notification failed');
  };
  await assert.rejects(notificationFailure.api.detachDefaultDirectory({ kind: 'defaultAttachedRoot',
    resourceUri: notificationFailure.uri(attached) }), /post-save notification failed/);
  assert.deepEqual(notificationFailure.defaultDirectories, []);
  assert.deepEqual(notificationFailure.context.globalState.get('rocketbrain.datagripDefaultGitDirectoryMappings.v1'), [],
    'a completed detach cannot restore stale Git approval after a later error');
});

test('default Directory Mappings discards an async Git result after attachment or trust changes', async () => {
  for (const [change, expected] of [
    [ui => ui.defaultDirectories.splice(0), /Project directories changed/],
    [ui => { ui.vscode.workspace.isTrusted = false; }, /Project trust changed/],
    [ui => ui.setDataGripMode(false), /Open DataGrip mode/],
  ]) {
    const ui = host({ withDefaultProject: true });
    ui.defaultDirectories.push(attached);
    await ui.context.globalState.update('rocketbrain.datagripDefaultGitDirectoryMappings.v1', [attached]);
    let release, started;
    const pendingOpen = new Promise(resolve => { release = resolve; });
    const opened = new Promise(resolve => { started = resolve; });
    ui.vscode.extensions.getExtension = () => ({ isActive: true, exports: { getAPI: () => ({
      getRepository() { return null; },
      async openRepository(uri) { started(); await pendingOpen; return { rootUri: uri }; }
    }) } });
    const pending = ui.api.directoryMappings();
    await opened;
    change(ui);
    release();
    await assert.rejects(pending, expected);
  }
  const duringActivation = host({ withDefaultProject: true });
  duringActivation.defaultDirectories.push(attached);
  await duringActivation.context.globalState.update('rocketbrain.datagripDefaultGitDirectoryMappings.v1', [attached]);
  const delayed = delayGitActivation(duringActivation);
  const pending = duringActivation.api.directoryMappings();
  await delayed.started;
  duringActivation.vscode.workspace.isTrusted = false;
  delayed.release();
  await assert.rejects(pending, /Project trust changed/);
  assert.deepEqual(duringActivation.calls.gitOpened, [], 'a revoked trust must not reopen Git');
});

test('DataGrip Enable Version Control initializes only the selected project root after confirmation', async () => {
  const fresh = host({ folders: [project, attached] });
  assert.deepEqual(await fresh.api.enableVersionControlIntegration({ path: project }),
    { status: 'enabled', path: project, vcs: 'Git', initialized: true });
  assert.deepEqual(fresh.calls.initialized, [project]);
  assert.deepEqual(fresh.calls.gitOpened, [project]);
  assert.deepEqual(fresh.context.workspaceState.get('rocketbrain.datagripGitDirectoryMappings.v1'), [project]);
  assert.deepEqual(await fresh.api.enableVersionControlIntegration({ path: project }),
    { status: 'enabled', path: project, vcs: 'Git', initialized: false });
  assert.deepEqual(fresh.calls.initialized, [project]);
  assert.deepEqual(await fresh.api.enableVersionControlIntegration({ path: attached }),
    { status: 'enabled', path: attached, vcs: 'Git', initialized: false });
  assert.deepEqual(fresh.context.workspaceState.get('rocketbrain.datagripGitDirectoryMappings.v1'),
    [project, attached]);
  const invalid = host({ folders: [project] });
  await assert.rejects(invalid.api.enableVersionControlIntegration({ path: attached }), /open project directory/);
  assert.deepEqual(invalid.calls.initialized, []);
  const untrusted = host({ folders: [project], trusted: false });
  await assert.rejects(untrusted.api.enableVersionControlIntegration({ path: project }), /Trust the project/);
  assert.deepEqual(untrusted.calls.initialized, []);
  const missingGit = host({ folders: [project], gitAvailable: false });
  await assert.rejects(missingGit.api.enableVersionControlIntegration({ path: project }), /Git integration is unavailable/);
  assert.deepEqual(missingGit.calls.initialized, []);
  const failed = host({ folders: [project], gitInitFailure: Error('init failed') });
  await assert.rejects(failed.api.enableVersionControlIntegration({ path: project }), /Git could not initialize/);
  assert.equal(failed.context.workspaceState.get('rocketbrain.datagripGitDirectoryMappings.v1'), undefined);
});

test('DataGrip Git activation waits recheck trust, selected folder and mode before initializing', async () => {
  for (const [name, change, message] of [
    ['trust revoked', ui => { ui.vscode.workspace.isTrusted = false; }, /Trust the project/],
    ['folder closed', ui => { ui.vscode.workspace.workspaceFolders = []; }, /no longer open/],
    ['mode changed', ui => { ui.setDataGripMode(false); }, /Open DataGrip mode/],
  ]) {
    const ui = host({ folders: [project] });
    const delayed = delayGitActivation(ui);
    const pending = ui.api.enableVersionControlIntegration({ path: project });
    await delayed.started;
    change(ui);
    delayed.release();
    await assert.rejects(pending, message, name);
    assert.deepEqual(ui.calls.initialized, [], name);
    assert.equal(ui.context.workspaceState.get('rocketbrain.datagripGitDirectoryMappings.v1'), undefined, name);
  }
});

test('DataGrip Git activation does not save mapping after trust changes during repository open', async () => {
  const ui = host({ folders: [project] });
  let release, started;
  const pendingRepository = new Promise(resolve => { release = resolve; });
  const opening = new Promise(resolve => { started = resolve; });
  ui.vscode.extensions.getExtension = () => ({ isActive: true, exports: { getAPI: () => ({
    async openRepository(uri) { started(); await pendingRepository; return { rootUri: uri }; }
  }) } });
  const pending = ui.api.enableVersionControlIntegration({ path: project });
  await opening;
  assert.deepEqual(ui.calls.initialized, [project]);
  ui.vscode.workspace.isTrusted = false;
  release();
  await assert.rejects(pending, /Git was initialized, but Trust the project/);
  assert.equal(ui.context.workspaceState.get('rocketbrain.datagripGitDirectoryMappings.v1'), undefined);
});

test('DataGrip Git mapping save rolls back if the selected folder closes while persistence waits', async () => {
  const ui = host({ folders: [project] });
  const originalUpdate = ui.context.workspaceState.update.bind(ui.context.workspaceState);
  let release, started;
  const storageWait = new Promise(resolve => { release = resolve; });
  const storageStarted = new Promise(resolve => { started = resolve; });
  let first = true;
  ui.context.workspaceState.update = async (key, value) => {
    if (first) { first = false; started(); await storageWait; }
    return originalUpdate(key, value);
  };
  const pending = ui.api.enableVersionControlIntegration({ path: project });
  await storageStarted;
  ui.vscode.workspace.workspaceFolders = [];
  release();
  await assert.rejects(pending, /directory mapping was not saved.*no longer open/);
  assert.deepEqual(ui.context.workspaceState.get('rocketbrain.datagripGitDirectoryMappings.v1'), []);
});

test('cloned DataGrip project open preserves new-window, safe-mode and cancellation without Java import', async () => {
  const opened = host({ folders: [root], trustResults: ['safe-mode'], onOpenFolder({ context }) {
    assert.deepEqual(context.globalState.get('rocketbrain.datagripClonedProjectRoots.v1'), [attached],
      'the clone root must be persisted before another extension host opens');
  } });
  const success = await opened.api.openClonedDirectory({ path: attached, openInNewWindow: true, safeMode: true });
  assert.deepEqual(success, { status: 'opening', path: attached, model: 'datagrip',
    safeMode: true, requiresContinuation: false });
  assert.equal(opened.calls.opened[0].id, 'vscode.openFolder');
  assert.equal(opened.calls.opened[0].args[1].forceNewWindow, true);
  assert.equal(opened.context.globalState.get('rocketbrain.desktop.lastMode'), 'datagrip');
  assert.deepEqual(opened.context.globalState.get('rocketbrain.datagripClonedProjectRoots.v1'), [attached]);
  const newProject = host({ folders: [attached] });
  newProject.mapped.add(attached);
  await newProject.api.openClonedDirectory({ path: attached, openInNewWindow: false });
  assert.equal((await newProject.api.directoryMappings()).mappings[0].vcs, 'Git',
    'a new project created from a clone associates its Git root without an Attach step');
  const cancelled = host({ folders: [root], openFolderResult: false });
  cancelled.context.globalState.update('rocketbrain.desktop.lastMode', 'intellij');
  assert.deepEqual(await cancelled.api.openClonedDirectory({ path: attached, openInNewWindow: false }),
    { status: 'cancelled', step: 'open-folder' });
  assert.equal(cancelled.calls.opened[0].args[1].forceNewWindow, false);
  assert.equal(cancelled.context.globalState.get('rocketbrain.desktop.lastMode'), 'intellij');
  assert.deepEqual(cancelled.api.recentUris(), []);
  assert.equal(cancelled.context.globalState.get('rocketbrain.datagripClonedProjectRoots.v1'), undefined);
  const failed = host({ folders: [root], onOpenFolder() { throw Error('open failed'); } });
  await assert.rejects(failed.api.openClonedDirectory({ path: attached }), /open failed/);
  assert.equal(failed.context.globalState.get('rocketbrain.datagripClonedProjectRoots.v1'), undefined);
  const wrongTrust = host({ folders: [root], trustResults: ['safe-mode'] });
  await assert.rejects(wrongTrust.api.openClonedDirectory({ path: attached }), /not trusted/);
  assert.deepEqual(wrongTrust.calls.trust, [{ path: attached, verifyOnly: true }]);
  assert.deepEqual(wrongTrust.calls.opened, []);
  assert.equal(wrongTrust.context.globalState.get('rocketbrain.datagripClonedProjectRoots.v1'), undefined);
});

test('Directory Mappings Apply stages Git, None, Remove and Ignore as one project-scoped record', async () => {
  const ui = host({ folders: [project, attached] });
  ui.mapped.add(attached);
  const initial = await ui.api.directoryMappings();
  assert.deepEqual(initial.mappings.map(row => row.vcs), ['', ''], 'Git discovery alone is not approval');
  assert.deepEqual(initial.unregisteredRoots, [attached]);
  assert.equal(ui.context.workspaceState.get('rocketbrain.datagripDirectoryMappings.v1'), undefined,
    'opening Settings does not save an unstaged choice');

  const mapped = await ui.api.applyDirectoryMappings({ revision: initial.revision,
    mappings: [{ directory: attached, vcs: 'Git' }], ignoredRoots: [] });
  assert.deepEqual(mapped, { status: 'applied', mappings: [{ directory: attached, vcs: 'Git' }],
    ignoredRoots: [] });
  assert.deepEqual(ui.context.workspaceState.get('rocketbrain.datagripDirectoryMappings.v1'),
    { version: 1, mappings: mapped.mappings, ignoredRoots: [] });
  let listed = await ui.api.directoryMappings();
  assert.deepEqual(listed.mappings.map(row => row.vcs), ['', 'Git']);
  assert.deepEqual(listed.unregisteredRoots, []);
  const gitExtension = ui.vscode.extensions.getExtension;
  ui.vscode.extensions.getExtension = () => undefined;
  const unavailable = await ui.api.directoryMappings();
  assert.equal(unavailable.mappings[1].vcs, '');
  assert.equal(unavailable.mappings[1].configuredVcs, 'Git');
  assert.deepEqual(unavailable.unregisteredRoots, [],
    'a saved Git mapping is not unregistered when Git activation is temporarily unavailable');
  ui.vscode.extensions.getExtension = gitExtension;

  await ui.api.applyDirectoryMappings({ revision: listed.revision,
    mappings: [{ directory: attached, vcs: 'None' }], ignoredRoots: [] });
  listed = await ui.api.directoryMappings();
  assert.equal(listed.mappings[1].vcs, '', 'None suppresses the explicit Git mapping');
  assert.deepEqual(listed.unregisteredRoots, [attached]);

  await ui.api.applyDirectoryMappings({ revision: listed.revision, mappings: [], ignoredRoots: [attached] });
  listed = await ui.api.directoryMappings();
  assert.deepEqual(listed.ignoredRoots, [attached]);
  assert.deepEqual(listed.unregisteredRoots, [], 'Ignore hides a detected unregistered root');

  await ui.api.applyDirectoryMappings({ revision: listed.revision, mappings: [], ignoredRoots: [] });
  listed = await ui.api.directoryMappings();
  assert.deepEqual(listed.ignoredRoots, []);
  assert.deepEqual(listed.unregisteredRoots, [attached], 'Remove does not delete the Git repository');
  assert.equal(ui.files.has(path.join(attached, '.git')), true);
  ui.api.dispose();
  const restarted = registerDataGripProjects(ui.context, ui.vscode, { fileSystem: ui.fileSystem });
  assert.deepEqual((await restarted.directoryMappings()).unregisteredRoots, [attached],
    'the explicit Remove survives a fresh extension host');
  restarted.dispose();
});

test('Directory Mappings Apply rejects stale drafts, duplicate roots and unowned paths without writes', async () => {
  const ui = host({ folders: [project, attached] });
  const before = await ui.api.directoryMappings();
  await assert.rejects(ui.api.applyDirectoryMappings({ revision: before.revision,
    mappings: [{ directory: attached, vcs: 'Git' }, { directory: attached, vcs: 'None' }],
    ignoredRoots: [] }), /more than once/);
  await assert.rejects(ui.api.applyDirectoryMappings({ revision: before.revision,
    mappings: [{ directory: root, vcs: 'Git' }], ignoredRoots: [] }), /attached/);
  await assert.rejects(ui.api.applyDirectoryMappings({ revision: before.revision,
    mappings: [{ directory: attached, vcs: 'Git' }], ignoredRoots: [attached] }), /cannot also be ignored/);
  await ui.context.workspaceState.update('rocketbrain.datagripGitDirectoryMappings.v1', [attached]);
  await assert.rejects(ui.api.applyDirectoryMappings({ revision: before.revision,
    mappings: [], ignoredRoots: [] }), /changed while Settings was open/);
  assert.equal(ui.context.workspaceState.get('rocketbrain.datagripDirectoryMappings.v1'), undefined);
  const updated = await ui.api.directoryMappings();
  ui.vscode.workspace.isTrusted = false;
  await assert.rejects(ui.api.applyDirectoryMappings({ revision: updated.revision,
    mappings: [], ignoredRoots: [] }), /Trust the project/);
  assert.equal(ui.context.workspaceState.get('rocketbrain.datagripDirectoryMappings.v1'), undefined);
});

test('default project discovers an attached Git root without auto-opening it and clears Ignore on detach', async () => {
  const ui = host({ withDefaultProject: true });
  ui.defaultDirectories.push(attached);
  const before = await ui.api.directoryMappings();
  assert.equal(before.mappings[0].configured, false);
  assert.equal(before.mappings[0].detected, false);
  assert.deepEqual(before.unregisteredRoots, [attached]);
  assert.deepEqual(ui.calls.gitOpened, [], 'metadata discovery does not approve or open Git');
  await ui.api.applyDirectoryMappings({ revision: before.revision,
    mappings: [], ignoredRoots: [attached] });
  ui.api.dispose();
  const restarted = registerDataGripProjects(ui.context, ui.vscode,
    { fileSystem: ui.fileSystem, defaultProject: ui.defaultProject });
  const ignored = await restarted.directoryMappings();
  assert.deepEqual(ignored.ignoredRoots, [attached]);
  assert.deepEqual(ignored.unregisteredRoots, []);
  assert.deepEqual(ui.calls.gitOpened, [], 'ignored root is never reopened during listing');
  await restarted.detachDefaultDirectory({ kind: 'defaultAttachedRoot', resourceUri: ui.uri(attached) });
  assert.deepEqual(ui.context.globalState.get('rocketbrain.datagripDefaultDirectoryMappings.v1'),
    { version: 1, mappings: [], ignoredRoots: [] });
  await ui.defaultProject.attach(attached);
  assert.deepEqual((await restarted.directoryMappings()).unregisteredRoots, [attached],
    'reattachment must require a new Ignore decision');
  restarted.dispose();
});

test('default project Apply rolls back when the attachment changes during persistence', async () => {
  const ui = host({ withDefaultProject: true });
  ui.defaultDirectories.push(attached);
  const before = await ui.api.directoryMappings();
  const originalUpdate = ui.context.globalState.update.bind(ui.context.globalState);
  let release, started;
  const wait = new Promise(resolve => { release = resolve; });
  const writing = new Promise(resolve => { started = resolve; });
  let hold = true;
  ui.context.globalState.update = async (key, value) => {
    if (key === 'rocketbrain.datagripDefaultDirectoryMappings.v1' && hold) {
      hold = false; started(); await wait;
    }
    return originalUpdate(key, value);
  };
  const pending = ui.api.applyDirectoryMappings({ revision: before.revision,
    mappings: [{ directory: attached, vcs: 'Git' }], ignoredRoots: [] });
  await writing;
  ui.defaultDirectories.splice(0);
  release();
  await assert.rejects(pending, /Project directories changed/);
  assert.equal(ui.context.globalState.get('rocketbrain.datagripDefaultDirectoryMappings.v1'), undefined,
    'a post-write attachment change restores the previous record');
  assert.deepEqual(ui.calls.gitOpened, [attached], 'Git was opened only after explicit Apply');
});

test('Directory Mappings Apply rejects mode, trust or attachment changes during Git activation', async () => {
  for (const [change, message] of [
    [ui => ui.setDataGripMode(false), /Open DataGrip mode/],
    [ui => { ui.vscode.workspace.isTrusted = false; }, /Project trust changed/],
    [ui => { ui.vscode.workspace.workspaceFolders = []; }, /Project directories changed/]
  ]) {
    const ui = host({ folders: [attached] });
    const before = await ui.api.directoryMappings();
    const delayed = delayGitActivation(ui);
    const pending = ui.api.applyDirectoryMappings({ revision: before.revision,
      mappings: [{ directory: attached, vcs: 'Git' }], ignoredRoots: [] });
    await delayed.started;
    change(ui);
    delayed.release();
    await assert.rejects(pending, message);
    assert.equal(ui.context.workspaceState.get('rocketbrain.datagripDirectoryMappings.v1'), undefined);
  }
});

test('concurrent mapping writes cannot overwrite a pending Apply transaction', async () => {
  const ui = host({ folders: [attached] });
  const before = await ui.api.directoryMappings();
  const originalUpdate = ui.context.workspaceState.update.bind(ui.context.workspaceState);
  let release, started;
  const wait = new Promise(resolve => { release = resolve; });
  const writing = new Promise(resolve => { started = resolve; });
  ui.context.workspaceState.update = async (key, value) => {
    if (key === 'rocketbrain.datagripDirectoryMappings.v1') {
      started(); await wait;
    }
    return originalUpdate(key, value);
  };
  const first = ui.api.applyDirectoryMappings({ revision: before.revision,
    mappings: [{ directory: attached, vcs: 'Git' }], ignoredRoots: [] });
  await writing;
  await assert.rejects(ui.api.applyDirectoryMappings({ revision: before.revision,
    mappings: [], ignoredRoots: [attached] }), /change is in progress/);
  await assert.rejects(ui.api.mapGitDirectory(), /change is in progress/);
  release();
  assert.equal((await first).status, 'applied');
  assert.deepEqual(ui.context.workspaceState.get('rocketbrain.datagripDirectoryMappings.v1'),
    { version: 1, mappings: [{ directory: attached, vcs: 'Git' }], ignoredRoots: [] });
});

test('Settings Apply command returns a safe stale-draft reason for its own dialog', async () => {
  const ui = host({ folders: [attached] });
  const before = await ui.api.directoryMappings();
  await ui.context.workspaceState.update('rocketbrain.datagripGitDirectoryMappings.v1', [attached]);
  const apply = ui.commandsRegistered.get(commands.applyMappings);
  const result = await apply({ revision: before.revision, mappings: [], ignoredRoots: [] });
  assert.equal(result.status, 'failed');
  assert.match(result.message, /Directory mappings changed while Settings was open/);
  assert.deepEqual(ui.calls.errors, [], 'the Settings dialog owns Apply feedback');
  assert.equal(ui.context.workspaceState.get('rocketbrain.datagripDirectoryMappings.v1'), undefined);
});

test('Detach Directory from Project takes an attached directory out of the project with its Git mapping, and never the project itself', async () => {
  const ui = host({ folders: [project, attached] }), key = 'rocketbrain.datagripDirectoryMappings.v1', row = directory => ({ kind: 'directory', contextValue: 'rocketbrain.dbFiles.attachedRoot', resourceUri: ui.uri(directory) });
  await ui.context.workspaceState.update(key, { version: 1, mappings: [{ directory: project, vcs: 'Git' }, { directory: attached, vcs: 'Git' }], ignoredRoots: [attached] });
  await assert.rejects(ui.api.detachDirectory(row(project)), /folder of the project itself/);
  await assert.rejects(ui.api.detachDirectory(row(path.join(attached, 'sql'))), /Select a directory attached/);
  await assert.rejects(ui.api.detachDirectory(undefined), /Select a directory attached/);
  assert.deepEqual(ui.calls.detachWarnings, [], 'nothing is asked for what can not be detached');
  assert.deepEqual(await ui.api.detachDirectory(row(attached)), { state: 'detached', uri: ui.uri(attached).toString() });
  assert.deepEqual(ui.calls.attached, [{ start: 1, remove: 1, entry: undefined }]);
  assert.deepEqual(ui.context.workspaceState.get(key), { version: 1, mappings: [{ directory: project, vcs: 'Git' }], ignoredRoots: [] });
  assert.equal(ui.files.has(attached), true, 'its files stay on the disk');
  const kept = host({ folders: [project, attached], detachAnswer: undefined });
  kept.vscode.window.showWarningMessage = async () => undefined;
  assert.deepEqual(await kept.api.detachDirectory(row(attached)), { state: 'cancelled' }); assert.deepEqual(kept.calls.attached, []);
  // The mapping comes back when the editor keeps the folder.
  const refused = host({ folders: [project, attached] }); await refused.context.workspaceState.update(key, { version: 1, mappings: [{ directory: attached, vcs: 'Git' }], ignoredRoots: [] });
  refused.vscode.workspace.updateWorkspaceFolders = () => false;
  await assert.rejects(refused.api.detachDirectory(row(attached)), /could not be detached/);
  assert.deepEqual(refused.context.workspaceState.get(key).mappings, [{ directory: attached, vcs: 'Git' }]);
  // The project without a folder has attachments of its own.
  const blank = host({ withDefaultProject: true, dialogs: [[ui.uri(attached)]] }); await blank.api.attachDirectory();
  assert.equal((await blank.api.detachDirectory({ kind: 'defaultAttachedRoot', resourceUri: ui.uri(attached) })).state, 'detached-default');
});
