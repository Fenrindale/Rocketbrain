'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { fileURLToPath } = require('node:url');
const { contained } = require('../project-files');
const { isTestRoot } = require('../find-in-files-vscode');
const changelistGit = require('../vcs/changelist-git');
const { toolJavaHome } = require('./bundled-engine');
const { readDependencies } = require('./dependency-reader');
const { chainBetween, createDependencies, exportText, illegalLinks, moduleLinks, packageCycles } = require('./dependency-report');
const { libraryLabel } = require('./project-structure-vscode');
const { OTHER, usageKinds } = require('./usage-kind');

// Analyze Dependencies…, Backward, Cyclic and Module Dependencies… (docs/desktop-03320-dependencies.md): asks for the scope, lets the
// compiler read the sources and hands the result to the workbench, which draws the Dependency Viewer and Module Dependencies windows.

const COMMANDS = Object.freeze({ forward: 'rocketbrain.java.dependencies.forward', backward: 'rocketbrain.java.dependencies.backward', cyclic: 'rocketbrain.java.dependencies.cyclic', modules: 'rocketbrain.java.dependencies.modules', act: 'rocketbrain.java.dependencies.act' });
const ASK = 'rocketbrain.desktop.dependencies.ask', SHOW = 'rocketbrain.desktop.dependencies.show', MODULES = 'rocketbrain.desktop.dependencies.modules', UPDATE = 'rocketbrain.desktop.dependencies.update';
const RULES = 'dependencyRules', SECTION = 'rocketbrain.java';
const SKIPPED = '**/{.git,.idea,.gradle,.metadata,node_modules,target,build,out,bin,dist}/**', MOST_OTHERS = 20_000, MOST_PLACES = 5000, MOST_ASKED = 5000;
const TITLES = { forward: 'Dependencies of', backward: 'Backward Dependencies of', cyclic: 'Cyclic Dependencies of' };
const SCOPES = [['project', 'Project Files'], ['all', 'All'], ['outside', 'Non-Project Files'], ['scratches', 'Scratches and Consoles'], ['production', 'Production'], ['tests', 'Tests'], ['open', 'Open Files'], ['changed', 'All Changed Files']];

const local = uri => uri?.scheme === 'file' && !uri.authority && path.isAbsolute(uri.fsPath);
const key = file => process.platform === 'win32' ? path.resolve(file).toLowerCase() : path.resolve(file);
const written = file => file.replace(/^[a-z]:/u, drive => drive.toUpperCase()); // VS Code gives drives in lower case.
const same = (a, b) => key(a) === key(b);
const unique = files => [...new Map(files.map(file => [key(file), file])).values()];
const digest = text => crypto.createHash('sha1').update(text).digest('base64');
const firstAbove = (folders, file, folderOf = item => item) => folders.filter(item => contained(folderOf(item), file)).sort((a, b) => folderOf(b).length - folderOf(a).length)[0];

