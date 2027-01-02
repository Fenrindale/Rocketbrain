'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { hearDisk } = require('../disk-events');
const { createSourceScopes, key, same, unique } = require('../java/source-scope');
const { changed, smallChange } = require('../java/introduce');
const { contained } = require('../project-files');
const { problemTable } = require('./checks');
const { chosenOptions, engineOptions } = require('./inspections-vscode');
const { InspectedFile, fixEdits, joinedEdits, stateIn, suppressEdit, suppressPlaces, suppressStatement, suppressTag, waysOf } = require('./inspection-run');
const { LiveInspector, Superseded, compiledWith, inspectorEngine } = require('./java-inspector');
const { inspections: catalog } = require('./profile');
const { FACTS: IMPORT_FACTS } = require('../java/optimize-imports-vscode');
const { STATICS } = require('../java/import-hint-vscode');
const { SQL_CHECKS } = require('./sql-checks');
const { showTypeInfo, typeInfoOffset } = require('../type-info');

// The inspections of the Java files that are shown (docs/desktop-03340-live-inspections.md): the inspector reads a file again whenever its
// text rests, and its problems take the place of the warnings of the Java engine, whose errors stay. Alt+Enter gets the fixes from here,
// and the submenu of an inspection (desktop/workbench/rocketbrainIntentionPopup.ts) asks here what it can do. What else can be done at the
// caret (docs/desktop-03350-intentions.md) comes from the inspector as well.

const TYPE = 'rocketbrain.java.typeInfo', OFFERS = 'rocketbrain.java.placeOffers', ACT = 'rocketbrain.java.inspections.live', TAKE = 'rocketbrain.desktop.inspections.live', SAFE_DELETE = 'rocketbrain.java.safeDelete', INTRODUCE = 'rocketbrain.java.extractVariable', CONSTANT = 'rocketbrain.java.extractConstant', CLEANUP = 'rocketbrain.java.codeCleanup';
const NAMING = /\.(?:xml|ya?ml|properties|factories|imports)$/iu, PASSES = 8, CLEANUPS = 8, MOST_PROBLEMS = 1000, MOST_TEXTS = 2000, MOST_FILE = 1024 * 1024, PATIENCE = 2500, LOOKING = 2000, NOTHING = [];
// A build file names a module. The files of the second kind say where its folders and libraries are, and take effect without a reload.
const JAVA = /\.java$/iu, BUILD = /[\\/](?:pom\.xml|build\.gradle(?:\.kts)?)$/iu, LAYOUT = /\.iml$|[\\/]\.idea[\\/](?:(?:misc|modules)\.xml|libraries[\\/][^\\/]+\.xml)$|[\\/]\.(?:classpath|project)$/iu;
const DELETED = new Set(['method', 'constructor', 'field', 'constant', 'class', 'interface', 'enum', 'record', 'annotation']);

/** The checks the inspector makes for a profile: what is switched on somewhere, also when only its fix is wanted. */
function checksOf({ tools }) {
  const wanted = Object.entries(tools).filter(([id, tool]) => !SQL_CHECKS[id] && (tool.on || tool.scopes.some(scope => scope.on))), checks = wanted.map(([id]) => id);
  const on = Object.fromEntries(wanted.map(([id, tool]) => [id, { ...tool, on: true, level: 'WARNING', rest: true, scopes: [] }]));
  return { checks: [...checks, ...chosenOptions(on)], options: engineOptions({ tools: on }) };
}

/**
 * engine: () => { javaHome, serverPath }; inspections: what registerInspections answers. delay: how long a text rests before it is inspected;
 * quiet: how long nothing more happens to the project before the shown files are inspected again; settled: when the Java engine has surely
 * taken over what a file of a module says.
 */
