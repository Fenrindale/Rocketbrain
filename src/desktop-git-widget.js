'use strict';

const path = require('path');
const { inside } = require('./vcs/changelist-git');
const { repositoryAbove } = require('./vcs/repository-above');

const commandId = 'rocketbrain.desktop.gitBranch';
const refreshCommandId = 'rocketbrain.desktop.refreshGitHeader';
const unavailable = Object.freeze({ label: 'Git', available: false });
// Fetch needs a remote: both originals turn it off in the Git menu while the repository has none.
const remotesKey = 'rocketbrain.git.remotes';
// The Current File rows of the Git menu: on for a file that Git tracks, as in both originals.
const trackedKey = 'rocketbrain.git.fileTracked';
// The Git rows of the editor tab menu follow the file of the tab they are opened on: the tabs whose file Git tracks.
const tabsKey = 'rocketbrain.git.trackedTabs';
// The Git rows of the Project and Files tool windows follow the row they are opened on: the workbench gets the roots of the
// repositories and the files Git does not track, and marks the row the tree moves its focus to (docs/desktop-03710-git-tree-menus.md).
const filesCommandId = 'rocketbrain.desktop.gitFiles';
const FILES_LIMIT = 20000;

function registerDesktopGitWidget(vscode, { above = repositoryAbove } = {}) {
  let latest = unavailable;
  let disposed = false;
  let remotes = false;
  let tracked = false;
  let trackedTabs;
  let gitFiles;
  let apiWithListeners;
  let refreshTimer;
  const listeners = [];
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

  function watchRepository(repository) {
    if (repositoryListeners.has(repository)) return;
    const listener = repository?.state?.onDidChange?.(scheduleRefresh);
    if (listener) repositoryListeners.set(repository, listener);
  }

  function listenForGitChanges(api) {
    if (apiWithListeners === api) return;
    apiWithListeners = api;
    for (const repository of api.repositories || []) watchRepository(repository);
    const opened = api.onDidOpenRepository?.(repository => {
      watchRepository(repository);
      scheduleRefresh();
    });
    const closed = api.onDidCloseRepository?.(repository => {
      repositoryListeners.get(repository)?.dispose();
      repositoryListeners.delete(repository);
      scheduleRefresh();
    });
    const state = api.onDidChangeState?.(scheduleRefresh);
    for (const listener of [opened, closed, state]) if (listener) listeners.push(listener);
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
      listenForGitChanges(api);
      // With several repositories, one with a remote is enough (a Rocketbrain decision; only one repository was observed).
      const anyRemote = (api.repositories || []).some(item => (item.state?.remotes?.length ?? 0) > 0);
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
      // A file Git tracks lies in a repository and is not among its untracked files, which Git lists among the changes
      // with the status 7 (or apart, by a setting of Git).
      const isTracked = uri => {
        if (uri?.scheme !== 'file') return false;
        const owner = [...(api.repositories || [])]
          .filter(item => item.rootUri?.scheme === 'file' && inside(item.rootUri.fsPath, uri.fsPath))
          .sort((left, right) => right.rootUri.fsPath.length - left.rootUri.fsPath.length)[0];
        const same = change => typeof change?.uri?.fsPath === 'string' && path.relative(change.uri.fsPath, uri.fsPath) === '';
        return !!owner && ![...(owner.state?.untrackedChanges || []), ...(owner.state?.workingTreeChanges || []).filter(change => change.status === 7)].some(same);
      };
      const known = isTracked(editor);
      const repositories = [...(api.repositories || [])].filter(item => item.rootUri?.scheme === 'file');
      const files = { roots: repositories.map(item => item.rootUri.toString()), untracked: [...new Set(repositories.flatMap(item =>
        [...(item.state?.untrackedChanges || []), ...(item.state?.workingTreeChanges || []).filter(change => change.status === 7)])
        .map(change => change?.uri).filter(uri => uri?.scheme === 'file').map(uri => uri.toString()))].slice(0, FILES_LIMIT) };
      const filesText = JSON.stringify(files);
      if (filesText !== gitFiles) {
        gitFiles = filesText;
        Promise.resolve(vscode.commands.executeCommand(filesCommandId, files)).catch(() => {});
      }
      const tabs = [...new Set((vscode.window.tabGroups?.all || []).flatMap(group => group.tabs || [])
        .map(tab => tab.input?.uri).filter(isTracked).map(uri => uri.toString()))];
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
        repository = [...(api.repositories || [])]
          .filter(item => item.rootUri?.scheme === 'file' && inside(item.rootUri.fsPath, editor.fsPath))
          .sort((left, right) => right.rootUri.fsPath.length - left.rootUri.fsPath.length)[0];
      }

      if (!repository) {
        const candidates = folders.map(folder => getRepository(folder.uri)).filter(Boolean);
        const unique = new Map(candidates.map(item => [item.rootUri.toString(), item]));
        if (!unique.size) {
          for (const item of api.repositories || []) {
            if (folders.some(folder => folder.uri?.scheme === 'file' && item.rootUri?.scheme === 'file' &&
              (inside(folder.uri.fsPath, item.rootUri.fsPath) || inside(item.rootUri.fsPath, folder.uri.fsPath)))) {
              unique.set(item.rootUri.toString(), item);
            }
          }
        }
        if (unique.size === 1) repository = unique.values().next().value;
      }

      const name = repository?.state?.HEAD?.name;
      latest = typeof name === 'string' && name.trim()
        ? { label: name, available: true } : unavailable;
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
      registration.dispose();
      for (const listener of [...listeners, ...repositoryListeners.values()]) listener.dispose();
      listeners.length = 0;
      repositoryListeners.clear();
    }
  };
}

module.exports = { registerDesktopGitWidget, commandId, refreshCommandId, remotesKey, trackedKey, tabsKey, filesCommandId };
