'use strict';

// What Find in Files of the desktop build asks the extension: the modules and the named scopes of the project, the files of a scope,
// and the module and package a found file stands in. The window itself is desktop/workbench/rocketbrainFindWindow.ts.
const fs = require('node:fs/promises');
const path = require('node:path');
const { matchesScope } = require('./db/scopes-model');
const { hearDisk, isSkipped, keepList } = require('./disk-events');
const { usageOwners } = require('./java/usage-owners');
const { createGitScopes } = require('./vcs/search-scopes');
const { contained } = require('./project-files');
const { excludedFolders } = require('./java/folder-roles');
const changelistGit = require('./vcs/changelist-git');

const SKIPPED = ['.git', '.gradle', '.idea', 'node_modules', 'build', 'target', 'out', 'bin'], MODULE_FILES = '**/{pom.xml,build.gradle,build.gradle.kts,*.iml}', OUTSIDE = `**/{${SKIPPED}}/**`;
const MAX_MODULE_FILES = 500, MAX_ASKED = 5000;
const GENERATED = /[\\/]generated(?:-sources|-test-sources)?[\\/]/iu;
const localUri = uri => uri?.scheme === 'file' && !uri.authority && path.isAbsolute(uri.fsPath);
// What a build writes beside its file, as long as the Java engine has not told the folders of the project.
const WRITTEN = { 'pom.xml': ['target'], 'build.gradle': ['build', '.gradle'], 'build.gradle.kts': ['build', '.gradle'] };
const deepest = (folders, file) => folders.filter(folder => contained(folder, file)).sort((a, b) => b.length - a.length)[0];

/** The modules of the project: its folders, and the folders with a build file or an .iml file below them. */
function findModules(folders, files) {
  const modules = new Map(folders.map(folder => [path.normalize(folder.folder).toLowerCase(), { name: folder.name, folder: path.normalize(folder.folder) }]));
  for (const file of files) {
    const folder = path.dirname(path.normalize(file)), key = folder.toLowerCase(), named = /\.iml$/iu.test(file) ? path.basename(file).slice(0, -4) : undefined;
    if (!modules.has(key)) modules.set(key, { name: named ?? path.basename(folder), folder });
    else if (named && modules.get(key).name !== named && !modules.get(key).named) Object.assign(modules.get(key), { name: named, named: true });
  }
  return [...modules.values()].map(({ name, folder }) => ({ name, folder })).sort((a, b) => a.folder.length - b.folder.length || a.name.localeCompare(b.name));
}
/** A source root of tests: src/test/java, test, src/integrationTest/kotlin. */
const isTestRoot = (root, folder) => path.relative(folder ?? path.dirname(root), root).split(path.sep).some(part => /^(?:tests?|.*(?:Tests?|[-_]tests?))$/u.test(part));
/** The module, the package and the kind of sources of a file. */
function findGroup(file, { modules, roots, folders = [] }) {
  const module = deepest(modules.map(item => item.folder), file), root = deepest(roots, file);
  return { ...(module ? { module: modules.find(item => item.folder === module).name } : {}), ...(root ? { test: isTestRoot(root, deepest(folders, root)) } : {}), ...(GENERATED.test(file) ? { generated: true } : {}),
    ...(root && /\.(?:java|kt|groovy|scala)$/iu.test(file) ? { package: path.relative(root, path.dirname(file)).split(path.sep).filter(Boolean).join('.') } : {}) };
}
/**
 * The list of the Scope button. Rows Rocketbrain cannot search stay in place, unavailable. Without `git` (whether Git keeps the project) and
 * `tests` (whether it has a source root of tests) their rows are missing. `has`: what there is of the places with an own list.
 */
