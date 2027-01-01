'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { fileURLToPath } = require('node:url');
const { tellOpenFilesAnew } = require('./open-file-problems');

// Every build of the Java engine goes through here, because of the annotation processors of a project (docs/desktop-04970-processors.md).
// The engine compiles with its own compiler. A processor that asks for the one of the JDK throws there: the module gets no class at all, the
// build answers FAILED, and the next build of changes says that all is well. A processor that never ends holds every later build. Without its
// processors the engine compiles such a module, so they are switched off for it, and Maven or Gradle run them.

// KEY: the modules without processors; UNFINISHED: whether the engine was not through with something when it was seen last.
const KEY = 'rocketbrain.java.processorsOff.v1', UNFINISHED = 'rocketbrain.java.unfinishedBuild.v1';
const PROCESSING = 'org.eclipse.jdt.core.compiler.processAnnotations', OUTPUT = 'org.eclipse.jdt.ls.core.outputPath', ENTRIES = 'org.eclipse.jdt.ls.core.classpathEntries', NATURES = 'org.eclipse.jdt.ls.core.natureIds', GRADLE = 'org.eclipse.buildship.core.gradleprojectnature';
const COMMAND = 'workspace/executeCommand', WORKSPACE = 'java/buildWorkspace', PROJECTS = 'java/buildProjects', RESTART = 'Restart Java Engine', LOG = 'Open Log';
const BUILD_FILES = ['pom.xml', 'build.gradle', 'build.gradle.kts', 'settings.gradle', 'settings.gradle.kts', 'gradle.properties', 'gradle/libs.versions.toml'];

// Where the engine generates the sources of a Gradle module.
const OWN = /^bin[\\/]generated-(?:test-)?sources(?:[\\/]|$)/u;

const wentThrough = answer => [1, 2, 'SUCCEED', 'WITH_ERROR'].includes(answer), isFailed = answer => answer === 0 || answer === 'FAILED', hasErrors = answer => answer === 2 || answer === 'WITH_ERROR';
const keyOf = root => process.platform === 'win32' ? path.resolve(root).toLowerCase() : path.resolve(root);
const textOf = file => { try { return fs.readFileSync(file, 'utf8'); } catch { return undefined; } };
const partOf = (uris, isFullBuild) => [PROJECTS, { identifiers: uris.map(uri => ({ uri })), isFullBuild }], wholeOf = uris => partOf(uris, true);
const listOf = names => names.slice(0, 3).join(', ') + (names.length > 3 ? ` and ${names.length - 3} more` : ''), namesOf = modules => listOf(modules.map(one => one.name));

/**
 * What the build files say that decide about a module, its own and those of the folders above it up to the one that was opened. Where there are none, the settings of the project name the processors
 * (build-settings.js).
 */