function registerLiveInspections(context, vscode, { java, inspections, output, engine = inspectorEngine, delay = 300, quiet = 1000, settled = 5000, create = options => new LiveInspector(options) }) {
  const subscriptions = [], rows = new Map(catalog('java').map(row => [row.id, row])), found = new Map(), timers = new Map(), running = new Map(), taken = new Set();
  const names = Object.entries(problemTable()).filter(([code]) => code.startsWith('java:')).map(([code, id]) => [code.slice(5), id]);
  const execute = (...args) => vscode.commands.executeCommand(...args), note = error => output?.appendLine?.(`Live inspections: ${error.message}`);
  const sources = createSourceScopes(vscode, { java, note }), collection = vscode.languages.createDiagnosticCollection('rocketbrain-java-inspections'); subscriptions.push(collection);
  const storage = path.join(context.globalStorageUri.fsPath, 'java-inspector'), waits = new Map(), soon = (name, time, run) => { clearTimeout(waits.get(name)); if (!disposed) waits.set(name, setTimeout(run, time)); };
  let disposed = false, inspector, failures = 0, pause = LOOKING;

  const address = document => document.uri.toString(), isWanted = document => document.languageId === 'java' && document.uri.scheme === 'file' && !document.isClosed && inspections.mode() === 'java' && vscode.workspace.isTrusted !== false;
  const shown = () => [...new Set((vscode.window.visibleTextEditors ?? []).map(editor => editor.document).filter(isWanted))];
  const live = () => inspector ??= create({ engine: engine(vscode, storage), storage, onReady: () => { clearTimeout(waits.get('look')); for (const document of shown()) later(document, 0); } });

  // What the project is gets read when somebody asks for the first time, and again only once something tells that it is another one: a text
  // that is typed reads nothing but itself. isOld: the engine has to say anew what its projects are. round counts what happened around the
  // shown files, so an answer of an earlier round is old. unseen, look: see textsNow.
  let project, texts, given, isOld = false, round = 0, look = 0; const unseen = new Set();
  const modelText = projects => JSON.stringify(projects, (name, value) => name === 'packages' ? undefined : value);
  // The modules as the inspector takes them.
  async function modulesOf(projects) {
    const modules = (await sources.readModules(projects)).filter(item => item.sources.length), list = await Promise.all(modules.map(async module => {
      const near = new Set([module]); for (const item of near) for (const { module: other } of item.uses) near.add(other);
      return { module, ...await compiledWith(java, module), system: module.system, classpath: module.classpath, roots: unique(module.sources.map(root => root.path)),
        sources: unique([...near].flatMap(item => item.sources.filter(root => item === module || !root.test).map(root => root.path))) };
    }));
    return { modules, list, text: JSON.stringify(list.map(({ module, ...item }) => [module.folder, item])) };
  }
  function projectNow() {
    if (project) return project.read; const own = project = { work: workNow() }, isKept = !isOld; isOld = false;
    own.read = (async () => {
      const projects = await sources.readProjects({ isKept }); own.model = modelText(projects); own.missing = projects.flatMap(item => item.sourceRoots ?? []).filter(root => root.unavailable && path.isAbsolute(root.path)).map(root => root.path);
      Object.assign(own, await modulesOf(projects)); own.roots = own.modules.flatMap(item => item.sources.map(root => root.path)); return own;
    })().catch(error => { if (project === own) project = undefined; throw error; });
    return own.read;
  }
  // The files that may name classes. The inspector looks through the files of the project only now and then, and tells when it is done only
  // if the list is another one than before. So once another file than the inspected one changed, a name that no file has goes with the list.
  async function textsNow(document, areWanted) {
    let list = NOTHING; const inspected = key(document.uri.fsPath); if ([...unseen].some(file => file !== inspected)) { unseen.clear(); look++; }
    if (areWanted) {
      const own = texts ??= {}; own.read ??= sources.allFiles(NOTHING).then(files => { const all = files.filter(file => NAMING.test(file)).slice(0, MOST_TEXTS); own.keys = all.map(key); return all; });
      try { list = await own.read; } catch (error) { if (texts === own) texts = undefined; throw error; }
    }
    if (given?.list !== list || given.look !== look) given = { list, look, all: look ? [...list, path.join(storage, `look-${look}`)] : list }; return given.all;
  }

  /** The project is another one. Whoever asks next gets it read anew, and the shown files are inspected once it is quiet. */
  function renew(isEngineAsked = false) { project = texts = undefined; isOld ||= isEngineAsked; round++; unseen.add(''); soon('again', quiet, again); }
  // Another file says something else, so what is said about the uses in other files is old. The file itself shows what it did, or is just
  // being inspected. A file that waits already isn't put off: some programs write all the time.
  function usesChanged(file) {
    for (const state of [...found.values(), ...running.values()]) if (state.round === round && same(state.path, file)) state.round++;
    round++; unseen.add(key(file)); for (const document of shown()) if (!timers.has(address(document)) && !same(document.uri.fsPath, file)) later(document);
  }
  // The Java tools tell of a program that starts or ends and of a look that found nothing new as well.
  function modelChanged() {
    if (disposed || project && project.model === undefined) return; // It is being read, with what there is now.
    if (!project || modelText(sources.knownProjects()) !== project.model) renew(); else soon('libraries', 200, () => { compareLibraries().catch(note); });
  }
  // They don't tell of the libraries of the tests.
  async function compareLibraries() { const own = project; if (!own?.text) return; const { text } = await modulesOf(sources.knownProjects()); if (project === own && text !== own.text) renew(); }
  function askAgain() { if (project) project.read.then(() => java.workbench?.refresh?.()).then(modelChanged).catch(note); else isOld = true; }
  // The engine reads a build by itself, some time after it was told to reload it, and says only that it was at work. What it had read when
  // the project was read here: nothing yet while it is at work, so it is asked again once it rests.
  const workNow = () => { const work = java.getState?.()?.projectAnalysis; return work?.active === false ? work.generation : undefined; };
  function engineChanged(own) { const work = workNow(); if (work === undefined || own.work === work) return; own.work = work; askAgain(); }

  /** What came, went or changed on the disk. A folder is told of without the files in it. */
  async function hear(file, what) {
    if (JAVA.test(file)) { usesChanged(file); return; }
    if (LAYOUT.test(file)) { renew(true); soon('settled', settled, askAgain); return; }
    const isNaming = NAMING.test(file); if (what === 'changed' && !isNaming) return; const isSearched = sources.isSearched(file), isText = isSearched && isNaming; if (what === 'changed') { if (isText) usesChanged(file); return; }
    // A source folder that the build names but that wasn't there, such as the one of the generated sources.
    if (project?.missing?.some(root => contained(root, file) || contained(file, root))) { renew(true); return; }
    if (isSearched && BUILD.test(file)) { renew(); return; } if (isText) { texts = undefined; usesChanged(file); return; }
    // Most of what is left are files that say nothing about Java. What was a folder can only be told by what was in it, so what is being read
    // just now is waited for: a program that makes and deletes a file all the time must not have it read again and again.
    while (project && !project.modules || texts && !texts.keys) await Promise.allSettled([project?.read, texts?.read]);
    if (!project && what === 'gone') { isOld = true; texts = undefined; return; } // Nothing is kept: whoever asks next gets it read anew.
    const isInside = project?.roots?.some(root => contained(root, file)) === true, below = key(file) + path.sep, holds = list => list.some(item => item.startsWith(below)); if (!isSearched && !isInside) return;
    if (what === 'new' ? !isInside && await isFolder(file) : project.modules.some(item => contained(file, item.folder)) || project.roots.some(root => contained(file, root))) renew(true);
    else if (what === 'new' ? isInside && await isFolder(file) : isInside || texts && (!texts.keys || holds(texts.keys))) { texts = undefined; usesChanged(file); }
  }
  const isFolder = file => fs.promises.stat(file).then(about => about.isDirectory(), () => false);

  function take(document, isTaken) {
    const name = address(document); if (taken.has(name) === isTaken) return; if (isTaken) taken.add(name); else { taken.delete(name); collection.delete(document.uri); }
    inspections.takeOver?.(document, isTaken); void Promise.resolve(execute(TAKE, name, isTaken)).catch(() => {});
  }
  function forget(document) { const name = address(document); clearTimeout(timers.get(name)); timers.delete(name); found.delete(name); take(document, false); collection.delete(document.uri); }

  // What the inspector answered: the problems of one part take the place of those of the same part.
  function accept(state, answer, part) {
    const numbers = new Map(), place = number => {
      const about = number && answer.owners.get(number); if (!about) return undefined; if (numbers.has(number)) return numbers.get(number);
      const up = place(about.up), own = state.file.owners.push({ ...about, up }) - 1; numbers.set(number, own); return own;
    };
    state.file.problems = state.file.problems.filter(item => item.part !== part);
    for (const item of answer.files.get(0) ?? []) { if (!rows.has(item.id) || item.level) continue; state.file.problems.push({ ...item, part, owner: place(item.owner) }); }
    state.file.problems.sort((a, b) => a.start - b.start || a.end - b.end);
  }
  function show(document, state) {
    const at = inspections.active(), list = [];
    for (const item of state.file.problems) {
      const tool = at.tools[item.id], { on, level } = stateIn(tool, at.order ?? [], state.scopes); item.isOn = Boolean(tool) && on; item.level = item.isOffered ? 'INFORMATION' : level; if (!item.isOn || item.level === 'INFORMATION') continue;
      list.push(diagnosticOf(document, item));
    }
    collection.set(document.uri, list.slice(0, MOST_PROBLEMS));
  }
  function diagnosticOf(document, item) {
    const severity = item.level === 'ERROR' ? vscode.DiagnosticSeverity.Error : item.level === 'WARNING' ? vscode.DiagnosticSeverity.Warning : vscode.DiagnosticSeverity.Information;
    const diagnostic = new vscode.Diagnostic(new vscode.Range(document.positionAt(item.start), document.positionAt(item.end)), item.message, severity); diagnostic.source = 'Rocketbrain'; diagnostic.code = item.id; return diagnostic;
  }

  /** Inspects the text of a document as it is now. Answers its state, or nothing when there is none. */
  function inspect(document) {
    const name = address(document), before = running.get(name); if (before?.version === document.version && before.round === round) return before.done;
    clearTimeout(timers.get(name)); timers.delete(name);
    const turn = { version: document.version, round, path: document.uri.fsPath }; running.set(name, turn);
    turn.done = (async () => {
      const text = document.getText(); if (text.length > MOST_FILE) { forget(document); return undefined; }
      const all = await projectNow(); engineChanged(all); const module = sources.moduleOf(all.modules, document.uri.fsPath), own = sources.rootOf(all.modules, document.uri.fsPath), first = own && all.list.find(item => item.module === module);
      if (!first || /(?:^|[\\/])(?:module|package)-info\.java$/iu.test(document.uri.fsPath)) { forget(document); return undefined; }
      const at = inspections.active(), { checks, options } = checksOf(at), scopes = Object.values(at.tools).some(tool => tool.scopes.length) ? (await inspections.filesInScopes([name], at.tools))[name] ?? [] : [];
      const isNow = () => !disposed && !document.isClosed && document.version === turn.version && running.get(name) === turn, next = { version: turn.version, path: turn.path, scopes, file: new InspectedFile(turn.path, text) };
      // What the rest of the project says stays until it is asked again.
      const old = found.get(name); if (old) { old.file.follow(text); next.file.owners = old.file.owners; next.file.problems = old.file.problems.filter(item => item.part === 2); }
      const took = (answer, part) => { if (!isNow()) return; next.round = turn.round; accept(next, answer, part); found.set(name, next); take(document, true); show(document, next); };
      const naming = await textsNow(document, at.tools.unused?.on || at.tools.HardCodedStringLiteral?.on);
      const answer = await live().inspect({ path: document.uri.fsPath, text, checks, names, options, modules: [first, ...all.list.filter(item => item !== first)], texts: naming }, part => { if (!part.isBroken) took(part, 1); });
      if (!isNow()) return undefined; failures = 0;
      // A text with a syntax error keeps what was found before, until it can be read again.
      if (answer.isBroken) return undefined; if (!answer.isLater) { pause = LOOKING; took(answer, 2); return next; }
      // It says when it knows the project, but not if it was asked about another one meanwhile.
      next.isPart = true; soon('look', pause, again); pause = Math.min(pause * 2, 60_000); return next;
    })().catch(error => {
      if (error instanceof Superseded || disposed) return undefined;
      note(error); if (running.get(name) === turn) forget(document); if (++failures >= 5) inspector = { inspect: () => Promise.reject(new Superseded()), dispose() {} }; return undefined;
    }).finally(() => { if (running.get(name) === turn) running.delete(name); });
    return turn.done;
  }
  /** Editor > Code Editing > Autoreparse delay (desktop/workbench/rocketbrainEditorSettings.ts). */
  const rest = () => { const chosen = vscode.workspace.getConfiguration?.('rocketbrain.editor')?.get?.('autoreparseDelay'); return typeof chosen === 'number' && chosen >= 0 ? chosen : delay; };
  function later(document, time = rest()) { if (!isWanted(document)) return; const name = address(document); clearTimeout(timers.get(name)); timers.set(name, setTimeout(() => { timers.delete(name); if (!disposed && isWanted(document)) void inspect(document); }, time)); }
  const again = () => { for (const document of [...taken].map(name => (vscode.workspace.textDocuments ?? []).find(item => address(item) === name)).filter(Boolean)) if (!isWanted(document)) forget(document); for (const document of shown()) later(document, 0); };
  /** The state of exactly this text, waiting for it a moment. */
  async function stateNow(document, wait = PATIENCE) {
    const name = address(document); if (!isWanted(document)) return undefined; const now = found.get(name); if (now?.version === document.version && now.round === round && !timers.has(name)) return now; let timer;
    const answer = await Promise.race([inspect(document), new Promise(resolve => { timer = setTimeout(resolve, wait); })]); clearTimeout(timer); return answer ?? (found.get(name)?.version === document.version ? found.get(name) : undefined);
  }

  /**
   * What Code Cleanup would change in the text of a document as it is now, saved or not: [[start, end, text]]. tools, order: what wantedTools says for the profile. within: only what is found in this part, [start, end].
   * A fix can make room for the next one, so the text is inspected again until nothing more is found; the document itself stays as it is.
   */
  async function cleanupEdits(document, { tools, order }, { within, isGone = () => false } = {}) {
    const first = document.getText(), file = document.uri.fsPath; if (!isWanted(document) || first.length > MOST_FILE || !Object.keys(tools).length || /(?:^|[\\/])(?:module|package)-info\.java$/iu.test(file)) return [];
    const all = await projectNow(), module = sources.moduleOf(all.modules, file), own = sources.rootOf(all.modules, file) && all.list.find(item => item.module === module); if (!own) return [];
    const { checks, options } = checksOf({ tools }), name = address(document), scopes = Object.values(tools).some(tool => tool.scopes.length) ? (await inspections.filesInScopes([name], tools))[name] ?? [] : [], naming = await textsNow(document, tools.unused?.on), turns = []; let [low, high] = within ?? [0, Infinity];
    for (let text = first; turns.length < CLEANUPS;) {
      const now = new InspectedFile(file, text), part = []; if (disposed || isGone()) return [];
      const answer = await live().inspect({ path: file, text, checks, names, options, modules: [own, ...all.list.filter(item => item !== own)], texts: naming, isApart: true }, found => { part.push(...found.isBroken ? [] : found.files.get(0) ?? []); });
      // A text that cannot be read is left alone, and so is what the rest of the project says while nobody has read that yet.
      if (answer.isBroken) break;
      const problems = [...part, ...answer.isLater ? [] : answer.files.get(0) ?? []].filter(item => tools[item.id] && !item.level && !item.isOffered && item.start >= low && item.end <= high).filter(item => { const { on, level } = stateIn(tools[item.id], order, scopes); return on && level !== 'INFORMATION'; }).sort((a, b) => a.start - b.start || a.end - b.end);
      const { edits } = fixEdits(now, problems.map(item => ({ item, ...waysOf(item)[0] })).filter(way => way.edits)); if (!edits.length) break;
      turns.push(edits); const from = low; for (const [start, end, words] of [...edits].reverse()) { text = text.slice(0, start) + words + text.slice(end); const by = words.length - (end - start); if (end <= from) low += by; if (start < high) high += by; }
      if (text === first) return [];
    }
    return joinedEdits(first.length, turns);
  }

  const editOf = (document, edits) => { const edit = new vscode.WorkspaceEdit(); for (const [start, end, text] of edits) edit.replace(document.uri, new vscode.Range(document.positionAt(start), document.positionAt(end)), text); return edit; };
  /** The same edits with the code they bring laid out as the page Code Style > Java wants it: they are made as its usual settings do it. */
  const laid = async (document, edits) => { const found = await java?.layout?.withLayout(document, edits.map(([start, end, text]) => ({ start, end, text })), { isOwn: true }); return found ? found.changes.map(edit => [edit.start, edit.end, edit.text]) : edits; };
  /** What Safe Delete is called for an unused declaration: it looks for usages and asks before it deletes. */
  function deleted(state, item) {
    if (item.id === 'unused' && item.parameter !== undefined) return state.file.text.slice(item.start, item.end);
    const owner = state.file.owners[item.owner]; if (item.id !== 'unused' || !owner || !DELETED.has(owner.kind) || owner.start !== item.start) return undefined; const above = []; for (let up = state.file.owners[owner.up]; up; up = state.file.owners[up.up]) above.unshift(up.label);
    const pack = /^\s*package\s+([\w.]+)\s*;/mu.exec(state.file.text)?.[1]; return !suppressPlaces(state.file, item).member ?  [...pack ? [pack] : [], ...above, owner.label].join('.') : owner.label;
  }
  /** What repairs a problem besides its own edits: the refactorings of the Java tools, as offers. */
  function refactorings(state, item) {
    const name = item.edits && item.parameter === undefined ? undefined : deleted(state, item);
    return [...name ? [{ title: `Safe delete '${name}'`, removed: item.start }] : [], ...item.id === 'HardCodedStringLiteral' ? [{ title: 'Introduce Constant', constant: [item.start, item.end] }] : []];
  }
  /** The list of Alt+Enter names what goes: the fix of an unused field or variable is "Remove unused variable" everywhere else. */
  const shownFix = (state, item, fix) => item.id === 'unused' && fix === 'Remove unused variable' ? `Remove ${/\bfield '/u.test(item.message) ? 'field' : 'local variable'} '${state.file.text.slice(item.start, item.end)}'` : fix;
  const problemsAt = (state, start, end) => state.file.problems.filter(item => item.isOn && !item.isTouched && item.start <= end && item.end >= start).sort((a, b) => a.end - a.start - (b.end - b.start) || a.start - b.start);
  const provider = { async provideCodeActions(document, range, asked, token) {
    const kind = vscode.CodeActionKind.QuickFix; if (asked.only && !asked.only.contains(kind) && !kind.contains(asked.only)) return [];
    const isAsked = asked.triggerKind === vscode.CodeActionTriggerKind?.Invoke, state = isAsked ? await stateNow(document) : found.get(address(document)); if (!state || state.version !== document.version || token?.isCancellationRequested) return [];
    const fixes = [], rest = [], done = new Set();
    for (const item of problemsAt(state, document.offsetAt(range.start), document.offsetAt(range.end))) {
      const row = rows.get(item.id), diagnostics = [diagnosticOf(document, item)], action = title => { const made = new vscode.CodeAction(title, kind); made.diagnostics = diagnostics; return made; };
      const others = refactorings(state, item);
      if (item.edits) for (const way of waysOf(item)) { const made = action(shownFix(state, item, way.fix)), { edits } = fixEdits(state.file, [way]); made.edit = editOf(document, isAsked ? await laid(document, edits) : edits); fixes.push({ made, row }); }
      for (const other of others) { const made = action(other.title); made.command = { command: ACT, title: made.title, arguments: [requestOf(document, other)] }; fixes.push({ made, row }); }
      if (!item.edits && !others.length && !done.has(item.id)) { const made = action(`Inspection '${row.name}' options`); made.command = { command: ACT, title: made.title, arguments: [{ do: 'nothing' }] }; rest.push(made); }
      done.add(item.id);
    }
    if (document.version !== state.version) return []; const actions = fixes.map(item => item.made);
    if (fixes.some(({ row }) => row.cleanup)) { const made = new vscode.CodeAction('Cleanup code', kind); made.diagnostics = fixes.find(({ row }) => row.cleanup).made.diagnostics; made.command = { command: CLEANUP, title: made.title }; actions.push(made); }
    return [...actions, ...rest];
  } };
  subscriptions.push(vscode.languages.registerCodeActionsProvider({ language: 'java', scheme: 'file' }, provider, { providedCodeActionKinds: [vscode.CodeActionKind.QuickFix] }));

  /** The module of a file first, then the others. A file outside the modules is read by itself. */
  async function modulesFor(document) {
    const all = await projectNow().catch(() => ({ modules: [], list: [] })), module = sources.moduleOf(all.modules, document.uri.fsPath), first = all.list.find(item => item.module === module);
    return first ? [first, ...all.list.filter(item => item !== first)] : [{ level: 21, sources: [], classpath: [], roots: [] }];
  }
  /** Edits as the editor counts lines and columns. */
  const shownEdits = (document, list) => list.map(([start, end, text]) => { const from = document.positionAt(start), to = document.positionAt(end); return { range: { startLineNumber: from.line + 1, startColumn: from.character + 1, endLineNumber: to.line + 1, endColumn: to.character + 1 }, text }; });
  /** What ACT is asked for to carry out an offer. Undefined for one that is only an edit. */
  function requestOf(document, { copied, ways, value, removed, constant }) {
    const uri = address(document), { version } = document;
    if (ways) return { do: 'choose', uri, version, now: ways.findIndex(way => way.isNow), ways: ways.map(way => ({ name: way.name, edits: shownEdits(document, way.edits) })) };
    if (removed !== undefined) return { do: 'delete', uri, start: removed }; if (constant) return { do: 'introduce', uri, version, start: constant[0], end: constant[1], isConstant: true };
    if (value) return { do: 'introduce', uri, version, start: value[0], end: value[1] }; return copied === undefined ? undefined : { do: 'copy', text: copied };
  }
  // The arguments of a command stay with the extension, so the list of Alt+Enter asks for the lines of an offer that is no edit yet.
  // Another editor may be asked about while that list is open, so each document has its own.
  const previews = new Map();
  // What can be done at the caret besides repairing a problem. The bulb asks for it by itself when the caret rests, and has to know what Alt+Enter lists.
  const intentions = { async provideCodeActions(document, range, asked, token) {
    const kind = vscode.CodeActionKind.RefactorRewrite; if (asked.only && !asked.only.contains(kind) || !isWanted(document)) return []; const text = document.getText(); if (text.length > MOST_FILE) return [];
    const editor = vscode.window.activeTextEditor, at = editor?.document === document && range.contains(editor.selection.active) ? editor.selection.active : range.start, { version } = document;
    const offers = await Promise.resolve().then(async () => live().offers?.({ path: document.uri.fsPath, text, modules: await modulesFor(document) }, document.offsetAt(at)) ?? []).catch(error => { note(error); return []; }); if (token?.isCancellationRequested || document.version !== version) return [];
    previews.set(address(document), { version, edits: new Map(offers.filter(offer => offer.value).map(offer => [offer.title, shownEdits(document, offer.edits)])) });
    const isAsked = asked.triggerKind === vscode.CodeActionTriggerKind?.Invoke, made = [];
    for (const offer of offers) { const one = new vscode.CodeAction(offer.title, kind), request = requestOf(document, offer); if (request) one.command = { command: ACT, title: offer.title, arguments: [request] }; else one.edit = editOf(document, isAsked ? await laid(document, offer.edits) : offer.edits); made.push(one); }
    return document.version === version ? made : [];
  } };
  subscriptions.push(vscode.languages.registerCodeActionsProvider({ language: 'java', scheme: 'file' }, intentions, { providedCodeActionKinds: [vscode.CodeActionKind.RefactorRewrite] }));

  /** Type Info (Ctrl+Shift+P) at the caret. A source of a library is read with the first module. */
  async function typeInfo() {
    const editor = vscode.window.activeTextEditor, document = editor?.document; if (document?.languageId !== 'java' || vscode.workspace.isTrusted === false) return undefined;
    const { version } = document, text = document.getText(); if (text.length > MOST_FILE) return undefined;
    const modules = document.uri.scheme === 'file' ? await modulesFor(document) : (await projectNow().catch(() => ({ list: [] }))).list.slice(0, 1);
    const list = await live().types?.({ path: document.uri.fsPath, text, modules: modules.length ? modules : [{ level: 21, sources: [], classpath: [], roots: [] }] }, typeInfoOffset(editor)) ?? [];
    if (disposed || document.isClosed || document.version !== version || vscode.window.activeTextEditor !== editor) return undefined;
    return showTypeInfo(vscode, editor, list, 'No expression found');
  }
  /** The expressions around a place of a text that need not be the one of the document, with their types: for the postfix templates. */
  subscriptions.push(vscode.commands.registerCommand('rocketbrain.java.expressionTypes', async (uri, text, at) => {
    const document = vscode.workspace.textDocuments.find(item => item.uri.toString() === uri?.toString()); if (disposed || !document || vscode.workspace.isTrusted === false || typeof text !== 'string' || text.length > MOST_FILE) return undefined;
    const modules = await modulesFor(document); return modules.length ? live().types?.({ path: document.uri.fsPath, text, modules }, at) : undefined;
  }));
  /** What completion can write behind the value that ends at a place of such a text (src/java/chained-completion.js). */
  subscriptions.push(vscode.commands.registerCommand('rocketbrain.java.chains', async (uri, text, at) => {
    const document = vscode.workspace.textDocuments.find(item => item.uri.toString() === uri?.toString()); if (disposed || !document || vscode.workspace.isTrusted === false || typeof text !== 'string' || text.length > MOST_FILE) return undefined;
    const modules = await modulesFor(document); return modules.length ? live().chains?.({ path: document.uri.fsPath, text, modules }, at) : undefined;
  }));
  /** What a text of an open file uses, for its imports (src/java/optimize-imports-vscode.js). undefined when nobody can tell. */
  subscriptions.push(vscode.commands.registerCommand(IMPORT_FACTS, async (uri, text) => {
    const document = vscode.workspace.textDocuments.find(item => item.uri.toString() === uri?.toString()); if (disposed || !document || vscode.workspace.isTrusted === false || typeof text !== 'string' || text.length > MOST_FILE) return undefined;
    const modules = await modulesFor(document); return Promise.resolve(live().imports?.({ path: document.uri.fsPath, text, modules })).catch(error => { note(error); return undefined; });
  }));
  /** The static members that the unknown name at a place could be (src/java/import-hint-vscode.js): [["method" or "constant", class]]. */
  subscriptions.push(vscode.commands.registerCommand(STATICS, async (uri, text, at) => {
    const document = vscode.workspace.textDocuments.find(item => item.uri.toString() === uri?.toString()); if (disposed || !document || vscode.workspace.isTrusted === false || typeof text !== 'string' || text.length > MOST_FILE || !Number.isInteger(at)) return [];
    const modules = await modulesFor(document); return Promise.resolve(live().statics?.({ path: document.uri.fsPath, text, modules }, at)).then(found => found ?? []).catch(error => { note(error); return []; });
  }));
  /**
   * What Alt+Enter has for a place of a text that need not be the one of the document, for command completion: the repairs of the problems
   * between from and to, as they were found last, then the intentions at a place. isCall: whether that call has no value is told as well.
   * Answers { offers: [{ title, isProblem?, edits?, removed?, constant?, copied?, ways?, value? }], isVoid }.
   */
  subscriptions.push(vscode.commands.registerCommand(OFFERS, async (uri, text, { at, from, to, isCall }) => {
    const document = vscode.workspace.textDocuments.find(item => item.uri.toString() === uri?.toString()); if (disposed || !document || !isWanted(document) || typeof text !== 'string' || text.length > MOST_FILE) return undefined;
    const repairs = [], old = found.get(address(document))?.file;
    if (old) {
      const file = new InspectedFile(old.path, old.text); file.owners = old.owners.map(owner => ({ ...owner })); file.problems = old.problems.map(item => ({ ...item })); file.follow(text);
      for (const item of problemsAt({ file }, from, to)) { const more = { isProblem: item.level !== 'INFORMATION' }; if (item.edits) for (const way of waysOf(item)) repairs.push({ title: shownFix({ file }, item, way.fix), ...more, edits: fixEdits(file, [way]).edits }); for (const other of refactorings({ file }, item)) repairs.push({ ...other, ...more }); }
    }
    const source = { path: document.uri.fsPath, text, modules: await modulesFor(document) }, intents = await Promise.resolve(live().offers?.(source, at)).catch(error => { note(error); return []; }) ?? [], types = isCall ? await Promise.resolve(live().types?.(source, at)).catch(() => []) ?? [] : [];
    return { offers: [...repairs, ...intents], isVoid: types.some(item => item.end === at && item.type === 'void') };
  }));
  subscriptions.push(vscode.commands.registerCommand(TYPE, async () => { try { return await typeInfo(); } catch (error) { note(error); void vscode.window.showErrorMessage(error.message); return undefined; } }));

  const documentAt = async uri => vscode.workspace.openTextDocument(vscode.Uri.parse(uri));
  /** Editor > Code Editing > Suppress with @SuppressWarnings. Without it a comment or the documentation names the inspection, where one can stand. */
  const annotates = () => vscode.workspace.getConfiguration?.('rocketbrain.java')?.get?.('suppressWithAnnotation') !== false;
  /** The places a problem can be kept quiet at, in the order of the original's submenu. */
  function places(state, item) {
    const { member, type } = suppressPlaces(state.file, item), isImport = /^\s*import\b/u.test(state.file.text.slice(state.file.text.lastIndexOf('\n', item.start - 1) + 1, item.end)); if (isImport) return [];
    const statement = item.statement && (!member || item.statement.start > member.start);
    return [...statement ? [['statement', 'Suppress for statement'], ...item.statement.declares && annotates() ? [['comment', 'Suppress for statement with comment']] : []] : [], ...item.parameter !== undefined && annotates() ? [['parameter', 'Suppress for parameter']] : [], ...member ? [['member', `Suppress for ${member.kind === 'constructor' ? 'method' : member.kind === 'constant' ? 'field' : member.kind}`]] : [],
      ...type ? [['class', 'Suppress for class'], ['all', 'Suppress all inspections for class']] : []];
  }
  const itemAt = (state, { id, start }) => problemsAt(state, start, start).find(item => item.id === id);
  const acts = {
    nothing: () => undefined,
    // The lines are those of the last answer, and of no other text.
    preview({ uri, title }) { const last = previews.get(uri); return last && vscode.workspace.textDocuments.find(item => address(item) === uri)?.version === last.version ? last.edits.get(title) : undefined; },
    copy: ({ text }) => vscode.env.clipboard.writeText(text),
    // The ways stand in a list at the caret, and the text shows the one that is looked at.
    async choose({ uri, version, now, ways }) {
      const document = await documentAt(uri); if (document.version !== version) return; const index = await execute('rocketbrain.desktop.refactoring.choose', { title: 'Change Modifier', plain: true, uri, now, rows: ways.map(way => ({ label: way.name, edits: way.edits })) });
      const chosen = ways[index]; if (!chosen?.edits.length) return; const edit = new vscode.WorkspaceEdit();
      for (const { range, text } of chosen.edits) edit.replace(document.uri, new vscode.Range(range.startLineNumber - 1, range.startColumn - 1, range.endLineNumber - 1, range.endColumn - 1), text); await vscode.workspace.applyEdit(edit);
    },
    // One that command completion listed. Its places are those of the text as it is now.
    async take({ uri, offer }) {
      const document = await documentAt(uri), request = requestOf(document, offer); if (request) return acts[request.do](request);
      const { version } = document, edits = await laid(document, smallChange(document.getText(), changed(document.getText(), offer.edits.map(([start, end, text]) => ({ start, end, text })))).edits.map(edit => [edit.start, edit.end, edit.text]));
      return document.version === version && vscode.workspace.applyEdit(editOf(document, edits));
    },
    // The name is written in the text, like with Ctrl+Alt+V and Ctrl+Alt+C.
    async introduce({ uri, version, start, end, isConstant }) {
      const document = await documentAt(uri); if (document.version !== version) return; const editor = await vscode.window.showTextDocument(document); editor.selection = new vscode.Selection(document.positionAt(start), document.positionAt(end)); await execute(isConstant ? CONSTANT : INTRODUCE);
    },
    // The rows of the submenu that depend on the problem.
    async about({ uri, id, line, column }) {
      const document = await documentAt(uri), state = await stateNow(document); if (!state) return undefined; const start = document.offsetAt(new vscode.Position(line, column)), item = itemAt(state, { id, start }); if (!item) return undefined;
      return { start: item.start, all: id !== 'UNUSED_IMPORT' && state.file.problems.some(other => other.id === id && other.isOn && other.edits), places: places(state, item) };
    },
    async fixAll({ uri, id }) {
      const document = await documentAt(uri);
      for (let pass = 0; pass < PASSES; pass++) {
        const state = await stateNow(document, 20_000), { edits } = state ? fixEdits(state.file, state.file.problems.filter(item => item.id === id && item.isOn)) : { edits: [] };
        if (!edits.length) return; const list = await laid(document, edits); if (state.version !== document.version || !await vscode.workspace.applyEdit(editOf(document, list))) return;
      }
    },
    async suppress({ uri, id, start, where }) {
      const document = await documentAt(uri), state = await stateNow(document, 20_000), item = state && itemAt(state, { id, start }); if (!item) return; const { member, type } = suppressPlaces(state.file, item);
      const edit = where === 'parameter' ? (at => [at, at, `@SuppressWarnings(${JSON.stringify(id)}) `])(item.parameter) : where === 'statement' || where === 'comment' ? item.statement && suppressStatement(state.file, item.statement, id, where === 'comment' || !annotates()) : annotates() ? suppressEdit(state.file, where === 'member' ? member : type, where === 'all' ? 'ALL' : id) : suppressTag(state.file, where === 'member' ? member : type, where === 'all' ? 'ALL' : id, Number((await modulesFor(document))[0].level) || 0);
      if (edit && state.version === document.version) await vscode.workspace.applyEdit(editOf(document, [edit]));
    },
    async delete({ uri, start }) {
      const document = await documentAt(uri), editor = await vscode.window.showTextDocument(document), at = document.positionAt(start); editor.selection = new vscode.Selection(at, at); await execute(SAFE_DELETE);
    },
    // These two are for the problems of every language.
    disable: ({ id }) => inspections.turnOff(id),
    quiet: ({ id }) => inspections.setLevel(id, 'INFORMATION'),
  };
  subscriptions.push(vscode.commands.registerCommand(ACT, async request => {
    // SQL files have their own (sql-live.js), and share those that only change the profile.
    const live = typeof request?.uri === 'string' ? inspections.liveOf?.(request.uri)?.acts : undefined, own = live && Object.hasOwn(live, request.do) ? live : acts;
    try { return await own[Object.hasOwn(own, request?.do) ? request.do : 'nothing'](request); } catch (error) { note(error); void vscode.window.showErrorMessage(error.message); return undefined; }
  }));

  const isKnown = (document, state = found.get(address(document))) => state?.version === document.version && state.round === round && !state.isPart;
  for (const subscription of [hearDisk(vscode, (file, what) => { hear(file, what).catch(note); }), vscode.window.onDidChangeVisibleTextEditors?.(() => { for (const document of shown()) if (!isKnown(document)) later(document, 0); }),
    vscode.workspace.onDidChangeTextDocument?.(({ document, contentChanges }) => { if (!contentChanges || contentChanges.length) { if (taken.has(address(document)) || shown().includes(document)) later(document); } }),
    vscode.workspace.onDidCloseTextDocument?.(document => { previews.delete(address(document)); if (document.languageId === 'java') forget(document); }),
    // Another file that was saved may use what is shown.
    vscode.workspace.onDidSaveTextDocument?.(document => { if (document.uri.scheme === 'file') hear(document.uri.fsPath, 'changed').catch(note); }),
    vscode.workspace.onDidChangeConfiguration?.(event => { if (event.affectsConfiguration('files.exclude')) renew(); }),
    vscode.workspace.onDidChangeWorkspaceFolders?.(() => renew(true)), vscode.workspace.onDidGrantWorkspaceTrust?.(() => renew(true)), inspections.onDidChange?.(() => { round++; again(); }), java.workbench?.onDidChange?.(modelChanged)]) if (subscription) subscriptions.push(subscription);
  void Promise.resolve(inspections.ready).then(again, () => {});

  const api = { inspect: stateNow, cleanup: cleanupEdits, provider, intentions, act: request => acts[request.do](request), isTaken: document => taken.has(address(document)),
    dispose() { disposed = true; for (const timer of waits.values()) clearTimeout(timer); for (const timer of timers.values()) clearTimeout(timer); inspector?.dispose(); for (const item of subscriptions) item.dispose(); } };
  context.subscriptions.push(api); return api;
}

module.exports = { ACT, OFFERS, TAKE, checksOf, registerLiveInspections };
