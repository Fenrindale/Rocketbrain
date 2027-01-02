'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { createSourceScopes, key, local, unique, written } = require('../java/source-scope');
const { CHECKS, problemTable } = require('./checks');
const { exportHtml, exportSarif, exportXml, readOffline } = require('./inspection-export');
const { engineOptions } = require('./inspections-vscode');
const { ANNOTATOR, InspectedFile, LEVEL_WORDS, fixEdits, inspectionOf, stateIn, suppressEdit, suppressPlaces, suppressTag, wantedTools, waysIn, waysOf } = require('./inspection-run');
const { compiledWith, inspectJava, inspectorEngine } = require('./java-inspector');
const { PANELS, changedOptions, chosenOptions, usableOptions, withOptions } = require('./options');
const { shownInspections: catalog } = require('./profile');
const { statementAround, suppressEdit: suppressSqlEdit } = require('./sql/suppress');
const { SQL_CHECKS } = require('./sql-checks');
const { sqlFiles } = require('./sql-files');
const { levelOf } = require('./sql-live');
const { scanTodoText } = require('../db/todo-model');
const { normalizedSettings } = require('../db/todo-vscode');

// Inspect Code…, Run Inspection by Name…, Code Cleanup…, Silent Code Cleanup and View Offline Inspection Results…
// (docs/desktop-03330-inspect-code.md): asks for the scope, lets the inspections of the profile run over its files and hands the result
// to the workbench, which draws the tabs in the Problems window. Java goes through the inspector beside the engine, SQL through its
// inspections (sql-live.js), other languages through the checks that an open file gets.

const COMMANDS = Object.freeze({ inspect: 'rocketbrain.java.inspectCode', byName: 'rocketbrain.java.runInspection', cleanup: 'rocketbrain.java.codeCleanup', silent: 'rocketbrain.java.silentCodeCleanup',
  offline: 'rocketbrain.java.offlineInspections', act: 'rocketbrain.java.inspections.act', commit: 'rocketbrain.java.inspections.commit', file: 'rocketbrain.java.inspections.cleanUpOpen' });
// What Tools > Actions on Save runs, as rearranging does (src/java/rearrange-vscode.js).
const ON_SAVE = 'source.codeCleanup';
const ASK = 'rocketbrain.desktop.inspections.ask', FIND = 'rocketbrain.desktop.inspections.find', SHOW = 'rocketbrain.desktop.inspections.show', ASK_EXPORT = 'rocketbrain.desktop.inspections.export';
const MOST_PROBLEMS = 20_000, MOST_TEXTS = 2000, MOST_OTHERS = 400, MOST_OUTSIDE = 2000, MOST_FILE = 4 * 1024 * 1024, AT_ONCE = 40, PASSES = 8, MOST_KEPT = 5;
const TODO = 'TODO', MOST_WAIT = 30_000;
const OTHERS = /\.(?:json|jsonc|css|scss|less|jsx?|mjs|cjs|tsx?|mts|cts|md|markdown|sql)$/iu, SCRIPTS = /\.(?:jsx?|mjs|cjs|tsx?|mts|cts)$/iu, NAMING = /\.(?:xml|ya?ml|properties|factories|imports)$/iu;
const count = (number, one, many = `${one}s`) => `${number} ${number === 1 ? one : many}`;

/** Reads "*.java, !*Test.java" as a test for the name of a file. */
function maskTest(value) {
  const rules = String(value ?? '').split(/[,;]/u).map(item => item.trim()).filter(Boolean).map(item => ({ not: item.startsWith('!'),
    test: new RegExp(`^${item.replace(/^!\s*/u, '').replace(/[.+^${}()|[\]\\]/gu, '\\$&').replaceAll('*', '.*').replaceAll('?', '.')}$`, 'iu') }));
  const yes = rules.filter(rule => !rule.not);
  return name => (!yes.length || yes.some(rule => rule.test.test(name))) && !rules.some(rule => rule.not && rule.test.test(name));
}

