'use strict';

const path = require('path');
const { inside } = require('./vcs/changelist-git');
const { repositoryAbove } = require('./vcs/repository-above');

// What Git ignores in a repository, from its root. A folder that is ignored as a whole stands for its files, so that none of them is read.
const listIgnored = root => require('./vcs/git-log-data').git(root, ['ls-files', '-z', '--others', '--ignored', '--exclude-standard', '--directory']).then(text => text.split('\0').filter(Boolean));

const commandId = 'rocketbrain.desktop.gitBranch';
const refreshCommandId = 'rocketbrain.desktop.refreshGitHeader';
const unavailable = Object.freeze({ label: 'Git', available: false });
// Fetch needs a remote: both originals turn it off in the Git menu while the repository has none.
const remotesKey = 'rocketbrain.git.remotes';
// The Current File rows of the Git menu: on for a file that Git tracks, as in both originals.
const trackedKey = 'rocketbrain.git.fileTracked';
// The Git rows of the editor tab menu follow the file of the tab they are opened on: the tabs whose file Git tracks.
const tabsKey = 'rocketbrain.git.trackedTabs';
// Add and Add to .gitignore follow whether Git does not track the file of the editor yet, or has it added but not committed
// (docs/desktop-03720-git-add-ignore.md).
const untrackedKey = 'rocketbrain.git.fileUntracked';
const addedKey = 'rocketbrain.git.fileAdded';
// Show Current Revision and Rollback… follow a tracked file with changes, Rollback… of the project any change Git tracks
// (docs/desktop-03730-git-revision-rollback.md).
const changedKey = 'rocketbrain.git.fileChanged';
// Files that Git ignores are neither tracked nor among the changes: Add, Compare with Branch or Tag… and Rollback… alone are on for them
// (docs/desktop-05990-git-details.md).
const ignoredKey = 'rocketbrain.git.fileIgnored', ignoredTabsKey = 'rocketbrain.git.ignoredTabs';
const changesKey = 'rocketbrain.git.hasChanges';
// Git's status numbers of the Git extension: added to the index, untracked, and added with --intent-to-add.
const INDEX_ADDED = 1, UNTRACKED = 7, IGNORED = 8, INTENT_TO_ADD = 9;
// The Git rows of the Project and Files tool windows follow the row they are opened on: the workbench gets the roots of the
// repositories and the files Git does not track, and marks the row the tree moves its focus to (docs/desktop-03710-git-tree-menus.md).
const filesCommandId = 'rocketbrain.desktop.gitFiles';
const FILES_LIMIT = 20000;
// Looking for ignored files goes through all folders, so the next look waits at least this long and ten times as long as the last one took.
const IGNORED_PAUSE = 2000;
const LISTS = ['untrackedChanges', 'workingTreeChanges', 'indexChanges', 'mergeChanges'];
const fileKey = file => process.platform === 'win32' ? path.resolve(file).toLowerCase() : path.resolve(file);

/**
 * What the lists of a repository say of its files. A file is untracked when Git lists it with the status 7 (among the changes, or apart
 * by a setting of Git), added when it is in the index as new but in no commit yet, changed when Git lists another change of it, and
 * tracked otherwise. `before` comes back as long as the lists name the same: Git makes them anew for every question, with the addresses
 * of its last look at the files in them.
 */
function readRepository(repository, before) {
  const found = LISTS.map(name => repository.state?.[name] || []);
  const isSame = (list, old) => list.length === old.length && list.every((change, index) => change?.uri === old[index].uri && change?.status === old[index].status);
  if (before && found.every((list, at) => isSame(list, before.lists[at]))) return before;
  const lists = found.map(list => list.map(change => ({ uri: change?.uri, status: change?.status }))), [apart, working, index, merge] = lists, states = new Map();
  const untracked = [...apart, ...working.filter(change => change.status === UNTRACKED)];
  const added = [...index.filter(change => change.status === INDEX_ADDED), ...working.filter(change => change.status === INTENT_TO_ADD)];
  const changed = [...index, ...working, ...merge].filter(change => ![UNTRACKED, IGNORED].includes(change.status));
  // A file can stand in several lists: untracked comes before added, and that before changed.
  for (const [state, changes] of [['changed', changed], ['added', added], ['untracked', untracked]]) for (const { uri } of changes) if (typeof uri?.fsPath === 'string') states.set(fileKey(uri.fsPath), state);
  return { lists, untracked, added, changed, stateOf: file => states.get(fileKey(file)) ?? 'tracked' };
}

