'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { git } = require('../vcs/git-log-data');
const { repositoryAbove } = require('../vcs/repository-above');
const { bundledEngine } = require('./bundled-engine');
const { packagePattern, patterns, projectClasses, projectNotes, readClasses } = require('./coverage-report');
const READER = require('./coverage-reader-source.json');

// Run with Coverage (docs/desktop-03280-coverage.md): a program or tests run with the agent of JaCoCo, what it recorded is kept as a
// coverage suite, and the chosen suites are shown by the workbench: in the Coverage tool window, in the editor and in the Project view.

const MARK = 'rocketbrainCoverage', STORE = 'rocketbrain.java.coverageSuites.v1', SETTINGS = 'rocketbrain.java.coverage';
const COMMANDS = Object.freeze({ act: 'rocketbrain.java.coverage.act' });
const UPDATE = 'rocketbrain.desktop.coverage.update', ASK = 'rocketbrain.desktop.coverage.ask';
const MOST_SUITES = 50, MOST_NAMES = 50_000, WAIT = 100;
const java = process.platform === 'win32' ? 'java.exe' : 'java';
const fail = message => Object.assign(Error(message), { code: 'ROCKETBRAIN_COVERAGE' });
// The virtual machine of Windows reads the options of an agent with the wrong letters unless they are plain ones, and JaCoCo ends the
// name of its file at a comma. Such a file is written elsewhere and brought home after the run.
const plain = folder => process.platform === 'win32' ? /^[\x20-\x2b\x2d-\x7e]*$/u.test(folder) : !folder.includes(',');
const elsewhere = () => path.join(process.platform === 'win32' ? process.env.ProgramData || 'C:\\ProgramData' : os.tmpdir(), 'Rocketbrain', 'coverage');
const isFolder = file => fs.statSync(file, { throwIfNoEntry: false })?.isDirectory() === true;
const texts = value => Array.isArray(value) ? value.filter(item => typeof item === 'string' && item) : [];

// The agent and the reader of JaCoCo, and the JDK that runs the reader, all from the app itself.
function ownTools() {
  const engine = bundledEngine();
  if (!engine?.testing) throw fail('This app has no JaCoCo to measure coverage with.');
  return { javaHome: engine.javaHome, agent: engine.testing.jacocoAgentJar, library: engine.testing.jacocoCliJar };
}