function registerDependencyAnalysis(context, vscode, { java, output, read = readDependencies, home = () => toolJavaHome(vscode, java.getState?.().javaHome) || process.env.JAVA_HOME, git = changelistGit }) {
  const reports = new Map(), subscriptions = []; let last = 0, disposed = false;
  const execute = (...args) => vscode.commands.executeCommand(...args);
  const folders = () => (vscode.workspace.workspaceFolders || []).filter(item => local(item.uri)).map(item => ({ name: item.name, folder: item.uri.fsPath }));
  const projectName = () => vscode.workspace.name || folders()[0]?.name || 'Project';
  const trusted = () => { if (!vscode.workspace.isTrusted) throw Error('Trust this project before analyzing its dependencies.'); if (!folders().length) throw Error('Open a Java project to analyze its dependencies.'); };
  const shown = file => { const folder = firstAbove(folders().map(item => item.folder), file); return folder && !same(folder, file) ? `…\\${path.relative(folder, file).replaceAll('/', '\\')}` : path.basename(file); };
  const opened = file => (vscode.workspace.textDocuments || []).find(item => local(item.uri) && !item.isClosed && same(item.uri.fsPath, file));
  const textOf = async file => opened(file)?.getText() ?? (await fs.promises.readFile(file, 'utf8')).replace(/^﻿/u, '');

  // The modules: their names as in the Find window, their sources, libraries and JDK as the Java engine read them from the build.
  async function readModules() {
    const named = await execute('rocketbrain.project.findModules') ?? []; let projects = [];
    try { await java.start?.(); projects = (await java.workbench.refresh())?.projects ?? []; } catch (error) { output?.appendLine?.(`Dependencies: ${error.message}`); }
    if (!projects.length) projects = java.workbench?.getSnapshot?.().projects ?? [];
    const sdks = java.projectSdks?.list?.() ?? [], modules = new Map(named.map(({ name, folder }) => [key(folder), { name, folder, sources: [], classpath: [], labels: new Map(), uses: [], outputs: [] }]));
    const byId = new Map();
    for (const project of projects) {
      const before = modules.get(key(project.root)), sdk = sdks.find(item => project.jdk && same(item.path, project.jdk));
      const item = { name: before?.name ?? project.name, folder: project.root, uri: project.uri, sdk: sdk?.name, system: project.jdk && fs.existsSync(path.join(project.jdk, 'lib', 'modules')) ? project.jdk : undefined,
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

  // The files of a scope. Sources are taken from their folders, so a package may be called "build".
  async function allFiles(modules) {
    const roots = modules.flatMap(item => item.sources.map(root => root.path)), find = async (folder, pattern, skip, most) => (await vscode.workspace.findFiles(new vscode.RelativePattern(vscode.Uri.file(folder), pattern), skip, most)).filter(local).map(uri => uri.fsPath);
    const found = await Promise.all([...unique(roots).map(root => find(root, '**/*.java', null)), ...folders().map(({ folder }) => find(folder, '**/*', SKIPPED, MOST_OTHERS))]);
    return unique(found.flat()).sort((a, b) => a.localeCompare(b));
  }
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

  // A row of the trees for a file of the project, and for a class of a library.
  function fileNode(facts, modules, file) {
    return facts.node(key(file), () => {
      const module = moduleOf(modules, file), root = rootOf(modules, file), folder = module && path.relative(module.folder, path.dirname(file)).replaceAll('\\', '/');
      return { path: written(file), name: path.basename(file), module: module?.name ?? projectName(), folder: folder ?? '', content: path.basename(module?.folder ?? folders()[0]?.folder ?? ''), test: root?.test === true, ...root ? { root: module ? path.relative(module.folder, root.path).replaceAll('\\', '/') : '', package: path.relative(root.path, path.dirname(file)).split(/[\\/]/u).filter(Boolean).join('.') } : {} };
    });
  }
  // Where the text of a class stands, or the class itself: an archive, and after "!" the place in it.
  function originOf(module, target, hasSources) {
    const inside = [...target.package.split('.').filter(Boolean), `${target.name}.${hasSources ? 'java' : 'class'}`].join('/'); if (target.place !== 'jrt') return target.place ? `${hasSources ? target.place.replace(/\.jar$/iu, '-sources.jar') : target.place}!/${inside}` : undefined;
    const root = module.system ?? home(), zip = path.join(root, 'lib', 'src.zip'), system = /^jrt:\/+([^/]+)\//u.exec(target.address)?.[1] ?? ''; return fs.existsSync(zip) ? `${zip}!/${system}/${inside}` : `${root}!/${system}/${inside.replace(/java$/u, 'class')}`;
  }
  function classNode(facts, modules, module, target) {
    return facts.node(target.address, () => {
      const isJdk = target.place === 'jrt', hasSources = isJdk || target.place && fs.existsSync(target.place.replace(/\.jar$/iu, '-sources.jar')) && /\.jar$/iu.test(target.place);
      return { name: `${target.name}.${hasSources ? 'java' : 'class'}`, type: [target.package, target.name].filter(Boolean).join('.'), package: target.package, library: isJdk ? `< ${module.sdk} >` : target.place ? libraryLabel(target.place) : 'Library', ...isJdk ? { root: /^jrt:\/+([^/]+)\//u.exec(target.address)?.[1] } : {}, kind: target.kind, access: target.access, address: target.address, origin: originOf(module, target, hasSources) };
    });
  }
  // Lets the compiler read files and adds what they use. Files that were read before are read again.
  async function readFiles(report, files, signal) {
    const { facts, modules } = report, jobs = new Map(), asked = [];
    for (const file of files) {
      const module = /\.java$/iu.test(file) && rootOf(modules, file) && moduleOf(modules, file), number = fileNode(facts, modules, file); if (!module) continue;
      const document = opened(file); let text; try { text = await textOf(file); } catch { continue; }
      if (!jobs.has(module)) {
        const near = new Set([module]); for (const item of near) for (const { module: other } of item.uses) near.add(other);
        jobs.set(module, { system: module.system, sources: unique([...near].flatMap(item => item.sources.filter(root => item === module || !root.test).map(root => root.path))), classpath: module.classpath, files: [], module });
      }
      jobs.get(module).files.push({ number, path: file, ...document?.isDirty ? { text } : {} }); report.stamps.set(number, digest(text)); asked.push(number);
    }
    if (!jobs.size) return;
    const found = await read([...jobs.values()], { home: home(), signal }), owner = new Map([...jobs.values()].flatMap(job => job.files.map(file => [file.number, job.module])));
    for (const number of asked) facts.uses.delete(number);
    for (const [number, { kind, access }] of found.files) Object.assign(facts.nodes[number], { kind, access });
    const numbers = new Map();
    for (const { file, target, start, end, kind } of found.uses) {
      const about = found.targets[target], module = owner.get(file); if (!about || !module) continue;
      const entry = `${target}\0${about.place === 'jrt' ? module.sdk : ''}`;
      if (!numbers.has(entry)) {
        let own; try { own = about.address.startsWith('file:') && /\.java$/iu.test(about.address) ? fileURLToPath(about.address) : undefined; } catch { own = undefined; }
        // A class in the output folder of a module without its source is a class of a library all the same.
        numbers.set(entry, own ? fileNode(facts, modules, own) : classNode(facts, modules, module, about)); const node = facts.nodes[numbers.get(entry)]; if (own && !node.kind) Object.assign(node, { kind: about.kind, access: about.access });
      }
      facts.use(file, numbers.get(entry), { start, end, kind });
    }
  }

  async function analyze(report, signal) {
    const { request } = report, { kind, scope, tests, depth = 0 } = request, modules = report.modules = await readModules(); signal?.throwIfAborted?.();
    const facts = report.facts = createDependencies(), files = await filesOf(scope, tests, modules); report.stamps = new Map(); report.left = files.map(file => fileNode(facts, modules, file));
    if (kind === 'backward') { report.within = new Set((await filesOf(request.within ?? { kind: 'project' }, true, modules)).map(file => fileNode(facts, modules, file))); await readFiles(report, unique([...files, ...[...report.within].map(number => facts.nodes[number].path)]), signal); }
    else {
      const seen = new Set(report.left); let next = files;
      for (let level = 0; next.length && level <= depth; level++) {
        await readFiles(report, next, signal); signal?.throwIfAborted?.(); if (kind === 'cyclic') break;
        const after = new Set(next.flatMap(file => facts.usedBy(facts.find(key(file)))).filter(number => facts.nodes[number].path && !seen.has(number))); for (const number of after) seen.add(number); next = [...after].map(number => facts.nodes[number].path);
      }
    }
    report.illegal = await illegal(report); return report;
  }
  /** What the workbench draws. Links lead from a file to what it uses. */
  function picture(report) {
    const { id, facts, left, request, within } = report, chosen = new Set(left), links = facts.links().filter(([from, to]) => request.kind !== 'backward' || chosen.has(to) && within.has(from) && from !== to), used = new Set([...left, ...links.flat()]);
    const nodes = facts.nodes.map((node, number) => used.has(number) ? { name: node.name, kind: node.kind, access: node.access, package: node.package, ...node.root ? { root: node.root } : {}, ...node.path ? { module: node.module, content: node.content, folder: node.folder, uri: String(vscode.Uri.file(node.path)), ...node.test ? { test: true } : {} } : { library: node.library, type: node.type } } : null);
    return { id, kind: request.kind, title: report.title, project: projectName(), depth: request.depth ?? 0, nodes, left, links: request.kind === 'cyclic' ? [] : links, illegal: report.illegal, ...request.kind === 'cyclic' ? { packages: packageCycles(facts, left) } : {} };
  }
  async function run(report) {
    const abort = new AbortController();
    return vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: 'Analyzing dependencies…', cancellable: true }, async (_progress, token) => {
      const stop = token?.onCancellationRequested?.(() => abort.abort());
      try { await analyze(report, abort.signal); } catch (error) { if (abort.signal.aborted) return undefined; throw error; } finally { stop?.dispose?.(); }
      if (abort.signal.aborted || disposed) return undefined; reports.set(report.id, report); await execute(SHOW, picture(report)); return report.id;
    });
  }

  // The rules of Dependency Validation.
  const config = () => vscode.workspace.getConfiguration(SECTION), isRule = rule => rule && typeof rule.deny === 'boolean' && typeof rule.of === 'string' && typeof rule.in === 'string';
  const rulesNow = () => { const saved = config().get(RULES); return { rules: (Array.isArray(saved?.rules) ? saved.rules : []).filter(isRule).map(rule => ({ deny: rule.deny, of: rule.of, in: rule.in })), skipImports: saved?.skipImports === true }; };
  async function illegal(report) {
    const saved = rulesNow(), tests = new Map(); if (!saved.rules.length) return [];
    const own = report.facts.nodes.filter(node => node.path), among = files => { const names = new Set((files ?? []).map(key)); return node => Boolean(node.path) && names.has(node.key); };
    for (const id of new Set(saved.rules.flatMap(rule => [rule.of, rule.in]))) {
      const [what, ...rest] = id.split(':'), name = rest.join(':'), places = async () => await execute('rocketbrain.project.findScope', { id }).catch(() => undefined) ?? {};
      if (id === 'all') tests.set(id, () => true); else if (id === 'project') tests.set(id, node => Boolean(node.path)); else if (id === 'outside') tests.set(id, node => !node.path);
      else if (id === 'production' || id === 'tests') tests.set(id, node => node.path && node.package !== undefined && node.test === (id === 'tests'));
      else if (id === 'scratches') { const { folders: roots = [] } = await places(); tests.set(id, node => Boolean(node.path) && roots.some(root => contained(root, node.path))); }
      else if (id === 'open' || id === 'changed') tests.set(id, among((await places()).files));
      else if (what === 'named') { const files = []; for (let at = 0; at < own.length; at += MOST_ASKED) files.push(...await execute('rocketbrain.project.findScope', { id, files: own.slice(at, at + MOST_ASKED).map(node => node.path) }).catch(() => []) ?? []); tests.set(id, among(files)); }
      else if (what === 'package') tests.set(id, node => node.package === name || Boolean(name) && node.package?.startsWith(`${name}.`)); else if (what === 'module') tests.set(id, node => Boolean(node.path) && node.module === name);
      else if (what === 'library') tests.set(id, node => node.library === name); else if (what === 'file') tests.set(id, node => node.path ? shown(node.path) === name : node.type === name);
      else tests.set(id, () => false);
    }
    return illegalLinks(report.facts, saved, (id, node) => tests.get(id)(node));
  }
  const ruleLabel = id => SCOPES.find(([own]) => own === id)?.[1] ?? (id.startsWith('package:') ? `Package '${id.slice(8) || '<default>'}'` : id.startsWith('module:') ? `Module '${id.slice(7)}'` : id.startsWith('library:') ? id.slice(8) : id.startsWith('file:') ? id.slice(5) : id);
  async function describeRules() {
    const saved = rulesNow(), named = (await execute('rocketbrain.project.findScopes', { usages: true }) ?? []).filter(item => item.id?.startsWith('named:')).map(({ id, label }) => ({ id, label })), known = [...SCOPES.map(([id, label]) => ({ id, label })), ...named];
    const own = [...new Set(saved.rules.flatMap(rule => [rule.of, rule.in]))].filter(id => !known.some(item => item.id === id)).map(id => ({ id, label: ruleLabel(id) })); return { ...saved, scopes: [...known, ...own] };
  }
  async function saveRules(value) {
    trusted(); const rules = (value?.rules ?? []).filter(isRule).map(rule => ({ deny: rule.deny, of: rule.of, in: rule.in }));
    await config().update(RULES, rules.length || value?.skipImports ? { rules, skipImports: value?.skipImports === true } : undefined, vscode.ConfigurationTarget.Workspace);
    for (const report of reports.values()) { report.illegal = await illegal(report); await execute(UPDATE, { id: report.id, illegal: report.illegal }); }
  }

  // The places where the chosen files use the chosen ones. Files that were changed since are read again.
  async function usages({ id, from = [], to = [], heading }) {
    const report = reports.get(id); if (!report) throw Error('This analysis is not there any more. Run it again.');
    const { facts } = report, ends = new Set(to), changed = []; let users = from.filter(number => [...facts.uses.get(number)?.keys() ?? []].some(item => ends.has(item)));
    const texts = new Map(); for (const number of users) { try { const text = await textOf(facts.nodes[number].path); texts.set(number, text); if (digest(text) !== report.stamps.get(number)) changed.push(number); } catch { /* The file is gone. */ } }
    if (changed.length) await readFiles(report, changed.map(number => facts.nodes[number].path), undefined);
    users = users.filter(number => texts.has(number)); const places = []; let more = false;
    for (const number of users) {
      const text = texts.get(number), kinds = usageKinds(text), uri = String(vscode.Uri.file(facts.nodes[number].path)), starts = [0], found = []; for (let at = text.indexOf('\n'); at >= 0; at = text.indexOf('\n', at + 1)) starts.push(at + 1);
      const point = offset => { let low = 0, high = starts.length - 1; while (low < high) { const middle = low + high + 1 >> 1; if (starts[middle] <= offset) low = middle; else high = middle - 1; } return [low + 1, offset - starts[low] + 1]; };
      for (const [target, own] of facts.uses.get(number) ?? []) if (ends.has(target)) for (const { start, end, kind } of own) { const [line, column] = point(start), [endLine, endColumn] = point(end); found.push({ uri, line, column, endLine, endColumn, type: kind === 'member' ? OTHER : kinds(start, 'type') }); }
      found.sort((a, b) => a.line - b.line || a.column - b.column || b.endLine - a.endLine || b.endColumn - a.endColumn);
      for (const place of found) { if (places.length >= MOST_PLACES) { more = true; break; } places.push(place); }
    }
    return { id: `dependencies-${id}`, title: '', caption: '', name: '', where: '', heading, places, actions: [], ...more ? { more } : {} };
  }

  // What the window of the scope shows: the project, the module and the place the command was used at.
  async function describe(kind, file) {
    const modules = await execute('rocketbrain.project.findModules') ?? [], module = file && moduleOf(modules, file), stat = file && fs.statSync(file, { throwIfNoEntry: false }), isModule = module && same(module.folder, file);
    let changes = false; if (kind !== 'cyclic' && kind !== 'modules') for (const { folder } of folders()) { try { const repository = await git.inspectRepository(folder, folder); changes ||= Boolean(repository && (await git.observeChanges(repository, { localOnly: true })).changes.length); } catch { /* No repository. */ } }
    const scopes = kind === 'cyclic' || kind === 'modules' ? [] : await execute('rocketbrain.project.findScopes', { usages: true }) ?? [];
    return { kind, project: projectName(), ...module ? { module: module.name } : {}, ...stat && !isModule ? { place: { kind: stat.isDirectory() ? 'directory' : 'file', path: written(file), label: shown(file) } } : {}, ...changes ? { changes } : {}, ...scopes.length ? { scopes } : {} };
  }
  const titled = (kind, scope) => `${TITLES[kind]} ${{ project: `Project '${projectName()}'`, module: `Module '${scope.name}'`, directory: `Directory '${scope.label}'`, file: `File '${scope.label}'`, changes: 'Uncommitted Files', scope: `Scope '${scope.label}'` }[scope.kind] ?? scope.label}`;
  const fileAt = (item, items) => { const row = item?.resourceUri ? item : Array.isArray(items) && items[0]?.resourceUri ? items[0] : undefined, uri = row?.resourceUri ?? (typeof item === 'string' ? vscode.Uri.parse(item) : item?.scheme ? item : vscode.window.activeTextEditor?.document.uri); return local(uri) && moduleOf(folders(), uri.fsPath) ? uri.fsPath : undefined; };
  const start = kind => async (item, items) => {
    trusted(); const asked = await describe(kind, fileAt(item, items)), answer = await execute(ASK, asked); if (!answer?.scope) return undefined;
    if (kind === 'modules') { const modules = moduleLinks((await readModules()).map(({ name, folder, uses }) => ({ name, folder, uses: uses.map(({ name: own, test }) => ({ name: own, test })) }))); await execute(MODULES, { project: projectName(), title: answer.scope.kind === 'module' ? `Module '${answer.scope.name}'` : `Project '${projectName()}'`, modules, ...answer.scope.kind === 'module' ? { only: answer.scope.name } : {} }); return true; }
    return run({ id: String(++last), title: titled(kind, answer.scope), request: { ...answer, kind } });
  };
  const act = async ({ do: what, id, ...more } = {}) => {
    const report = reports.get(id), known = () => { if (!report) throw Error('This analysis is not there any more. Run it again.'); return report; };
    if (what === 'close') { reports.delete(id); return undefined; }
    if (what === 'rerun') return run(known());
    if (what === 'usages') return usages({ id, ...more });
    if (what === 'rules') return describeRules();
    if (what === 'saveRules') return saveRules(more);
    if (what === 'markIllegal') {
      const { rules, skipImports } = rulesNow(), { facts } = known(), named = id => id?.startsWith('file:#') ? (node => `file:${node?.path ? shown(node.path) : node?.type ?? ''}`)(facts.nodes[Number(id.slice(6))]) : id, rule = { deny: true, of: named(more.of), in: named(more.in) };
      return saveRules({ rules: [rule, ...rules.filter(item => !(item.deny && item.of === rule.of && item.in === rule.in))], skipImports });
    }
    if (what === 'export') { const { facts, left, request } = known(); return { text: exportText(facts, left, { isBackward: request.kind === 'backward', folder: folders()[0]?.folder }) }; }
    if (what === 'chain') { const { facts } = known(), way = chainBetween(facts, more.from ?? [], more.to); return way?.map(number => facts.nodes[number].name).join(' -> '); }
    if (what === 'scope') {
      const { facts, left, request } = known(), files = new Set([...left, ...more.add ?? []].filter(number => !(more.remove ?? []).includes(number)));
      report.request = { ...request, scope: { kind: 'files', files: [...files].map(number => facts.nodes[number]?.path).filter(Boolean) } }; return run(report);
    }
    if (what === 'open') {
      const node = known().facts.nodes[more.node]; if (!node) return undefined;
      if (!node.path) return execute('rocketbrain.java.debugWindow.openType', node.type);
      return vscode.window.showTextDocument(await vscode.workspace.openTextDocument(vscode.Uri.file(node.path)), { preview: true, preserveFocus: more.preserveFocus === true });
    }
    throw Error('This action of the Dependency Viewer is not known.');
  };
  const command = (id, action) => subscriptions.push(vscode.commands.registerCommand(id, async (...args) => {
    if (disposed) return undefined; try { return await action(...args); } catch (error) { output?.appendLine?.(`Dependencies: ${error.message}`); if (id === COMMANDS.act) throw error; void vscode.window.showErrorMessage(error.message); return undefined; }
  }));
  for (const view of ['rocketbrain.dependencies', 'rocketbrain.moduleDependencies']) { const item = vscode.window.registerTreeDataProvider?.(view, { getTreeItem: row => row, getChildren: () => [] }); if (item) subscriptions.push(item); }
  for (const kind of ['forward', 'backward', 'cyclic', 'modules']) command(COMMANDS[kind], start(kind)); command(COMMANDS.act, act);
  const disposable = { dispose() { disposed = true; subscriptions.forEach(item => item.dispose()); reports.clear(); } }; context.subscriptions.push(disposable);
  return disposable;
}

module.exports = { COMMANDS, registerDependencyAnalysis };