function findScopeList({ database, modules = [], named = [], current, usages, git = true, tests = true, has = {} }) {
  const off = (id, label, group) => ({ id, label, off: true, ...(group ? { group } : {}) }), own = named.map(scope => ({ id: `named:${scope.id}`, label: scope.name }));
  const given = (is, id, label) => is ? { id, label } : off(id, label), group = 'Local Changes';
  const changes = git ? [{ id: 'changed', label: 'All Changed Files', group }, { id: 'changes', label: 'Only changes uncommitted to VCS in all files', group }, ...current ? [{ id: 'changesHere', label: `Only changes uncommitted to VCS in file …\\${current}`, group }] : []] : [];
  const inGit = git ? [{ id: 'notIgnored', label: 'Project Files Excluding Git-ignored' }, { id: 'tracked', label: 'Project Files Tracked by Git' }] : [], byKind = tests ? [{ id: 'production', label: 'Project Production Files' }, { id: 'test', label: 'Project Test Files' }] : [];
  const lately = [given(has.viewed !== false, 'viewed', 'Recently Viewed Files'), given(has.recent !== false, 'recent', 'Recently Changed Files')];
  if (database) return [given(true, 'all', 'All Places'), { id: 'project', label: 'Project Files' }, ...inGit, given(has.attached, 'attached', 'Attached Directories'),
    { id: 'scratches', label: 'Scratches and Consoles' }, ...lately, { id: 'open', label: 'Open Files' }, { id: 'current', label: 'Current File', ...(current ? {} : { off: true }) },
    given(has.selected, 'selected', 'Selected directory'), ...own, ...changes];
  // The list of the Find Usages window has the rows of files in use as well.
  const inModules = modules.map(module => ({ id: `module:${module.name}`, label: `Module '${module.name}'` })), here = { id: 'current', label: 'Current File', ...(current ? {} : { off: true }) };
  if (usages) return [off('all', 'All Places'), { id: 'project', label: 'Project Files' }, off('libraries', 'Project and Libraries'), ...inGit, ...byKind, { id: 'scratches', label: 'Scratches and Consoles' }, ...lately,
    { id: 'open', label: 'Open Files' }, ...inModules, here, off('hierarchy', 'Class Hierarchy'), ...own, ...changes.map(({ id, label }) => ({ id, label }))];
  return [{ id: 'all', label: 'All Places' }, { id: 'project', label: 'Project Files' }, { id: 'libraries', label: 'Project and Libraries' }, ...inGit, ...byKind, { id: 'scratches', label: 'Scratches and Consoles' }, ...lately,
    ...inModules, here, { id: 'previous', label: 'Files in previous search result' }, { id: 'hierarchy', label: 'Class Hierarchy' }, ...own, ...changes];
}

