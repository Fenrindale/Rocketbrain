'use strict';

// The page Java Compiler and the Java engine (docs/desktop-05610-java-compiler.md). The page reads and writes .idea/compiler.xml through SETTINGS. The engine gets what the file says as options of each
// module, the next build compiles a module anew whose options have changed, and the Build window names the warnings that javac would.

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { projectDirOf } = require('./iml-layout');
const { stampOf } = require('./processor-failure');
const { replaceFile } = require('../replace-file');
const { COMPLIANCE, FOUND, TARGET, checkedCompiler, checksFor, levelOf, meaningFor, numberOf, problemOf, readCompiler, writeCompiler } = require('./compiler-settings');

const SETTINGS = 'rocketbrain.java.compiler.settings', KEPT = 'rocketbrain.java.compilerOptions.v1', LARGEST = 1024 * 1024, NOTHING = '{}';
const CHANGED = 'The compiler options have changed: compiling everything again';
const ARTIFACT = /<artifactId>\s*([^<\s]+)\s*<\/artifactId>/u, AROUND = /<!--[\s\S]*?-->|<(parent|dependencies|dependencyManagement|build|profiles|reporting)>[\s\S]*?<\/\1>/gu;
const keyOf = file => process.platform === 'win32' ? path.resolve(file).toLowerCase() : path.resolve(file);
const isIn = (folder, file) => keyOf(file) === keyOf(folder) || keyOf(file).startsWith(keyOf(folder) + path.sep);

/** The text of a file in the folder .idea of a folder, or undefined where there is none. What is no file of its own is not read. */
function textIn(folder, name = 'compiler.xml') {
  const place = path.join(folder, '.idea'), file = path.join(place, name); let known;
  try { if (!fs.lstatSync(place).isDirectory()) throw Error('The folder .idea is a link and is not read.'); known = fs.lstatSync(file); } catch (error) { if (error.code === 'ENOENT') return undefined; throw error; }
  if (!known.isFile() || known.size > (name === 'workspace.xml' ? 8 : 1) * LARGEST) throw Error(`The file .idea/${name} cannot be read.`); return fs.readFileSync(file, 'utf8');
}
const numberIn = code => Number(typeof code === 'object' && code ? code.value : code) & 0x1FFFFF;

/**
 * The warnings that the engine finds for the builds alone. The profile of the inspections says what the editor shows, and it has inspections of its own for most of what a compiler warns of. So these
 * stay out of the editor and of Problems, and the Build window gets them from here.
 */
function createBuildWarnings(vscode) {
  const kept = new Map(), isForBuilds = item => item.severity === vscode.DiagnosticSeverity.Warning && FOUND.has(numberIn(item.code));
  return {
    /** In the way of what the engine says of a file. */
    handleDiagnostics(uri, list, next) {
      const own = list.filter(isForBuilds); if (own.length) kept.set(uri.toString(), [uri, own]); else kept.delete(uri.toString());
      return next(uri, own.length ? list.filter(item => !isForBuilds(item)) : list);
    },
    all: () => [...kept.values()], clear() { kept.clear(); },
  };
}
const tokenOf = text => crypto.createHash('sha256').update(JSON.stringify(readCompiler(text))).digest('hex');

/** The name of a module as IntelliJ IDEA has it: that of the build file, or else of its module file. */
function moduleNameOf({ name, root, tool }) {
  if (tool === 'maven') try { return ARTIFACT.exec(fs.readFileSync(path.join(root, 'pom.xml'), 'utf8').replace(AROUND, ''))?.[1] || name; } catch { return name; }
  try { const files = fs.readdirSync(root).filter(file => /\.iml$/iu.test(file)); return files.length === 1 ? files[0].slice(0, -4) : name; } catch { return name; }
}

/**
 * projects(): the modules as they were read last. roots(): the folders of the window. memory: where it is kept for this project what the engine had before and what its classes were compiled with.
 * request(command, arguments): the engine. jdkOf(module): the version of its JDK, or undefined. tell(text): a line in the build that runs. build: the settings of the other pages
 * (build-settings-vscode.js); follow(modules) brings the class paths of the engine in line with them, processingOf(root) says which processors a project has then, and problems() what cannot be had.
 */