function stampOf(root, tops) {
  const files = [], own = [], top = tops.map(keyOf).find(folder => keyOf(root) === folder || keyOf(root).startsWith(folder + path.sep)) ?? keyOf(root);
  for (let at = root; ; at = path.dirname(at)) {
    for (const name of BUILD_FILES) files.push(textOf(path.join(at, name)) ?? null);
    own.push(...[textOf(path.join(at, '.idea', 'compiler.xml'))].filter(text => text !== undefined));
    if (keyOf(at) === top || path.dirname(at) === at) break;
  }
  return crypto.createHash('sha256').update(JSON.stringify(files.some(text => text !== null) ? files : [...files, ...own])).digest('hex');
}
/** Whether the engine calls the project in this folder so: as the folder, or as the build file names it. */
function isNamed(root, name) {
  if (path.basename(root) === name) return true;
  const pom = textOf(path.join(root, 'pom.xml'))?.replace(/<!--[\s\S]*?-->|<(parent|dependencies|dependencyManagement|build|profiles|reporting)>[\s\S]*?<\/\1>/gu, '');
  if (pom) return /<artifactId>\s*([^<]*?)\s*<\/artifactId>/u.exec(pom)?.[1] === name;
  const settings = textOf(path.join(root, 'settings.gradle')) ?? textOf(path.join(root, 'settings.gradle.kts')), own = textOf(path.join(root, '.project'));
  return /^\s*rootProject\.name\s*=\s*(['"])(.+?)\1/mu.exec(settings ?? '')?.[2] === name || /<name>([^<]*)<\/name>/u.exec(own ?? '')?.[1] === name;
}
function holds(folder, ending) {
  try { return fs.readdirSync(folder, { withFileTypes: true }).some(item => item.isDirectory() ? holds(path.join(folder, item.name), ending) : item.name.endsWith(ending)); } catch { return false; }
}
/**
 * Whether the engine generated a source for a Gradle module that another source folder of it has too. A build script may let Gradle generate into
 * one of its source folders, as is usual with QueryDSL. The engine generates into a folder of its own, and then the class is there twice.
 */
function hasTwice(root, { [ENTRIES]: entries }) {
  const folders = (Array.isArray(entries) ? entries : []).filter(one => one?.kind === 3 && typeof one.path === 'string').map(one => one.path), isOwn = folder => OWN.test(path.relative(root, folder)), others = folders.filter(folder => !isOwn(folder));
  return folders.filter(isOwn).some(own => { try { return fs.readdirSync(own, { recursive: true }).some(name => name.endsWith('.java') && others.some(other => fs.existsSync(path.join(other, name)))); } catch { return false; } });
}
/** Whether a module has Java files in one of its source folders and none of their classes. Those of tests go to a place of their own. */
function lacksClasses({ [OUTPUT]: output, [ENTRIES]: entries }) {
  const sources = (Array.isArray(entries) ? entries : []).filter(one => one?.kind === 3 && typeof one.path === 'string');
  return sources.length ? sources.some(one => holds(one.path, '.java') && !holds(one.output ?? output ?? '', '.class')) : typeof output === 'string' && !holds(output, '.class');
}

/**
 * The way of all builds to the engine.
 * server(): the client that runs. memory: where the modules without processors are kept, for this project. output: the log of the Java part.
 * restart(): starts the engine anew; programsRun(): whether that would end something. gradleWanted(): whether the settings let processors of
 * Gradle projects run in the engine. ownBuilding(isOn): switches the engine's building after each change. built(answer, uris): told after a
 * build of everything. patience: how long the engine may say nothing in a build that comes after one that was stopped before its end. lasting:
 * from when on a build is one that is kept in mind until it ends.
 */
function createEngineBuilds(vscode, { server, memory, output, restart, programsRun = () => false, gradleWanted = () => true, ownBuilding = async () => {}, built = () => {}, patience = 20_000, lasting = 2000 }) {
  const told = new Set(), listeners = new Set();
  // What is known of the engine that runs. names: the modules that its log named in this build; heard: when it said something last;
  // isBuilding: it began to build by itself; isBroken: a build left modules without classes, and one of changes would say nothing of it;
  // isDoubtful: a build was stopped before the engine had answered; isUnanswered: it is so for its silence about the projects; isAsked: the
  // question about that was put, once for each build; isQuiet: the engine does not build by itself until the processors are switched off;
  // isWary: the engine before it was not through with a build; isRead: its projects were read, with the start behind it; begun and imports: how
  // many imports came since then and are under way, isMissed: the projects were read meanwhile; waits: how much of its work is waited for;
  // turn: settled when the last build that was asked for is over.
  let current, careful, hangs = 0;
  const tops = () => (vscode.workspace.workspaceFolders ?? []).filter(folder => folder.uri.scheme === 'file').map(folder => { try { return fs.realpathSync(folder.uri.fsPath); } catch { return folder.uri.fsPath; } });
  const kept = () => { const value = memory?.get?.(KEY); return value && typeof value === 'object' && !Array.isArray(value) ? value : {}; };
  const keep = change => Promise.resolve(memory?.update?.(KEY, Object.fromEntries(Object.entries({ ...kept(), ...change }).filter(([, stamp]) => stamp)))).catch(() => {});
  const command = (client, name, ...args) => client.sendRequest(COMMAND, { command: name, arguments: args });
  const begin = () => ({ names: new Set(), heard: Date.now(), isBuilding: false, isBroken: false, isDoubtful: false, isUnanswered: false, isAsked: false, isQuiet: false, isWary: false, isRead: false, isMissed: false, begun: 0, imports: 0, waits: 0, turn: Promise.resolve(), tried: new Map(), failed: [] });
  const stateNow = () => current ??= begin();

  const leaveMark = isOn => { if (Boolean(memory?.get?.(UNFINISHED)) !== isOn) void Promise.resolve(memory?.update?.(UNFINISHED, isOn || undefined)).catch(() => {}); };
  /**
   * Somebody can close the window, or start the engine again, while a build in it does not end. The next engine would begin the same build at its
   * start and hang before it can say anything. So what takes long is kept in mind until it is over, and so is a start.
   */
  function follow(own) {
    if (!own.isRead || own.waits || own.isBuilding || own.isDoubtful) { own.timer ??= setTimeout(() => { if (current === own) leaveMark(true); }, lasting); own.timer.unref?.(); return; }
    clearTimeout(own.timer); own.timer = undefined; if (current === own) leaveMark(false);
  }

  async function projectsOf(client) {
    const all = await command(client, 'java.project.getAll');
    return (Array.isArray(all) ? all : []).flatMap(item => { const uri = item?.uri ?? item; try { const root = path.resolve(fileURLToPath(uri)); return [{ uri, root, name: path.basename(root) }]; } catch { return []; } });
  }
  const settingsOf = async (client, { uri }, ...names) => await command(client, 'java.project.getSettings', uri, [PROCESSING, ...names]) ?? {};
  async function switchTo(client, module, value) {
    const answer = await command(client, 'java.project.updateSettings', module.uri, { [PROCESSING]: value });
    if (answer?.status === false) throw Error(answer.message);
  }

  /** The modules that the log named, as long as their processors are on. The name of a project can be made up by the engine; then it is one without classes. */
  async function failing(client, own) {
    if (!own.names.size) return [];
    const all = await projectsOf(client), named = all.flatMap(one => { const name = [...own.names].find(item => isNamed(one.root, item)); return name ? [{ ...one, name }] : []; }), found = [];
    for (const one of named.length ? named : all) {
      const settings = await settingsOf(client, one, OUTPUT, ENTRIES);
      if (settings[PROCESSING] !== 'enabled' || own.tried.get(one.uri) === stampOf(one.root, tops())) continue;
      if (named.length || lacksClasses(settings)) found.push(one);
    }
    return found;
  }

  /** The Gradle modules that have a generated class twice, as long as their processors are on. That is asked for only after a build with errors. */
  async function doubled(client, own) {
    const found = [];
    for (const one of await projectsOf(client)) {
      if (!['generated-sources', 'generated-test-sources'].some(name => fs.existsSync(path.join(one.root, 'bin', name)))) continue;
      const settings = await settingsOf(client, one, ENTRIES);
      if (settings[PROCESSING] === 'enabled' && own.tried.get(one.uri) !== stampOf(one.root, tops()) && hasTwice(one.root, settings)) found.push({ ...one, isDoubled: true });
    }
    return found;
  }

  /**
   * Waits for what the engine has to get through with. Somebody who gave up on that before gets the question when it still says nothing, and
   * after an engine that hung in this window everybody does: another processor can be the next one.
   */
  async function waitFor(own, work, cancellation) {
    let timer, last = own.heard = Date.now(); own.waits++; follow(own);
    if (own.isDoubtful || hangs) timer = setInterval(() => {
      const now = Date.now(); if (now - last > 10_000 + patience / 4) own.heard = now; // The computer slept.
      // Before the projects are read nothing is built in an engine that waits for that.
      last = now; if (own.isAsked || own.isQuiet && !isKnown(own) || now - own.heard < patience) return;
      offer(own);
    }, patience / 4);
    timer?.unref?.();
    // An engine without memory left does not even answer that.
    const given = cancellation?.onCancellationRequested?.(() => { own.isDoubtful = true; });
    const stop = () => { given?.dispose(); own.waits--; clearInterval(timer); if (cancellation?.isCancellationRequested) own.isDoubtful = true; };
    // Work that breaks off with the engine leaves the mark, as nobody knows whether it would have ended.
    try { await work; } catch (error) { stop(); throw error; }
    stop(); follow(own); return work;
  }
  // Only a build that was answered shows that the one before it has come to its end.
  async function ask(client, own, [method, params], cancellation) {
    const answer = await waitFor(own, client.sendRequest(method, params, ...cancellation ? [cancellation] : []), cancellation);
    own.isDoubtful = false; follow(own); return answer;
  }
  /** The builds go one after the other, as they do in the engine: the modules that its log names have to be those of one build. */
  async function inTurn(own, work, cancellation) {
    const before = own.turn; let over; const mine = new Promise(resolve => { over = resolve; }); own.turn = before.then(() => mine);
    try { await waitFor(own, orStopped(before, cancellation), cancellation); return await work(); } finally { over(); }
  }
  function offer(own) { own.isAsked = true; void leave(own).catch(error => output.appendLine('Java build: ' + error.message)); }
  async function leave(own) {
    if (current !== own) return;
    output.error('The Java engine does not finish its build.');
    const answer = await vscode.window.showWarningMessage(`The Java engine stopped responding. A build in it does not end.${programsRun() ? ' Restarting it ends the programs that are running.' : ''}`, RESTART);
    if (answer !== RESTART || current !== own) return;
    // The question can stand there for long, and the build may be over meanwhile. Then no processor is to blame.
    if (own.waits || own.isDoubtful) careful = { isAgain: hangs++ > 0 };
    await restart();
  }

  const say = text => { for (const listener of [...listeners]) listener(text); };
  function tell(modules, why = 'fails') {
    const names = namesOf(modules), next = `Build ${modules.length > 1 ? 'these modules' : 'it'} with ${why === 'twice' ? '' : 'Maven or '}Gradle to run them.`;
    // After a build that did not end nobody knows for sure whose processor it was.
    const text = { fails: `The annotation processors of ${names} cannot run in the Java engine and were switched off. ${next}`, stuck: `A build in the Java engine did not end, so the annotation processors of ${names} were switched off in it. ${next}`,
      twice: `Gradle generates into a source folder of ${names}, and the Java engine generated the same classes once more. So the annotation processors were switched off in the engine. ${next}` }[why], news = modules.filter(one => !told.has(one.uri));
    output.appendLine(text); say(text);
    if (modules.length > 3) output.appendLine('They are ' + modules.map(one => one.name).join(', ') + '.');
    output.appendLine('A change of the build files gives them another try.');
    if (!news.length) return;
    for (const one of news) told.add(one.uri);
    void Promise.resolve(vscode.window.showWarningMessage(text, LOG)).then(answer => { if (answer === LOG) output.show(); }).catch(() => {});
  }
  const remember = modules => keep(Object.fromEntries(modules.map(one => [keyOf(one.root), stampOf(one.root, tops())])));

  /** One question to build, and when a module fails for its processors the same as a whole without them. */
  async function attempt(client, own, first, { whole, uris, isWhole, cancellation }) {
    const off = [], isStopped = () => cancellation?.isCancellationRequested, wasBroken = own.isBroken;
    const everything = async () => {
      // What the engine compiles by itself can break off in the same moment. A build of everything has brought those classes too, one of some modules not.
      own.names.clear(); if (uris) own.isBroken = wasBroken; const answer = await ask(client, own, uris && off.length ? wholeOf([...new Set([...uris, ...off.map(one => one.uri)])]) : whole, cancellation); if (wentThrough(answer) && !uris) own.isBroken = false;
      built(answer, uris); return answer;
    };
    own.names.clear();
    let answer = isWhole ? await everything() : await ask(client, own, first, cancellation);
    try {
      // The engine goes on after a module that fails, but one behind it can come to light only when that one is compiled. A module that goes without
      // its processors now is compiled in any case.
      for (let round = 0; (isFailed(answer) || hasErrors(answer)) && round < 3 && !isStopped(); round++) {
        const modules = (await (isFailed(answer) ? failing : doubled)(client, own)).filter(one => !off.some(other => other.uri === one.uri)); if (!modules.length) break;
        for (const one of modules) { await switchTo(client, one, 'disabled'); off.push(one); }
        say(`Compiling ${namesOf(modules)} again without annotation processors`);
        answer = await everything();
      }
    } catch (error) {
      if (off.length) void Promise.all(off.map(one => switchTo(client, one, 'enabled'))).catch(() => {});
      own.isBroken = true; throw error;
    }
    own.failed = isFailed(answer) ? [...own.names] : []; if (isFailed(answer)) own.isBroken = true;
    // Where that did not help, something else is wrong, and the processors are needed.
    const isHelped = one => wentThrough(answer) || isFailed(answer) && own.names.size > 0 && !own.names.has(one.name) && ![...own.names].some(name => isNamed(one.root, name));
    const helped = off.filter(isHelped);
    for (const one of off) if (!helped.includes(one)) { own.tried.set(one.uri, stampOf(one.root, tops())); await switchTo(client, one, 'enabled').catch(error => output.appendLine('Java build: ' + error.message)); }
    if (helped.length) await remember(helped);
    for (const [why, modules] of [['fails', helped.filter(one => !one.isDoubled)], ['twice', helped.filter(one => one.isDoubled)]]) if (modules.length) tell(modules, why);
    return answer;
  }

  const orStopped = (work, cancellation) => { let given; return Promise.race([work, new Promise((_resolve, reject) => { given = cancellation?.onCancellationRequested?.(() => reject(givenUp())); })]).finally(() => given?.dispose()); };
  const isKnown = own => own.isRead && !own.imports;
  /** Settled when the engine is through with its start and with the imports, which switch processors on. One that says nothing is asked all the same. */
  async function known(own) {
    while (current === own && !isKnown(own) && Date.now() - own.heard < patience) await new Promise(resolve => setTimeout(resolve, Math.min(100, patience / 4)));
    own.isRead = true; own.imports = 0;
  }

  /** After a start or an import: the processors that cannot run go off again, and their modules are built. The engine does not build by itself before. */
  async function settle(client, own) {
    const records = kept(), suspects = [], off = [], tries = [], wary = own.careful;
    for (const one of await projectsOf(client)) {
      const record = records[keyOf(one.root)], isKept = record && record === stampOf(one.root, tops()); if (!record && !wary) continue;
      const settings = await settingsOf(client, one, NATURES, ...wary ? [OUTPUT, ENTRIES] : []), isOn = settings[PROCESSING] === 'enabled';
      if (record && !isKept) {
        // The build files are others than then, so the processors get another chance. Only Gradle's import leaves them off by itself. For Maven it
        // is still to come when they are off, and until then the record stays. So it does while the settings leave them off for every Gradle project.
        if (!isOn && !(settings[NATURES]?.includes?.(GRADLE) && gradleWanted())) continue;
        await keep({ [keyOf(one.root)]: undefined }); if (!isOn) await switchTo(client, one, 'enabled');
        if (wary) suspects.push(one); else tries.push(one);
      } else if (isOn) (isKept ? off : suspects).push(one);
      one.isEmpty = Boolean(wary) && lacksClasses(settings);
    }
    // The classes of a module go right before it is compiled as a whole, so the one that hangs has none. Neither have those that would have come
    // after it. What the engine says of its progress names a module too, but it leaves out words that come close together, and then it is the one
    // before.
    const empty = suspects.filter(one => one.isEmpty), fresh = wary?.isAgain || !empty.length ? suspects : empty;
    for (const one of [...off, ...fresh]) await switchTo(client, one, 'disabled');
    await remember(fresh); own.careful = careful = undefined;
    if (fresh.length) tell(fresh, 'stuck');
    if (off.length) output.appendLine(`The annotation processors of ${namesOf(off)} stay switched off in the Java engine, as after an earlier build.`);
    const uris = [...off, ...fresh, ...tries].map(one => one.uri);
    if (uris.length) {
      own.isDoubtful ||= tries.length > 0;
      await inTurn(own, () => attempt(client, own, undefined, { whole: wholeOf(uris), uris, isWhole: true })); await tellOpenFilesAnew(vscode, client);
    }
    // The build that the engine before it was not through with. Asked for here, it leads to the question when it does not end this time either.
    if (own.isWary) { own.isWary = false; own.isDoubtful = true; await inTurn(own, () => attempt(client, own, [WORKSPACE, false], { whole: [WORKSPACE, true], isWhole: own.isBroken })); }
  }
  /** Settled when the engine may build again. There is one at a time, for whoever asks. */
  function settled(own) {
    return own.work ??= (async () => {
      const client = server(); let seen;
      do {
        if (current !== own || !client || server() !== client) return;
        seen = own.begun; try { await settle(client, own); } catch (error) { output.appendLine('Java build: ' + error.message); }
      } while (seen !== own.begun && !own.imports); // An import that came meanwhile has switched processors on again.
      if (current !== own || server() !== client || own.imports) return;
      if (own.isQuiet) { own.isQuiet = false; await ownBuilding(true).catch(error => output.appendLine('Java build: ' + error.message)); }
      follow(own);
    })().finally(() => { own.work = undefined; });
  }
  /** Settled when what is wrong with processors since a start or an import is put right. */
  async function ready(own, client, cancellation) { while (client && own.isQuiet && current === own && server() === client) await waitFor(own, orStopped(known(own).then(() => settled(own)), cancellation), cancellation); }
  /** The projects were read. While an import is under way that says nothing of the processors after it. */
  async function given() {
    const own = current; if (!own || !server()) return;
    if (own.imports) { own.isMissed = true; return; }
    own.isRead = true; if (own.isUnanswered) own.isUnanswered = own.isDoubtful = false;
    follow(own); if (own.isQuiet || Object.keys(kept()).length) await settled(own);
  }
  const givenUp = () => Object.assign(Error('Request got cancelled'), { code: -32800 });

  return {
    /** Told what a build does beyond what was asked for, and why: a sentence for its log. */
    onDidSay(listener) { listeners.add(listener); return { dispose: () => listeners.delete(listener) }; },
    /** An engine starts with these settings. After trouble with a processor it does not build before that is switched off, or it would fail or hang at once. */
    starting(settings) {
      // Without a folder there are no projects to read.
      clearTimeout(current?.timer); const hasFolder = tops().length > 0, isWary = hasFolder && memory?.get?.(UNFINISHED) === true;
      current = { ...begin(), careful, isWary, isRead: !hasFolder, isQuiet: Boolean(careful) || isWary || Object.keys(kept()).length > 0 }; follow(current);
      if (current.isQuiet) settings.java.autobuild = { ...settings.java.autobuild, enabled: false };
      return settings;
    },
    /** An import of Maven switches the processors on again, and the engine would build with them right away. Answers what to call when it is over. */
    async beforeImport() {
      const own = stateNow(); if (!own.isQuiet && !Object.keys(kept()).length) return undefined;
      own.begun++; own.imports++;
      if (!own.isQuiet) { own.isQuiet = true; await ownBuilding(false).catch(() => {}); }
      return () => { own.imports = Math.max(0, own.imports - 1); if (own.isMissed && !own.imports && current === own) { own.isMissed = false; void given(); } };
    },
    given,
    /** A line of the engine's log. */
    noted(line) {
      const own = stateNow(); for (const [, name] of line.matchAll(/Errors running builder '[^']*' on project '([^']+)'/gu)) own.names.add(name);
      // A build of its own that somebody else's cuts short logs only the exception. The same words stand before those of other parts of the engine.
      if (/\bErrors occurred during the build\b/u.test(line) || line.includes('org.eclipse.jdt.internal.core.builder.JavaBuilder.build(')) own.isBroken = true;
    },
    progress({ task, subTask, complete }) { const own = stateNow(); if (subTask) own.heard = Date.now(); if (task === 'Building') { own.isBuilding = !complete; follow(own); } },
    /** For work of the engine that a build has to wait for: it can be one that never ends as well. The projects are known after it. */
    async wait(work, cancellation) { const own = stateNow(); own.isAsked = false; const answer = await waitFor(own, work, cancellation); await ready(own, server(), cancellation); return answer; },
    /**
     * The engine didn't answer in time what it knows of the projects. When it said nothing else meanwhile, the build that it began holds it up, as
     * right after the start of a project whose processor never ends. Nobody could build then, or press Stop.
     */
    unanswered() { const own = current; if (own?.isBuilding && !own.isAsked && Date.now() - own.heard >= patience) { own.isDoubtful = own.isUnanswered = true; follow(own); offer(own); } },
    /** Whether the processors of a module are switched off, because they could not run and nothing that decides about them has changed since. */
    isOff(root) { const record = kept()[keyOf(root)]; return Boolean(record) && record === stampOf(root, tops()); },
    /** What people read of a build that answered FAILED, when the log said which module it was. */
    failureText: () => current?.failed.length ? `${listOf(current.failed)} ${current.failed.length > 1 ? 'were' : 'was'} not compiled. The Java output has the reason.` : undefined,
    /**
     * Builds what has changed, or all with `full`: the whole project, or only the modules `uris` and what they need, or by `debug`, the command
     * of the debugger. onEverything: told when a build of changes has to become one of everything. Answers what the engine answered at last.
     */
    async run(client, { full = false, uris, debug, cancellation, onEverything } = {}) {
      const own = stateNow(); own.isAsked = false;
      const isStopped = () => cancellation?.isCancellationRequested; await ready(own, client, cancellation);
      const answer = await inTurn(own, async () => {
        if (isStopped()) throw givenUp();
        if (own.isBroken && !full) { full = true; uris = undefined; onEverything?.(); }
        const whole = uris ? wholeOf(uris) : [WORKSPACE, true], changes = debug ? [COMMAND, debug] : uris ? partOf(uris, false) : [WORKSPACE, false], how = { whole, uris, cancellation };
        let given = await attempt(client, own, changes, { ...how, isWhole: full });
        // The engine was compiling by itself, and a module broke off there: the build of changes had nothing left to do and says that all is well.
        if (!full && own.isBroken && !isFailed(given) && !isStopped()) { full = true; onEverything?.(); given = await attempt(client, own, undefined, { whole: [WORKSPACE, true], cancellation, isWhole: true }); }
        if (full && debug && !isFailed(given) && !isStopped()) given = await attempt(client, own, changes, { ...how, isWhole: false });
        return given;
      }, cancellation);
      // Whoever reads the problems after the build finds those that are left with the classes that it brought.
      if (!isStopped()) await orStopped(tellOpenFilesAnew(vscode, client), cancellation).catch(() => {});
      return answer;
    }
  };
}

const isOver = child => child.exitCode !== null || child.signalCode !== null;
/**
 * Waits until the process of an engine that was told to end is gone, and ends it when it does not go by itself, as with a processor that never
 * ends. The next engine cannot open the same data folder before.
 */
async function endProcess(child, { patience = 2000, longest = 5000 } = {}) {
  if (!child || isOver(child)) return;
  const gone = time => new Promise(resolve => { const done = () => { clearTimeout(timer); child.off('exit', done); resolve(); }, timer = setTimeout(done, time); child.once('exit', done); });
  await gone(patience); if (isOver(child)) return;
  child.kill(); if (!isOver(child)) await gone(longest);
}

module.exports = { createEngineBuilds, endProcess, stampOf };
