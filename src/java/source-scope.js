'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { isSkipped } = require('../disk-events');
const { contained } = require('../project-files');
const { isTestRoot } = require('../find-in-files-vscode');
const changelistGit = require('../vcs/changelist-git');

// The modules of the project and the files of a scope, for the commands that read the sources of a whole project: Analyze
// Dependencies… and Inspect Code….

const SKIPPED = ['.git', '.idea', '.gradle', '.metadata', 'node_modules', 'target', 'build', 'out', 'bin', 'dist'], OUTSIDE = `**/{${SKIPPED}}/**`, MOST_OTHERS = 20_000, MOST_ASKED = 5000;

const local = uri => uri?.scheme === 'file' && !uri.authority && path.isAbsolute(uri.fsPath);
const key = file => process.platform === 'win32' ? path.resolve(file).toLowerCase() : path.resolve(file);
const written = file => file.replace(/^[a-z]:/u, drive => drive.toUpperCase()); // VS Code gives drives in lower case.
const same = (a, b) => key(a) === key(b);
const unique = files => [...new Map(files.map(file => [key(file), file])).values()];
const firstAbove = (folders, file, folderOf = item => item) => folders.filter(item => contained(folderOf(item), file)).sort((a, b) => folderOf(b).length - folderOf(a).length)[0];

