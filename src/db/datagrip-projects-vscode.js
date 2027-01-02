'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { gitProgram } = require('../vcs/git-program');
const { existingProjectDirectoryUri } = require('../java/project-directory-default');
const run = promisify(execFile);

const recentKey = 'rocketbrain.datagripRecentProjects.v1';
const gitMappingKey = 'rocketbrain.datagripGitDirectoryMappings.v1';
const defaultGitMappingKey = 'rocketbrain.datagripDefaultGitDirectoryMappings.v1';
const mappingStateKey = 'rocketbrain.datagripDirectoryMappings.v1';
const defaultMappingStateKey = 'rocketbrain.datagripDefaultDirectoryMappings.v1';
const clonedProjectsKey = 'rocketbrain.datagripClonedProjectRoots.v1';
const commands = {
  new: 'rocketbrain.db.project.new',
  open: 'rocketbrain.db.project.open',
  recent: 'rocketbrain.db.project.recent',
  attach: 'rocketbrain.db.project.attachDirectory',
  detachDefault: 'rocketbrain.db.project.detachDefaultDirectory',
  detach: 'rocketbrain.db.project.detachDirectory',
  noteClone: 'rocketbrain.db.project.noteClonedDirectory',
  openClone: 'rocketbrain.db.project.openClonedDirectory',
  currentKind: 'rocketbrain.db.project.currentKind',
  mappings: 'rocketbrain.db.project.directoryMappings',
  applyMappings: 'rocketbrain.db.project.applyDirectoryMappings',
  mapGit: 'rocketbrain.db.project.mapGitDirectory',
  enableGit: 'rocketbrain.db.project.enableVersionControlIntegration'
};