function registerFindInFiles(context, vscode, { project, projectView, fileScopes, specialRoots = () => [], filesSelection, getMode, git = changelistGit, otherPlaces = () => ({}), hierarchy = () => undefined, libraryTexts, excluded = () => [] }) {
  const subscriptions = [], database = () => getMode() === 'database';
  let disposed = false;
  const folders = () => (vscode.workspace.workspaceFolders || []).filter(folder => localUri(folder.uri)).map(folder => ({ name: folder.name, folder: folder.uri.fsPath }));
  // The build files are looked for once and stay listed until a file or a folder comes or goes where they may stand. What is in them
  // doesn't matter here. Find in Files asks for the modules at every key, and other features while Java is typed.
  const disk = hearDisk(vscode, file => { if (buildFiles.isKept && !isSkipped(folders().map(item => item.folder), file, SKIPPED)) forget(); }, { changes: false }); subscriptions.push(disk);
  const buildFiles = keepList(disk, async () => (await vscode.workspace.findFiles(MODULE_FILES, OUTSIDE, MAX_MODULE_FILES)).filter(localUri).map(uri => uri.fsPath)), { forget } = buildFiles;
  for (const event of [vscode.workspace.onDidChangeWorkspaceFolders?.(forget), vscode.workspace.onDidChangeConfiguration?.(change => { if (change.affectsConfiguration('files.exclude')) forget(); })]) if (event) subscriptions.push(event);
  const modules = async () => findModules(folders(), await buildFiles.now());
  const roots = async () => (await project.availableSourceRoots({ includeFallback: false })).map(uri => uri.fsPath);
  const currentFile = () => { const uri = vscode.window.activeTextEditor?.document.uri; return localUri(uri) ? uri.fsPath : undefined; };
  const openFiles = () => (vscode.window.tabGroups?.all || []).flatMap(group => group.tabs || []).map(tab => tab.input?.uri).filter(localUri).map(uri => uri.fsPath);
  const workFolders = () => folders().map(item => item.folder), isTyped = document => document.isDirty && !document.isClosed && localUri(document.uri);
  const inGit = createGitScopes({ git, opened: () => (vscode.workspace.textDocuments || []).filter(isTyped) });
  // Comparing files can run what the settings of a repository name, so Git is asked only in a trusted project.
  const trusted = () => { if (vscode.workspace.isTrusted === false) throw Error('Trust this project to use the scopes of Git.'); };
  async function lately(isChanged) {
    const files = (await vscode.commands.executeCommand('rocketbrain.desktop.recentPaths', { changed: isChanged }).then(undefined, () => undefined) ?? []).filter(file => typeof file === 'string');
    const there = await Promise.all(files.map(file => fs.stat(file).then(stat => stat.isFile(), () => false))); return files.filter((_, index) => there[index]);
  }
  /** The folders of the project that no search of the project goes into. */
  async function leftOut() {
    if (database()) return excluded();
    const found = new Set();
    for (const file of await buildFiles.now()) for (const name of WRITTEN[path.basename(file).toLowerCase()] ?? (/\.iml$/iu.test(file) ? ['out'] : [])) found.add(path.join(path.dirname(file), name));
    let known = []; try { known = project.importedNow?.() ?? []; } catch { /* The engine is still loading the project. */ }
    for (const own of Array.isArray(known) ? known : []) if (own?.root) for (const folder of excludedFolders(own)) found.add(path.normalize(folder));
    return [...found];
  }
  const attached = () => (otherPlaces().attached ?? []).filter(folder => typeof folder === 'string');
  async function selectedFolder() {
    const row = filesSelection?.(), uri = row?.resourceUri ?? row?.folder; if (!localUri(uri)) return undefined;
    return (await fs.stat(uri.fsPath).catch(() => undefined))?.isDirectory() ? uri.fsPath : undefined;
  }
  /** Where the classes below a class stand. The class is given as Choose Class gives it: with its package. */
  async function familyOf(name) {
    const parts = typeof name === 'string' ? name.split('.').filter(Boolean) : [], inside = path.join(...parts) + '.java'; if (!parts.length) throw Error('Choose a class first.');
    for (const root of await roots()) {
      const file = path.join(root, inside); if (!(await fs.stat(file).catch(() => undefined))?.isFile()) continue;
      const lines = {}; for (const place of await hierarchy(vscode.Uri.file(file), parts.at(-1)) ?? []) (lines[place.file] ??= []).push([place.first, place.last]);
      return { files: Object.keys(lines), lines };
    }
    throw Error(`The class ${name} is not in this project any more.`);
  }
  /** Where a scope searches: folders, or files, or the whole project with a filter for what was found. */
  async function scopePlaces(id, { base } = {}) {
    if (id === 'tracked' || id === 'notIgnored') return { filter: true };
    if (id === 'all' || id === 'libraries') return { beside: id === 'libraries' ? [] : [...attached(), ...(await scopePlaces('scratches')).folders], ...database() ? {} : { libraries: true } };
    if (id === 'attached') return { folders: attached() };
    if (id === 'viewed' || id === 'recent') return { files: await lately(id === 'recent') };
    if (id === 'selected') return { folders: [await selectedFolder()].filter(Boolean) };
    if (id === 'hierarchy') return familyOf(base);
    if (id === 'production' || id === 'test') return { folders: (await roots()).filter(root => isTestRoot(root, deepest(folders().map(item => item.folder), root)) === (id === 'test')) };
    if (id === 'scratches') return { folders: specialRoots().map(root => root?.uri).filter(localUri).map(uri => uri.fsPath) };
    if (id === 'current') return { files: [currentFile()].filter(Boolean) };
    if (id === 'open') return { files: [...new Set(openFiles())] };
    if (id === 'changed') { trusted(); return { files: await inGit.changedFiles(workFolders()) }; }
    if (id === 'changes' || id === 'changesHere') { trusted(); const here = currentFile(); return id === 'changesHere' && !here ? { files: [] } : inGit.changes(workFolders(), id === 'changesHere' ? here : undefined); }
    if (id?.startsWith('module:')) return { folders: (await modules()).filter(module => module.name === id.slice(7)).map(module => module.folder) };
    if (id?.startsWith('named:')) return { filter: true };
    return {};
  }
  const asked = files => Array.isArray(files) ? files.filter(file => typeof file === 'string' && path.isAbsolute(file)).slice(0, MAX_ASKED) : [];
  function scopeFilter(id, files) {
    if (id === 'tracked' || id === 'notIgnored') { trusted(); return inGit[id](asked(files)); }
    const scope = (fileScopes?.snapshot().scopes || []).find(row => `named:${row.id}` === id), all = folders().map(item => item.folder);
    if (!scope) throw Error('This scope is not there any more. Choose another one.');
    return asked(files).filter(file => { const folder = deepest(all, file); return Boolean(folder) && matchesScope(scope, path.relative(folder, file).split(path.sep).join('/')); });
  }
  const command = (id, action) => subscriptions.push(vscode.commands.registerCommand(id, (...args) => disposed ? undefined : action(...args)));
  command('rocketbrain.project.findModules', modules);
  command('rocketbrain.project.excludedFolders', leftOut);
  command('rocketbrain.project.findScopes', async request => {
    const current = currentFile(), folder = current && deepest(folders().map(item => item.folder), current);
    const all = workFolders(), isTest = async () => (await roots()).some(root => isTestRoot(root, deepest(all, root)));
    const [isInGit, tests, viewed, changed, selected] = await Promise.all([inGit.isUsed(all).catch(() => false), database() || isTest().catch(() => true), lately(false), lately(true), database() ? selectedFolder() : undefined]);
    return findScopeList({ usages: request?.usages === true, database: database(), modules: database() ? [] : await modules(), named: fileScopes?.snapshot().scopes, current: current && (folder ? path.relative(folder, current) : path.basename(current)),
      git: isInGit, tests, has: { viewed: viewed.length > 0, recent: changed.length > 0, attached: attached().length > 0, selected: Boolean(selected) } });
  });
  command('rocketbrain.project.findScope', request => Array.isArray(request?.files) ? scopeFilter(request.id, request.files) : scopePlaces(request?.id, request));
  // The texts of the libraries (src/java/library-texts.js). A search goes on until the window that asked says that it is over.
  command('rocketbrain.project.findInLibraries', request => { if (database() || !libraryTexts) return { places: [], more: false }; return libraryTexts.search(request); });
  command('rocketbrain.project.findInLibraries.stop', id => libraryTexts?.stop(id));
  command('rocketbrain.project.openLibraryText', place => libraryTexts?.open(place));
  command('rocketbrain.project.findGroups', async files => {
    if (database()) return {};
    const places = { modules: await modules(), roots: await roots(), folders: folders().map(item => item.folder) };
    return Object.fromEntries(asked(files).map(file => [file, findGroup(file, places)]));
  });
  // The class and the method of each place of the Java files: { uri: [[line, column], …] }, both counted from 1.
  command('rocketbrain.project.findOwners', async asked => {
    const answer = {}; if (database()) return answer;
    for (const [address, places] of Object.entries(asked ?? {}).slice(0, MAX_ASKED)) {
      const uri = vscode.Uri.parse(address), open = (vscode.workspace.textDocuments || []).find(item => String(item.uri) === String(uri));
      try {
        const text = open ? open.getText() : uri.scheme === 'file' ? await fs.readFile(uri.fsPath, 'utf8') : undefined; if (text === undefined) continue;
        const starts = [0]; for (let at = text.indexOf('\n'); at >= 0; at = text.indexOf('\n', at + 1)) starts.push(at + 1);
        const find = usageOwners(text); answer[address] = places.map(([line, column]) => find((starts[line - 1] ?? text.length) + column - 1));
      } catch { /* A file that cannot be read keeps its own row. */ }
    }
    return answer;
  });
  // From a folder of the tree the search starts there, from a file in its folder.
  const start = id => async (item, items) => {
    // The folders below Scratches and Consoles name their place in `folder` (src/db/files-rows.js).
    const placeOf = one => one?.resourceUri ?? one?.folder, row = placeOf(item) ? item : Array.isArray(items) && placeOf(items[0]) ? items[0] : database() ? filesSelection?.() : projectView.selection?.[0];
    const file = localUri(placeOf(row)) ? placeOf(row).fsPath : undefined, stat = file && await fs.stat(file).catch(() => undefined);
    // The path begins with a capital drive letter, as the originals write it (Code OSS gives a small one).
    const directory = stat && (stat.isDirectory() ? file : path.dirname(file)).replace(/^([a-z]):/u, (_, drive) => `${drive.toUpperCase()}:`);
    return vscode.commands.executeCommand(id, directory ? { directory } : {});
  };
  command('rocketbrain.project.findInFiles', start('rocketbrain.desktop.findInFilesDialog'));
  command('rocketbrain.project.replaceInFiles', start('rocketbrain.desktop.replaceInFilesDialog'));
  const disposable = { dispose() { disposed = true; subscriptions.forEach(item => item.dispose()); } };
  context.subscriptions.push(disposable);
  return disposable;
}

module.exports = { findGroup, findModules, findScopeList, isTestRoot, registerFindInFiles };
