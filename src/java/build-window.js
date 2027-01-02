'use strict';

const path = require('node:path');
const { isWithin } = require('../disk-events');
const { meaningFor, readCompiler } = require('./compiler-settings');
const { compilerOf, createGradleSteps } = require('./gradle-steps');

// The builds behind the Build tool window: each one is told to the window when it starts, what it writes, and the problems it left
// (desktop/workbench/rocketbrainBuildWindow.ts draws it).

const WINDOW = 'rocketbrain.desktop.buildWindow', VIEW = 'rocketbrain.java.buildOutput';
const SOURCES = '**/*.{java,kt,kts,groovy,gradle,xml,properties,yml,yaml,json,toml}';
const OUTPUT = ['target', 'build', 'out', 'bin', 'node_modules', '.git', '.gradle', '.idea', '.settings'];
// Of its warnings a Java compiler tells those that its settings ask for (compiler-settings.js). The others belong to the inspections,
// which show them in the editor and in Problems.
const USUAL = meaningFor(readCompiler(), ''), usual = { tells: number => USUAL.tells(number), isStrict: () => false };
const PROBLEMS = 2000;
// The engine checks a file that is open against its own JDK, and only the build against the version that the module is compiled for.
const UNSEEN = 'The build found errors that the editor does not show. A file that is open may use something that the version it is compiled for does not have.';

const problemNumber = code => Number(typeof code === 'object' && code ? code.value : code) & 0x1FFFFF;

// The lines a compiler writes to a console, as Gradle passes them on: path:line: error: text, followed by the source and the mark.
// Gradle 9 writes them once more below the reason of its end, further in. `whole` has the source and the mark as well.
function consoleProblems(text) {
  const found = [];
  let open;
  for (const line of text.split(/\r?\n/)) {
    const head = /^(?:([ew]): )?(?:file:\/\/)?(\S.*?\.(?:java|kt|kts|groovy|scala)):(\d+)(?::(\d+))?:? (?:(error|warning): )?(.+)$/.exec(line);
    if (head && (head[1] || head[5])) {
      open = { path: head[2].replace(/^\/(?=[A-Za-z]:)/, ''), line: Number(head[3]), column: Number(head[4] || 1), severity: head[5] || (head[1] === 'e' ? 'error' : 'warning'), text: head[6], before: [], after: [] };
      if (found.push(open) === PROBLEMS) break;
    } else if (open && !open.marked) {
      // A task of Gradle that was told of between the lines.
      if (!line || /^> Task :/.test(line)) continue;
      if (/^\s*\^\s*$/.test(line)) { open.marked = [open.before.pop() ?? '', line]; if (open.column === 1) open.column = line.indexOf('^') + 1; } else open.before.push(line);
    } else if (open && /^\s+(?:symbol|location|required|found|reason|where)\b/.test(line)) open.after.push(line);
    else open = undefined;
  }
  return found.map(({ marked, before, after, ...problem }) => ({ ...problem, text: [problem.text, ...(marked ? [...before, ...after] : [])].join('\n'), ...(marked && { whole: [problem.text, ...before, ...marked, ...after].join('\n') }) }));
}

function groupProblems(problems, root) {
  const files = new Map();
  // A file that two tasks of Gradle compile stands below each of them.
  for (const { path: file, uri, step, ...problem } of problems) {
    const key = step === undefined ? uri : `${uri}\0${step}`; let own = files.get(key);
    if (!own) {
      const relative = root ? path.relative(root, path.dirname(file)) : '';
      files.set(key, own = { uri, ...(step !== undefined && { step }), name: path.basename(file), folder: relative.startsWith('..') || path.isAbsolute(relative) ? path.dirname(file) : relative, problems: [] });
    }
    own.problems.push(problem);
  }
  for (const file of files.values()) file.problems.sort((a, b) => a.line - b.line || a.column - b.column);
  return [...files.values()].sort((a, b) => a.folder.localeCompare(b.folder) || a.name.localeCompare(b.name));
}