/** java: the Java tools; note: where a problem with them is written down. */
function createSourceScopes(vscode, { java, note = () => {}, git = changelistGit }) {
  const execute = (...args) => vscode.commands.executeCommand(...args);
  const folders = () => (vscode.workspace.workspaceFolders || []).filter(item => local(item.uri)).map(item => ({ name: item.name, folder: item.uri.fsPath }));
  const projectName = () => vscode.workspace.name || folders()[0]?.name || 'Project';
  const shown = file => { const folder = firstAbove(folders().map(item => item.folder), file); return folder && !same(folder, file) ? `…\\${path.relative(folder, file).replaceAll('/', '\\')}` : path.basename(file); };
  const opened = file => (vscode.workspace.textDocuments || []).find(item => local(item.uri) && !item.isClosed && same(item.uri.fsPath, file));
  const textOf = async file => opened(file)?.getText() ?? (await fs.promises.readFile(file, 'utf8')).replace(/^﻿/u, '');

  const knownProjects = () => java.workbench?.getSnapshot?.().projects ?? [];
  /** The projects as the Java engine read them from the build. isKept: what it told the last time is enough, if it told of any. */
  async function readProjects({ isKept = false } = {}) {
    let projects = [];
    try { await java.start?.(); if (isKept) projects = knownProjects(); if (!projects.length) projects = (await java.workbench.refresh())?.projects ?? []; } catch (error) { note(error); }
    return projects.length ? projects : knownProjects();
  }
  // The modules: their names as in the Find window, their sources, libraries and JDK. Without projects the engine is asked for them now.
  async function readModules(projects) {
    const named = await execute('rocketbrain.project.findModules') ?? []; projects ??= await readProjects();
    const sdks = java.projectSdks?.list?.() ?? [], modules = new Map(named.map(({ name, folder }) => [key(folder), { name, folder, sources: [], classpath: [], labels: new Map(), uses: [], outputs: [] }]));
    const byId = new Map();
    for (const project of projects) {
      const before = modules.get(key(project.root)), sdk = sdks.find(item => project.jdk && same(item.path, project.jdk));
      const item = { name: before?.name ?? project.name, folder: project.root, uri: project.uri, level: project.compliance, sdk: sdk?.name, system: project.jdk && fs.existsSync(path.join(project.jdk, 'lib', 'modules')) ? project.jdk : undefined,
        sources: (project.sourceRoots ?? []).filter(root => !root.unavailable).map(root => ({ path: root.path, test: root.scope === 'test' || root.scope !== 'main' && isTestRoot(root.path, project.root), generated: root.generated === true })),
        outputs: (project.outputRoots ?? []).map(root => root.path), classpath: [], labels: new Map(), uses: [], libraries: project.libraries ?? [] };
      modules.set(key(project.root), item); byId.set(project.id, item);
    }
    for (const item of byId.values()) {
      const paths = item.libraries.map(library => library.path).filter(Boolean), own = file => item.outputs.some(output => same(output, file));
      const use = (target, test) => { if (target && target !== item && !item.uses.some(entry => entry.name === target.name)) item.uses.push({ name: target.name, test, module: target }); };
      for (const library of item.libraries) use(byId.get(library.projectDependency?.id), false);
      let tests = []; try { const found = await java.requestWorkspaceCommand('java.project.getClasspaths', [item.uri, { scope: 'test' }]); tests = [...found?.classpaths ?? [], ...found?.modulepaths ?? []].filter(file => typeof file === 'string' && path.isAbsolute(file)); } catch { /* Only what the main sources see is known. */ }
      for (const file of tests) if (!own(file)) use([...byId.values()].find(other => other.outputs.some(output => same(output, file))), true);
      item.classpath = unique([...paths, ...tests]).filter(file => !own(file));
    }
    // Without the engine the source folders of the project are all there is.
    if (!byId.size) for (const [id, test] of [['production', false], ['test', true]]) for (const root of (await execute('rocketbrain.project.findScope', { id }))?.folders ?? []) firstAbove([...modules.values()], root, item => item.folder)?.sources.push({ path: root, test, generated: false });
    const usual = sdks.find(item => java.projectSdks.current?.() && same(item.path, java.projectSdks.current()))?.name; for (const item of modules.values()) item.sdk ??= usual ?? 'JDK';
    return [...modules.values()];
  }
  const moduleOf = (modules, file) => firstAbove(modules, file, item => item.folder);
  const rootOf = (modules, file) => firstAbove(modules.flatMap(item => item.sources), file, item => item.path);

  // The files of a scope. Sources are taken from their folders, so a package may be called "build". Without modules these are the files of
  // the folders, among them every one that isn't Java.
  async function allFiles(modules) {
    const roots = modules.flatMap(item => item.sources.map(root => root.path)), find = async (folder, pattern, skip, most) => (await vscode.workspace.findFiles(new vscode.RelativePattern(vscode.Uri.file(folder), pattern), skip, most)).filter(local).map(uri => uri.fsPath);
    const found = await Promise.all([...unique(roots).map(root => find(root, '**/*.java', null)), ...folders().map(({ folder }) => find(folder, '**/*', OUTSIDE, MOST_OTHERS))]);
    return unique(found.flat()).sort((a, b) => a.localeCompare(b));
  }
  /** Whether the search of the folders looks where a file stands. */
  const isSearched = file => !isSkipped(folders().map(item => item.folder), file, SKIPPED);
  async function filesOf(scope, tests, modules) {
    if (scope.kind === 'file' || scope.kind === 'files') return (scope.files ?? [scope.path]).filter(file => fs.existsSync(file));
    const all = await allFiles(modules), inside = found => found.files ? (names => all.filter(file => names.has(key(file))))(new Set(found.files.map(key))) : found.folders ? all.filter(file => found.folders.some(folder => contained(folder, file))) : all;
    let files = all;
    if (scope.kind === 'module') files = all.filter(file => moduleOf(modules, file)?.name === scope.name);
    else if (scope.kind === 'directory') files = inside({ folders: [scope.path] });
    else if (scope.kind === 'changes') files = inside(await execute('rocketbrain.project.findScope', { id: 'changes' }) ?? {});
    else if (scope.kind === 'scope') {
      const found = await execute('rocketbrain.project.findScope', { id: scope.id }) ?? {}; files = inside(found);
      if (found.filter) { files = []; for (let at = 0; at < all.length; at += MOST_ASKED) files.push(...await execute('rocketbrain.project.findScope', { id: scope.id, files: all.slice(at, at + MOST_ASKED) }) ?? []); }
    }
    return tests === false ? files.filter(file => rootOf(modules, file)?.test !== true) : files;
  }

  // What a window of a scope shows: the project, and the module and the place the command was used at.
  async function describe(file, { changes: asksChanges = true, scopes: asksScopes = true } = {}) {
    const modules = await execute('rocketbrain.project.findModules') ?? [], module = file && moduleOf(modules, file), stat = file && fs.statSync(file, { throwIfNoEntry: false }), isModule = module && same(module.folder, file);
    let changes = false; if (asksChanges) for (const { folder } of folders()) { try { const repository = await git.inspectRepository(folder, folder); changes ||= Boolean(repository && (await git.observeChanges(repository, { localOnly: true })).changes.length); } catch { /* No repository. */ } }
    const scopes = asksScopes ? await execute('rocketbrain.project.findScopes', { usages: true }) ?? [] : [];
    return { project: projectName(), ...module ? { module: module.name } : {}, ...stat && !isModule ? { place: { kind: stat.isDirectory() ? 'directory' : 'file', path: written(file), label: shown(file) } } : {}, ...changes ? { changes } : {}, ...scopes.length ? { scopes } : {} };
  }
  /** A scope in words, as the titles of the tabs give it. */
  const inWords = scope => ({ project: `Project '${projectName()}'`, module: `Module '${scope.name}'`, directory: `Directory '${scope.label}'`, file: `File '${scope.label}'`, changes: 'Uncommitted Files', scope: `Scope '${scope.label}'` })[scope.kind] ?? scope.label;
  const fileAt = (item, items) => { const row = item?.resourceUri ? item : Array.isArray(items) && items[0]?.resourceUri ? items[0] : undefined, uri = row?.resourceUri ?? (typeof item === 'string' ? vscode.Uri.parse(item) : item?.scheme ? item : vscode.window.activeTextEditor?.document.uri); return local(uri) && moduleOf(folders(), uri.fsPath) ? uri.fsPath : undefined; };
  return { folders, projectName, shown, opened, textOf, knownProjects, readProjects, readModules, moduleOf, rootOf, allFiles, isSearched, filesOf, describe, inWords, fileAt };
}

module.exports = { createSourceScopes, firstAbove, key, local, same, unique, written };