function createCompilerOptions(vscode, { projects, roots, memory, output, request, build, jdkOf = () => undefined, tell = () => {}, follow = async () => {}, processingOf = () => undefined, problems: unusable = () => [] }) {
  const read = new Map(); let turn = Promise.resolve(), saving = false;
  const kept = () => { const value = memory?.get?.(KEPT); return value && typeof value === 'object' && !Array.isArray(value) ? value : {}; };
  function keep(uri, change) {
    const all = { ...kept() }, one = { ...all[uri], ...change }; for (const [name, value] of Object.entries(one)) if (value === undefined || value === NOTHING || typeof value === 'object' && !Object.keys(value).length) delete one[name];
    if (Object.keys(one).length) all[uri] = one; else delete all[uri]; if (JSON.stringify(all) !== JSON.stringify(kept())) void Promise.resolve(memory?.update?.(KEPT, Object.keys(all).length ? all : undefined)).catch(() => {});
  }

  /** What the engine has to look for beside what the inspections want: all that a build may have to tell. Asked before the modules are known too. */
  const checks = () => checksFor(new Set([...roots().map(root => ({ root })), ...projects()].map(stateFor)));

  const isOurs = module => module.tool !== 'gradle' && !module.buildOnly;
  /** The settings that count for a module. A file that cannot be read is told of once and counts as none. */
  function stateFor(module) {
    const folder = projectDirOf(module.root, roots()); if (!folder) return readCompiler(); let mark; try { const { mtimeMs, size } = fs.statSync(path.join(folder, '.idea', 'compiler.xml')); mark = `${mtimeMs}:${size}`; } catch { return readCompiler(); }
    const known = read.get(folder); if (known?.mark === mark) return known.state; let state;
    try { state = readCompiler(textIn(folder)); } catch (error) { state = readCompiler(); output?.appendLine(`Java compiler settings: ${error.message}`); } read.set(folder, { mark, state }); return state;
  }
  // The build file of a Maven module decides its version and its own parameters. What is chosen for one on the page counts until that file is another one, as a reload brings its values back in the original.
  const isOwn = module => { const chosen = module.tool === 'maven' && kept()[module.uri]?.chosen; return module.tool !== 'maven' || Boolean(chosen) && chosen === stampOf(module.root, roots()); };
  /** What the settings mean for a module, or undefined for one of Gradle, which Gradle compiles. */
  function meaningOf(module) {
    if (!isOurs(module)) return undefined; const state = stateFor(module), hasOwn = isOwn(module), isNamed = hasOwn && [state.levels, state.javac.overrides, state.eclipse.overrides].some(rows => rows.length); const meaning = meaningFor(state, isNamed ? moduleNameOf(module) : '', { isOwn: hasOwn }); if (meaning.settings[TARGET] === module.compliance) delete meaning.settings[TARGET];
    const more = build?.optionsOf(module, processingOf(module.root)); if (!more) return meaning; Object.assign(meaning.settings, more.settings); return { ...meaning, silent: more.silent, mark: more.mark, unused: more.unused };
  }
  const signatureOf = meaning => JSON.stringify(Object.fromEntries(Object.entries(meaning?.settings ?? {}).sort(([a], [b]) => a < b ? -1 : 1))) + (meaning?.mark ? ` ${crypto.createHash('sha256').update(meaning.mark).digest('hex')}` : '');

  async function giveOne(module) {
    const meaning = meaningOf(module), settings = { ...meaning?.settings, ...meaning?.silent }, before = { ...kept()[module.uri]?.before }, names = [...new Set([...Object.keys(settings), ...Object.keys(before)])]; if (!names.length) return;
    const now = await request('java.project.getSettings', [module.uri, [...names, COMPLIANCE]]) ?? {}, sent = {};
    for (const name of names) {
      // Without a version of its own a module is compiled for that of its language, which may have changed since.
      const usual = name === TARGET ? now[COMPLIANCE] : before[name] ?? now[name], value = settings[name] ?? usual; if (settings[name] === undefined) delete before[name]; else before[name] = usual ?? '';
      if (value && now[name] !== value) sent[name] = value;
    }
    if (Object.keys(sent).length) { const answer = await request('java.project.updateSettings', [module.uri, sent]); if (answer?.status === false) throw Error(answer.message); }
    keep(module.uri, { before });
  }
  /** Gives the engine the options of these modules. One that it does not take is told of in the log. */
  function give(modules = projects()) {
    return turn = turn.then(async () => { try { await follow(modules); } catch (error) { output?.appendLine(`Module classpath: ${error.message}`); } for (const module of modules) try { await giveOne(module); } catch (error) { output?.appendLine(`The compiler options of ${module.name} were not taken: ${error.message}`); } });
  }

  /** The modules of a build with those that they need. */
  function partOf(uris) {
    const all = projects(); if (!uris) return [...all]; const placeOf = uri => { try { return keyOf(vscode.Uri.parse(uri).fsPath); } catch { return uri; } }, asked = new Set(uris.map(placeOf)), found = all.filter(one => asked.has(placeOf(one.uri)));
    for (const { libraries = [] } of found) for (const { projectDependency } of libraries) { const needed = projectDependency && all.find(one => one.id === projectDependency.id); if (needed && !found.includes(needed)) found.push(needed); }
    return found;
  }
  const moduleAt = file => projects().filter(one => isIn(one.root, file)).sort((a, b) => b.root.length - a.root.length)[0];

  /** Before a build: the engine knows what the file says now, and a module that cannot be compiled so ends the build with the reason. */
  async function ready(uris) {
    const modules = partOf(uris), problems = [], unused = new Set(), patterns = new Set();
    for (const module of modules) {
      const meaning = meaningOf(module); if (!meaning) continue; const language = levelOf(module.compliance), facts = { language: language ? numberOf(language) : undefined, jdk: jdkOf(module) }, problem = problemOf('', meaning, facts);
      if (problem) problems.push(problemOf(moduleNameOf(module), meaning, facts)); for (const word of meaning.said.unused) unused.add(word); for (const one of meaning.unused ?? []) patterns.add(one);
    }
    if (problems.length) throw Error(problems.join('\n')); if (unused.size) tell(`The Java engine has no use for these compiler parameters: ${[...unused].join(' ')}`);
    if (patterns.size) tell(`The Java engine copies every resource that no name with ! holds back. It has no use for these patterns: ${[...patterns].join(';')}`); await give(); for (const text of unusable()) tell(text);
  }

  function folderNow() {
    const [folder] = vscode.workspace.workspaceFolders ?? []; if (vscode.workspace.isTrusted === false || folder?.uri.scheme !== 'file' || folder.uri.authority) throw Error('Open a trusted local project to change its compiler settings.'); return folder.uri.fsPath;
  }
  function readNow() { const text = textIn(folderNow()); return { token: tokenOf(text), state: readCompiler(text), modules: [...new Set(projects().filter(isOurs).map(moduleNameOf))].sort((a, b) => a.localeCompare(b)) }; }
  async function apply({ token, state }) {
    const folder = folderNow(), text = textIn(folder), wanted = checkedCompiler(state), file = path.join(folder, '.idea', 'compiler.xml'); if (!wanted) throw Error('These compiler settings are not valid.');
    if (tokenOf(text) !== token || vscode.workspace.textDocuments?.some(one => one.isDirty && one.uri.scheme === 'file' && keyOf(one.uri.fsPath) === keyOf(file))) throw Error('The file .idea/compiler.xml has changed. Open the page again.');
    const before = readCompiler(text), next = writeCompiler(text, wanted); if (next === text || text === undefined && JSON.stringify(before) === JSON.stringify(wanted)) return readNow();
    await fs.promises.mkdir(path.dirname(file), { recursive: true }); await replaceFile(file, next); read.clear();
    const rowOf = (all, name) => JSON.stringify([all.levels.find(one => one.name === name)?.level, all.javac.overrides.find(one => one.name === name)?.parameters, all.eclipse.overrides.find(one => one.name === name)?.parameters]);
    for (const module of projects()) if (module.tool === 'maven') { const name = moduleNameOf(module); if (rowOf(before, name) !== rowOf(wanted, name)) keep(module.uri, { chosen: rowOf(wanted, name) === rowOf(readCompiler(), name) ? undefined : stampOf(module.root, roots()) }); }
    void give(); return readNow();
  }
  const command = vscode.commands.registerCommand(SETTINGS, async request => {
    if (request?.action === 'read') return readNow(); if (request?.action !== 'apply') throw Error('Unknown request.');
    if (saving) throw Error('The compiler settings are being saved.'); saving = true; try { return await apply(request); } finally { saving = false; }
  });

  return {
    give, ready, checks,
    /** The modules of a build whose classes were compiled with other options. */
    changed: uris => partOf(uris).filter(module => meaningOf(module) && signatureOf(meaningOf(module)) !== (kept()[module.uri]?.built ?? NOTHING)),
    /** Told after a build of everything, of the whole project or of these. */
    built(answer, uris) { if ([1, 2, 'SUCCEED', 'WITH_ERROR'].includes(answer)) for (const module of partOf(uris)) { const meaning = meaningOf(module); if (meaning) keep(module.uri, { built: signatureOf(meaning) }); } },
    /** What a build tells of the files below: tells(number, file) for a warning of the engine, isStrict(file) where a warning ends the build. */
    judge() { const known = new Map(), of = file => { const folder = path.dirname(file); if (!known.has(folder)) { const module = moduleAt(file); known.set(folder, module && meaningOf(module) || meaningFor(readCompiler(), '')); } return known.get(folder); }; return { tells: (number, file) => of(file).tells(number), isStrict: file => of(file).isStrict }; },
    dispose() { command.dispose(); },
  };
}

module.exports = { CHANGED, SETTINGS, createBuildWarnings, createCompilerOptions, moduleNameOf, textIn };