/**
 * What the engine's answer to a build means for the window. An answer that is no result is thrown as a sentence for people; reason() has a
 * better one when the engine's log said which module it was.
 */
function stateOf(answer, token, reason = () => undefined) {
  if (token.isCancellationRequested) return 'cancelled';
  if (answer === 1 || answer === 'SUCCEED') return 'succeeded';
  if (answer === 2 || answer === 'WITH_ERROR') return 'errors';
  if (answer === 3 || answer === 'CANCELLED') throw Error('The Java engine does not know this module yet. Wait until the project is imported, or reload it.');
  throw Object.assign(Error(reason() ?? 'The Java engine could not finish the build. Its message is in the Java output.'), { isInLog: true });
}

// reason: says for a build that the engine could not finish which module it was, or nothing. judge: answers which warnings a build tells and
// where one ends it, by the settings of the moment. hidden: answers the warnings of the engine that only a build tells, as the editor has its own.
function registerBuilds(vscode, { output, backgroundTasks, reason, judge = () => usual, hidden = () => [], quiet = 250, longest = 2000 } = {}) {
  // Who wants to know of the builds that somebody asked for: { started(), ended(state) }.
  const watchers = new Set(), watched = (name, ...args) => { for (const watcher of watchers) Promise.resolve().then(() => watcher[name]?.(...args)).catch(error => output?.appendLine('Build: ' + error.message)); };
  let number = 0, current, last, changed = true, disposed = false;
  const root = () => vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
  const title = () => vscode.workspace.name || (root() ? path.basename(root()) : 'Project');
  const send = event => Promise.resolve(vscode.commands.executeCommand(WINDOW, event)).catch(() => undefined);
  const watcher = vscode.workspace.createFileSystemWatcher?.(SOURCES);
  const touch = uri => { if (!isWithin(vscode.workspace, uri.fsPath, OUTPUT)) changed = true; };
  // The desktop draws the view itself.
  const view = vscode.window.registerTreeDataProvider?.(VIEW, { getTreeItem: item => item, getChildren: () => [] });
  const subscriptions = [view, watcher, watcher?.onDidChange(touch), watcher?.onDidCreate(touch), watcher?.onDidDelete(touch)].filter(Boolean);

  // The compiler's problems come on their own, some of them after its answer.
  const settled = () => new Promise(resolve => {
    let timer = setTimeout(done, quiet);
    const end = setTimeout(done, longest), heard = vscode.languages.onDidChangeDiagnostics(() => { clearTimeout(timer); timer = setTimeout(done, quiet); });
    function done() { clearTimeout(timer); clearTimeout(end); heard.dispose(); resolve(); }
  });
  function compilerProblems(inside) {
    const found = [], { tells, isStrict } = judge(); let strict;
    for (const [uri, list] of [...vscode.languages.getDiagnostics(), ...hidden()]) {
      if (uri.scheme !== 'file' || inside && !inside(uri.fsPath)) continue;
      for (const item of list) {
        if (item.source !== 'Java' || found.length === PROBLEMS) continue;
        const error = item.severity === vscode.DiagnosticSeverity.Error;
        if (!error && (item.severity !== vscode.DiagnosticSeverity.Warning || !tells(problemNumber(item.code), uri.fsPath))) continue;
        if (!error && isStrict(uri.fsPath)) strict ??= { path: uri.fsPath, uri: uri.toString() };
        found.push({ path: uri.fsPath, uri: uri.toString(), severity: error ? 'error' : 'warning', text: item.message, line: item.range.start.line + 1, column: item.range.start.character + 1 });
      }
    }
    // As javac says it: once, at the head of the first file with a warning.
    if (strict) found.push({ ...strict, severity: 'error', text: 'The parameter -Werror makes warnings end the build', line: 1, column: 1 });
    return found;
  }

  // work gets { token, line(text, bold), write(text), isAnew(), gradle() } and answers with 'succeeded', 'errors', 'failed' or 'cancelled'.
  // engine: the problems are those of the Java engine, for the files that inside takes; console: they stand in what the build writes.
  // steps: it is a build of Gradle alone, whose tasks are the rows of the window. gradle() gives { write(text), times, start(), hasReason() } for each project that is built: what is
  // written before start() is no part of the build, though it can have the reason why there is none.
  // whole: the project is built, not a part of it. isAnew says that everything is compiled although nothing has changed.
  // isQuiet: errors do not open the window.
  async function run({ kind = 'build', work, inside, engine = true, console: written = false, steps = false, whole = false, again = true, isQuiet = false }) {
    if (disposed) throw Error('The project is closing.');
    if (current) throw Error('A build is already running.');
    const source = new vscode.CancellationTokenSource(), build = current = { id: ++number, source }; build.done = new Promise(resolve => { build.end = resolve; });
    if (again) { last = { kind, work, inside, engine, console: written, steps, whole }; watched('started'); }
    const started = Date.now(); let still = whole && kind === 'build' && !written && !changed;
    if (whole) changed = false;
    let text = '', state = 'failed', problems = [], failure, isInLog = false; const projects = [], reasons = [], stepsOf = ({ steps }, index) => steps.map(step => ({ id: `${index}${step.path}`, ...step }));
    void send({ type: 'start', id: build.id, title: title(), kind, started, ...(steps && { steps: true }) });
    // The tasks come one by one, and once more with their times at the end.
    const gradle = () => {
      let fresh = []; const index = projects.length, own = { reader: createGradleSteps(), times: () => new Map() }; projects.push(own);
      return Object.assign(own, { start() { own.isBuild = true; own.reader = createGradleSteps(step => { fresh.push(step); }); }, hasReason: () => own.reader.end().failures.length > 0,
        write(piece) { own.reader.write(piece); if (fresh.length && steps) void send({ type: 'steps', id: build.id, steps: stepsOf({ steps: fresh }, index) }); fresh = []; } });
    };
    const lease = backgroundTasks?.track('java', { label: kind === 'rebuild' ? 'Rebuild Project' : 'Build', isCurrent: () => current === build && !source.token.isCancellationRequested, cancel: () => source.cancel() });
    const line = build.line = (value, bold = false) => void send({ type: 'write', id: build.id, lines: [{ text: value, bold }] });
    let rest = '';
    const write = piece => {
      const value = String(piece); text = (text + value).slice(-4_000_000);
      const lines = (rest + value).split(/\r?\n/); rest = lines.pop();
      if (lines.length) void send({ type: 'write', id: build.id, lines: lines.map(item => ({ text: item })) });
    };
    // Which task found a problem, how long each one took, and why others failed.
    const wholeOf = new Map();
    const tasksOf = (problems, reasons) => {
      for (const own of projects) { own.found = own.reader.end(); if (!own.isBuild) own.found.steps = []; const times = own.times(); for (const step of own.found.steps) if (times.has(step.path)) step.time = times.get(step.path); }
      for (const problem of problems) {
        problem.details = `${problem.path}:${problem.line}: ${problem.severity}: ${wholeOf.get(problem) ?? problem.text}`;
        for (const [index, own] of projects.entries()) { const name = compilerOf(own.found.steps, problem.path, problem.severity); if (name) { problem.step = `${index}${name}`; break; } }
      }
      for (const [index, own] of projects.entries()) for (const { path: file, line: at, task, text, details, isCompiler } of own.found.failures) {
        const step = task && own.found.steps.some(one => one.path === task) ? `${index}${task}` : undefined;
        if (isCompiler && problems.some(problem => problem.severity === 'error')) continue;
        if (file && path.isAbsolute(file)) problems.push({ path: file, uri: vscode.Uri.file(file).toString(), severity: 'error', text, details, line: at, column: 1, ...(step && { step }) }); else reasons.push({ text, details, ...(step && { step }) });
      }
    };
    try {
      await vscode.workspace.saveAll?.(false);
      state = await work({ token: source.token, line, write, isAnew() { still = false; }, gradle });
      if (rest) write('\n');
      if (state !== 'cancelled' && engine) { await settled(); problems = compilerProblems(inside); }
      if (written) for (const { path: file, whole: all, ...found } of consoleProblems(text)) {
        const full = path.isAbsolute(file) ? file : path.join(root() ?? '', file), problem = { ...found, path: full, uri: vscode.Uri.file(full).toString() };
        problems.push(problem); wholeOf.set(problem, all);
      }
      if (steps) tasksOf(problems, reasons);
      // Nothing was compiled, so no compiler has warned.
      if (still && state === 'succeeded' && !problems.some(problem => problem.severity === 'error')) problems = [];
      const hasError = reasons.length > 0 || problems.some(problem => problem.severity === 'error'); if (state === 'succeeded' && hasError) state = 'errors';
      if (state === 'errors' && engine && !hasError) line(UNSEEN);
    } catch (error) {
      state = source.token.isCancellationRequested ? 'cancelled' : 'failed';
      if (state === 'failed') { failure = error.message; isInLog = error.isInLog === true; output?.appendLine('Build: ' + error.message); }
    } finally {
      lease?.dispose(); source.dispose(); current = undefined; build.end();
      if (whole && state !== 'succeeded') changed = true;
    }
    const files = groupProblems(problems, root()), told = steps ? projects.flatMap((own, index) => own.isBuild ? stepsOf(own.found ?? own.reader.end(), index) : []) : undefined;
    const settings = vscode.workspace.getConfiguration('rocketbrain.java.build');
    await send({ type: 'end', id: build.id, state, ended: Date.now(), files, ...(told && { steps: told }), ...(reasons.length && { reasons }), ...(failure && { failure }), ...(isInLog && { log: true }), ...(isQuiet && { quiet: true }), upToDate: still && state === 'succeeded' && !files.length,
      showError: settings.get('showFirstError', true) !== false, notify: settings.get('notifyOnCompletion', true) !== false });
    if (again) watched('ended', state);
    return { state, files, ...(failure && { failure }) };
  }
  const rerun = () => last && run(last);
  const stop = () => { if (!current) return false; current.source.cancel(); return true; };
  for (const [name, action] of [['rerun', rerun], ['stop', stop], ['log', () => output?.show()]]) subscriptions.push(vscode.commands.registerCommand('rocketbrain.java.build.' + name, action));
  return { run, rerun, stop, reason, get running() { return Boolean(current); },
    /** A line in the text of the build that runs now, from what works for it elsewhere. */
    tell(text) { current?.line?.(text); },
    watch(watcher) { watchers.add(watcher); return { dispose() { watchers.delete(watcher); } }; },
    // Waits for the build that runs now.
    idle: async () => { while (current) await current.done; },
    dispose() { disposed = true; stop(); for (const item of subscriptions.splice(0)) item.dispose(); } };
}

// The build before a run stands in the same window, which opens when it finds errors. compile gets the token of the window's Stop button.
async function buildBefore(builds, compile, { isQuiet = false, told = 'Compiling what has changed before the start' } = {}) {
  // Several programs that start together are built one after the other.
  while (builds.running) await builds.idle();
  const { state } = await builds.run({ again: false, ...(isQuiet && { isQuiet }), work: async ({ token, line }) => {
    line(told);
    // Whoever has to finish something first, as the start of the engine, may hear of the end later than the window.
    let heard; const stopped = new Promise(resolve => { heard = token.onCancellationRequested?.(resolve); });
    try { return stateOf(await Promise.race([compile(token), stopped]), token, builds.reason); } finally { heard?.dispose(); }
  } });
  return state === 'succeeded';
}

module.exports = { registerBuilds, buildBefore, stateOf, consoleProblems, groupProblems };
