'use strict';

// File > Rename Project… of DataGrip mode (docs/desktop-04170-rename-project.md). DataGrip 2026.3 asked "Enter new project name:"
// with the current name chosen. A JetBrains project keeps a name of its own in .idea/.name; the title bar shows that name in place of
// the folder's name, and the folder keeps its name.
const fs = require('node:fs/promises');
const path = require('node:path');

const COMMAND = 'rocketbrain.project.renameProject';
const NAME_KEY = 'rocketbrain.projectName';
const LONGEST = 255;

/** The project name a text holds: its first line, trimmed; undefined when that is empty, too long or holds control characters. */
function projectNameOf(text) {
  const line = String(text ?? '').replace(/^﻿/u, '').split(/\r?\n/u)[0].trim();
  return line && line.length <= LONGEST && !/[\u0000-\u001f\u007f]/u.test(line) ? line : undefined;
}

function registerProjectName(vscode, { getMode } = {}) {
  let disposed = false, sent;
  const folder = () => {
    const first = vscode.workspace.workspaceFolders?.[0];
    return first?.uri?.scheme === 'file' ? first : undefined;
  };
  const nameFile = first => path.join(first.uri.fsPath, '.idea', '.name');
  async function read(first = folder()) {
    if (!first) return undefined;
    try { return projectNameOf(await fs.readFile(nameFile(first), 'utf8')); } catch { return undefined; }
  }
  // The title bar reads the name from this context value; an empty one leaves it to the folder.
  async function publish() {
    const name = await read() ?? '';
    if (disposed || name === sent) return name;
    sent = name;
    try { await vscode.commands.executeCommand('setContext', NAME_KEY, name); } catch { sent = undefined; }
    return name;
  }
  async function rename() {
    if (getMode?.() !== 'datagrip') throw Error('Rename Project is a DataGrip mode action.');
    if (!vscode.workspace.isTrusted) throw Error('Trust this project before renaming it.');
    const first = folder();
    if (!first) throw Error('Open a project first.');
    const current = await read(first) ?? first.name;
    const chosen = await vscode.commands.executeCommand('rocketbrain.desktop.askText',
      { title: 'Rename Project', caption: 'Enter new project name:', width: 419, mark: true, needed: true, value: current });
    if (disposed || typeof chosen !== 'string') return undefined;
    const name = projectNameOf(chosen);
    if (!name) throw Error(`A project name is one line of at most ${LONGEST} characters.`);
    if (name === current) return { name, changed: false };
    await fs.mkdir(path.dirname(nameFile(first)), { recursive: true });
    await fs.writeFile(nameFile(first), name, 'utf8');
    await publish();
    return { name, changed: true };
  }
  const subscriptions = [vscode.commands.registerCommand(COMMAND, async () => {
    try { return await rename(); } catch (error) { void vscode.window.showErrorMessage(`Rename Project: ${error.message}`); return undefined; }
  })];
  const first = folder();
  const watcher = first && vscode.RelativePattern ? vscode.workspace.createFileSystemWatcher?.(new vscode.RelativePattern(first, '.idea/.name')) : undefined;
  if (watcher) subscriptions.push(watcher, watcher.onDidChange(() => void publish()), watcher.onDidCreate(() => void publish()), watcher.onDidDelete(() => void publish()));
  const folders = vscode.workspace.onDidChangeWorkspaceFolders?.(() => void publish());
  if (folders) subscriptions.push(folders);
  void publish();
  return { rename, publish, dispose() { disposed = true; for (const item of subscriptions) item.dispose(); } };
}

module.exports = { registerProjectName, projectNameOf, COMMAND, NAME_KEY };