function registerCoverage(vscode, { context, java: engine, tools = ownTools, output = null, run = execFile, clock = () => Date.now(), away = elsewhere }) {
  const { workbench } = engine, { workspaceState } = context, folder = path.join((context.storageUri ?? context.globalStorageUri).fsPath, 'coverage');
  const setting = (key, usual) => vscode.workspace.getConfiguration(SETTINGS).get(key, usual);
  const waiting = new Map(), starting = new Map();
  let suites = (workspaceState.get(STORE) ?? []).filter(item => typeof item?.id === 'string' && typeof item.name === 'string' && typeof item.file === 'string')
    .map(item => ({ ...item, folders: texts(item.folders), sources: texts(item.sources), include: texts(item.include), exclude: texts(item.exclude) }));
  let active = [], shown, notes = new Map(), ticket = 0, disposed = false, changed = () => {};
  // Windows writes the drive letter sometimes small and sometimes large.
  const noteKey = file => process.platform === 'win32' ? path.resolve(file).toLowerCase() : path.resolve(file);

  const keep = () => { void Promise.resolve(workspaceState.update(STORE, suites)).catch(error => output?.appendLine?.(`Coverage suites: ${error.message}`)); };
  const own = file => { const relative = path.relative(folder, file); return Boolean(relative) && !relative.startsWith('..') && !path.isAbsolute(relative); };
  const forget = file => { if (own(file)) void fs.promises.rm(file, { force: true }).catch(() => {}); };
  // An imported file keeps its own name.
  const label = item => own(item.file) ? `${item.name} Coverage Results` : item.name;
  const rows = () => suites.map(item => ({ id: item.id, name: label(item), time: item.time, runner: 'JaCoCo' }));
  const send = async (more = {}) => { if (!disposed) await Promise.resolve(vscode.commands.executeCommand(UPDATE, { suites: rows(), active, ...shown, ...more })).catch(error => output?.appendLine?.(`Coverage: ${error.message}`)); };

  // Reads the chosen suites, or writes JaCoCo's pages about them into `html`.
  async function read(ids, html) {
    const chosen = ids.map(id => suites.find(item => item.id === id)).filter(item => item && fs.existsSync(item.file)), { javaHome, library } = tools();
    if (!chosen.length) throw fail('The recorded coverage is no longer there.');
    const all = key => [...new Set(chosen.flatMap(item => item[key]))], folders = all('folders').filter(isFolder), sources = all('sources').filter(isFolder);
    // One suite without a filter lifts the filter of the others.
    const include = chosen.every(item => item.include.length) ? all('include') : [], exclude = chosen.length === 1 ? chosen[0].exclude : [];
    await fs.promises.mkdir(folder, { recursive: true });
    const work = await fs.promises.mkdtemp(path.join(folder, 'read-'));
    try {
      const request = path.join(work, 'request.txt'), source = path.join(work, 'CoverageReader.java');
      const list = [...chosen.map(item => ['run', item.file]), ...folders.map(item => ['classes', item]), ...sources.map(item => ['sources', item]), ...include.map(item => ['include', item]),
        ...exclude.map(item => ['exclude', item]), ['title', chosen[0].name], ...html ? [['html', html]] : []];
      await fs.promises.writeFile(request, list.map(([name, value]) => `${name}=${value}\n`).join(''));
      await fs.promises.writeFile(source, READER);
      const text = await new Promise((resolve, reject) => {
        const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^(?:_JAVA_OPTIONS|JAVA_TOOL_OPTIONS|JDK_JAVA_OPTIONS|CLASSPATH)$/iu.test(name)));
        run(path.join(javaHome, 'bin', java), ['-Xmx512m', '-Dfile.encoding=UTF-8', '-cp', library, source, request], { cwd: work, env, windowsHide: true, encoding: 'utf8', timeout: 300_000, maxBuffer: 256 * 1024 * 1024 },
          (error, stdout, stderr) => { if (stderr) output?.appendLine?.(`Coverage: ${String(stderr).trim()}`); if (error) reject(fail(`The coverage data could not be read. ${String(stderr || error.message).trim().split(/\r?\n/u)[0]}`)); else resolve(stdout); });
      });
      if (html) return undefined;
      const places = new Map(), locate = name => { if (!places.has(name)) places.set(name, sources.map(root => path.join(root, ...name.split('/'))).find(file => fs.existsSync(file))); return places.get(name); };
      return { title: chosen[0].name, sources, ...projectClasses(readClasses(text), locate) };
    } finally { await fs.promises.rm(work, { recursive: true, force: true }).catch(() => {}); }
  }

  // The files that differ from the main branch of the remote, for "Show Only Modified Classes". Nothing without such a branch.
  async function modified() {
    const root = vscode.workspace.workspaceFolders?.find(item => item.uri.scheme === 'file')?.uri.fsPath;
    if (!root || !vscode.workspace.isTrusted) return undefined;
    const ask = (...args) => git(root, args), lines = text => text.split('\0').filter(Boolean);
    try {
      // A folder that the repository around it leaves out has no changes of its own.
      if (!fs.existsSync(path.join(root, '.git')) && !await repositoryAbove(root)) return undefined;
      const refs = (await ask('for-each-ref', '--format=%(refname:short)%00%(symref:short)', 'refs/remotes')).split(/\r?\n/u).filter(Boolean).map(line => line.split('\0'));
      const base = refs.find(([, target]) => target)?.[1] ?? ['origin/main', 'origin/master'].find(name => refs.some(([ref]) => ref === name));
      if (!base) return undefined;
      const top = (await ask('rev-parse', '--show-toplevel')).trim(), since = (await ask('merge-base', 'HEAD', base)).trim();
      const names = [...lines(await git(top, ['diff', '--name-only', '-z', since])), ...lines(await git(top, ['ls-files', '--others', '--exclude-standard', '-z']))];
      return { base, files: names.map(name => path.resolve(top, name)) };
    } catch { return undefined; }
  }

  async function show(ids, { activate = false } = {}) {
    const turn = ++ticket;
    active = ids.filter(id => suites.some(item => item.id === id));
    if (!active.length) { shown = undefined; notes = new Map(); changed(); await send(); return; }
    let found;
    try { found = await read(active); } catch (error) { if (turn === ticket) { active = []; shown = undefined; notes = new Map(); changed(); await send(); } throw error; }
    const since = await modified();
    if (turn !== ticket || disposed) return;
    const same = new Set((since?.files ?? []).map(file => vscode.Uri.file(file).toString())), { sources, classes, files, title } = found;
    const named = uri => uri && vscode.Uri.parse(uri).toString();
    notes = new Map([...projectNotes(classes, sources)].map(([file, text]) => [noteKey(file), text]));
    shown = { title, ...since && { base: since.base }, files: Object.fromEntries(Object.entries(files).map(([uri, lines]) => [named(uri), lines])),
      classes: classes.map(item => ({ ...item, ...item.uri && { uri: named(item.uri) }, ...since && { modified: same.has(named(item.uri)) } })) };
    changed();
    await send({ activate });
  }

  async function add(suite) {
    const earlier = suites.filter(item => item.name === suite.name && own(item.file));
    for (const item of earlier) forget(item.file);
    suites = [suite, ...suites.filter(item => !earlier.includes(item))];
    for (const item of suites.splice(MOST_SUITES)) forget(item.file);
    active = active.filter(id => suites.some(item => item.id === id)); keep();
  }
  // What happens with a new suite: a setting, or a question when others are shown.
  async function gather(suite) {
    const others = active.filter(id => suites.find(item => item.id === id)?.name !== suite.name);
    await add(suite);
    let how = setting('whenGathered', 'ask');
    if (how === 'ask') how = others.length ? await vscode.commands.executeCommand(ASK, label(suite)) : 'replace';
    if (how === 'replace' || how === 'add') await show(how === 'add' ? [...others, suite.id] : [suite.id], { activate: setting('activateView', true) });
    else if (active.length) await show(active); else await send();
  }

  // A run begins: what the virtual machine gets, and what its session carries. `include` is empty for everything in the project.
  function begin({ name, include = [], exclude = [] }) {
    const { agent } = tools(), id = crypto.randomUUID(), place = plain(folder) ? folder : away(), file = path.join(place, `${id}.exec`), wanted = patterns(include), unwanted = patterns(exclude);
    fs.mkdirSync(place, { recursive: true });
    const options = [`destfile=${file}`, 'append=false', ...wanted.length ? [`includes=${wanted.join(':')}`] : [], ...unwanted.length ? [`excludes=${unwanted.join(':')}`] : []];
    waiting.set(id, { id, name, file, include: wanted, exclude: unwanted, folders: [], sources: [] });
    return { argument: `-javaagent:${agent}=${options.join(',')}`, settings: { [MARK]: { id } } };
  }
  const sourcesOf = () => [...new Set(workbench.getSnapshot().projects.flatMap(item => (item.sourceRoots ?? []).filter(source => !source.unavailable).map(source => source.path)))];
  // The classes and packages of the source folders, to choose from.
  async function names() {
    const classes = new Set(), packages = new Set();
    for (const root of sourcesOf()) {
      for (const entry of await fs.promises.readdir(root, { recursive: true, withFileTypes: true }).catch(() => [])) {
        if (!entry.isFile() || !/^[\p{L}_$][\p{L}\p{N}_$]*\.java$/u.test(entry.name) || classes.size >= MOST_NAMES) continue;
        const parts = path.relative(root, entry.parentPath ?? entry.path).split(path.sep).filter(Boolean);
        classes.add([...parts, entry.name.slice(0, -5)].join('.'));
        for (let count = parts.length; count; count--) packages.add(parts.slice(0, count).join('.'));
      }
    }
    const sorted = found => [...found].sort((a, b) => a.localeCompare(b));
    return { classes: sorted(classes), packages: sorted(packages) };
  }
  const compiled = files => [...new Set(texts(files))].filter(isFolder);
  const testFolder = file => /(?:[\\/]bin[\\/]test|[\\/]classes[\\/](?:java[\\/])?test|[\\/]test-classes)(?:[\\/]|$)/iu.test(file);
  const measured = folders => setting('collectTests', false) ? folders : folders.filter(item => !testFolder(item));

  async function ended(id) {
    const suite = waiting.get(id);
    if (!suite || !waiting.delete(id)) return;
    // The virtual machine writes the file as the last thing it does.
    for (let turns = 0; turns < 30 && !(fs.statSync(suite.file, { throwIfNoEntry: false })?.size > 0); turns++) await new Promise(resolve => setTimeout(resolve, WAIT));
    if (disposed) return;
    if (!(fs.statSync(suite.file, { throwIfNoEntry: false })?.size > 0)) throw fail(`${suite.name} ended before its coverage could be saved.`);
    const file = path.join(folder, `${id}.exec`);
    if (file !== suite.file) { await fs.promises.mkdir(folder, { recursive: true }); await fs.promises.copyFile(suite.file, file); await fs.promises.rm(suite.file, { force: true }); }
    await gather({ ...suite, file, folders: measured(suite.folders), sources: sourcesOf(), time: clock() });
  }
  const say = error => { void vscode.window.showErrorMessage(error.message); };
  const subscriptions = [
    // The workbench draws the view (desktop/workbench/rocketbrainCoverageWindow.ts).
    vscode.window.registerTreeDataProvider?.('rocketbrain.java.coverage', { getTreeItem: item => item, getChildren: () => [] }),
    vscode.debug.onDidStartDebugSession?.(session => {
      const id = session.configuration?.[MARK]?.id, suite = waiting.get(id);
      if (!suite) return;
      suite.folders = compiled([...session.configuration.classPaths ?? [], ...session.configuration.modulePaths ?? []]);
      starting.set(session.id, id);
    }),
    vscode.debug.onDidTerminateDebugSession?.(session => { const id = starting.get(session.id); starting.delete(session.id); if (id) void ended(id).catch(say); })
  ].filter(Boolean);

  // Tests run in a virtual machine of their runner, which says itself where it left its data.
  async function tests({ name, projects, include = [], exclude = [] }) {
    const good = projects.filter(item => item.file && fs.existsSync(item.file));
    if (!good.length) throw fail(`${name} ended before its coverage could be saved.`);
    await fs.promises.mkdir(folder, { recursive: true });
    const id = crypto.randomUUID(), file = path.join(folder, `${id}.exec`);
    // JaCoCo reads several runs that stand behind each other in one file.
    await fs.promises.writeFile(file, Buffer.concat(await Promise.all(good.map(item => fs.promises.readFile(item.file)))));
    await gather({ id, name, file, include: patterns(include), exclude: patterns(exclude), time: clock(), folders: measured(compiled(good.flatMap(item => item.folders))), sources: [...new Set([...sourcesOf(), ...good.flatMap(item => item.sources ?? [])])] });
  }

  async function classFolders() {
    const found = [];
    for (const project of workbench.getSnapshot().projects.filter(item => !item.buildOnly)) {
      const answer = await engine.requestWorkspaceCommand('java.project.getClasspaths', [project.uri, { scope: 'test' }]).catch(() => undefined);
      found.push(...texts(answer?.classpaths), ...texts(answer?.modulepaths));
    }
    return compiled(found);
  }
  const known = ids => texts(ids).filter(id => suites.some(item => item.id === id));
  const ACTIONS = {
    state: () => ({ suites: rows(), active, ...shown }),
    show: ({ ids }) => show(known(ids), { activate: setting('activateView', true) }),
    hide: () => show([]),
    // Removing takes a suite from the list; deleting also takes the file it was read from.
    async remove({ ids, files = false }) {
      const gone = suites.filter(item => known(ids).includes(item.id));
      for (const item of gone) if (files || own(item.file)) await fs.promises.rm(item.file, { force: true });
      suites = suites.filter(item => !gone.includes(item)); keep();
      if (active.some(id => !suites.some(item => item.id === id))) await show(active); else await send();
      return rows();
    },
    async import({ files }) {
      const folders = measured(await classFolders()), sources = sourcesOf(), made = [];
      for (const file of texts(files)) {
        const start = await fs.promises.open(file).then(async handle => { try { return (await handle.read(Buffer.alloc(3), 0, 3, 0)).buffer; } finally { await handle.close(); } });
        // The mark a file of JaCoCo begins with.
        if (start[0] !== 1 || start[1] !== 0xc0 || start[2] !== 0xc0) throw fail(`${path.basename(file)} holds no JaCoCo data.`);
        const suite = { id: crypto.randomUUID(), name: path.basename(file, path.extname(file)), file, include: [], exclude: [], folders, sources, time: (await fs.promises.stat(file)).mtimeMs };
        suites = [suite, ...suites.filter(item => item.file !== file)]; made.push(suite.id);
      }
      keep(); await send();
      return made;
    },
    folder: () => { const root = vscode.workspace.workspaceFolders?.find(item => item.uri.scheme === 'file')?.uri.fsPath; return root ? path.join(root, 'htmlReport') : ''; },
    async generate({ folder: place, open = false }) {
      if (!active.length) throw fail('No coverage is shown.');
      if (typeof place !== 'string' || !path.isAbsolute(place)) throw fail('Choose a folder for the report.');
      await read(active, place);
      if (open) await vscode.commands.executeCommand('rocketbrain.editor.openInApplication', vscode.Uri.file(path.join(place, 'index.html')));
      return path.join(place, 'index.html');
    }
  };
  subscriptions.push(vscode.commands.registerCommand(COMMANDS.act, async ({ action, ...options } = {}) => {
    if (!vscode.workspace.isTrusted) throw fail('Trust this workspace before using its coverage.');
    if (!Object.hasOwn(ACTIONS, action)) throw fail('Unknown coverage action.');
    return ACTIONS[action](options);
  }), vscode.workspace.onDidChangeConfiguration?.(event => { if (event.affectsConfiguration(`${SETTINGS}.showInProject`)) changed(); }));

  return { begin, tests, names, act: (action, options = {}) => ACTIONS[action](options),
    usual: packagePattern,
    note: file => setting('showInProject', true) ? notes.get(noteKey(file)) : undefined,
    // Told when the Project view has something else to say.
    listen(listener) { changed = listener; },
    dispose() { disposed = true; waiting.clear(); starting.clear(); for (const item of subscriptions) item.dispose(); } };
}

module.exports = { ASK, COMMANDS, MARK, UPDATE, registerCoverage };
