'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { newInDirectory } = require('./desktop-new-resource');
const { checkPackage } = require('./java/file-templates');
const { normalizeScopes: normalizeLegacyScopes } = require('./project-scopes');
const { normalizeScopes: normalizeNamedScopes } = require('./db/scopes-model');
const {normalizeFileNesting} = require('./project-file-nesting');
const { createProjectCompare } = require('./project-compare-vscode');
const { createProjectFileTypes } = require('./project-file-types-vscode');
const { runNewModuleFlow } = require('./java/new-module-vscode');

const STORAGE_KEY = 'rocketbrain.project.window.v1';
const COMMANDS = Object.freeze({
  chooseView: 'rocketbrain.project.chooseView',
  selectView: 'rocketbrain.project.selectView',
  getView: 'rocketbrain.project.getView',
  nextView: 'rocketbrain.project.nextView',
  previousView: 'rocketbrain.project.previousView',
  options: 'rocketbrain.project.options',
  optionState: 'rocketbrain.project.optionState',
  applyOption: 'rocketbrain.project.applyOption',
  fileNestingState: 'rocketbrain.project.fileNestingState',
  saveFileNesting: 'rocketbrain.project.saveFileNesting',
  scopeState: 'rocketbrain.project.scopeState',
  newItem: 'rocketbrain.project.newItem',
  preview: 'rocketbrain.project.preview',
  previewOpen: 'rocketbrain.project.previewOpen',
  previewDismissed: 'rocketbrain.project.previewDismissed',
  open: 'rocketbrain.project.openSelected',
  openRight: 'rocketbrain.project.openInRightSplit',
  openSpecial: 'rocketbrain.project.openSpecial',
  previewSpecial: 'rocketbrain.project.previewSpecial',
  openSpecialRight: 'rocketbrain.project.openSpecialRight',
  activateSpecial: 'rocketbrain.project.activateSpecial',
  newSpecial: 'rocketbrain.project.newSpecial',
  renameSpecialConsole: 'rocketbrain.project.renameSpecialConsole',
  duplicateSpecialConsole: 'rocketbrain.project.duplicateSpecialConsole',
  moveSpecialConsole: 'rocketbrain.project.moveSpecialConsole',
  deleteSpecialConsole: 'rocketbrain.project.deleteSpecialConsole',
  activate: 'rocketbrain.project.activateFile',
  followRow: 'rocketbrain.project.followRow',
  openLibraryEntry: 'rocketbrain.project.openLibraryEntry',
  revealUri: 'rocketbrain.project.revealUri',
  context: 'rocketbrain.project.contextMenu',
  compareSelected: 'rocketbrain.project.compareSelected',
  compareWith: 'rocketbrain.project.compareWith',
  compareFileWithEditor: 'rocketbrain.project.compareFileWithEditor',
  compareWithClipboard: 'rocketbrain.project.compareWithClipboard',
  blankDiff: 'rocketbrain.project.openBlankDiff',
  associateFileType: 'rocketbrain.project.associateFileType',
  fileTypesSettings: 'rocketbrain.project.fileTypesSettings',
  fileTypesState: 'rocketbrain.project.fileTypesState',
  fileTypesReplace: 'rocketbrain.project.fileTypesReplace'
});
const VIEWS = Object.freeze([
  { id: 'project', label: 'Project' },
  { id: 'packages', label: 'Packages' },
  { id: 'projectFiles', label: 'Project Files' },
  { id: 'production', label: 'Production' },
  { id: 'tests', label: 'Tests' },
  { id: 'markdown', label: 'Markdown' },
  { id: 'openFiles', label: 'Open Files' },
  { id: 'scratches', label: 'Scratches and Consoles' }
]);
// A scope of the former Project scope list as a named scope: each included path is a branch that leaves out the excluded paths.
function legacyScopeAsNamed(scope) {
  return { id: scope.id, name: scope.name,
    pattern: scope.include.map(rule => [rule, ...scope.exclude.map(excluded => '!' + excluded)].join('&&')).join('||') };
}
const OPTION_CHOICES = Object.freeze([
  ['previewTab', 'Enable Preview Tab'],
  ['openSingleClick', 'Open Files with Single Click'],
  ['alwaysSelectOpenedFile', 'Always Select Opened File'],
  ['modules', 'Modules'],
  ['members', 'Members'],
  ['excludedFiles', 'Excluded Files'],
  ['scratchesAndConsoles', 'Scratches and Consoles'],
  ['libraryContents', 'Library Contents'],
  ['flattenPackages', 'Flatten Packages'],
  ['abbreviateQualifiedNames', 'Abbreviate Qualified Names'],
  ['compactMiddlePackages', 'Compact Middle Packages'],
  ['fileDetails', 'File Details'],
  ['fileNesting', 'File Nesting…'],
  ['foldersOnTop', 'Folders Always on Top']
]);
const OPTION_GROUPS = Object.freeze({
  behavior: Object.freeze(['previewTab', 'openSingleClick', 'alwaysSelectOpenedFile']),
  appearance: Object.freeze(['modules', 'members', 'excludedFiles', 'scratchesAndConsoles', 'libraryContents',
    'flattenPackages', 'abbreviateQualifiedNames', 'compactMiddlePackages', 'fileDetails', 'fileNesting', 'foldersOnTop'])
});
const SORT_CHOICES = Object.freeze([
  ['name', 'Name'], ['type', 'Type'],
  ['modifiedNewest', 'Modification Time (Newest First)'],
  ['modifiedOldest', 'Modification Time (Oldest First)']
]);
const PACKAGE_NAME = /^[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*$/u;
const PREVIEW_MAX_BYTES = 256 * 1024;
const PREVIEW_MAX_LINES = 5000;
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
  const folder = project.containingFolder(item.resourceUri);
  if (project.viewMode === 'project' && folder?.uri?.fsPath === item.resourceUri.fsPath) {
    actions.push({ label: 'Module', kind: 'module' });
  }
  const roots = await project.availableSourceRoots({ includeFallback: false });
  if (roots.some(root => inside(root.fsPath, item.resourceUri.fsPath))) {
    actions.unshift({ label: 'Package', kind: 'package' });
    actions.unshift({ label: 'Java Class', kind: 'javaClass' });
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

function registerProjectWindow(context, vscode, { project, projectView, getJavaWorkbench, fileScopes,
  newModuleFlow = runNewModuleFlow }) {
  if (!project || !projectView) throw Error('The Project tree and view are required.');
  const subscriptions = [];
  let disposed = false, activation, revealGeneration = 0;
  const compare = createProjectCompare(vscode, { project, projectView, isDisposed: () => disposed });
  const fileTypes = createProjectFileTypes(context, vscode, { isDisposed: () => disposed });
  let previewUri, previewItem, previewToken, previewGeneration = 0;
  const savedState = context.workspaceState?.get(STORAGE_KEY);
  project.restoreState(savedState);
  // Scopes saved by the former Project scope list stay with the Project state until they have moved to Settings › Scopes.
  let legacyScopes = [];
  try { legacyScopes = normalizeLegacyScopes(savedState?.scopes || []); }
  catch { /* An unreadable former list is left out. */ }
  const movingScopes = [], keptScopes = [];
  if (fileScopes?.adopt) for (const scope of legacyScopes) {
    try { movingScopes.push(normalizeNamedScopes([legacyScopeAsNamed(scope)])[0]); }
    catch { keptScopes.push(scope); }
  }
  // The Project view's scope views are the named scopes of Settings › Scopes (orig-idea/project-edit-scopes-0284.png). Scopes
  // still moving over are listed meanwhile so that a saved scope view stays chosen.
  const startScopes = () => {
    const named = fileScopes?.snapshot().scopes || [];
    const names = new Set(named.map(row => row.name.toLowerCase())), ids = new Set(named.map(row => row.id));
    return [...named, ...movingScopes.filter(row => !names.has(row.name.toLowerCase()) && !ids.has(row.id))].slice(0, 32);
  };
  try { project.setScopes(startScopes()); }
  catch { project.setScopes([]); }
  project.setActivateCommand(COMMANDS.activate);
  const persist = () => context.workspaceState?.update(STORAGE_KEY,
    legacyScopes.length ? { ...project.getState(), scopes: legacyScopes } : project.getState());
  // TreeView.selection is the public API. A row click may update selection
  // without updating the host-specific activeItem at the same time.
  const selectedItem = () => Array.isArray(projectView.selection)
    ? projectView.selection.length === 1 ? projectView.selection[0] : projectView.activeItem
    : projectView.activeItem;
  const current = item => (item?.resourceUri || item?.nodeKind === 'libraryEntry') ? item : selectedItem();
  const requireCurrent = item => {
    if (disposed || !projectView.visible || item?.viewMode !== project.viewMode || !localUri(item?.resourceUri) ||
        !project.containingFolder(item.resourceUri)) throw Error('Select a current local Project item.');
    return item;
  };
  const reportError = error => void vscode.window.showErrorMessage('Project: ' + error.message);
  const publishView = () => Promise.resolve().then(() => vscode.commands.executeCommand(
    'rocketbrain.desktop.projectViewChanged', project.viewMode)).catch(() => {});
  const publishScopes = () => Promise.resolve().then(() => vscode.commands.executeCommand(
    'rocketbrain.desktop.projectScopesChanged', project.views().filter(view => view.id.startsWith('scope:'))))
    .catch(() => {});
  const closePreview = () => {
    const hadPreview = Boolean(previewUri);
    previewGeneration++;
    previewUri = undefined;
    previewItem = undefined;
    previewToken = undefined;
    if (hadPreview) void Promise.resolve(vscode.commands.executeCommand('rocketbrain.desktop.closeProjectSpacePreview'))
      .catch(() => {});
  };
  const command = (id, action) => subscriptions.push(vscode.commands.registerCommand(id, async (...args) => {
    try { return await action(...args); }
    catch (error) { reportError(error); return null; }
  }));
  const publishSelection = () => {
    const item = selectedItem();
    const current = projectView.visible && item?.viewMode === project.viewMode;
    const special = current && project.specialFilesShown() && item?.nodeKind === 'specialFiles';
    const specialFile = special && ['file', 'console'].includes(item.kind) && localUri(item.resourceUri);
    const specialFolder = special && ['scratches', 'consoles', 'consoleSource', 'consoleDirectory'].includes(item.kind);
    const comparable = projectView.visible && projectView.selection?.length === 2 &&
      projectView.selection.every(row => row.viewMode === project.viewMode &&
        ['rocketbrain.project.file', 'rocketbrain.project.directory'].includes(row.contextValue) &&
        localUri(row.resourceUri) && project.containingFolder(row.resourceUri));
    if (previewUri && (!current || item.resourceUri?.toString() !== previewUri.toString())) closePreview();
    void vscode.commands.executeCommand('setContext', 'rocketbrain.project.directorySelected',
      Boolean(current && item.contextValue === 'rocketbrain.project.directory'));
    void vscode.commands.executeCommand('setContext', 'rocketbrain.project.fileSelected',
      Boolean(current && ['rocketbrain.project.file', 'rocketbrain.project.libraryEntry'].includes(item.contextValue)));
    void vscode.commands.executeCommand('setContext', 'rocketbrain.project.specialFileSelected', Boolean(specialFile));
    void vscode.commands.executeCommand('setContext', 'rocketbrain.project.specialConsoleSelected',
      Boolean(specialFile && item.kind === 'console'));
    void vscode.commands.executeCommand('setContext', 'rocketbrain.project.specialFolderSelected', Boolean(specialFolder));
    void vscode.commands.executeCommand('setContext', 'rocketbrain.project.comparableSelection', Boolean(comparable));
    void vscode.commands.executeCommand('setContext', 'rocketbrain.project.openSingleClick',
      Boolean(projectView.visible && project.options.openSingleClick));
  };

  async function chooseView() {
    const picked = await vscode.window.showQuickPick(project.views().map(value => ({ ...value,
      description: value.id === project.viewMode ? 'Current' : '' })), { title: 'Project View' });
    if (!picked || disposed) return;
    return selectView(picked.id);
  }
  async function selectView(id) {
    if (disposed || !project.hasView(id)) return null;
    project.setViewMode(id);
    await persist();
    await publishView();
    return id;
  }
  async function cycleView(step) {
    const views = project.views();
    const index = views.findIndex(value => value.id === project.viewMode);
    const next = views[(index + step + views.length) % views.length];
    return selectView(next.id);
  }
  async function options(group) {
    if (group && group !== 'sortBy' && !Object.hasOwn(OPTION_GROUPS, group)) return;
    const allowed = group && group !== 'sortBy' ? OPTION_GROUPS[group] : undefined;
    const choices = OPTION_CHOICES.filter(([name]) => !allowed || allowed.includes(name))
      .filter(([name]) => name !== 'excludedFiles' || project.viewMode === 'project')
      .filter(([name]) => name !== 'scratchesAndConsoles' || project.viewMode === 'project')
      .filter(([name]) => name !== 'openSingleClick' || !project.options.previewTab)
      .filter(([name]) => !['modules', 'compactMiddlePackages', 'flattenPackages'].includes(name) ||
        project.viewMode === 'packages')
      .filter(([name]) => !['abbreviateQualifiedNames', 'libraryContents'].includes(name) ||
        project.viewMode === 'packages')
      .filter(([name]) => name !== 'abbreviateQualifiedNames' || project.options.flattenPackages)
      .map(([name, label]) => ({ name, label, description: name === 'fileNesting' ? 'Configure' :
        project.options[name] ? 'On' : 'Off' }));
    if (!group || group === 'sortBy') choices.push({ name: 'sortBy', label: 'Sort By', description: project.options.sortBy });
    const title = group ? `Project ${group === 'sortBy' ? 'Sort By' : group === 'behavior' ? 'Behavior' : 'Appearance'}`
      : 'Project View Options';
    const picked = group === 'sortBy' ? choices.at(-1) : await vscode.window.showQuickPick(choices, { title });
    if (!picked || disposed) return;
    if (picked.name === 'fileNesting') return vscode.commands.executeCommand('rocketbrain.desktop.projectFileNestingDialog');
    const before = project.getState();
    if (picked.name === 'sortBy') {
      const selected = await vscode.window.showQuickPick([
        { label: 'Name', id: 'name' }, { label: 'Type', id: 'type' },
        { label: 'Modification Time (Newest First)', id: 'modifiedNewest' },
        { label: 'Modification Time (Oldest First)', id: 'modifiedOldest' }
      ], { title });
      if (!selected || disposed) return;
      project.setOption('sortBy', selected.id);
    } else project.setOption(picked.name, !project.options[picked.name]);
    try { await persist(); }
    catch (error) { project.restoreState(before); throw error; }
    return project.getState();
  }
  function optionState() {
    if (disposed) return null;
    const visible = ([name]) =>
      (!['excludedFiles', 'scratchesAndConsoles'].includes(name) || project.viewMode === 'project') &&
      (!['modules', 'compactMiddlePackages', 'flattenPackages'].includes(name) ||
        project.viewMode === 'packages') &&
      (!['abbreviateQualifiedNames', 'libraryContents'].includes(name) ||
        project.viewMode === 'packages') &&
      (name !== 'abbreviateQualifiedNames' || project.options.flattenPackages);
    const groupItems = group => OPTION_CHOICES
      .filter(([name]) => OPTION_GROUPS[group].includes(name) && !['foldersOnTop', 'fileNesting'].includes(name) && visible([name]))
      .map(([id, label]) => ({ id, label, kind: 'checkbox', checked: Boolean(project.options[id]),
        enabled: id !== 'openSingleClick' || !project.options.previewTab }));
    return { viewMode: project.viewMode, groups: {
      behavior: groupItems('behavior'),
      appearance: groupItems('appearance'),
      sortBy: [...SORT_CHOICES.map(([id, label]) => ({ id, label, kind: 'radio',
        checked: project.options.sortBy === id, enabled: true })),
      { id: 'foldersOnTop', label: 'Folders Always on Top', kind: 'checkbox',
        checked: Boolean(project.options.foldersOnTop), enabled: true }]
    } };
  }
  async function applyOption(request) {
    if (disposed || !request || !Object.hasOwn(OPTION_GROUPS, request.group) && request.group !== 'sortBy' ||
        request.expectedViewMode !== project.viewMode) throw Error('The Project view changed. Reopen Options.');
    const choice = optionState().groups[request.group].find(row => row.id === request.id);
    if (!choice || !choice.enabled || choice.checked !== request.expectedChecked ||
        typeof request.expectedChecked !== 'boolean') throw Error('The Project option changed. Reopen Options.');
    if (choice.kind === 'radio' && choice.checked) return optionState();
    const before = project.getState();
    project.setOption(choice.kind === 'radio' ? 'sortBy' : choice.id,
      choice.kind === 'radio' ? choice.id : !choice.checked);
    try { await persist(); }
    catch (error) { project.restoreState(before); throw error; }
    return optionState();
  }
  function fileNestingState() {
    return disposed ? null : project.getState().fileNesting;
  }
  async function saveFileNesting(request) {
    if (disposed || !request?.expected || !request?.settings || JSON.stringify(normalizeFileNesting(request.expected)) !==
        JSON.stringify(project.fileNesting)) {
      throw Error('File nesting rules changed. Reopen File Nesting.');
    }
    const before = project.getState();
    project.setFileNesting(request.settings);
    try { await persist(); }
    catch (error) { project.restoreState(before); throw error; }
    return project.getState().fileNesting;
  }
  // The header's New File or Directory…: the selected directory, the directory of a selected file, or the project folder.
  async function newFileOrDirectory() {
    let target = selectedItem();
    if (target?.resourceUri && target.contextValue !== 'rocketbrain.project.directory' && localUri(target.resourceUri)) {
      const directory = vscode.Uri.file(path.dirname(target.resourceUri.fsPath));
      target = project.item(directory, true, path.basename(directory.fsPath));
    }
    if (!target?.resourceUri) {
      const folder = project.workspaceFolders()[0];
      if (!folder) throw Error('Open a project folder to create an item.');
      target = project.item(folder.uri, true, folder.name);
    }
    return newItem(target);
  }

  // Expand Selected opens the selected rows and the rows under them, three levels deep at most.
  async function expandSelected() {
    const rows = (Array.isArray(projectView.selection) ? projectView.selection : [])
      .filter(row => row.collapsibleState !== vscode.TreeItemCollapsibleState.None);
    for (const row of rows) await projectView.reveal(row, { select: false, focus: false, expand: 3 });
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
    if (picked.kind === 'module') return newModuleFlow(vscode, {
      root: selected.resourceUri.fsPath, isCurrent, getJavaWorkbench,
      refreshProjectTree: () => project.refresh()
    });
    if (picked.kind === 'template') return vscode.commands.executeCommand('rocketbrain.java.newFileFromTemplate',
      { resourceUri: selected.resourceUri, contextValue: 'rocketbrain.project.directory' });
    if (picked.kind === 'javaClass') {
      const created = await vscode.commands.executeCommand('rocketbrain.java.newFileFromTemplate',
        { resourceUri: selected.resourceUri, contextValue: 'rocketbrain.project.directory',
          directJavaClass: true });
      if (created && isCurrent()) project.refresh();
      return created;
    }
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
    const candidate = current(item);
    if (candidate?.nodeKind === 'libraryEntry') return openLibraryEntry(candidate, options);
    const selected = requireCurrent(candidate);
    if (selected.contextValue === 'rocketbrain.project.directory') {
      await projectView.reveal(selected, { select: true, focus: !options.preserveFocus, expand: true });
      return selected;
    }
    const uri = selected.resourceUri, mode = project.viewMode;
    const activeSelection = selectedItem()?.resourceUri?.toString();
    const checked = () => !disposed && mode === project.viewMode && projectView.visible &&
      Boolean(project.containingFolder(uri)) &&
      (!activeSelection || selectedItem()?.resourceUri?.toString() === activeSelection);
    const resolved = await fileTypes.resolveProjectOpen(uri, () => vscode.workspace.openTextDocument(uri), checked);
    if (resolved.kind !== 'document') return resolved;
    const document = resolved.document;
    if (disposed || mode !== project.viewMode || !project.containingFolder(uri) || document.isClosed) {
      throw Error('The Project file changed before opening.');
    }
    return vscode.window.showTextDocument(document, {
      preview: options.preview === true, preserveFocus: options.preserveFocus === true,
      ...(options.right && vscode.ViewColumn?.Beside ? { viewColumn: vscode.ViewColumn.Beside } : {})
    });
  }
  async function selectedSpecial(item, kinds = ['file', 'console']) {
    const candidate = item?.nodeKind === 'specialFiles' ? item : projectView.activeItem;
    if (disposed || !projectView.visible || candidate?.nodeKind !== 'specialFiles' ||
        candidate.viewMode !== project.viewMode || !project.specialFilesShown() || !kinds.includes(candidate.kind) ||
        (['file', 'console'].includes(candidate.kind) && !localUri(candidate.resourceUri)) ||
        (candidate.resourceUri && !localUri(candidate.resourceUri)) || !candidate.parent) {
      throw Error('Select a current scratch file or database console in Project.');
    }
    const siblings = await project.specialFilesChildren(candidate.parent);
    const selected = siblings.find(row => row.id === candidate.id && row.kind === candidate.kind &&
      row.resourceUri?.toString() === candidate.resourceUri?.toString());
    if (!selected || disposed || !project.specialFilesShown()) throw Error('The Project item changed before opening.');
    return selected;
  }
  async function openSpecial(item, options = {}) {
    const selected = await selectedSpecial(item);
    if (selected.kind === 'console') {
      return vscode.commands.executeCommand('rocketbrain.db.files.openConsole', selected, options);
    }
    const stat = await fs.lstat(selected.resourceUri.fsPath);
    if (!stat.isFile() || stat.isSymbolicLink()) throw Error('Choose a plain scratch file.');
    const document = await vscode.workspace.openTextDocument(selected.resourceUri);
    if (disposed || !project.specialFilesShown() || document.isClosed) throw Error('The scratch file changed before opening.');
    return vscode.window.showTextDocument(document, {
      preview: options.preview === true, preserveFocus: options.preserveFocus === true,
      ...(options.right && vscode.ViewColumn?.Beside ? { viewColumn: vscode.ViewColumn.Beside } : {})
    });
  }
  // Code OSS opens a tree row on a double-click here (workbench.list.openMode), so one call is one opening. A user who sets that
  // back to singleClick gets a call for each click, and only the second click within 600 ms opens the file.
  function opensNow(key) {
    const now = Date.now(), again = activation?.key === key && now - activation.time <= 600;
    activation = { key, time: now };
    return again || vscode.workspace.getConfiguration?.('workbench.list')?.get?.('openMode') !== 'singleClick';
  }
  async function activateSpecial(item) {
    const selected = await selectedSpecial(item);
    if (!opensNow(selected.resourceUri.toString())) return;
    return openSpecial(selected);
  }
  // Open Files with Single Click: the row under the click or the arrow keys opens, and the tree keeps the focus
  // (orig-idea/project-single-click-on-0287.png).
  async function followRow() {
    const item = projectView.activeItem || selectedItem();
    if (disposed || !projectView.visible || !project.options.openSingleClick || !item) return;
    const options = { preview: project.options.previewTab, preserveFocus: true };
    if (item.nodeKind === 'specialFiles') return ['file', 'console'].includes(item.kind) ? openSpecial(item, options) : undefined;
    if (item.contextValue === 'rocketbrain.project.file' || item.nodeKind === 'libraryEntry' && item.command) return open(item, options);
  }
  async function newSpecial(item) {
    const selected = await selectedSpecial(item, ['scratches', 'consoles', 'consoleSource', 'consoleDirectory']);
    const choices = selected.kind === 'scratches' ? [
      { label: 'Java Scratch File', command: 'rocketbrain.java.openScratch' },
      { label: 'Scratch File...', command: 'rocketbrain.db.files.newScratch' }
    ] : [
      { label: 'Query Console', command: 'rocketbrain.db.files.newConsole' },
      ...(['consoleSource', 'consoleDirectory'].includes(selected.kind) ?
        [{ label: 'Directory', command: 'rocketbrain.db.files.newDirectory' }] : [])
    ];
    const picked = await vscode.window.showQuickPick(choices, { title: 'New', placeHolder: selected.label });
    if (!picked || disposed || !project.specialFilesShown()) return;
    await selectedSpecial(selected, ['scratches', 'consoles', 'consoleSource', 'consoleDirectory']);
    return vscode.commands.executeCommand(picked.command, selected);
  }
  async function openLibraryEntry(item, options = {}) {
    if (disposed || !projectView.visible || item?.nodeKind !== 'libraryEntry' ||
        item.viewMode !== project.viewMode || !['project', 'packages'].includes(project.viewMode) ||
        typeof item.libraryPath !== 'string' || !path.isAbsolute(item.libraryPath) ||
        !project.externalLibraries().some(library => path.relative(library.path, item.libraryPath) === '')) {
      throw Error('The selected library class is no longer in this Project view.');
    }
    if (Array.isArray(item.archiveParts)) {
      if (!/\.jar$/i.test(item.libraryPath) || typeof item.libraryIdentity !== 'string' ||
          item.libraryIdentity.length > 256 || item.archiveParts.length < 1 || item.archiveParts.length > 64 ||
          item.archiveParts.some(part => typeof part !== 'string' || !part || part === '.' || part === '..' ||
            part.includes('/') || part.includes('\\') || part.includes('\0')) ||
          !/\.class$/i.test(item.archiveParts.at(-1))) {
        throw Error('Select a Java class from an imported JAR.');
      }
      return vscode.commands.executeCommand('rocketbrain.java.openProjectLibraryClass', {
        libraryPath: item.libraryPath, classPath: item.archiveParts.join('/'),
        expectedIdentity: item.libraryIdentity,
        ...(options.right ? { right: true } : {})
      });
    }
    if (!localUri(item.resourceUri) || !inside(item.libraryPath, item.resourceUri.fsPath) ||
        path.relative(item.libraryPath, item.resourceUri.fsPath) === '') {
      throw Error('Select a class file under an imported class directory.');
    }
    const selected = item.resourceUri.fsPath;
    const source = /\.class$/i.test(selected) ? selected.slice(0, -6) + '.java' : selected;
    if (!/\.java$/i.test(source)) throw Error('Only Java source and class entries can open from a library.');
    const root = await fs.realpath(item.libraryPath), file = await fs.realpath(source);
    const stat = await fs.lstat(source);
    if (!inside(root, file) || !stat.isFile() || stat.isSymbolicLink()) {
      throw Error('The library source is no longer a plain file in the imported class directory.');
    }
    const document = await vscode.workspace.openTextDocument(vscode.Uri.file(file));
    if (disposed || item.viewMode !== project.viewMode || document.isClosed ||
        !project.externalLibraries().some(library => path.relative(library.path, item.libraryPath) === '')) {
      throw Error('The library source changed before opening.');
    }
    return vscode.window.showTextDocument(document, {
      preview: false, preserveFocus: options.preserveFocus === true,
      ...(options.right && vscode.ViewColumn?.Beside ? { viewColumn: vscode.ViewColumn.Beside } : {})
    });
  }
  async function activate(uri) {
    if (!localUri(uri)) throw Error('Select a local Project file.');
    const item = await project.findFile(uri);
    if (!item) throw Error('The Project file is no longer in this view.');
    if (!opensNow(uri.toString())) return;
    return open(item);
  }
  async function revealUri(uri) {
    if (!localUri(uri) || !project.containingFolder(uri)) throw Error('Select a local Project path.');
    let item = await project.findPath(uri);
    if (!item && project.viewMode !== 'project') {
      project.setViewMode('project');
      await persist();
      void publishView();
      item = await project.findPath(uri);
    }
    if (!item) throw Error('The Project path is unavailable in this view.');
    await projectView.reveal(item, { select: true, focus: true, expand: true });
    return true;
  }
  async function preview(item) {
    const selected = requireCurrent(current(item));
    if (selected.contextValue !== 'rocketbrain.project.file') throw Error('Select a Project file to preview.');
    const uri = selected.resourceUri, mode = project.viewMode;
    if (previewUri?.toString() !== uri.toString()) closePreview();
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
    if (Buffer.byteLength(text, 'utf8') > PREVIEW_MAX_BYTES || text.includes('\0') ||
        text.split('\n').length > PREVIEW_MAX_LINES) {
      throw Error('This file cannot be shown in the preview.');
    }
    previewUri = uri;
    previewItem = selected;
    previewToken = generation;
    try {
      const shown = await vscode.commands.executeCommand('rocketbrain.desktop.projectSpacePreview',
        { key: uri.toString(), token: generation, title: selected.label, text });
      if (shown !== true) throw Error('The Project preview window is unavailable.');
    } catch (error) {
      if (generation === previewGeneration) closePreview();
      throw error;
    }
    if (disposed || generation !== previewGeneration || mode !== project.viewMode || !projectView.visible ||
        (projectView.activeItem && projectView.activeItem.resourceUri?.toString() !== uri.toString())) {
      if (generation === previewGeneration) closePreview();
      return null;
    }
    return { uri };
  }
  async function previewSpecial(item) {
    const selected = await selectedSpecial(item);
    const uri = selected.resourceUri;
    if (previewUri?.toString() !== uri.toString()) closePreview();
    const generation = ++previewGeneration;
    const stat = await fs.lstat(uri.fsPath);
    if (!stat.isFile() || stat.isSymbolicLink()) throw Error('Preview requires a plain local file.');
    if (stat.size > PREVIEW_MAX_BYTES) throw Error('This file is too large for the preview. Open it in the editor.');
    const document = await vscode.workspace.openTextDocument(uri);
    await selectedSpecial(selected);
    if (disposed || generation !== previewGeneration || document.isClosed ||
        (projectView.activeItem && projectView.activeItem.resourceUri?.toString() !== uri.toString())) {
      throw Error('The Project item changed before previewing.');
    }
    const text = document.getText();
    if (Buffer.byteLength(text, 'utf8') > PREVIEW_MAX_BYTES || text.includes('\0') ||
        text.split('\n').length > PREVIEW_MAX_LINES) throw Error('This file cannot be shown in the preview.');
    previewUri = uri;
    previewItem = selected;
    previewToken = generation;
    try {
      const shown = await vscode.commands.executeCommand('rocketbrain.desktop.projectSpacePreview',
        { key: uri.toString(), token: generation, title: selected.label, text });
      if (shown !== true) throw Error('The Project preview window is unavailable.');
    } catch (error) {
      if (generation === previewGeneration) closePreview();
      throw error;
    }
    if (disposed || generation !== previewGeneration || !project.specialFilesShown() || !projectView.visible ||
        (projectView.activeItem && projectView.activeItem.resourceUri?.toString() !== uri.toString())) {
      if (generation === previewGeneration) closePreview();
      return null;
    }
    return { uri };
  }
  async function previewOpen() {
    const selected = previewItem, uri = previewUri;
    if (!selected || !uri || disposed || !projectView.visible ||
        (projectView.activeItem && projectView.activeItem.resourceUri?.toString() !== uri.toString())) return null;
    closePreview();
    return selected.nodeKind === 'specialFiles' ? openSpecial(selected) : open(selected);
  }
  function previewDismissed(request) {
    if (previewUri?.toString() !== request?.key || previewToken !== request?.token) return false;
    previewGeneration++;
    previewUri = undefined;
    previewItem = undefined;
    previewToken = undefined;
    return true;
  }
  async function contextMenu(item) {
    const selected = requireCurrent(current(item));
    const isDirectory = selected.contextValue === 'rocketbrain.project.directory';
    const twoSelected = projectView.selection?.length === 2 && projectView.selection.some(item =>
      item.resourceUri?.toString() === selected.resourceUri.toString());
    const actions = [
      ...(isDirectory ? [{ label: 'New…', command: COMMANDS.newItem }] :
        [{ label: 'Open', command: COMMANDS.open },
          { label: 'Open in Right Split', command: COMMANDS.openRight },
          { label: 'Preview', command: COMMANDS.preview }]),
      ...(twoSelected ? [{ label: isDirectory ? 'Compare Directories' : 'Compare Files',
        command: COMMANDS.compareSelected }] : []),
      { label: isDirectory ? 'Compare With Directory…' : 'Compare With File…', command: COMMANDS.compareWith },
      ...(!isDirectory ? [{ label: 'Compare File with Editor', command: COMMANDS.compareFileWithEditor }] : []),
      ...(!isDirectory ? [{ label: 'Associate with File Type…', command: COMMANDS.associateFileType }] : []),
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
  command(COMMANDS.selectView, selectView);
  command(COMMANDS.getView, () => project.viewMode);
  command(COMMANDS.nextView, () => cycleView(1));
  command(COMMANDS.previousView, () => cycleView(-1));
  command(COMMANDS.options, options);
  command(COMMANDS.optionState, optionState);
  command(COMMANDS.applyOption, applyOption);
  command(COMMANDS.fileNestingState, fileNestingState);
  command(COMMANDS.saveFileNesting, saveFileNesting);
  command(COMMANDS.scopeState, () => ({ scopes: project.scopes.map(scope => ({ id: scope.id, name: scope.name })), viewMode: project.viewMode }));
  command(COMMANDS.newItem, newItem);
  command('rocketbrain.project.newFileOrDirectory', newFileOrDirectory);
  command('rocketbrain.project.expandSelected', expandSelected);
  command(COMMANDS.preview, preview);
  command(COMMANDS.previewOpen, previewOpen);
  command(COMMANDS.previewDismissed, previewDismissed);
  command(COMMANDS.open, open);
  command(COMMANDS.openRight, item => open(item, { right: true }));
  command(COMMANDS.openSpecial, openSpecial);
  command(COMMANDS.previewSpecial, previewSpecial);
  command(COMMANDS.openSpecialRight, item => openSpecial(item, { right: true }));
  command(COMMANDS.activateSpecial, activateSpecial);
  command(COMMANDS.newSpecial, newSpecial);
  command(COMMANDS.renameSpecialConsole, async item => {
    const selected = await selectedSpecial(item);
    if (selected.kind !== 'console') throw Error('Select a database console in Project.');
    return vscode.commands.executeCommand('rocketbrain.db.files.renameConsole', selected);
  });
  command(COMMANDS.duplicateSpecialConsole, async item => {
    const selected = await selectedSpecial(item);
    if (selected.kind !== 'console') throw Error('Select a database console in Project.');
    return vscode.commands.executeCommand('rocketbrain.db.files.duplicateConsole', selected);
  });
  command(COMMANDS.moveSpecialConsole, async item => {
    const selected = await selectedSpecial(item);
    if (selected.kind !== 'console') throw Error('Select a database console in Project.');
    return vscode.commands.executeCommand('rocketbrain.db.files.moveConsole', selected);
  });
  command(COMMANDS.deleteSpecialConsole, async item => {
    const selected = await selectedSpecial(item);
    if (selected.kind !== 'console') throw Error('Select a database console in Project.');
    return vscode.commands.executeCommand('rocketbrain.db.files.deleteConsole', selected);
  });
  command(COMMANDS.activate, activate);
  command(COMMANDS.followRow, followRow);
  command(COMMANDS.openLibraryEntry, openLibraryEntry);
  command(COMMANDS.revealUri, revealUri);
  command(COMMANDS.context, contextMenu);
  command(COMMANDS.compareSelected, compare.compareSelected);
  command(COMMANDS.compareWith, compare.compareWith);
  command(COMMANDS.compareFileWithEditor, compare.compareFileWithEditor);
  command(COMMANDS.compareWithClipboard, compare.compareWithClipboard);
  command(COMMANDS.blankDiff, compare.openBlankDiff);
  command(COMMANDS.associateFileType, item => {
    const selected = item?.resourceUri ? requireCurrent(current(item)) : undefined;
    const uri = selected?.resourceUri || vscode.window.activeTextEditor?.document?.uri;
    if (!localUri(uri)) throw Error('Select a local Project or editor file.');
    const key = uri.toString(), mode = project.viewMode;
    const activeSelection = projectView.activeItem?.resourceUri?.toString();
    return fileTypes.associationDialog(uri, { check: () => !disposed &&
      (selected ? projectView.visible && mode === project.viewMode &&
        Boolean(project.containingFolder(uri)) && selected.resourceUri.toString() === key &&
        (!activeSelection || projectView.activeItem?.resourceUri?.toString() === activeSelection) :
        vscode.window.activeTextEditor?.document?.uri?.toString() === key) });
  });
  command(COMMANDS.fileTypesSettings, () => vscode.commands.executeCommand(
    'rocketbrain.desktop.settingsDialog', { page: 'file-types' }));
  command(COMMANDS.fileTypesState, async () => ({ entries: fileTypes.entries(),
    languages: await vscode.languages.getLanguages() }));
  command(COMMANDS.fileTypesReplace, request => fileTypes.replaceAll(request));
  if (projectView.onDidChangeActiveItem) subscriptions.push(projectView.onDidChangeActiveItem(publishSelection));
  if (projectView.onDidChangeSelection) subscriptions.push(projectView.onDidChangeSelection(publishSelection));
  if (projectView.onDidChangeVisibility) subscriptions.push(projectView.onDidChangeVisibility(publishSelection));
  subscriptions.push(project.onDidChangeTreeData(publishSelection));
  publishSelection();
  void publishScopes();
  void publishView();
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
  // A scope added, renamed or removed in Settings › Scopes changes the views; a removed current scope falls back to Project Files.
  if (fileScopes?.onDidChange) subscriptions.push(fileScopes.onDidChange(state => {
    if (disposed) return;
    try { project.setScopes(state?.scopes || []); }
    catch { return; }
    void Promise.resolve(persist()).catch(() => {});
    void publishScopes(); void publishView();
  }));
  // The former Project scope list moves to Settings › Scopes once; rows that cannot be named scopes, or whose names are taken,
  // stay with the Project state.
  if (movingScopes.length) {
    void Promise.resolve(fileScopes.adopt(movingScopes)).then(left => {
      if (disposed) return;
      const ids = new Set((left || []).map(row => row.id));
      legacyScopes = [...keptScopes, ...legacyScopes.filter(scope => ids.has(scope.id))];
      if (left?.length) { try { project.setScopes(fileScopes.snapshot().scopes); } catch { /* Keep the current list. */ } }
      void publishScopes(); void publishView();
      return persist();
    }).catch(() => { /* An untrusted or read-only workspace keeps the former list for a later start. */ });
  }
  const api = { chooseView, selectView, cycleView, options, newItem, open, preview, contextMenu,
    dispose() { if (disposed) return; disposed = true; revealGeneration++;
      closePreview();
      compare.dispose();
      fileTypes.dispose();
      void vscode.commands.executeCommand('setContext', 'rocketbrain.project.directorySelected', false);
      void vscode.commands.executeCommand('setContext', 'rocketbrain.project.fileSelected', false);
      void vscode.commands.executeCommand('setContext', 'rocketbrain.project.specialFileSelected', false);
      void vscode.commands.executeCommand('setContext', 'rocketbrain.project.specialConsoleSelected', false);
      void vscode.commands.executeCommand('setContext', 'rocketbrain.project.specialFolderSelected', false);
      void vscode.commands.executeCommand('setContext', 'rocketbrain.project.comparableSelection', false);
      void vscode.commands.executeCommand('setContext', 'rocketbrain.project.openSingleClick', false);
      for (const subscription of subscriptions) subscription.dispose(); } };
  context.subscriptions?.push(api);
  return api;
}

module.exports = { STORAGE_KEY, COMMANDS, VIEWS, OPTION_CHOICES, OPTION_GROUPS, PACKAGE_NAME,
  newActions, createPackage, registerProjectWindow };
