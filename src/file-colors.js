'use strict';

// Settings › File Colors: which scope a file is in, for the editor tabs and the Project and Files rows the workbench colors
// (desktop/workbench/rocketbrainFileColors.ts). The rows and scopes follow orig-idea/project-view-colors-tests-0286.png,
// project-view-library-rows-0287.png, project-view-scratch-colors-0287.png and editor-tab-outside-0287.png: a test source root and
// everything under it is in Tests but its parent folder is not; a library's files and a file outside the project are Non-Project
// Files; scratch files are not.
const path = require('node:path');
const { matchesScope } = require('./db/scopes-model');

const MATCH_COMMAND = 'rocketbrain.fileColors.match';
const REVISION_KEY = 'rocketbrain.fileColors.revision';
const LIBRARY_ITEM = 'rocketbrain.project.library:';
const MAX_ITEMS = 500;
const MAX_SCOPES = 64;
const CHANGE_DELAY = 150;

// Whether target is the folder itself or something in it.
function inside(folder, target) {
  const relative = path.relative(folder, target);
  return relative === '' || (relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative));
}

function registerFileColors(context, vscode, { fileScopes, projectRoots = async () => [], specialRoots = () => [],
  sourceRootPaths = async () => [], onDidChangeProject, onDidChangeRoots, delay = CHANGE_DELAY } = {}) {
  const announced = new vscode.EventEmitter(), subscriptions = [announced];
  let disposed = false, revision = 0, timer, roots, sources = new Map(), openFilesNow;

  const announce = () => {
    revision++; announced.fire();
    void Promise.resolve(vscode.commands.executeCommand('setContext', REVISION_KEY, revision)).catch(() => {});
  };
  // Changes come in bursts (an import, a restored window); the workbench asks again once they have passed.
  const changed = () => {
    roots = undefined; sources = new Map();
    if (disposed || timer) return;
    timer = setTimeout(() => { timer = undefined; if (!disposed) announce(); }, delay);
  };

  // A file on disk, a file of a library, or nothing the page's scopes can hold.
  function describe(item) {
    if (typeof item !== 'string' || !item || item.length > 8192) return undefined;
    if (item.startsWith(LIBRARY_ITEM)) {
      const rest = item.slice(LIBRARY_ITEM.length);
      if (/^file:/u.test(rest)) {
        try { return { library: true, file: vscode.Uri.parse(rest, true).fsPath }; } catch { return undefined; }
      }
      const file = rest.split('!/')[0];
      return path.isAbsolute(file) ? { library: true, file } : undefined;
    }
    let uri;
    try { uri = vscode.Uri.parse(item.replace(/:member:\d+:.*$/u, ''), true); } catch { return undefined; }
    if (uri.scheme === 'jdt') return { library: true };
    if (!['file', 'vscode-userdata'].includes(uri.scheme) || !uri.fsPath || !path.isAbsolute(uri.fsPath)) return undefined;
    return { file: uri.fsPath };
  }

  const openFiles = () => (vscode.window.tabGroups?.all || []).flatMap(group => group.tabs || [])
    .flatMap(tab => tab.input?.uri?.fsPath ? [tab.input.uri.fsPath] : []);
  const openFilesText = () => [...new Set(openFiles())].sort().join('\0');
  // A tab that is only selected, pinned, moved or edited gives no file another color. openFilesNow: the open files that the workbench was
  // told of last, or that it saw when it asked first.
  const tabsChanged = () => {
    const now = openFilesNow === undefined ? undefined : openFilesText();
    if (now === openFilesNow) return;
    openFilesNow = now; changed();
  };
  const sourceRoots = kind => {
    if (!sources.has(kind)) sources.set(kind, Promise.resolve().then(() => sourceRootPaths(kind)).catch(() => []));
    return sources.get(kind);
  };

  // All Changed Files: what Git shows as changed, staged or new.
  let repositories;
  async function changedFiles() {
    const extension = vscode.extensions?.getExtension?.('vscode.git');
    if (!extension) return [];
    let git;
    try { git = (extension.isActive ? extension.exports : await extension.activate())?.getAPI?.(1); } catch { return []; }
    if (git && !repositories) {
      repositories = new Set();
      const watch = repository => { if (!repositories.has(repository)) { repositories.add(repository); subscriptions.push(repository.state.onDidChange(changed)); } };
      git.repositories.forEach(watch); subscriptions.push(git.onDidOpenRepository(repository => { watch(repository); changed(); }));
    }
    return (git?.repositories || []).flatMap(({ state }) => [...state.indexChanges, ...state.workingTreeChanges, ...state.mergeChanges, ...state.untrackedChanges || []]
      .map(change => change.uri?.fsPath).filter(Boolean));
  }

  // Each scope of the page as a test of one described item.
  async function tests(scopeIds) {
    roots ||= Promise.resolve().then(() => projectRoots()).catch(() => []);
    const folders = await roots;
    const specials = specialRoots().map(root => root?.uri?.fsPath).filter(Boolean);
    const inProject = item => Boolean(item.file) && folders.some(folder => inside(folder, item.file));
    const special = item => Boolean(item.file) && specials.some(folder => inside(folder, item.file));
    const named = new Map((fileScopes?.snapshot().scopes || []).map(scope => [scope.id, scope]));
    const result = [];
    for (const id of scopeIds) {
      if (id === 'all') result.push([id, () => true]);
      else if (id === 'project-files') result.push([id, item => !item.library && inProject(item)]);
      else if (id === 'non-project') result.push([id, item => !inProject(item) && !special(item)]);
      else if (id === 'scratches') result.push([id, special]);
      else if (id === 'markdown') result.push([id, item => !item.library && inProject(item) && /\.(md|markdown)$/iu.test(item.file)]);
      else if (id === 'production' || id === 'tests') {
        const paths = await sourceRoots(id === 'tests' ? 'test' : 'main');
        result.push([id, item => !item.library && Boolean(item.file) && paths.some(folder => inside(folder, item.file))]);
      } else if (id === 'open-files') {
        openFilesNow ??= openFilesText();
        const open = openFiles();
        result.push([id, item => Boolean(item.file) && open.some(file => path.relative(file, item.file) === '')]);
      } else if (id === 'changed') {
        const files = await changedFiles();
        result.push([id, item => !item.library && Boolean(item.file) && files.some(file => path.relative(file, item.file) === '')]);
      } else if (named.has(id)) {
        const scope = named.get(id);
        result.push([id, item => !item.library && Boolean(item.file) && folders.some(folder => {
          const relative = path.relative(folder, item.file);
          return relative !== '' && inside(folder, item.file) && matchesScope(scope, relative.split(path.sep).join('/'));
        })]);
      }
    }
    return result;
  }

  // Every scope of each item, for Settings › Inspections.
  async function members(scopeIds, items) {
    if (disposed) return items.map(() => []);
    const known = await tests(scopeIds);
    return items.map(item => {
      const described = describe(item);
      return described ? known.filter(([, test]) => test(described)).map(([id]) => id) : [];
    });
  }

  async function match(request) {
    const scopeIds = request?.scopeIds, items = request?.items;
    if (disposed || !Array.isArray(scopeIds) || scopeIds.length > MAX_SCOPES || !Array.isArray(items) || items.length > MAX_ITEMS) return undefined;
    const ordered = await tests(scopeIds.filter(id => typeof id === 'string'));
    return { revision, matches: items.map(item => {
      const described = describe(item);
      return described ? ordered.find(([, test]) => test(described))?.[0] ?? null : null;
    }) };
  }

  subscriptions.push(vscode.commands.registerCommand(MATCH_COMMAND, match));
  for (const listen of [fileScopes?.onDidChange, vscode.workspace.onDidChangeWorkspaceFolders, onDidChangeProject, onDidChangeRoots]) {
    const subscription = listen?.(changed);
    if (subscription) subscriptions.push(subscription);
  }
  // Tabs that come or go with their group are told with the group alone.
  for (const listen of ['onDidChangeTabs', 'onDidChangeTabGroups']) {
    const tabs = vscode.window.tabGroups?.[listen]?.(tabsChanged);
    if (tabs) subscriptions.push(tabs);
  }
  announce();
  const named = () => fileScopes?.snapshot().scopes || [];
  const api = { match, members, named, onDidChange: announced.event, dispose() { disposed = true; clearTimeout(timer); for (const item of subscriptions) item.dispose(); } };
  context.subscriptions.push(api);
  return api;
}

module.exports = { MATCH_COMMAND, REVISION_KEY, LIBRARY_ITEM, registerFileColors };