function validProjectName(name) {
  return typeof name === 'string' && name.length > 0 && name.length <= 100 && name !== '.' && name !== '..' &&
    !/[<>:"/\\|?*\x00-\x1f]/u.test(name) && !/[. ]$/u.test(name) &&
    !/^(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\.|$)/iu.test(name);
}

function localFolder(uri) {
  if (uri?.scheme !== 'file' || uri.authority || uri.query || uri.fragment ||
      typeof uri.fsPath !== 'string' || !path.isAbsolute(uri.fsPath)) {
    throw Error('Choose a local project directory.');
  }
  return uri;
}

function registerDataGripProjects(context, vscode, { fileSystem = fs, defaultProject, isDataGripMode = () => true,
  gitInit = directory => run(gitProgram(), ['init'], { cwd: directory, windowsHide: true, timeout: 30000,
    env: Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^GIT_/i.test(key))) }) } = {}) {
  let disposed = false, busy = false, mappingWriteActive = false;
  let lastClonedDirectory;
  const subscriptions = [];
  const ready = () => {
    if (disposed || !isDataGripMode()) throw Error('Open DataGrip mode to manage DataGrip projects.');
  };

  async function withMappingWrite(action) {
    if (mappingWriteActive) throw Error('Another directory mapping change is in progress. Reopen Settings.');
    mappingWriteActive = true;
    try { return await action(); }
    finally { mappingWriteActive = false; }
  }

  async function existingDirectory(uri) {
    localFolder(uri);
    const stat = await fileSystem.stat(uri.fsPath);
    if (!stat.isDirectory()) throw Error('Choose an existing project directory.');
    ready();
    return uri;
  }

  function recentUris() {
    const stored = context.globalState.get(recentKey, []);
    if (!Array.isArray(stored)) return [];
    return [...new Set(stored.filter(value => typeof value === 'string' && path.isAbsolute(value)))].slice(0, 30);
  }

  async function remember(uri) {
    const current = recentUris();
    const key = process.platform === 'win32' ? uri.fsPath.toLocaleLowerCase() : uri.fsPath;
    await context.globalState.update(recentKey, [uri.fsPath, ...current.filter(value =>
      (process.platform === 'win32' ? value.toLocaleLowerCase() : value) !== key)].slice(0, 30));
  }

  /** Default project directory of System Settings, while it is there. */
  const usualDirectory = () => existingProjectDirectoryUri(vscode, vscode.workspace.getConfiguration?.('rocketbrain.datagrip')?.get('newProject.defaultParent', ''));

  async function chooseDirectory(title, defaultUri) {
    const chosen = await vscode.window.showOpenDialog({ title, canSelectFolders: true, canSelectFiles: false,
      canSelectMany: false, openLabel: 'Select Folder', ...(defaultUri && { defaultUri }) });
    if (!chosen?.length) return;
    if (chosen.length !== 1) throw Error('Choose one project directory.');
    ready();
    return existingDirectory(chosen[0]);
  }

  async function choosePlacement() {
    const hasProject = Boolean(vscode.workspace.workspaceFolders?.length);
    const policy = vscode.workspace.getConfiguration?.('rocketbrain.datagrip')?.get('openProjectIn', 'ask');
    if (hasProject && (policy === 'newWindow' || policy === 'thisWindow')) return policy;
    const items = [
      ...(hasProject || defaultProject ? [{ label: 'Attach', description: 'Add the folder to Files in this window', mode: 'attach' }] : []),
      { label: 'New Window', description: 'Keep the current project open', mode: 'newWindow' },
      { label: 'This Window', description: 'Close the current project and open the selected folder here', mode: 'thisWindow' }
    ];
    return (await vscode.window.showQuickPick(items, { title: 'Open Project',
      placeHolder: 'Choose where to open the project' }))?.mode;
  }

  async function reviewProjectTrust(uri, expected) {
    const result = await vscode.commands.executeCommand('rocketbrain.desktop.projectTrustDialog',
      { path: uri.fsPath, ...(expected && { verifyOnly: true }) });
    if (!result || !['trusted', 'safe-mode', 'cancelled'].includes(result.status) ||
        typeof result.path !== 'string' || !sameDirectory(result.path, uri.fsPath)) {
      throw Error('Project trust could not be reviewed. Reopen the project from the desktop menu.');
    }
    if (expected && result.status !== expected) {
      throw Error(expected === 'trusted' ? 'The cloned project is not trusted.' :
        'Safe Mode is unavailable because the cloned project is already trusted.');
    }
    return result.status;
  }

  async function openProjectUri(uri, mode, { reviewedTrust } = {}) {
    ready();
    await existingDirectory(uri);
    const placement = mode ?? await choosePlacement();
    if (!placement) return;
    ready();
    await existingDirectory(uri);
    if (placement === 'attach') {
      const folders = vscode.workspace.workspaceFolders || [];
      if (!folders.length) {
        if (!defaultProject) throw Error('Open a project before attaching another directory.');
        const result = await defaultProject.attach(uri.fsPath);
        return { state: result.state, uri: uri.toString() };
      }
      const key = process.platform === 'win32' ? uri.fsPath.toLocaleLowerCase() : uri.fsPath;
      if (folders.some(folder => (process.platform === 'win32' ? folder.uri.fsPath.toLocaleLowerCase() : folder.uri.fsPath) === key)) {
        return { state: 'already-attached', uri: uri.toString() };
      }
      const accepted = vscode.workspace.updateWorkspaceFolders(folders.length, 0, { uri, name: path.basename(uri.fsPath) });
      if (!accepted) throw Error('The current workspace could not attach that directory.');
      return { state: 'attached', uri: uri.toString() };
    }
    if (!['newWindow', 'thisWindow'].includes(placement)) throw Error('Choose Attach, New Window or This Window.');
    const trust = await reviewProjectTrust(uri, reviewedTrust);
    if (trust === 'cancelled') return { state: 'cancelled', uri: uri.toString() };
    ready();
    await existingDirectory(uri);
    const previousMode = context.globalState.get('rocketbrain.desktop.lastMode');
    await context.globalState.update('rocketbrain.desktop.lastMode', 'datagrip');
    let opened;
    try { opened = await vscode.commands.executeCommand('vscode.openFolder', uri,
      { forceNewWindow: placement === 'newWindow' }); }
    catch (error) {
      await context.globalState.update('rocketbrain.desktop.lastMode', previousMode);
      throw error;
    }
    if (opened === false) {
      await context.globalState.update('rocketbrain.desktop.lastMode', previousMode);
      return { state: 'cancelled', uri: uri.toString() };
    }
    await remember(uri);
    return { state: placement === 'newWindow' ? 'new-window' : 'this-window', uri: uri.toString(),
      ...(trust === 'safe-mode' && { safeMode: true }) };
  }

  async function newProject() {
    ready();
    const parent = await chooseDirectory('New Project · Parent Directory', usualDirectory());
    if (!parent) return;
    const name = await vscode.window.showInputBox({ title: 'New Project', prompt: 'Project name',
      value: 'Untitled', validateInput: value => validProjectName(value) ? undefined : 'Enter a valid project folder name.' });
    if (name === undefined) return;
    if (!validProjectName(name)) throw Error('Enter a valid project folder name.');
    const placement = await choosePlacement();
    if (!placement) return;
    ready();
    await existingDirectory(parent);
    const destination = vscode.Uri.file(path.join(parent.fsPath, name));
    localFolder(destination);
    try { await fileSystem.mkdir(destination.fsPath); }
    catch (error) {
      if (error?.code === 'EEXIST') throw Error('A file or directory with this project name already exists.');
      throw error;
    }
    const result = await openProjectUri(destination, placement);
    if (result?.state === 'cancelled') {
      // Only this call's newly created, still-empty directory may be removed.
      // A file added while the trust or window dialog was open must survive.
      try { await fileSystem.rmdir(destination.fsPath); }
      catch (error) {
        if (!['ENOENT', 'ENOTEMPTY', 'EEXIST'].includes(error?.code)) {
          throw Error(`The project was cancelled, but its new folder could not be removed: ${error.message}`);
        }
      }
    }
    return result;
  }

  async function openProject() {
    ready();
    const chosen = await chooseDirectory('Open Project', usualDirectory());
    return chosen && openProjectUri(chosen);
  }

  async function recentProjects() {
    ready();
    const choices = recentUris().map(value => ({ label: path.basename(value) || value,
      description: value, uri: vscode.Uri.file(value) }));
    if (!choices.length) {
      await vscode.window.showInformationMessage('No DataGrip projects have been opened through this project menu yet.');
      return;
    }
    const chosen = await vscode.window.showQuickPick(choices, { title: 'Recent Projects',
      placeHolder: 'Choose a recent project' });
    if (!chosen) return;
    return openProjectUri(chosen.uri);
  }

  async function attachDirectory() {
    ready();
    const chosen = await chooseDirectory('Attach Directory to Project',
      lastClonedDirectory && vscode.Uri.file(lastClonedDirectory));
    const result = chosen && await openProjectUri(chosen, 'attach');
    if (result?.state === 'attached' || result?.state === 'attached-default' ||
        result?.state === 'already-attached') lastClonedDirectory = undefined;
    return result;
  }

  /** The saved Git mappings of the project without a directory: { clear(), restore() }, or nothing when it has none. */
  function mappingsWithout(isDefault, directory) {
    const persisted = readMappingState(isDefault), { storage, key, legacyKey } = mappingStorage(isDefault), at = persisted.consolidated ? key : legacyKey;
    const prior = persisted.consolidated ? persisted.raw : explicitGitMappings(isDefault), stays = value => !sameDirectory(value, directory);
    const remaining = persisted.consolidated ? { version: 1, mappings: persisted.state.mappings.filter(row => stays(row.directory)),
      ignoredRoots: persisted.state.ignoredRoots.filter(stays) } : prior.filter(stays);
    const size = value => persisted.consolidated ? value.mappings.length + value.ignoredRoots.length : value.length;
    return size(remaining) === size(prior) ? undefined : { clear: () => storage.update(at, remaining), restore: () => storage.update(at, prior) };
  }

  /** Takes a directory that was attached out of the project again. The first folder is the project itself. */
  async function detachDirectoryImpl(target) {
    ready();
    if (target?.kind === 'defaultAttachedRoot') return detachDefaultDirectoryImpl(target);
    const directory = target?.resourceUri?.fsPath, folders = () => vscode.workspace.workspaceFolders || [];
    const at = () => typeof directory === 'string' ? folders().findIndex(folder => sameDirectory(folder.uri.fsPath, directory)) : -1;
    if (at() === 0) throw Error('This is the folder of the project itself. Only a directory that was attached to it can be detached.');
    if (at() < 0) throw Error('Select a directory attached to the project.');
    const answer = await vscode.window.showWarningMessage(`Detach "${path.basename(directory)}" from the project? Its files will stay on disk.`, { modal: true }, 'Detach');
    if (answer !== 'Detach') return { state: 'cancelled' };
    ready();
    if (at() < 1) throw Error('The directory is not attached to the project any more.');
    // An approval that stays would come back when the directory is attached again.
    const mappings = mappingsWithout(false, directory); await mappings?.clear();
    if (at() < 1 || !vscode.workspace.updateWorkspaceFolders(at(), 1)) { await mappings?.restore(); throw Error('The directory could not be detached.'); }
    return { state: 'detached', uri: target.resourceUri.toString() };
  }

  async function detachDefaultDirectoryImpl(target) {
    ready();
    if (!defaultProject || vscode.workspace.workspaceFolders?.length) {
      throw Error('Select a directory attached to the default project.');
    }
    const directory = target?.resourceUri?.fsPath;
    if (target?.kind !== 'defaultAttachedRoot' || typeof directory !== 'string') {
      throw Error('Select a directory attached to the default project.');
    }
    const project = await defaultProject.read();
    if (!project.attachedDirectories.some(value => sameDirectory(value, directory))) {
      throw Error('The selected directory is no longer attached to the default project.');
    }
    const answer = await vscode.window.showWarningMessage('Detach this directory from the default project? Its files will stay on disk.',
      { modal: true }, 'Detach');
    if (answer !== 'Detach') return { state: 'cancelled' };
    ready();
    const mappings = mappingsWithout(true, directory);
    if (!mappings) return defaultProject.detach(directory);
    // Clear the approval before detaching so a failed storage write cannot leave
    // a hidden mapping that silently reactivates if this path is attached again.
    await mappings.clear();
    try {
      ready();
      if (vscode.workspace.workspaceFolders?.length) {
        throw Error('The default project is no longer active.');
      }
      return await defaultProject.detach(directory);
    } catch (error) {
      // A post-save notification can fail after the project record was already
      // changed. Restore approval only if the attachment still exists.
      let attached = false;
      try {
        const current = await defaultProject.read();
        attached = current.attachedDirectories.some(value => sameDirectory(value, directory));
      } catch { /* Keep Git approval cleared when the attachment cannot be verified. */ }
      if (!attached) throw error;
      try { await mappings.restore(); }
      catch (restore) {
        throw Error(`The directory was not detached and its Git mapping could not be restored: ${restore.message}`);
      }
      throw error;
    }
  }

  async function clonedDirectory(input) {
    ready();
    const value = String(input?.path || '');
    if (!path.isAbsolute(value) || value === path.parse(value).root) throw Error('Choose a cloned directory.');
    const uri = vscode.Uri.file(value);
    await existingDirectory(uri);
    try { await fileSystem.stat(path.join(value, '.git')); }
    catch { throw Error('The selected directory is not a Git repository.'); }
    ready();
    return uri;
  }

  async function noteClonedDirectory(input) {
    const uri = await clonedDirectory(input);
    lastClonedDirectory = uri.fsPath;
    return { status: 'noted' };
  }

  function currentProjectKind() {
    ready();
    return { status: 'listed', projectKind: vscode.workspace.workspaceFolders?.length ? 'folder' :
      defaultProject ? 'default' : 'none' };
  }

  async function openClonedDirectory(input) {
    const uri = await clonedDirectory(input);
    if (input?.placement !== undefined && input.placement !== 'attach') {
      throw Error('Choose a supported cloned project placement.');
    }
    const prior = context.globalState.get(clonedProjectsKey);
    const roots = Array.isArray(prior) ? prior.filter(value => typeof value === 'string' && path.isAbsolute(value)) : [];
    await context.globalState.update(clonedProjectsKey,
      [uri.fsPath, ...roots.filter(value => !sameDirectory(value, uri.fsPath))].slice(0, 30));
    let result;
    try {
      result = await openProjectUri(uri, input?.placement === 'attach' ? 'attach' :
        input?.openInNewWindow === false ? 'thisWindow' : 'newWindow',
        { reviewedTrust: input?.safeMode === true ? 'safe-mode' : 'trusted' });
    } catch (error) {
      await context.globalState.update(clonedProjectsKey, prior);
      throw error;
    }
    if (result?.state === 'cancelled') {
      await context.globalState.update(clonedProjectsKey, prior);
      return { status: 'cancelled', step: 'open-folder' };
    }
    lastClonedDirectory = undefined;
    if (['attached', 'attached-default', 'already-attached'].includes(result?.state)) {
      return { status: 'attached', path: uri.fsPath, model: 'datagrip' };
    }
    return { status: 'opening', path: uri.fsPath, model: 'datagrip',
      safeMode: input?.safeMode === true, requiresContinuation: false };
  }

  function sameDirectory(left, right) {
    const normalized = value => process.platform === 'win32' ? value.toLocaleLowerCase() : value;
    return normalized(path.resolve(left)) === normalized(path.resolve(right));
  }

  function mappingStorage(isDefault) {
    return { storage: isDefault ? context.globalState : context.workspaceState,
      key: isDefault ? defaultMappingStateKey : mappingStateKey,
      legacyKey: isDefault ? defaultGitMappingKey : gitMappingKey };
  }

  function readMappingState(isDefault) {
    const { storage, key, legacyKey } = mappingStorage(isDefault);
    const raw = storage?.get(key);
    if (raw !== undefined) {
      if (raw?.version !== 1 || !Array.isArray(raw.mappings) || !Array.isArray(raw.ignoredRoots) ||
          raw.mappings.length > 100 || raw.ignoredRoots.length > 100 ||
          raw.mappings.some(row => typeof row?.directory !== 'string' ||
            !path.isAbsolute(row.directory) || !['Git', 'None'].includes(row.vcs)) ||
          raw.ignoredRoots.some(value => typeof value !== 'string' || !path.isAbsolute(value))) {
        throw Error('Saved DataGrip directory mappings are invalid. Review the project settings.');
      }
      return { raw, state: raw, consolidated: true };
    }
    const legacy = storage?.get(legacyKey, []);
    return { raw, consolidated: false, state: { version: 1,
      mappings: (Array.isArray(legacy) ? legacy : []).filter(value =>
        typeof value === 'string' && path.isAbsolute(value)).map(directory => ({ directory, vcs: 'Git' })),
      ignoredRoots: [] } };
  }

  function explicitGitMappings(isDefault = false) {
    return readMappingState(isDefault).state.mappings.filter(row => row?.vcs === 'Git' &&
      typeof row.directory === 'string' && path.isAbsolute(row.directory)).map(row => row.directory);
  }

  function mappingRevision(folders, isDefault, trusted) {
    const state = readMappingState(isDefault).state;
    return createHash('sha256').update(JSON.stringify({
      isDefault, trusted, directories: folders.map(folder => folder.uri.fsPath), state
    })).digest('hex');
  }

  async function mappingFolders() {
    const folders = vscode.workspace.workspaceFolders || [];
    if (folders.length || !defaultProject) return { folders, isDefault: false };
    const project = await defaultProject.read();
    ready();
    return { folders: project.attachedDirectories.map(directory => ({
      name: path.basename(directory), uri: vscode.Uri.file(directory)
    })), isDefault: true };
  }

  async function gitApi() {
    const extension = vscode.extensions?.getExtension('vscode.git');
    if (!extension) return;
    const exported = extension.isActive ? extension.exports : await extension.activate();
    return exported?.getAPI?.(1);
  }

  async function directoryMappings() {
    ready();
    const trusted = vscode.workspace.isTrusted;
    const api = trusted ? await gitApi() : undefined;
    ready();
    if (vscode.workspace.isTrusted !== trusted) throw Error('Project trust changed while loading directory mappings.');
    const { folders, isDefault } = await mappingFolders();
    const roots = folders.map(folder => folder.uri.fsPath);
    const revision = mappingRevision(folders, isDefault, trusted);
    const stillCurrent = async () => {
      ready();
      if (vscode.workspace.isTrusted !== trusted) throw Error('Project trust changed while loading directory mappings.');
      const current = await mappingFolders();
      if (current.isDefault !== isDefault || current.folders.length !== roots.length ||
          current.folders.some((folder, index) => !sameDirectory(folder.uri.fsPath, roots[index]))) {
        throw Error('Project directories changed while loading directory mappings. Reopen Settings.');
      }
      if (mappingRevision(current.folders, isDefault, trusted) !== revision) {
        throw Error('Directory mappings changed while loading. Reopen Settings.');
      }
    };
    await stillCurrent();
    const persisted = readMappingState(isDefault);
    const explicit = explicitGitMappings(isDefault);
    const ignoredRoots = persisted.state.ignoredRoots.filter(value => typeof value === 'string' &&
      path.isAbsolute(value) && roots.some(root => sameDirectory(root, value)));
    const clonedRoots = context.globalState.get(clonedProjectsKey, []);
    const mappings = [];
    for (const [index, folder] of folders.entries()) {
      let repository = api?.getRepository?.(folder.uri);
      // A default-project attachment is not a Code OSS workspace folder. Reopen
      // only its previously approved Git mapping after the extension host restarts.
      if (!repository && isDefault && api?.openRepository &&
          explicit.some(value => sameDirectory(value, folder.uri.fsPath))) {
        let metadata = false;
        try { await fileSystem.stat(path.join(folder.uri.fsPath, '.git')); metadata = true; }
        catch { /* A removed or inaccessible repository is not an active mapping. */ }
        await stillCurrent();
        if (metadata) {
          try { repository = await api.openRepository(folder.uri); }
          catch { /* An unavailable Git root remains visible without active mapping. */ }
          await stillCurrent();
        }
      }
      const detected = Boolean(repository?.rootUri?.fsPath &&
        sameDirectory(repository.rootUri.fsPath, folder.uri.fsPath));
      const chosen = persisted.state.mappings.find(row => typeof row?.directory === 'string' &&
        sameDirectory(row.directory, folder.uri.fsPath));
      const cloned = !persisted.consolidated && !isDefault && index === 0 &&
        Array.isArray(clonedRoots) && clonedRoots.some(value => typeof value === 'string' &&
          path.isAbsolute(value) && sameDirectory(value, folder.uri.fsPath));
      mappings.push({ path: folder.uri.fsPath, directory: folder.uri.fsPath,
        vcs: detected && (chosen?.vcs === 'Git' || (!chosen && cloned)) ? 'Git' : '',
        configured: Boolean(chosen || cloned), configuredVcs: chosen?.vcs || (cloned ? 'Git' : undefined),
        detected });
    }
    const unregisteredRoots = [];
    for (const row of mappings) {
      if (row.configuredVcs === 'Git' || ignoredRoots.some(value => sameDirectory(value, row.path))) continue;
      let metadata = false;
      try { await fileSystem.stat(path.join(row.path, '.git')); metadata = true; }
      catch { /* An unavailable Git root is not an actionable suggestion. */ }
      if (row.detected || metadata) unregisteredRoots.push(row.path);
    }
    await stillCurrent();
    return { status: 'listed', gitAvailable: Boolean(api?.openRepository), mappings,
      ignoredRoots, unregisteredRoots,
      revision, projectKind: isDefault ? 'default' : 'folder' };
  }

  async function applyDirectoryMappingsImpl(request) {
    ready();
    if (!vscode.workspace.isTrusted) throw Error('Trust the project before changing directory mappings.');
    if (!request || typeof request.revision !== 'string' || !Array.isArray(request.mappings) ||
        !Array.isArray(request.ignoredRoots) || request.mappings.length > 100 ||
        request.ignoredRoots.length > 100) {
      throw Error('Choose at most 100 directory mappings and ignored roots from the current project.');
    }
    const { folders, isDefault } = await mappingFolders();
    if (!folders.length) throw Error('Open or attach a project directory before changing mappings.');
    const roots = folders.map(folder => folder.uri.fsPath);
    const stillProject = async () => {
      ready();
      if (!vscode.workspace.isTrusted) throw Error('Project trust changed while changing directory mappings.');
      const current = await mappingFolders();
      if (current.isDefault !== isDefault || current.folders.length !== roots.length ||
          current.folders.some((folder, index) => !sameDirectory(folder.uri.fsPath, roots[index]))) {
        throw Error('Project directories changed while changing mappings. Reopen Settings.');
      }
      return current.folders;
    };
    const stillCurrent = async () => {
      const current = await stillProject();
      if (mappingRevision(current, isDefault, true) !== request.revision) {
        throw Error('Directory mappings changed while Settings was open. Reopen Settings.');
      }
    };
    await stillCurrent();
    const attached = directory => {
      if (typeof directory !== 'string' || !path.isAbsolute(directory) ||
          !roots.some(root => sameDirectory(root, directory))) {
        throw Error('Choose a directory attached to this DataGrip project.');
      }
      return roots.find(root => sameDirectory(root, directory));
    };
    const normalized = [];
    let api;
    for (const row of request.mappings) {
      if (!['Git', 'None'].includes(row?.vcs)) throw Error('Choose Git or None for a directory mapping.');
      const directory = attached(row.directory);
      if (normalized.some(item => sameDirectory(item.directory, directory))) {
        throw Error('The same directory is mapped more than once.');
      }
      await existingDirectory(vscode.Uri.file(directory));
      await stillCurrent();
      if (row.vcs === 'Git') {
        try { await fileSystem.stat(path.join(directory, '.git')); }
        catch { throw Error('The selected directory is not a Git repository.'); }
        api ||= await gitApi();
        await stillCurrent();
        if (!api?.openRepository) throw Error('The Git integration is unavailable.');
        const repository = await api.openRepository(vscode.Uri.file(directory));
        await stillCurrent();
        if (!repository?.rootUri?.fsPath || !sameDirectory(repository.rootUri.fsPath, directory)) {
          throw Error('The selected directory could not be mapped to its Git repository.');
        }
      }
      normalized.push({ directory, vcs: row.vcs });
    }
    const ignoredRoots = [];
    for (const value of request.ignoredRoots) {
      const directory = attached(value);
      if (ignoredRoots.some(root => sameDirectory(root, directory))) continue;
      if (normalized.some(row => sameDirectory(row.directory, directory))) {
        throw Error('A mapped directory cannot also be ignored.');
      }
      await existingDirectory(vscode.Uri.file(directory));
      try { await fileSystem.stat(path.join(directory, '.git')); }
      catch { throw Error('Only a Git repository root can be ignored.'); }
      await stillCurrent();
      ignoredRoots.push(directory);
    }
    await stillCurrent();
    const { storage, key } = mappingStorage(isDefault);
    const previous = readMappingState(isDefault).raw;
    const next = { version: 1, mappings: normalized, ignoredRoots };
    const isSaved = () => JSON.stringify(storage.get(key)) === JSON.stringify(next);
    try {
      await storage.update(key, next);
      await stillProject();
      if (!isSaved()) throw Error('Directory mappings changed while they were being saved. Reopen Settings.');
    } catch (error) {
      if (isSaved()) {
        try { await storage.update(key, previous); }
        catch (restore) {
          throw Error(`Directory mappings could not be restored after a failed save: ${restore.message}`);
        }
      }
      throw error;
    }
    return { status: 'applied', mappings: normalized, ignoredRoots };
  }

  async function mapGitDirectoryImpl() {
    ready();
    if (!vscode.workspace.isTrusted) throw Error('Trust the project before mapping a Git directory.');
    const { folders, isDefault } = await mappingFolders();
    if (!folders.length) throw Error('Open or attach a project directory before mapping Git.');
    const chosen = await vscode.window.showQuickPick(folders.map(folder => ({
      label: folder.name, description: folder.uri.fsPath, uri: folder.uri
    })), { title: 'Directory Mappings', placeHolder: 'Choose a project directory to map to Git' });
    if (!chosen) return { status: 'cancelled' };
    const stillSelected = async () => {
      ready();
      if (!vscode.workspace.isTrusted) throw Error('Trust the project before mapping a Git directory.');
      const current = await mappingFolders();
      if (current.isDefault !== isDefault || !current.folders.some(folder =>
        sameDirectory(folder.uri.fsPath, chosen.uri.fsPath))) {
        throw Error('The selected directory is no longer attached to this project.');
      }
    };
    await stillSelected();
    ready();
    await existingDirectory(chosen.uri);
    try { await fileSystem.stat(path.join(chosen.uri.fsPath, '.git')); }
    catch { throw Error('The selected directory is not a Git repository.'); }
    const api = await gitApi();
    await stillSelected();
    if (!api?.openRepository) throw Error('The Git integration is unavailable.');
    const repository = await api.openRepository(chosen.uri);
    await stillSelected();
    if (!repository?.rootUri?.fsPath || !sameDirectory(repository.rootUri.fsPath, chosen.uri.fsPath)) {
      throw Error('The selected directory could not be mapped to its Git repository.');
    }
    const persisted = readMappingState(isDefault);
    const existing = explicitGitMappings(isDefault);
    if (!existing.some(value => sameDirectory(value, chosen.uri.fsPath)) ||
        persisted.state.ignoredRoots.some(value => sameDirectory(value, chosen.uri.fsPath))) {
      const { storage, key, legacyKey } = mappingStorage(isDefault);
      const saveKey = persisted.consolidated ? key : legacyKey;
      const next = persisted.consolidated ? { version: 1,
        mappings: [...persisted.state.mappings.filter(row => !sameDirectory(row.directory, chosen.uri.fsPath)),
          { directory: chosen.uri.fsPath, vcs: 'Git' }],
        ignoredRoots: persisted.state.ignoredRoots.filter(value => !sameDirectory(value, chosen.uri.fsPath)) } :
        [...existing, chosen.uri.fsPath];
      const prior = persisted.consolidated ? persisted.raw : existing;
      await storage.update(saveKey, next);
      try { await stillSelected(); }
      catch (error) {
        await storage.update(saveKey, prior);
        throw error;
      }
    }
    return { status: 'mapped', path: chosen.uri.fsPath, vcs: 'Git' };
  }

  async function enableVersionControlIntegrationImpl(input) {
    ready();
    if (!vscode.workspace.isTrusted) throw Error('Trust the project before enabling version control integration.');
    const folders = (vscode.workspace.workspaceFolders || []).filter(folder =>
      folder.uri?.scheme === 'file' && path.isAbsolute(folder.uri.fsPath));
    if (!folders.length) throw Error('Open a DataGrip project before enabling version control integration.');
    if (input?.path !== undefined && (typeof input.path !== 'string' || !path.isAbsolute(input.path))) {
      throw Error('Choose an open project directory.');
    }
    const selected = input?.path ? folders.find(folder => sameDirectory(folder.uri.fsPath, input.path)) :
      folders.length === 1 ? folders[0] : await vscode.window.showQuickPick(folders.map(folder => ({
        label: folder.name, description: folder.uri.fsPath, uri: folder.uri
      })), { title: 'Enable Version Control Integration', placeHolder: 'Choose a project directory' });
    if (!selected) {
      if (input?.path) throw Error('Choose an open project directory.');
      return { status: 'cancelled' };
    }
    const uri = selected.uri;
    const currentTarget = () => {
      ready();
      if (!vscode.workspace.isTrusted) {
        throw Error('Trust the project before enabling version control integration.');
      }
      if (!(vscode.workspace.workspaceFolders || []).some(folder =>
        folder.uri?.scheme === 'file' && path.isAbsolute(folder.uri.fsPath) &&
        sameDirectory(folder.uri.fsPath, uri.fsPath))) {
        throw Error('The selected DataGrip project is no longer open. Open version control setup again.');
      }
    };
    const currentDirectory = async () => {
      currentTarget();
      await existingDirectory(uri);
      currentTarget();
    };
    await currentDirectory();
    const api = await gitApi();
    await currentDirectory();
    if (!api?.openRepository) throw Error('The Git integration is unavailable.');
    let initialized = false;
    const verifyCurrent = async () => {
      try { await currentDirectory(); }
      catch (failure) {
        if (initialized) throw Error(`Git was initialized, but ${failure.message}`);
        throw failure;
      }
    };
    try { await fileSystem.stat(path.join(uri.fsPath, '.git')); }
    catch (error) {
      if (error?.code !== 'ENOENT') throw error;
      await currentDirectory();
      try { await gitInit(uri.fsPath); }
      catch (failure) { throw Error(`Git could not initialize the project repository: ${failure.message}`); }
      initialized = true;
      await verifyCurrent();
      try { await fileSystem.stat(path.join(uri.fsPath, '.git')); }
      catch { throw Error('Git initialization finished but its repository metadata is unavailable.'); }
    }
    await verifyCurrent();
    let repository;
    try { repository = await api.openRepository(uri); }
    catch (error) {
      if (initialized) throw Error(`Git was initialized, but integration could not open the repository: ${error.message}`);
      throw error;
    }
    await verifyCurrent();
    if (!repository?.rootUri?.fsPath || !sameDirectory(repository.rootUri.fsPath, uri.fsPath)) {
      throw Error(initialized ? 'Git was initialized, but its project root could not be verified.' :
        'The selected directory belongs to another Git repository. Choose that repository root.');
    }
    const persisted = readMappingState(false);
    const existing = explicitGitMappings();
    if (!existing.some(value => sameDirectory(value, uri.fsPath)) ||
        persisted.state.ignoredRoots.some(value => sameDirectory(value, uri.fsPath))) {
      await verifyCurrent();
      try {
        const { storage, key, legacyKey } = mappingStorage(false);
        const saveKey = persisted.consolidated ? key : legacyKey;
        const next = persisted.consolidated ? { version: 1,
          mappings: [...persisted.state.mappings.filter(row => !sameDirectory(row.directory, uri.fsPath)),
            { directory: uri.fsPath, vcs: 'Git' }],
          ignoredRoots: persisted.state.ignoredRoots.filter(value => !sameDirectory(value, uri.fsPath)) } :
          [...existing, uri.fsPath];
        await storage.update(saveKey, next);
        try { currentTarget(); }
        catch (change) {
          await storage.update(saveKey, persisted.consolidated ? persisted.raw : existing);
          throw change;
        }
      }
      catch (error) {
        if (initialized) throw Error(`Git was initialized, but its directory mapping was not saved: ${error.message}`);
        throw error;
      }
    }
    return { status: 'enabled', path: uri.fsPath, vcs: 'Git', initialized };
  }

  const detachDefaultDirectory = target => withMappingWrite(() => detachDefaultDirectoryImpl(target));
  const detachDirectory = target => withMappingWrite(() => detachDirectoryImpl(target));
  const applyDirectoryMappings = request => withMappingWrite(() => applyDirectoryMappingsImpl(request));
  const mapGitDirectory = () => withMappingWrite(() => mapGitDirectoryImpl());
  const enableVersionControlIntegration = input => withMappingWrite(() => enableVersionControlIntegrationImpl(input));

  for (const [name, id] of Object.entries(commands)) subscriptions.push(vscode.commands.registerCommand(id, async (...args) => {
    if (busy) return;
    busy = true;
    try {
      return await ({ new: newProject, open: openProject, recent: recentProjects, attach: attachDirectory,
        detachDefault: detachDefaultDirectory, detach: detachDirectory,
        noteClone: noteClonedDirectory, openClone: openClonedDirectory, currentKind: currentProjectKind,
        mappings: directoryMappings,
        applyMappings: applyDirectoryMappings, mapGit: mapGitDirectory,
        enableGit: enableVersionControlIntegration })[name](...args);
    } catch (error) {
      if (name === 'applyMappings') return { status: 'failed', message: error.message };
      if (!disposed) await vscode.window.showErrorMessage('DataGrip Project: ' + error.message);
    } finally { busy = false; }
  }));
  return { newProject, openProject, recentProjects, attachDirectory, detachDefaultDirectory, detachDirectory, openProjectUri, recentUris,
    noteClonedDirectory, openClonedDirectory, currentProjectKind, directoryMappings,
    applyDirectoryMappings, mapGitDirectory,
    enableVersionControlIntegration,
    dispose() { disposed = true; for (const subscription of subscriptions) subscription.dispose(); } };
}

module.exports = { commands, validProjectName, registerDataGripProjects };
