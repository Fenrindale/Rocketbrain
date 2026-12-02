'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const { newInDirectory } = require('./desktop-new-resource');
const { checkPackage } = require('./java/file-templates');

const STORAGE_KEY = 'rocketbrain.project.window.v1';
const COMMANDS = Object.freeze({
  chooseView: 'rocketbrain.project.chooseView',
  nextView: 'rocketbrain.project.nextView',
  previousView: 'rocketbrain.project.previousView',
  options: 'rocketbrain.project.options',
  newItem: 'rocketbrain.project.newItem',
  preview: 'rocketbrain.project.preview',
  open: 'rocketbrain.project.openSelected',
  openRight: 'rocketbrain.project.openInRightSplit',
  activate: 'rocketbrain.project.activateFile',
  context: 'rocketbrain.project.contextMenu'
});
const VIEWS = Object.freeze([
  { id: 'project', label: 'Project' },
  { id: 'packages', label: 'Packages' },
  { id: 'projectFiles', label: 'Project Files' },
  { id: 'openFiles', label: 'Open Files' }
]);
const OPTION_CHOICES = Object.freeze([
  ['previewTab', 'Enable Preview Tab'],
  ['openSingleClick', 'Open Files with Single Click'],
  ['alwaysSelectOpenedFile', 'Always Select Opened File'],
  ['modules', 'Modules'],
  ['excludedFiles', 'Excluded Files'],
  ['compactMiddlePackages', 'Compact Middle Packages'],
  ['flattenPackages', 'Flatten Packages'],
  ['fileDetails', 'File Details'],
  ['foldersOnTop', 'Folders Always on Top']
]);
const PACKAGE_NAME = /^[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*$/u;
const PREVIEW_MAX_BYTES = 256 * 1024;
const escapeHtml = value => String(value).replace(/[&<>"']/gu, character => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[character]);
function previewHtml(title, text) {
  const nonce = crypto.randomBytes(16).toString('base64');
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const content = lines.map((line, index) => `<div class="line"><span class="number">${index + 1}</span>` +
    `<span class="code">${escapeHtml(line) || ' '}</span></div>`).join('');
  return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}';"><style nonce="${nonce}">
    html,body{height:100%;margin:0;background:var(--vscode-editor-background);color:var(--vscode-editor-foreground)}
    body{display:flex;flex-direction:column;font-family:var(--vscode-editor-font-family,monospace)}
    header{display:flex;align-items:center;gap:12px;padding:8px 12px;border-bottom:1px solid var(--vscode-panel-border);font-family:var(--vscode-font-family,sans-serif)}
    header strong{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;margin-right:auto}
    button{color:var(--vscode-button-foreground);background:var(--vscode-button-background);border:0;padding:5px 10px;cursor:pointer}
    button.secondary{color:var(--vscode-button-secondaryForeground);background:var(--vscode-button-secondaryBackground)}
    main{overflow:auto;flex:1;font-size:var(--vscode-editor-font-size,13px);line-height:var(--vscode-editor-line-height,20px)}
    .line{display:flex;min-height:1.4em;white-space:pre}.number{position:sticky;left:0;min-width:4em;box-sizing:border-box;padding-right:1em;text-align:right;user-select:none;color:var(--vscode-editorLineNumber-foreground);background:var(--vscode-editor-background)}
    .code{padding-right:16px}
  </style></head><body><header><strong>${escapeHtml(title)}</strong><button id="open">Open in Editor</button><button id="close" class="secondary">Close</button></header><main aria-label="File preview">${content}</main><script nonce="${nonce}">
    const vscode = acquireVsCodeApi();
    document.getElementById('open').addEventListener('click', () => vscode.postMessage({ type: 'open' }));
    document.getElementById('close').addEventListener('click', () => vscode.postMessage({ type: 'close' }));
    window.addEventListener('keydown', event => { if (event.key === 'Escape') { event.preventDefault(); vscode.postMessage({ type: 'close' }); } });
  </script></body></html>`;
}
const validPackage = value => {
  if (!PACKAGE_NAME.test(value || '')) return false;
  try { checkPackage(value); return true; } catch { return false; }
};
const localUri = uri => uri?.scheme === 'file' && !uri.authority && !uri.query && !uri.fragment &&
  typeof uri.fsPath === 'string' && path.isAbsolute(uri.fsPath);
const inside = (root, file) => {
  const relative = path.relative(root, file);
  return relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative);
};

async function newActions(project, item) {
  if (!item || item.contextValue !== 'rocketbrain.project.directory') return [];
  const actions = [
    { label: 'File', kind: 'file' },
    { label: 'Directory', kind: 'directory' }
  ];
  const roots = await project.availableSourceRoots({ includeFallback: false });
  if (roots.some(root => inside(root.fsPath, item.resourceUri.fsPath))) {
    actions.unshift({ label: 'Package', kind: 'package' });
    actions.push({ label: 'Java File from Template', kind: 'template' });
  }
  return actions;
}

async function createPackage(vscode, directory, name, assertCurrent, refresh) {
  if (!validPackage(name) || !assertCurrent()) throw Error('Enter a valid Java package name.');
  const folder = vscode.workspace.getWorkspaceFolder(directory);
  if (!localUri(directory) || !localUri(folder?.uri)) throw Error('Choose a local Project directory.');
  const root = await fs.realpath(folder.uri.fsPath);
  let current = await fs.realpath(directory.fsPath);
  if (!inside(root, current)) throw Error('The selected package directory left the workspace.');
  const parts = name.split('.');
  for (const [index, part] of parts.entries()) {
    if (!assertCurrent()) throw Error('The Project selection changed before package creation.');
    const next = path.join(current, part);
    if (!inside(root, next)) throw Error('The package path left the workspace.');
    try {
      const stat = await fs.lstat(next);
      if (index === parts.length - 1) throw Error('That package already exists.');
      if (!stat.isDirectory() || stat.isSymbolicLink()) throw Error('A package segment is not a plain directory.');
      current = await fs.realpath(next);
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      await fs.mkdir(next);
      current = await fs.realpath(next);
    }
    if (!inside(root, current)) throw Error('The package directory left the workspace.');
  }
  refresh();
  return vscode.Uri.file(current);
}

function registerProjectWindow(context, vscode, { project, projectView }) {
  if (!project || !projectView) throw Error('The Project tree and view are required.');
  const subscriptions = [];
  let disposed = false, activation, revealGeneration = 0;
  let previewPanel, previewUri, previewGeneration = 0, previewListeners = [];
  project.restoreState(context.workspaceState?.get(STORAGE_KEY));
  project.setActivateCommand(COMMANDS.activate);
  const persist = () => context.workspaceState?.update(STORAGE_KEY, project.getState());
  const current = item => item?.resourceUri ? item : projectView.activeItem;
  const requireCurrent = item => {
    if (disposed || !projectView.visible || item?.viewMode !== project.viewMode || !localUri(item?.resourceUri) ||
        !project.containingFolder(item.resourceUri)) throw Error('Select a current local Project item.');
    return item;
  };
  const reportError = error => void vscode.window.showErrorMessage('Project: ' + error.message);
  const closePreview = () => {
    const panel = previewPanel;
    previewPanel = undefined;
    previewUri = undefined;
    panel?.dispose();
    for (const listener of previewListeners.splice(0)) listener.dispose();
  };
  const command = (id, action) => subscriptions.push(vscode.commands.registerCommand(id, async (...args) => {
    try { return await action(...args); }
    catch (error) { reportError(error); return null; }
  }));
  const publishSelection = () => {
    const item = projectView.activeItem;
    const current = projectView.visible && item?.viewMode === project.viewMode;
    if (previewPanel && (!current || item.resourceUri?.toString() !== previewUri?.toString())) closePreview();
    void vscode.commands.executeCommand('setContext', 'rocketbrain.project.directorySelected',
      Boolean(current && item.contextValue === 'rocketbrain.project.directory'));
    void vscode.commands.executeCommand('setContext', 'rocketbrain.project.fileSelected',
      Boolean(current && item.contextValue === 'rocketbrain.project.file'));
  };

  async function chooseView() {
    const picked = await vscode.window.showQuickPick(VIEWS.map(value => ({ ...value,
      description: value.id === project.viewMode ? 'Current' : '' })), { title: 'Project View' });
    if (!picked || disposed) return;
    project.setViewMode(picked.id);
    await persist();
    return picked.id;
  }
  async function cycleView(step) {
    const index = VIEWS.findIndex(value => value.id === project.viewMode);
    const next = VIEWS[(index + step + VIEWS.length) % VIEWS.length];
    project.setViewMode(next.id);
    await persist();
    return next.id;
  }
  async function options() {
    const choices = OPTION_CHOICES.filter(([name]) => name !== 'excludedFiles' || project.viewMode === 'project')
      .filter(([name]) => name !== 'openSingleClick' || !project.options.previewTab)
      .filter(([name]) => !['modules', 'compactMiddlePackages', 'flattenPackages'].includes(name) ||
        project.viewMode === 'packages')
      .map(([name, label]) => ({ name, label, description: project.options[name] ? 'On' : 'Off' }));
    choices.push({ name: 'sortBy', label: 'Sort By', description: project.options.sortBy });
    const picked = await vscode.window.showQuickPick(choices, { title: 'Project View Options' });
    if (!picked || disposed) return;
    if (picked.name === 'sortBy') {
      const selected = await vscode.window.showQuickPick([
        { label: 'Name', id: 'name' }, { label: 'Type', id: 'type' },
        { label: 'Modification Time (Newest First)', id: 'modifiedNewest' },
        { label: 'Modification Time (Oldest First)', id: 'modifiedOldest' }
      ], { title: 'Project Sort By' });
      if (!selected || disposed) return;
      project.setOption('sortBy', selected.id);
    } else project.setOption(picked.name, !project.options[picked.name]);
    await persist();
    return project.getState();
  }
  async function newItem(item) {
    const selected = requireCurrent(current(item));
    if (!vscode.workspace.isTrusted) throw Error('Trust the workspace before creating a Project item.');
    const mode = project.viewMode, selectedUri = selected.resourceUri.toString();
    const isCurrent = () => !disposed && vscode.workspace.isTrusted && project.viewMode === mode &&
      projectView.visible && project.containingFolder(selected.resourceUri) &&
      selected.resourceUri.toString() === selectedUri;
    const actions = await newActions(project, selected);
    if (!actions.length) throw Error('Select a directory or package to create an item.');
    const picked = await vscode.window.showQuickPick(actions, { title: 'New', placeHolder: selected.label });
    if (!picked || !isCurrent()) return;
    if (picked.kind === 'template') return vscode.commands.executeCommand('rocketbrain.java.newFileFromTemplate',
      { resourceUri: selected.resourceUri, contextValue: 'rocketbrain.project.directory' });
    if (picked.kind === 'package') {
      const name = await vscode.window.showInputBox({ title: 'New Package',
        prompt: 'Enter a package name relative to the selected source directory',
        validateInput: value => validPackage(value) ? undefined : 'Enter a valid Java package name.' });
      if (name === undefined || !isCurrent()) return;
      return createPackage(vscode, selected.resourceUri, name, isCurrent, () => project.refresh());
    }
    return newInDirectory(vscode, selected.resourceUri, isCurrent, () => project.refresh(), { kind: picked.kind });
  }
  async function open(item, options = {}) {
    const selected = requireCurrent(current(item));
    if (selected.contextValue === 'rocketbrain.project.directory') {
      await projectView.reveal(selected, { select: true, focus: !options.preserveFocus, expand: true });
      return selected;
    }
    const uri = selected.resourceUri, mode = project.viewMode;
    const document = await vscode.workspace.openTextDocument(uri);
    if (disposed || mode !== project.viewMode || !project.containingFolder(uri) || document.isClosed) {
      throw Error('The Project file changed before opening.');
    }
    return vscode.window.showTextDocument(document, {
      preview: options.preview === true, preserveFocus: options.preserveFocus === true,
      ...(options.right && vscode.ViewColumn?.Beside ? { viewColumn: vscode.ViewColumn.Beside } : {})
    });
  }
  async function activate(uri) {
    if (!localUri(uri)) throw Error('Select a local Project file.');
    const item = await project.findFile(uri);
    if (!item) throw Error('The Project file is no longer in this view.');
    const now = Date.now(), key = uri.toString();
    const doubleClick = activation?.key === key && now - activation.time <= 600;
    activation = { key, time: now };
    if (!project.options.openSingleClick && !doubleClick) return;
    return open(item, { preview: project.options.previewTab && !doubleClick });
  }
  async function preview(item) {
    const selected = requireCurrent(current(item));
    if (selected.contextValue !== 'rocketbrain.project.file') throw Error('Select a Project file to preview.');
    const uri = selected.resourceUri, mode = project.viewMode;
    if (previewPanel && previewUri?.toString() === uri.toString()) {
      previewPanel.reveal(vscode.ViewColumn?.Beside, false);
      return { uri };
    }
    const generation = ++previewGeneration;
    const stat = await fs.lstat(uri.fsPath);
    if (!stat.isFile() || stat.isSymbolicLink()) throw Error('Preview requires a plain local file.');
    if (stat.size > PREVIEW_MAX_BYTES) throw Error('This file is too large for the preview. Open it in the editor.');
    const folder = vscode.workspace.getWorkspaceFolder(uri);
    if (!localUri(folder?.uri) || !inside(await fs.realpath(folder.uri.fsPath), await fs.realpath(uri.fsPath))) {
      throw Error('The preview file left the workspace.');
    }
    const document = await vscode.workspace.openTextDocument(uri);
    if (disposed || generation !== previewGeneration || mode !== project.viewMode || !projectView.visible ||
        !project.containingFolder(uri) || document.isClosed ||
        (projectView.activeItem && projectView.activeItem.resourceUri?.toString() !== uri.toString())) {
      throw Error('The Project file changed before previewing.');
    }
    const text = document.getText();
    if (Buffer.byteLength(text, 'utf8') > PREVIEW_MAX_BYTES || text.includes('\0')) {
      throw Error('This file cannot be shown in the preview.');
    }
    closePreview();
    const panel = vscode.window.createWebviewPanel('rocketbrain.projectPreview', `Preview: ${selected.label}`,
      { viewColumn: vscode.ViewColumn?.Beside, preserveFocus: false },
      { enableScripts: true, retainContextWhenHidden: false, localResourceRoots: [] });
    previewPanel = panel;
    previewUri = uri;
    panel.webview.html = previewHtml(selected.label, text);
    previewListeners = [panel.onDidDispose(() => {
      if (previewPanel !== panel) return;
      previewPanel = undefined;
      previewUri = undefined;
      for (const listener of previewListeners.splice(0)) listener.dispose();
    }), panel.webview.onDidReceiveMessage(message => {
      if (previewPanel !== panel) return;
      if (message?.type === 'close') closePreview();
      if (message?.type === 'open') {
        closePreview();
        return open(selected).catch(reportError);
      }
    })];
    return { uri };
  }
  async function contextMenu(item) {
    const selected = requireCurrent(current(item));
    const isDirectory = selected.contextValue === 'rocketbrain.project.directory';
    const actions = [
      ...(isDirectory ? [{ label: 'New…', command: COMMANDS.newItem }] :
        [{ label: 'Open', command: COMMANDS.open },
          { label: 'Open in Right Split', command: COMMANDS.openRight },
          { label: 'Preview', command: COMMANDS.preview }]),
      { label: 'Copy Path', command: 'rocketbrain.project.copyPath' },
      { label: 'Copy Reference', command: 'rocketbrain.project.copyReference' },
      { label: 'Reveal in Explorer', command: 'revealFileInOS' },
      { label: 'Synchronize', command: 'rocketbrain.project.synchronize' }
    ];
    const picked = await vscode.window.showQuickPick(actions, { title: selected.label + ' · Project Actions' });
    if (!picked || disposed) return;
    if (picked.command === 'rocketbrain.project.synchronize') return project.refresh();
    if (picked.command === 'revealFileInOS') return vscode.commands.executeCommand(picked.command, selected.resourceUri);
    return vscode.commands.executeCommand(picked.command, selected);
  }
  command(COMMANDS.chooseView, chooseView);
  command(COMMANDS.nextView, () => cycleView(1));
  command(COMMANDS.previousView, () => cycleView(-1));
  command(COMMANDS.options, options);
  command(COMMANDS.newItem, newItem);
  command(COMMANDS.preview, preview);
  command(COMMANDS.open, open);
  command(COMMANDS.openRight, item => open(item, { right: true }));
  command(COMMANDS.activate, activate);
  command(COMMANDS.context, contextMenu);
  if (projectView.onDidChangeActiveItem) subscriptions.push(projectView.onDidChangeActiveItem(publishSelection));
  if (projectView.onDidChangeVisibility) subscriptions.push(projectView.onDidChangeVisibility(publishSelection));
  subscriptions.push(project.onDidChangeTreeData(publishSelection));
  publishSelection();
  if (vscode.window.onDidChangeActiveTextEditor) subscriptions.push(vscode.window.onDidChangeActiveTextEditor(async editor => {
    const generation = ++revealGeneration;
    if (!project.options.alwaysSelectOpenedFile || !projectView.visible || !localUri(editor?.document?.uri)) return;
    try {
      const item = await project.findFile(editor.document.uri);
      if (item && generation === revealGeneration && projectView.visible &&
          vscode.window.activeTextEditor?.document === editor.document) {
        await projectView.reveal(item, { select: true, focus: false });
      }
    } catch (error) { reportError(error); }
  }));
  if (vscode.window.tabGroups?.onDidChangeTabs) subscriptions.push(vscode.window.tabGroups.onDidChangeTabs(() => {
    if (project.viewMode === 'openFiles') project.refresh();
  }));
  const api = { chooseView, cycleView, options, newItem, open, preview, contextMenu,
    dispose() { if (disposed) return; disposed = true; revealGeneration++;
      closePreview();
      void vscode.commands.executeCommand('setContext', 'rocketbrain.project.directorySelected', false);
      void vscode.commands.executeCommand('setContext', 'rocketbrain.project.fileSelected', false);
      for (const subscription of subscriptions) subscription.dispose(); } };
  context.subscriptions?.push(api);
  return api;
}

module.exports = { STORAGE_KEY, COMMANDS, VIEWS, OPTION_CHOICES, PACKAGE_NAME,
  newActions, createPackage, registerProjectWindow };
