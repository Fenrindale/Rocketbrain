'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');

const recentKey = 'rocketbrain.datagripRecentProjects.v1';
const commands = {
  new: 'rocketbrain.db.project.new',
  open: 'rocketbrain.db.project.open',
  recent: 'rocketbrain.db.project.recent',
  attach: 'rocketbrain.db.project.attachDirectory'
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

function registerDataGripProjects(context, vscode, { fileSystem = fs, isDataGripMode = () => true } = {}) {
  let disposed = false, busy = false;
  const subscriptions = [];
  const ready = () => {
    if (disposed || !isDataGripMode()) throw Error('Open DataGrip mode to manage DataGrip projects.');
  };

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

  async function chooseDirectory(title) {
    const chosen = await vscode.window.showOpenDialog({ title, canSelectFolders: true, canSelectFiles: false,
      canSelectMany: false, openLabel: 'Select Folder' });
    if (!chosen?.length) return;
    if (chosen.length !== 1) throw Error('Choose one project directory.');
    ready();
    return existingDirectory(chosen[0]);
  }

  async function choosePlacement() {
    const hasProject = Boolean(vscode.workspace.workspaceFolders?.length);
    const items = [
      ...(hasProject ? [{ label: 'Attach', description: 'Add the folder to Files in this window', mode: 'attach' }] : []),
      { label: 'New Window', description: 'Keep the current project open', mode: 'newWindow' },
      { label: 'This Window', description: 'Close the current project and open the selected folder here', mode: 'thisWindow' }
    ];
    return (await vscode.window.showQuickPick(items, { title: 'Open Project',
      placeHolder: 'Choose where to open the project' }))?.mode;
  }

  async function openProjectUri(uri, mode) {
    ready();
    await existingDirectory(uri);
    const placement = mode ?? await choosePlacement();
    if (!placement) return;
    ready();
    await existingDirectory(uri);
    if (placement === 'attach') {
      const folders = vscode.workspace.workspaceFolders || [];
      if (!folders.length) throw Error('Open a project before attaching another directory.');
      const key = process.platform === 'win32' ? uri.fsPath.toLocaleLowerCase() : uri.fsPath;
      if (folders.some(folder => (process.platform === 'win32' ? folder.uri.fsPath.toLocaleLowerCase() : folder.uri.fsPath) === key)) {
        return { state: 'already-attached', uri: uri.toString() };
      }
      const accepted = vscode.workspace.updateWorkspaceFolders(folders.length, 0, { uri, name: path.basename(uri.fsPath) });
      if (!accepted) throw Error('The current workspace could not attach that directory.');
      return { state: 'attached', uri: uri.toString() };
    }
    if (!['newWindow', 'thisWindow'].includes(placement)) throw Error('Choose Attach, New Window or This Window.');
    await context.globalState.update('rocketbrain.desktop.lastMode', 'datagrip');
    await remember(uri);
    await vscode.commands.executeCommand('vscode.openFolder', uri, { forceNewWindow: placement === 'newWindow' });
    return { state: placement === 'newWindow' ? 'new-window' : 'this-window', uri: uri.toString() };
  }

  async function newProject() {
    ready();
    const parent = await chooseDirectory('New Project · Parent Directory');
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
    return openProjectUri(destination, placement);
  }

  async function openProject() {
    ready();
    const chosen = await chooseDirectory('Open Project');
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
    const chosen = await chooseDirectory('Attach Directory to Project');
    return chosen && openProjectUri(chosen, 'attach');
  }

  for (const [name, id] of Object.entries(commands)) subscriptions.push(vscode.commands.registerCommand(id, async (...args) => {
    if (busy) return;
    busy = true;
    try {
      return await ({ new: newProject, open: openProject, recent: recentProjects, attach: attachDirectory })[name](...args);
    } catch (error) {
      if (!disposed) await vscode.window.showErrorMessage('DataGrip Project: ' + error.message);
    } finally { busy = false; }
  }));
  return { newProject, openProject, recentProjects, attachDirectory, openProjectUri, recentUris,
    dispose() { disposed = true; for (const subscription of subscriptions) subscription.dispose(); } };
}

module.exports = { commands, validProjectName, registerDataGripProjects };