function registerDesktopGitWidget(vscode, { above = repositoryAbove, ignoredIn = listIgnored } = {}) {
  let latest = unavailable;
  let disposed = false;
  let remotes = false;
  let tracked = false;
  let fileState;
  let anyChanges;
  let trackedTabs, ignoredTabs, toldIgnored;
  const ignored = new Map(); // By the root: what Git ignores there, as keys and as files.
  let gitFiles;
  let looks = new Map();
  let toldRoots;
  let toldLooks;
  let apiWithListeners;
  let extensionWithListeners;
  let refreshTimer;
  const listeners = [];
  const apiListeners = [];
  const repositoryListeners = new Map();
  const lookedAbove = new Set();

  function scheduleRefresh() {
    if (disposed || refreshTimer) return;
    refreshTimer = setTimeout(() => {
      refreshTimer = undefined;
      if (!disposed) {
        try { Promise.resolve(vscode.commands.executeCommand(refreshCommandId)).catch(() => {}); }
        catch { /* The workbench may still be starting or shutting down. */ }
      }
    }, 0);
  }

  // Git answers a new object for the same repository each time, so a repository is known by its folder.
  function forgetRepository(repository) {
    const root = String(repository?.rootUri);
    repositoryListeners.get(root)?.dispose();
    repositoryListeners.delete(root);
  }

  function watchRepository(repository) {
    forgetRepository(repository);
    const listener = repository?.state?.onDidChange?.(scheduleRefresh);
    if (listener) repositoryListeners.set(String(repository.rootUri), listener);
  }

  // The interface of Git is a new object at every call as well. What it belongs to stays, and is listened to once.
  function listenForGitChanges(api, extension) {
    if (apiWithListeners === api || extensionWithListeners === extension) return;
    apiWithListeners = api;
    extensionWithListeners = extension;
    for (const listener of [...apiListeners.splice(0), ...repositoryListeners.values()]) listener.dispose();
    repositoryListeners.clear();
    for (const repository of api.repositories || []) watchRepository(repository);
    const opened = api.onDidOpenRepository?.(repository => {
      watchRepository(repository);
      scheduleRefresh();
    });
    const closed = api.onDidCloseRepository?.(repository => {
      forgetRepository(repository);
      scheduleRefresh();
    });
    const state = api.onDidChangeState?.(scheduleRefresh);
    for (const listener of [opened, closed, state]) if (listener) apiListeners.push(listener);
  }

  // What Git ignores comes after the rest, and the header is read again when it is something else than before.
  function readIgnored(root, look) {
    if (!vscode.workspace.isTrusted) return;
    const known = ignored.get(root) ?? { keys: new Set(), files: [], text: '', next: 0 }; ignored.set(root, known);
    if (known.look === look) return;
    if (known.isBusy || known.timer) { known.wanted = look; return; }
    const wait = known.next - Date.now();
    if (wait > 0) { known.wanted = look; known.timer = setTimeout(() => { known.timer = undefined; if (!disposed) readIgnored(root, known.wanted); }, wait); known.timer.unref?.(); return; }
    known.isBusy = true; known.look = known.wanted = look; const start = Date.now();
    Promise.resolve().then(() => ignoredIn(root)).catch(() => []).then(list => {
      known.isBusy = false; known.next = Date.now() + Math.max(IGNORED_PAUSE, (Date.now() - start) * 10); if (disposed) return;
      const text = list.join('\0');
      if (text !== known.text) { known.text = text; known.files = list.slice(0, FILES_LIMIT).map(name => path.join(root, name.replace(/\/$/, ''))); known.keys = new Set(known.files.map(fileKey)); scheduleRefresh(); }
      if (known.wanted !== look) readIgnored(root, known.wanted);
    });
  }
  function isIgnored(root, file) {
    const keys = ignored.get(root)?.keys; if (!keys?.size) return false;
    const top = fileKey(root); for (let at = fileKey(file); at.length > top.length; at = path.dirname(at)) if (keys.has(at)) return true;
    return false;
  }

  // A project folder inside a repository uses that repository, without the question Code OSS asks at the start.
  async function openAbove(api) {
    if (!vscode.workspace.isTrusted) return;
    for (const { uri } of vscode.workspace.workspaceFolders || []) {
      if (uri?.scheme !== 'file' || lookedAbove.has(uri.fsPath)) continue;
      lookedAbove.add(uri.fsPath);
      const root = await above(uri.fsPath, { git: api.git?.path });
      if (root && !disposed) await api.openRepository?.(vscode.Uri.file(root));
    }
  }

  for (const listener of [
    vscode.window.onDidChangeActiveTextEditor?.(scheduleRefresh),
    vscode.workspace.onDidChangeWorkspaceFolders?.(scheduleRefresh),
    vscode.window.tabGroups?.onDidChangeTabs?.(scheduleRefresh),
  ]) if (listener) listeners.push(listener);

  async function read() {
    if (disposed) return unavailable;
    try {
      const extension = vscode.extensions?.getExtension('vscode.git');
      if (!extension) return latest = unavailable;
      if (!extension.isActive) await extension.activate();
      if (disposed || !extension.isActive) return latest = unavailable;
      const api = extension.exports?.getAPI(1);
      if (!api) return latest = unavailable;
      listenForGitChanges(api, extension.exports);
      const all = [...(api.repositories || [])], repositories = all.filter(item => item.rootUri?.scheme === 'file');
      // With several repositories, one with a remote is enough (a Rocketbrain decision; only one repository was observed).
      const anyRemote = all.some(item => (item.state?.remotes?.length ?? 0) > 0);
      if (anyRemote !== remotes) {
        remotes = anyRemote;
        Promise.resolve(vscode.commands.executeCommand('setContext', remotesKey, anyRemote)).catch(() => {});
      }
      openAbove(api).catch(() => { /* The header then shows no branch. */ });

      const getRepository = uri => {
        try { return api.getRepository?.(uri); } catch { return undefined; }
      };

      const folders = vscode.workspace.workspaceFolders || [];
      const editor = vscode.window.activeTextEditor?.document?.uri;
      looks = new Map(repositories.map(item => [item.rootUri.toString(), readRepository(item, looks.get(item.rootUri.toString()))]));
      const lookOf = repository => looks.get(repository.rootUri.toString());
      for (const item of repositories) readIgnored(item.rootUri.fsPath, lookOf(item));
      const stateOf = uri => {
        if (uri?.scheme !== 'file') return undefined;
        const owner = repositories.filter(item => inside(item.rootUri.fsPath, uri.fsPath))
          .sort((left, right) => right.rootUri.fsPath.length - left.rootUri.fsPath.length)[0];
        const state = owner && lookOf(owner).stateOf(uri.fsPath);
        return state === 'tracked' && isIgnored(owner.rootUri.fsPath, uri.fsPath) ? 'ignored' : state;
      };
      const isTracked = uri => ['tracked', 'changed'].includes(stateOf(uri));
      const editorState = stateOf(editor), known = ['tracked', 'changed'].includes(editorState);
      if (editorState !== fileState) {
        for (const [key, value] of [[untrackedKey, 'untracked'], [addedKey, 'added'], [changedKey, 'changed'], [ignoredKey, 'ignored']]) {
          if ((fileState === value) !== (editorState === value)) Promise.resolve(vscode.commands.executeCommand('setContext', key, editorState === value)).catch(() => {});
        }
        fileState = editorState;
      }
      // The lists of all files are made again only after Git found something else, or for other repositories.
      const roots = [...looks.keys()].join('\n'), now = [...looks.values()], skipped = repositories.flatMap(item => ignored.get(item.rootUri.fsPath)?.files ?? []), skippedText = skipped.join('\n');
      if (roots !== toldRoots || skippedText !== toldIgnored || now.some((look, at) => look !== toldLooks[at])) {
        toldRoots = roots;
        toldLooks = now;
        toldIgnored = skippedText;
        const uris = changes => [...new Set(changes.map(change => change.uri).filter(uri => uri?.scheme === 'file').map(uri => uri.toString()))].slice(0, FILES_LIMIT);
        const added = uris(now.flatMap(look => look.added)), isAdded = new Set(added);
        const files = { roots: repositories.map(item => item.rootUri.toString()), untracked: uris(now.flatMap(look => look.untracked)), added,
          changed: uris(now.flatMap(look => look.changed)).filter(uri => !isAdded.has(uri)), ...skipped.length ? { ignored: skipped.slice(0, FILES_LIMIT).map(file => vscode.Uri.file(file).toString()) } : {} };
        const someChanges = now.some(look => look.changed.length > 0);
        if (someChanges !== anyChanges) {
          anyChanges = someChanges;
          Promise.resolve(vscode.commands.executeCommand('setContext', changesKey, someChanges)).catch(() => {});
        }
        const filesText = JSON.stringify(files);
        if (filesText !== gitFiles) {
          gitFiles = filesText;
          Promise.resolve(vscode.commands.executeCommand(filesCommandId, files)).catch(() => {});
        }
      }
      const open = (vscode.window.tabGroups?.all || []).flatMap(group => group.tabs || []).map(tab => tab.input?.uri), tabs = [...new Set(open.filter(isTracked).map(uri => uri.toString()))];
      const skippedTabs = [...new Set(open.filter(uri => stateOf(uri) === 'ignored').map(uri => uri.toString()))];
      if (skippedTabs.join('\n') !== (ignoredTabs ?? '')) {
        ignoredTabs = skippedTabs.join('\n');
        Promise.resolve(vscode.commands.executeCommand('setContext', ignoredTabsKey, skippedTabs)).catch(() => {});
      }
      if (tabs.join('\n') !== trackedTabs) {
        trackedTabs = tabs.join('\n');
        Promise.resolve(vscode.commands.executeCommand('setContext', tabsKey, tabs)).catch(() => {});
      }
      if (known !== tracked) {
        tracked = known;
        Promise.resolve(vscode.commands.executeCommand('setContext', trackedKey, known)).catch(() => {});
      }
      const inWorkspace = editor?.scheme === 'file' && folders.some(folder =>
        folder.uri?.scheme === 'file' && inside(folder.uri.fsPath, editor.fsPath));
      let repository = inWorkspace ? getRepository(editor) : undefined;

      if (!repository && inWorkspace) {
        repository = repositories.filter(item => inside(item.rootUri.fsPath, editor.fsPath))
          .sort((left, right) => right.rootUri.fsPath.length - left.rootUri.fsPath.length)[0];
      }

      if (!repository) {
        const candidates = folders.map(folder => getRepository(folder.uri)).filter(Boolean);
        const unique = new Map(candidates.map(item => [item.rootUri.toString(), item]));
        if (!unique.size) {
          for (const item of all) {
            if (folders.some(folder => folder.uri?.scheme === 'file' && item.rootUri?.scheme === 'file' &&
              (inside(folder.uri.fsPath, item.rootUri.fsPath) || inside(item.rootUri.fsPath, folder.uri.fsPath)))) {
              unique.set(item.rootUri.toString(), item);
            }
          }
        }
        if (unique.size === 1) repository = unique.values().next().value;
      }

      const head = repository?.state?.HEAD, name = head?.name;
      // The commits the branch has and its remote branch has not (ahead), and the other way round (behind), for the arrows of the widget.
      const count = value => Number.isInteger(value) && value > 0 ? value : 0, ahead = count(head?.ahead), behind = count(head?.behind);
      latest = typeof name === 'string' && name.trim()
        ? { label: name, available: true, ...ahead ? { ahead } : {}, ...behind ? { behind } : {} } : unavailable;
    } catch {
      latest = unavailable;
    }
    return latest;
  }

  const registration = vscode.commands.registerCommand(commandId, read);
  return {
    get label() { return latest.label; },
    get available() { return latest.available; },
    read,
    dispose() {
      disposed = true;
      latest = unavailable;
      clearTimeout(refreshTimer);
      for (const known of ignored.values()) clearTimeout(known.timer);
      registration.dispose();
      for (const listener of [...listeners.splice(0), ...apiListeners.splice(0), ...repositoryListeners.values()]) listener.dispose();
      repositoryListeners.clear();
    }
  };
}

module.exports = { registerDesktopGitWidget, commandId, refreshCommandId, remotesKey, trackedKey, tabsKey, filesCommandId, untrackedKey, addedKey, changedKey, changesKey, ignoredKey, ignoredTabsKey };