/** engine: () => { javaHome, serverPath }; inspections: what registerInspections answers; live: the inspections of open Java files (java-live.js). */
function registerInspectCode(context, vscode, { java, inspections, live, output, read = inspectJava, engine = inspectorEngine, settle = 900, git }) {
  const runs = new Map(), subscriptions = [], modeNow = () => inspections.mode?.() ?? 'java', rows = new Map([...catalog('database'), ...catalog('java')].map(row => [row.id, row]));
  const names = Object.entries(problemTable()).filter(([code]) => code.startsWith('java:')).map(([code, id]) => [code.slice(5), id]);
  // The tabs outlive the extension when it starts again, so the numbers go on from the time.
  let last = Date.now(), disposed = false;
  const execute = (...args) => vscode.commands.executeCommand(...args), note = error => output?.appendLine?.(`Inspections: ${error.message}`);
  const sources = createSourceScopes(vscode, { java, note, ...git ? { git } : {} }), { describe, fileAt, filesOf, folders, inWords, moduleOf, projectName, readModules, rootOf, shown: shownPath, textOf } = sources;
  const trusted = () => {
    if (!vscode.workspace.isTrusted) throw Error('Trust this project before inspecting its code.');
    if (!folders().length) throw Error('Open a project to inspect its code.');
  };
  const storage = () => path.join(context.globalStorageUri.fsPath, 'java-inspector');
  // Database mode has neither modules nor the Java engine, so there a file belongs to a folder of the project.
  const isDatabase = () => modeNow() === 'database', modulesNow = () => isDatabase() ? folders().map(item => ({ ...item, sources: [], uses: [], classpath: [] })) : readModules();
  /** The file or folder a command was used at. Scratches and consoles stand outside of the project, and can be chosen where the Java engine isn't needed for them. */
  function targetOf(item, items) {
    const own = fileAt(item, items); if (own) return own;
    const uri = [item, items?.[0]].find(row => row?.resourceUri)?.resourceUri ?? (typeof item === 'string' ? vscode.Uri.parse(item) : item?.scheme ? item : vscode.window.activeTextEditor?.document.uri);
    const stat = local(uri) && fs.statSync(uri.fsPath, { throwIfNoEntry: false }); return stat && (stat.isDirectory() || OTHERS.test(uri.fsPath) || sqlFiles(context, vscode).isSql(uri.fsPath)) ? uri.fsPath : undefined;
  }
  /** What the window shows of the place the command was used at. A folder with a build file is no module in Database mode, but a directory like any other. */
  async function placeOf(file) {
    const { module, ...about } = await describe(file); if (!isDatabase()) return { ...about, ...module === undefined ? {} : { module } };
    const isFolder = file && !about.place && fs.statSync(file, { throwIfNoEntry: false })?.isDirectory();
    return { ...about, isDatabase: true, ...isFolder ? { place: { kind: 'directory', path: written(file), label: shownPath(file) } } : {} };
  }
  // Scopes and folders are looked for in the project. Consoles and scratches stand outside of it, and so may what is open.
  async function scopeFiles(scope, tests, modules) {
    const isBeside = scope.kind === 'directory' && !moduleOf(folders(), scope.path), files = isBeside ? [] : await filesOf(scope, tests, modules); if (!isBeside && (scope.kind !== 'scope' || !['scratches', 'open', 'current', 'all', 'attached', 'viewed', 'recent', 'selected'].includes(scope.id))) return files;
    const places = isBeside ? { folders: [scope.path] } : await execute('rocketbrain.project.findScope', { id: scope.id }) ?? {}, outside = [...places.files ?? []];
    for (const folder of places.folders ?? places.beside ?? []) outside.push(...(await vscode.workspace.findFiles(new vscode.RelativePattern(vscode.Uri.file(folder), '**/*'), null, MOST_OUTSIDE)).filter(local).map(uri => uri.fsPath));
    const { isSql } = sqlFiles(context, vscode); return unique([...files, ...outside.filter(file => (OTHERS.test(file) || isSql(file)) && !moduleOf(folders(), file)).sort((a, b) => a.localeCompare(b))]);
  }

  // Java: the sources of every module, so that the uses of a member are known, with the files to report on marked.
  async function javaProblems(files, modules, tools, signal, progress) {
    const wanted = new Set(files.filter(file => /\.java$/iu.test(file) && rootOf(modules, file)).map(key)), found = new Map();
    if (!wanted.size) return found;
    const all = [], jobs = [], given = new Set();
    for (const module of modules) {
      const near = new Set([module]);
      for (const item of near) for (const { module: other } of item.uses) near.add(other);
      const own = [];
      for (const root of unique(module.sources.map(item => item.path))) {
        for (const { fsPath } of await vscode.workspace.findFiles(new vscode.RelativePattern(vscode.Uri.file(root), '**/*.java'), null)) {
          if (given.has(key(fsPath)) || /(?:^|[\\/])(?:module|package)-info\.java$/iu.test(fsPath)) continue;
          given.add(key(fsPath)); own.push({ number: all.push(fsPath) - 1, path: fsPath, wanted: wanted.has(key(fsPath)) });
        }
      }
      if (own.length) jobs.push({ ...await compiledWith(java, module), system: module.system,
        sources: unique([...near].flatMap(item => item.sources.filter(root => item === module || !root.test).map(root => root.path))), classpath: module.classpath, files: own });
    }
    const checks = [...Object.keys(tools).filter(id => !SQL_CHECKS[id]), ...chosenOptions(tools)];
    // A class that a configuration file names is used.
    const texts = tools.unused || tools.HardCodedStringLiteral ? (await sources.allFiles(modules)).filter(file => NAMING.test(file)).slice(0, MOST_TEXTS) : [];
    const answer = await read({ checks, names, options: engineOptions({ tools }), texts, modules: jobs }, { engine: engine(vscode, storage()), storage: storage(), signal, progress });
    for (const [number, problems] of answer.files) if (wanted.has(key(all[number]))) found.set(key(all[number]), { problems, owners: answer.owners });
    return found;
  }

  // Java as the editor reads it: each file by itself, with the errors of the engine. The files of a commit are read this way.
  async function liveProblems(files, tools, signal, progress) {
    const found = new Map(), wanted = files.filter(file => /\.java$/iu.test(file)); let done = 0;
    for (const file of wanted) {
      signal?.throwIfAborted?.();
      try {
        const document = await vscode.workspace.openTextDocument(vscode.Uri.file(file)), state = await live.inspect(document, MOST_WAIT);
        // Here the number of a declaration is its place in the list; reported() asks for them by numbers from 1.
        const owners = new Map((state?.file.owners ?? []).map((owner, index) => [index + 1, { ...owner, up: owner.up === undefined ? undefined : owner.up + 1 }]));
        const problems = (state?.file.problems ?? []).filter(item => tools[item.id] && !item.isOffered).map(({ level: _level, ...item }) => ({ ...item, owner: item.owner === undefined ? undefined : item.owner + 1 }));
        for (const item of vscode.languages.getDiagnostics(document.uri)) if (item.severity === vscode.DiagnosticSeverity.Error && item.source === 'Java') problems.push({ id: 'java:', level: 'ERROR', message: item.message, start: document.offsetAt(item.range.start), end: document.offsetAt(item.range.end) });
        found.set(key(file), { problems, owners, isText: true });
      } catch (error) { note(error); }
      progress?.(++done, wanted.length);
    }
    return found;
  }

  // The other languages are checked when a file is open, so each is opened without being shown, and its problems are taken once they rest.
  async function openProblems(files, signal, progress) {
    const { isSql } = sqlFiles(context, vscode), found = new Map(), chosen = files.filter(file => OTHERS.test(file) || isSql(file)).slice(0, MOST_OTHERS);
    let done = 0, changed = Date.now();
    const listener = vscode.languages.onDidChangeDiagnostics?.(() => { changed = Date.now(); }), wait = time => new Promise(resolve => { setTimeout(resolve, time); });
    try {
      for (let at = 0; at < chosen.length; at += AT_ONCE) {
        const part = [];
        for (const file of chosen.slice(at, at + AT_ONCE)) {
          try { if ((await fs.promises.stat(file)).size <= MOST_FILE) part.push(await vscode.workspace.openTextDocument(vscode.Uri.file(file))); } catch { /* No text. */ }
        }
        const started = changed = Date.now(), least = part.some(item => SCRIPTS.test(item.uri.fsPath)) ? settle * 3 : settle;
        while (Date.now() - started < least || Date.now() - changed < settle && Date.now() - started < settle * 15) { signal?.throwIfAborted?.(); await wait(Math.min(100, settle)); }
        for (const document of part) {
          const list = vscode.languages.getDiagnostics(document.uri).map(item => ({ start: document.offsetAt(item.range.start), end: document.offsetAt(item.range.end), message: item.message,
            isError: item.severity === vscode.DiagnosticSeverity.Error, id: inspectionOf({ source: item.source, code: item.code, line: document.lineAt(item.range.start.line).text }) }));
          if (list.length) found.set(key(document.uri.fsPath), list);
        }
        progress?.(done += part.length, chosen.length);
      }
    } finally { listener?.dispose?.(); }
    return found;
  }

  // An SQL file is read with its own dialect and what is known of its data source, as when it is open, and with the profile that was asked for. Its name need not end in .sql (sql-files.js).
  async function sqlProblems(files, { tools, order }, scopes, signal, progress) {
    const { isSql, overridden } = sqlFiles(context, vscode), found = new Map(), chosen = files.filter(isSql); let done = 0; if (!Object.keys(SQL_CHECKS).some(id => tools[id])) return found;
    for (const file of chosen) {
      signal?.throwIfAborted?.();
      try {
        const uri = String(vscode.Uri.file(file)); let document = (await fs.promises.stat(file)).size <= MOST_FILE ? await vscode.workspace.openTextDocument(vscode.Uri.file(file)) : undefined;
        // An overridden type is given to a file only after it is open.
        if (document && document.languageId !== 'sql' && overridden(file)) document = await vscode.languages.setTextDocumentLanguage(document, 'sql');
        const problems = document && await inspections.liveOf?.(String(document.uri))?.inspect?.(document, { tools, order }, scopes.get(uri), signal);
        if (problems) found.set(key(file), problems.map(item => ({ ...item, quiet: item.id === 'SqlDialectInspection' ? ['file'] : ['file', 'statement'], ...waysIn(item.fixes.filter(fix => fix.edits && !fix.isAlone).map(({ name, edits }) => ({ fix: name, edits }))) })));
      } catch (error) { if (signal?.aborted) throw error; /* No text. */ }
      progress?.(++done, chosen.length);
    }
    return found;
  }

  // One file of the result: its problems in the order of the text, with the declarations they stand in.
  async function reported(file, modules, problems, owners, state, isText = false) {
    let text; try { text = await textOf(file); } catch { return undefined; }
    const report = new InspectedFile(written(file), text), numbers = new Map();
    // The inspector counts the mark at the start of some files as a character.
    const mark = owners && !isText && (await fs.promises.readFile(file, 'utf8').catch(() => '')).charCodeAt(0) === 0xfeff ? 1 : 0;
    const place = owner => {
      const about = owner && owners.get(owner); if (!about) return undefined;
      const name = `${about.kind} ${about.start} ${about.end}`; if (numbers.has(name)) return numbers.get(name);
      const up = place(about.up), number = report.owners.push({ ...about, up, from: about.from - mark, start: about.start - mark, end: about.end - mark }) - 1;
      numbers.set(name, number); return number;
    };
    for (const item of problems) {
      const level = state(item); if (!level || item.isOffered) continue;
      const start = Math.min(text.length, Math.max(0, item.start - mark));
      report.problems.push({ id: item.id ?? ANNOTATOR, level, message: item.message, start, end: Math.min(text.length, Math.max(start, item.end - mark)), owner: place(item.owner), ...item.quiet ? { quiet: item.quiet } : {},
        ...waysIn(waysOf(item).map(({ fix, edits }) => ({ fix, edits: edits.map(([from, to, words]) => [from - mark, to - mark, words]) }))) });
    }
    if (!report.problems.length) return undefined;
    report.problems.sort((a, b) => a.start - b.start || a.end - b.end);
    const module = moduleOf(modules, file), root = rootOf(modules, file), home = module ?? moduleOf(folders(), file);
    report.module = module?.name ?? projectName(); report.folder = home ? path.relative(home.folder, path.dirname(file)).replaceAll('\\', '/') : written(path.dirname(file));
    if (root && owners) report.package = path.relative(root.path, path.dirname(file)).split(path.sep).join('.');
    return report;
  }

  // The problems of a scope with one profile. cleanup: only the inspections whose fixes Code Cleanup applies.
  async function inspect(request, { signal, progress, cleanup = false, isLive = false } = {}) {
    await vscode.workspace.saveAll?.(false);
    const modules = await modulesNow(), fits = request.mask ? maskTest(request.mask) : undefined; signal?.throwIfAborted?.();
    const files = (await scopeFiles(request.scope, request.tests, modules)).filter(file => !fits || fits(path.basename(file)));
    const { tools, order } = wantedTools(inspections.profileOf(request.profile), modeNow(), { only: request.only, cleanup });
    if (tools[request.only] && request.options) tools[request.only] = withOptions(request.only, tools[request.only], request.options);
    const javaFound = await (isLive ? liveProblems(files, tools, signal, (done, total) => progress?.(`${done} of ${total} Java files`)) : javaProblems(files, modules, tools, signal, (done, total) => progress?.(`${done} of ${total} Java files`))); signal?.throwIfAborted?.();
    const scopes = new Map();
    if (Object.values(tools).some(tool => tool.scopes.length)) {
      const uris = files.map(file => String(vscode.Uri.file(file)));
      for (let at = 0; at < uris.length; at += 500) for (const [uri, own] of Object.entries(await inspections.filesInScopes(uris.slice(at, at + 500), tools))) scopes.set(uri, own);
    }
    const sqlFound = cleanup ? new Map() : await sqlProblems(files, { tools, order }, scopes, signal, (done, total) => progress?.(`${done} of ${total} SQL files`));
    const others = cleanup || request.only && rows.get(request.only)?.language === 'JAVA' ? new Map() : await openProblems(files, signal, (done, total) => progress?.(`${done} of ${total} other files`));
    // The inspections were asked themselves, so of the marks only those that belong to none are left: what cannot be read.
    for (const [name, problems] of sqlFound) others.set(name, [...problems, ...(others.get(name) ?? []).filter(item => !item.id)]);
    const result = []; let total = 0, more = false;
    for (const file of files) {
      const own = javaFound.get(key(file)), problems = own?.problems.map(item => ({ ...item, isError: Boolean(item.level), id: item.id.startsWith('java:') ? undefined : item.id })) ?? others.get(key(file));
      if (!problems?.length) continue;
      const within = scopes.get(String(vscode.Uri.file(file)));
      const report = await reported(file, modules, problems, own?.owners, item => {
        if (request.only ? item.id !== request.only : !item.id && !item.isError) return undefined;
        if (item.id && !tools[item.id]) return undefined;
        const { on, level: usual } = stateIn(item.id && tools[item.id], order, within), level = levelOf(item, { level: usual }); if (!on || level === 'INFORMATION') return undefined;
        if (level === 'TEXT ATTRIBUTES' && !request.only) return undefined; // Only colours the editor: every counter of a loop would be a line of the list.
        if (total >= MOST_PROBLEMS) { more = true; return undefined; }
        total++; return level;
      }, own?.isText);
      if (report) result.push(report);
    }
    return { files: result, inspected: files.length, more };
  }

  /** The files of a commit: the errors in them, the warnings on the lines it changed, and the TODOs it brings. Weaker marks say nothing here, as in the originals. */
  async function inspectCommit(request, how) {
    const { lines, analyze, todo } = request.commit, { files } = request.scope, { current } = await inspections.profileList(), profile = request.profile || current;
    const found = analyze ? await inspect({ ...request, profile }, { ...how, isLive: Boolean(live) && profile === current }) : { files: [], inspected: files.length, more: false };
    // Lines of a new file are not told: all of them are.
    const isChanged = (file, from, to) => { const own = lines[key(file)]; return !own || own.some(([first, end]) => first <= to && from <= end); };
    for (const file of found.files) {
      const starts = file.lines(); file.problems = file.problems.filter(item => { const { line, endLine } = file.place(item, starts); return item.level === 'ERROR' || item.level === 'WARNING' && isChanged(file.path, line, endLine); });
    }
    if (todo) {
      const { patterns, filters, multiline } = normalizedSettings(vscode), filter = filters.find(item => item.name === todo.filter);
      const named = await execute('rocketbrain.project.findModules') ?? [], modules = (named.length ? named : folders()).map(item => ({ ...item, sources: [], uses: [] }));
      for (const file of files) {
        let text; try { text = await textOf(file); } catch { continue; } const starts = [0]; for (let at = text.indexOf('\n'); at >= 0; at = text.indexOf('\n', at + 1)) starts.push(at + 1);
        const items = scanTodoText(text, path.basename(file), patterns, { multiline, ...filter ? { filterPatternIds: new Set(filter.patterns) } : {} }).filter(item => isChanged(file, item.line, item.line))
          .map(item => { const start = starts[item.line - 1] + item.column - 1, [first] = item.text.split('\n'); return { id: TODO, message: first, start, end: start + first.length }; });
        if (!items.length) continue; const report = await reported(file, modules, items, undefined, () => 'TODO'), known = found.files.find(item => key(item.path) === key(file));
        if (known) known.problems.push(...report.problems); else found.files.push(report);
      }
    }
    found.files = found.files.filter(file => file.problems.length); return found;
  }

  const aboutOf = id => {
    if (id === TODO) return { name: 'TODO', group: 'General', help: 'A TODO on a line that the commit adds or changes.' };
    if (id === ANNOTATOR) return { name: 'Annotator', group: 'General', help: 'Reports errors that keep the code from being compiled or read.' };
    const row = rows.get(id); return { name: row?.name ?? id, group: row?.group ?? 'General', language: row?.language, help: CHECKS[id]?.help ?? '' };
  };
  const profileName = chosen => inspections.profileOf(chosen).name;
  /** What the workbench draws. The numbers of the problems stay as long as the tab is there. */
  function picture(run) {
    const used = {}, files = run.files.map(file => {
      const starts = file.lines();
      return { uri: String(vscode.Uri.file(file.path)), name: path.basename(file.path), path: file.path, module: file.module, folder: file.folder, ...file.package === undefined ? {} : { package: file.package },
        owners: file.owners.map(({ up, kind, access, isStatic, label, start, end }) => ({ up, kind, access, isStatic, label, ...file.place({ start, end }, starts) })),
        problems: file.problems.map(item => {
          used[item.id] ??= run.about?.[item.id] ?? aboutOf(item.id); item.number ??= run.next++;
          const owner = file.owners[item.owner], { member, type } = suppressPlaces(file, item);
          return { number: item.number, id: item.id, level: item.level, message: item.message, owner: item.owner, ...file.place(item, starts), ...item.edits ? { fixes: waysOf(item).map(way => way.fix) } : {},
            // A declaration that nothing uses is a row of its own.
            ...item.id === 'unused' && owner?.start === item.start ? { isMember: true } : {}, ...!run.isOffline && item.id !== ANNOTATOR && item.id !== TODO && (member || type || item.quiet) ? { quiet: item.quiet ?? [...member ? [member.kind] : [], ...type ? ['class'] : []] } : {} };
        }) };
    });
    return { id: run.id, title: run.title, project: projectName(), profile: run.profile, ...run.request?.only ? { only: run.request.only } : {}, ...run.isOffline ? { isOffline: true } : {}, inspections: used, words: LEVEL_WORDS, files, ...run.more ? { more: true } : {} };
  }
  function withProgress(title, work) {
    const abort = new AbortController();
    return vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title, cancellable: true }, async (progress, token) => {
      const stop = token?.onCancellationRequested?.(() => abort.abort());
      try { return await work({ signal: abort.signal, progress: message => progress?.report?.({ message }) }); } catch (error) { if (abort.signal.aborted) return undefined; throw error; } finally { stop?.dispose?.(); }
    });
  }
  // A text that is typed in is looked up in every report that is open.
  const list = report => { report.byPath = new Map(); for (const file of report.files) report.byPath.set(key(file.path), [...report.byPath.get(key(file.path)) ?? [], file]); };
  async function run(report) {
    const found = await withProgress('Inspecting code…', how => report.request.commit ? inspectCommit(report.request, how) : inspect(report.request, how)); if (!found || disposed) return undefined;
    list(Object.assign(report, found, { next: 1 }));
    if (!report.files.length) {
      const about = report.request.only ? `'${rows.get(report.request.only).name}' found nothing.` : 'No problems found.';
      void vscode.window.showInformationMessage(`${about} ${count(report.inspected, 'file')} inspected in ${inWords(report.request.scope)}.`);
      if (!runs.has(report.id)) return undefined;
    }
    runs.set(report.id, report); await execute(SHOW, picture(report)); return report.id;
  }

  // The windows.
  async function asked(kind, file, more = {}) {
    // "Configure…" changes the profiles first; then the window comes back with what was chosen in it.
    for (let before, was; ;) {
      const { current, list } = await inspections.profileList(); if (before && (was !== current || !list.some(item => item.key === before.profile))) before.profile = current; was = current;
      const answer = await execute(ASK, { kind, ...await placeOf(file), profiles: list, profile: current, ...more, ...before ? { before } : {} }); if (!answer?.configure) return answer;
      const { configure, ...kept } = answer; before = kept;
    }
  }
  const requestOf = (answer, more = {}) => ({ scope: answer.scope, tests: answer.tests !== false, profile: answer.profile, ...more });
  const started = (request, profile) => run({ id: String(++last), request, title: `Inspections on ${inWords(request.scope)}`, profile });
  async function inspectCode(item, items) {
    trusted(); const answer = await asked('inspect', targetOf(item, items)); if (!answer?.scope) return undefined;
    return started(requestOf(answer), profileName(answer.profile));
  }
  async function runOne(id, kind, file) {
    const row = rows.get(id); if (!row || !CHECKS[id]) throw Error('Rocketbrain has no check for this inspection.');
    const { current } = await inspections.profileList(), options = kind === 'one' && PANELS[id] && { controls: PANELS[id], usable: usableOptions(id), values: changedOptions(id, inspections.profileOf(current).tools[id]) };
    const answer = await asked(kind, file, { inspection: { id, name: row.name }, ...options ? { options } : {} }); if (!answer?.scope) return undefined;
    return started(requestOf(answer, { only: id, ...answer.options ? { options: answer.options } : {}, ...answer.mask ? { mask: answer.mask } : {} }), row.name);
  }
  async function byName(item, items) {
    trusted();
    const id = typeof item?.inspection === 'string' ? item.inspection : await execute(FIND, catalog(modeNow()).map(row => ({ id: row.id, name: row.name, group: row.group, language: row.language, ...CHECKS[row.id] ? { help: CHECKS[row.id].help } : {} })));
    return id ? runOne(id, 'one', targetOf(item, items)) : undefined;
  }

  const fresh = async file => { let text; try { text = await textOf(file.path); } catch { return false; } file.follow(text); return true; };
  // Changes files. The listener below moves the places of the results with every change, and what it missed is compared afterwards.
  async function change(list) {
    const edit = new vscode.WorkspaceEdit();
    for (const { file, edits } of list) {
      const uri = vscode.Uri.file(file.path), document = await vscode.workspace.openTextDocument(uri);
      for (const [start, end, text] of edits) edit.replace(uri, new vscode.Range(document.positionAt(start), document.positionAt(end)), text);
    }
    if (!await vscode.workspace.applyEdit(edit, { isRefactoring: true })) throw Error('The code could not be changed.');
    for (const { file } of list) await fresh(file);
  }
  /** Fixes the wanted problems, in as many turns as their places allow: with the fix of a title, or with the first of each. */
  async function applyFixes(files, wanted, title) {
    const done = [];
    for (let turn = 0; turn < PASSES; turn++) {
      const list = [];
      for (const file of files) {
        if (!await fresh(file)) continue;
        const ways = file.problems.filter(item => !item.isGone && wanted(item)).map(item => ({ item, ...waysOf(item).find(way => !title || way.fix === title) })).filter(way => way.edits);
        const { edits, done: own } = fixEdits(file, ways); if (own.length) { list.push({ file, edits }); for (const { item } of own) { item.isGone = true; done.push(item); } }
      }
      if (!list.length) break;
      await change(list);
    }
    return done;
  }

  async function cleanUp(request, { isQuiet = false } = {}) {
    const changed = new Set(); let fixed = 0;
    const isDone = await withProgress('Cleaning up code…', async how => {
      // A fix can make room for the next one.
      for (let turn = 0; turn < PASSES; turn++) {
        const { files } = await inspect(request, { ...how, cleanup: true }); how.signal.throwIfAborted();
        const done = await applyFixes(files, () => true); if (!done.length) break;
        fixed += done.length; for (const file of files) if (file.problems.some(item => item.isGone)) changed.add(file.path);
      }
      await vscode.workspace.saveAll?.(false); return true;
    });
    if (isDone && !isQuiet) void vscode.window.showInformationMessage(fixed ? `Code cleanup fixed ${count(fixed, 'problem')} in ${count(changed.size, 'file')}.` : `Nothing to clean up in ${inWords(request.scope)}.`);
    return isDone ? fixed : undefined;
  }
  // The checks around a commit (src/vcs/commit-checks-vscode.js). What a check found is kept, and shown when somebody wants to see it.
  const found = new Map(), commitWork = {
    profiles: () => inspections.profileList(),
    clean: ({ files, profile }) => cleanUp({ scope: { kind: 'files', files }, tests: true, profile }, { isQuiet: true }),
    async check({ files, lines, analyze, profile, todo, title, isBehind }) {
      trusted(); const request = { scope: { kind: 'files', files, label: title }, tests: true, profile, commit: { analyze, todo, lines: Object.fromEntries(Object.entries(lines).map(([file, own]) => [key(file), own])) } };
      // After the commit nobody waits for it, so it tells of itself only in the status bar.
      const work = how => inspectCommit(request, how), report = await (isBehind ? vscode.window.withProgress({ location: vscode.ProgressLocation.Window, title: 'Checking files in commit' }, () => work({})) : withProgress('Running commit checks…', work));
      if (!report || disposed) return { isStopped: true }; const counts = {}; for (const file of report.files) for (const item of file.problems) counts[item.level] = (counts[item.level] ?? 0) + 1;
      if (!report.files.length) return { counts }; const id = String(++last); found.set(id, { id, request, title, profile: profileName(profile), next: 1, ...report }); for (const old of [...found.keys()].slice(0, -MOST_KEPT)) found.delete(old);
      return { id, counts, files: report.files.map(file => file.path) };
    },
    async show({ id }) {
      const report = found.get(id); if (!report) throw Error('These results are not there any more. Commit again to check the files anew.');
      found.delete(id); list(report); for (const file of report.files) await fresh(file); runs.set(id, report); await execute(SHOW, picture(report)); return id;
    },
    drop: ({ id }) => { found.delete(id); },
  };
  const commit = ({ do: what, ...request } = {}) => { if (!Object.hasOwn(commitWork, what)) throw Error('This work around a commit is not known.'); return commitWork[what](request); };
  async function codeCleanup(item, items) { trusted(); const answer = await asked('cleanup', fileAt(item, items)); return answer?.scope ? cleanUp(requestOf(answer)) : undefined; }
  async function silentCleanup(item, items) {
    trusted(); const { place } = await describe(fileAt(item, items), { changes: false, scopes: false }), { current } = await inspections.profileList();
    return cleanUp({ scope: place ?? { kind: 'project' }, tests: true, profile: current });
  }

  // Code Cleanup of one open Java file, whose text need not be saved: before it is saved (Tools > Actions on Save), and in the window Reformat File for the file or what is selected.
  async function openCleanup(document, { profile, within, isGone = () => false } = {}) {
    if (!live?.cleanup || document?.languageId !== 'java' || document.uri.scheme !== 'file' || isDatabase() || !vscode.workspace.isTrusted) return [];
    const { current } = await inspections.profileList(), { version } = document, wanted = wantedTools(inspections.profileOf(profile || current), modeNow(), { cleanup: true }); let timer;
    const edits = await Promise.race([live.cleanup(document, wanted, { within, isGone: () => isGone() || document.version !== version }), new Promise((_, reject) => { timer = setTimeout(() => reject(Error('The inspections of the file took too long.')), MOST_WAIT); timer.unref?.(); })]).finally(() => clearTimeout(timer));
    return disposed || isGone() || document.version !== version ? [] : edits.map(([start, end, text]) => new vscode.TextEdit(new vscode.Range(document.positionAt(start), document.positionAt(end)), text));
  }
  async function cleanFile() {
    trusted(); const editor = vscode.window.activeTextEditor, document = editor?.document; if (!document) return false; const { selection } = editor;
    const edits = await openCleanup(document, selection?.isEmpty === false ? { within: [document.offsetAt(selection.start), document.offsetAt(selection.end)] } : {}); if (!edits.length) return false;
    const change = new vscode.WorkspaceEdit(); change.set(document.uri, edits); return vscode.workspace.applyEdit(change);
  }
  const cleaner = { async provideCodeActions(document, _range, asked, token) {
    // Only when it is asked for by name, so that the list of quick fixes stays as it is.
    if (!asked.only?.value.startsWith(ON_SAVE)) return [];
    try {
      const profile = vscode.workspace.getConfiguration('rocketbrain.java').get('cleanupOnSaveProfile'), edits = await openCleanup(document, { profile, isGone: () => token?.isCancellationRequested === true }); if (!edits.length) return [];
      const action = new vscode.CodeAction('Code Cleanup', vscode.CodeActionKind.Empty.append(ON_SAVE)); action.edit = new vscode.WorkspaceEdit(); action.edit.set(document.uri, edits); return [action];
    } catch (error) { note(error); return []; } // The file is saved as it is.
  } };
  if (live?.cleanup) subscriptions.push(vscode.languages.registerCodeActionsProvider({ scheme: 'file', language: 'java' }, cleaner, { providedCodeActionKinds: [vscode.CodeActionKind.Empty.append(ON_SAVE)] }));

  /** The XML files of an earlier inspection, also one of IntelliJ IDEA. */
  async function offline(uri) {
    const [folder] = uri?.fsPath ? [uri] : await vscode.window.showOpenDialog({ title: 'Open Offline Inspection Results', canSelectFolders: true, canSelectFiles: false, canSelectMany: false, defaultUri: vscode.workspace.workspaceFolders?.[0]?.uri }) ?? [];
    if (!folder) return undefined;
    const texts = {}, project = folders()[0]?.folder;
    for (const name of await fs.promises.readdir(folder.fsPath)) {
      const file = path.join(folder.fsPath, name); if (/\.xml$/iu.test(name) && (await fs.promises.stat(file)).size <= 64 * 1024 * 1024) texts[name] = await fs.promises.readFile(file, 'utf8');
    }
    const found = readOffline(texts, { root: project }), files = new Map(), starts = new Map(); if (!found.problems.length) throw Error(`There are no inspection results in ${written(folder.fsPath)}.`);
    for (const item of found.problems.slice(0, MOST_PROBLEMS)) {
      const id = key(item.file);
      if (!files.has(id)) {
        let text = ''; try { text = await textOf(item.file); } catch { /* The file is gone. */ }
        const file = new InspectedFile(written(item.file), text); file.module = item.module ?? projectName(); file.folder = path.relative(project ?? path.dirname(item.file), path.dirname(item.file)).replaceAll('\\', '/');
        if (item.package !== undefined) file.package = item.package.replace(/^<default>$/u, ''); files.set(id, file); starts.set(id, file.lines());
      }
      const file = files.get(id), start = Math.min(file.text.length, (starts.get(id)[item.line - 1] ?? 0) + item.column - 1); let owner;
      // The results name the class, the method or the field in full; the last part is enough for the tree.
      if (item.owner.name && item.owner.kind && item.owner.kind !== 'file') {
        const label = item.owner.name.split('(')[0].split(/[.\s]/u).at(-1), { kind } = item.owner; owner = file.owners.findIndex(known => known.kind === kind && known.label === label);
        if (owner < 0) owner = file.owners.push({ kind, access: 'public', isStatic: false, label, from: start, start, end: start }) - 1;
      }
      file.problems.push({ id: item.id, level: item.level, message: item.message, start, end: Math.min(file.text.length, start + item.length), owner });
    }
    const report = { id: String(++last), title: `Offline Inspections '${path.basename(folder.fsPath)}'`, profile: found.profile || 'Offline', isOffline: true, files: [...files.values()], about: found.inspections, next: 1 };
    list(report); runs.set(report.id, report); await execute(SHOW, picture(report)); return report.id;
  }

  const problemsOf = (report, numbers) => { const wanted = new Set(numbers); return report.files.flatMap(file => file.problems.filter(item => wanted.has(item.number)).map(problem => ({ file, problem }))); };
  async function exported(report, numbers, format, folder) {
    const problems = problemsOf(report, numbers).map(({ file, problem }) => {
      const owner = file.owners[problem.owner], chain = []; for (let up = owner; up; up = file.owners[up.up]) chain.unshift(up.label);
      return { id: problem.id, level: problem.level, message: problem.message, file: file.path, module: file.module, package: file.package, ...owner ? { owner: { kind: owner.kind, name: [file.package, ...chain].filter(Boolean).join('.') } } : {},
        ...file.place(problem), start: problem.start, end: problem.end, text: file.text.slice(problem.start, Math.min(problem.end, problem.start + 500)) };
    });
    const about = Object.fromEntries([...new Set(problems.map(item => item.id))].map(id => [id, report.about?.[id] ?? aboutOf(id)]));
    const given = { title: report.title, profile: report.profile, root: folders()[0]?.folder, inspections: about, problems, version: context.extension?.packageJSON?.version };
    const files = format === 'xml' ? exportXml(given) : format === 'html' ? new Map([['index.html', exportHtml(given)]]) : new Map([['report.sarif.json', exportSarif(given)]]);
    await fs.promises.mkdir(folder, { recursive: true }); for (const [name, text] of files) await fs.promises.writeFile(path.join(folder, name), text);
    return [...files.keys()];
  }
  // A problem in SQL is kept quiet by a comment at the head of the file or above its statement, which is read in the dialect of the file. Undefined where that statement isn't there any more:
  // the comment would stand above another one.
  async function suppressSql(file, problem, where, dialects) {
    let read = {}, statement = { start: 0, end: Infinity }; const isLost = item => item.isTouched && item.start === item.end;
    if (where !== 'file') {
      const document = await vscode.workspace.openTextDocument(vscode.Uri.file(file.path)); if (!dialects.has(file)) dialects.set(file, (await inspections.liveOf?.(String(document.uri))?.stateNow?.(document, 20_000))?.given);
      read = dialects.get(file); statement = read && !isLost(problem) && statementAround(file.text, read, problem.start, problem.end); if (!statement) return undefined;
    }
    const quiet = file.problems.filter(item => !item.isGone && item.id === problem.id && statement.start <= item.start && item.end <= statement.end && (where === 'file' || !isLost(item))), edit = suppressSqlEdit(file.text, read, problem, where);
    if (edit) await change([{ file, edits: [edit] }]); for (const item of quiet) item.isGone = true; return quiet.map(item => item.number);
  }
  async function suppress(report, numbers, where) {
    const done = [], dialects = new Map(); let left = 0;
    for (const { file, problem } of problemsOf(report, numbers)) {
      if (problem.isGone || !await fresh(file)) continue; if (problem.quiet) { const quiet = await suppressSql(file, problem, where, dialects); if (quiet) done.push(...quiet); else left++; continue; }
      const { member, type } = suppressPlaces(file, problem), owner = where === 'member' ? member ?? type : type ?? member; if (!owner) continue;
      // The level of the file isn't known here, so the comment is one that every level reads.
      const isTag = vscode.workspace.getConfiguration?.('rocketbrain.java')?.get?.('suppressWithAnnotation') === false, edit = (isTag ? suppressTag : suppressEdit)(file, owner, where === 'all' ? 'ALL' : problem.id); if (edit) await change([{ file, edits: [edit] }]);
      const isInside = item => { for (let up = file.owners[item.owner]; up; up = file.owners[up.up]) if (up === owner) return true; return item === problem; };
      for (const item of file.problems) if (!item.isGone && (where === 'all' ? item.id !== ANNOTATOR : item.id === problem.id) && isInside(item)) { item.isGone = true; done.push(item.number); }
    }
    if (left) void vscode.window.showWarningMessage(`${count(left, 'place')} changed since the inspection. Run it again to suppress ${left === 1 ? 'it' : 'them'}.`);
    return { done };
  }
  // What the window of the results asks for.
  async function act({ do: what, id, problems: numbers = [], ...more } = {}) {
    const report = runs.get(id); if (what === 'close') { runs.delete(id); return undefined; }
    if (!report) throw Error('These results are not there any more. Run the inspection again.');
    if (what === 'rerun') return report.isOffline ? undefined : run(report);
    if (what === 'places') {
      const found = {}, wanted = new Set(numbers);
      for (const file of new Set(problemsOf(report, numbers).map(item => item.file))) { if (!await fresh(file)) continue; const starts = file.lines(); for (const item of file.problems) if (wanted.has(item.number)) found[item.number] = file.place(item, starts); }
      return found;
    }
    if (what === 'fix') {
      const wanted = new Set(numbers), done = await applyFixes(report.files, item => wanted.has(item.number), more.title);
      const left = problemsOf(report, numbers).filter(({ problem }) => !problem.isGone && problem.isTouched).length;
      if (left) void vscode.window.showWarningMessage(`${count(left, 'place')} changed since the inspection. Run it again to fix ${left === 1 ? 'it' : 'them'}.`);
      return { done: done.map(item => item.number) };
    }
    if (what === 'suppress') return suppress(report, numbers, more.where);
    if (what === 'disable') {
      await inspections.turnOff(more.inspection); const done = [];
      for (const file of report.files) for (const item of file.problems) if (item.id === more.inspection && !item.isGone) { item.isGone = true; done.push(item.number); }
      return { done };
    }
    if (what === 'runOn') return runOne(more.inspection, 'again', problemsOf(report, numbers)[0]?.file.path);
    if (what === 'export') {
      const answer = await execute(ASK_EXPORT, { format: more.format, title: report.title, folder: folders().length ? written(folders()[0].folder) : '' }); if (!answer?.folder) return undefined;
      const files = await exported(report, numbers, more.format, answer.folder); void vscode.window.showInformationMessage(`The inspection results were saved to ${written(answer.folder)}.`);
      if (answer.open && more.format === 'html') await vscode.commands.executeCommand('rocketbrain.editor.openInApplication', vscode.Uri.file(path.join(answer.folder, files[0]))); return files;
    }
    throw Error('This action of the inspection results is not known.');
  }

  for (const [name, action] of Object.entries({ inspect: inspectCode, byName, cleanup: codeCleanup, silent: silentCleanup, offline, act, commit, file: cleanFile })) {
    subscriptions.push(vscode.commands.registerCommand(COMMANDS[name], async (...args) => {
      if (disposed) return undefined;
      try { return await action(...args); } catch (error) { note(error); if (name === 'act' || name === 'commit') throw error; void vscode.window.showErrorMessage(error.message); return undefined; }
    }));
  }
  const changes = vscode.workspace.onDidChangeTextDocument?.(({ document, contentChanges }) => {
    if (document.uri.scheme !== 'file' || !runs.size) return;
    const id = key(document.uri.fsPath);
    for (const { byPath } of runs.values()) for (const file of byPath.get(id) ?? []) {
      for (const part of contentChanges) file.change(part.rangeOffset, part.rangeOffset + part.rangeLength, part.text);
      file.follow(document.getText());
    }
  });
  if (changes) subscriptions.push(changes);
  const disposable = { dispose() { disposed = true; subscriptions.forEach(item => item.dispose()); runs.clear(); } };
  context.subscriptions.push(disposable);
  return disposable;
}

module.exports = { COMMANDS, maskTest, registerInspectCode };
