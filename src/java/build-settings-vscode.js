'use strict';

// The pages Compiler, Annotation Processors, Excludes and Validation, the two rows of the Build window that leave a file out, and what the Java engine gets of them
// (docs/desktop-05870-build-settings.md). The pages read and write the files in .idea through SETTINGS.

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { projectDirOf } = require('./iml-layout');
const { FILES, checkedBuild, freshProfile, isFolderName, profileOf, readBuild, resourceFilter, writeBuild } = require('./build-settings');
const { moduleNameOf, textIn } = require('./compiler-settings-vscode');
const { processorPath } = require('./engine-classpaths');
const { replaceFile } = require('../replace-file');

const SETTINGS = 'rocketbrain.java.compiler.build', NAMES = Object.keys(FILES), PAUSE = 500;
const CLEAN = 'org.eclipse.jdt.core.builder.cleanOutputFolder', FILTER = 'org.eclipse.jdt.core.builder.resourceCopyExclusionFilter', PROCESSING = 'org.eclipse.jdt.core.compiler.processAnnotations';
const keyOf = file => process.platform === 'win32' ? path.resolve(file).toLowerCase() : path.resolve(file);
const tokenOf = (texts, folder) => crypto.createHash('sha256').update(JSON.stringify(readBuild(texts, folder))).digest('hex');
const textsIn = folder => Object.fromEntries(NAMES.flatMap(name => { const text = textIn(folder, FILES[name]); return text === undefined ? [] : [[name, text]]; }));

/** projects(): the modules as they were read last. roots(): the folders of the window. pause: how long a file that somebody else writes has to rest. */
function createBuildSettings(vscode, { projects, roots, output, pause = PAUSE }) {
  const read = new Map(), listeners = new Set(); let saving = Promise.resolve(), timer, isDisposed = false;

  /** What the files in the folder .idea of a folder say. One that cannot be read is told of once, and then it is as if there were none of them. */
  function stateIn(folder) {
    const mark = NAMES.map(name => { try { const { mtimeMs, size } = fs.statSync(path.join(folder, '.idea', FILES[name])); return `${mtimeMs}:${size}`; } catch { return ''; } }).join(' '), known = read.get(folder); if (known?.mark === mark) return known.state;
    let state; try { state = readBuild(textsIn(folder), folder); } catch (error) { state = readBuild({}, folder); output?.appendLine(`Java build settings: ${error.message}`); } read.set(folder, { mark, state }); return state;
  }
  const placeOf = root => projectDirOf(root, roots()) ?? undefined, stateFor = root => { const folder = placeOf(root); return folder ? stateIn(folder) : readBuild(); };
  // The window has one project, that of its first folder.
  const isAuto = () => { const [first] = roots(); return !first || stateFor(first).auto !== false; };

  /** What the settings mean for a project of the engine: which files are left out, and the processors for the modules in it as soon as their libraries are known. */
  function settingsOf(root) {
    const state = stateFor(root), top = placeOf(root) ?? root;
    return { excludes: state.excludes, processing(names, libraries) {
      // Modules without module files of their own in the engine share its compiler: the first of them with processors decides.
      const profile = names.map(name => profileOf(state, name)).find(one => one.enabled); return profile && { profile, ...processorPath(profile, { root: top, libraries }) };
    } };
  }
  /**
   * The options of a module for the engine, beside those of the compiler page. silent: those that ask for no other classes. processing: the processors that it was given (iml-classpath-vscode.js).
   * The build file of a Maven module says what its processors are; a profile that names the module can only switch them off.
   */
  function optionsOf(module, processing) {
    const state = stateFor(module.root), settings = {}, silent = {}; if (!state.clear) silent[CLEAN] = 'ignore';
    if (module.tool === 'maven') { const one = state.profiles.some(item => !item.isDefault) && profileOf(state, moduleNameOf(module)); if (one && !one.isDefault && !one.enabled) settings[PROCESSING] = 'disabled'; return { settings, silent, unused: [] }; }
    const { filter, unused } = resourceFilter(state.patterns); if (filter) settings[FILTER] = filter; if (processing) settings[PROCESSING] = 'enabled'; return { settings, silent, unused, mark: processing };
  }

  function folderNow() {
    const [folder] = vscode.workspace.workspaceFolders ?? []; if (vscode.workspace.isTrusted === false || folder?.uri.scheme !== 'file' || folder.uri.authority) throw Error('Open a trusted local project to change its compiler settings.'); return folder.uri.fsPath;
  }
  function readNow() {
    const folder = folderNow(), texts = textsIn(folder), modules = new Map(projects().filter(one => !one.buildOnly).map(one => [moduleNameOf(one), ['maven', 'gradle'].includes(one.tool) ? one.tool : '']));
    return { token: tokenOf(texts, folder), root: folder, state: readBuild(texts, folder), fresh: freshProfile(''), modules: [...modules].map(([name, tool]) => ({ name, tool })).sort((a, b) => a.name.localeCompare(b.name)) };
  }
  async function save(folder, texts, wanted) {
    const next = writeBuild(texts, wanted, folder);
    for (const name of Object.keys(next)) { const file = path.join(folder, '.idea', FILES[name]); if (vscode.workspace.textDocuments?.some(one => one.isDirty && one.uri.scheme === 'file' && keyOf(one.uri.fsPath) === keyOf(file))) throw Error(`The file .idea/${FILES[name]} is open with changes that are not saved.`); }
    for (const [name, text] of Object.entries(next)) { const file = path.join(folder, '.idea', FILES[name]); await fs.promises.mkdir(path.dirname(file), { recursive: true }); await replaceFile(file, text); }
    if (Object.keys(next).length) { read.clear(); tell(); }
  }
  async function apply({ token, state }) {
    const folder = folderNow(), texts = textsIn(folder), wanted = checkedBuild(state); const wrong = state?.profiles?.flatMap?.(one => [one?.main, one?.test]).find(name => !isFolderName(name));
    if (wrong !== undefined) throw Error(`Generated sources go to a folder below the module, which '${wrong}' does not name.`); if (!wanted) throw Error('These build settings are not valid.'); if (tokenOf(texts, folder) !== token) throw Error('The files of the project settings have changed. Open the page again.');
    await save(folder, texts, wanted); return readNow();
  }
  /** Exclude from Compile and Exclude from Validation of the Build window: nothing is asked, and the build that is shown stays as it is. */
  async function exclude({ uri, from }) {
    const folder = folderNow(), at = vscode.Uri.parse(String(uri)), name = { compile: 'excludes', validation: 'validation' }[from]; if (!name || at.scheme !== 'file') throw Error('Only a file of the project can be left out.');
    const texts = textsIn(folder), state = readBuild(texts, folder), file = path.normalize(at.fsPath); if (state[name].some(one => !one.isFolder && keyOf(one.path) === keyOf(file))) return false;
    await save(folder, texts, { ...state, [name]: [...state[name], { path: file, isFolder: false, deep: false }] }); return true;
  }
  const inTurn = work => { const own = saving.then(work); saving = own.catch(() => {}); return own; };
  const command = vscode.commands.registerCommand(SETTINGS, async request => {
    if (request?.action === 'read') return readNow(); if (request?.action === 'apply') return inTurn(() => apply(request)); if (request?.action === 'exclude') return inTurn(() => exclude(request)); throw Error('Unknown request.');
  });

  const tell = () => { for (const listener of [...listeners]) listener(); };
  // A file that comes from somewhere else, as with another branch. IntelliJ IDEA writes its workspace.xml all the time: only what counts here is news.
  const signature = () => JSON.stringify(roots().map(root => { const { excludes, profiles, patterns, clear, auto } = stateFor(root); return [excludes, profiles, patterns, clear, auto]; }));
  let last; const watcher = vscode.workspace.createFileSystemWatcher?.('**/.idea/{compiler,workspace}.xml'), heard = () => { clearTimeout(timer); timer = setTimeout(() => { const now = signature(); if (!isDisposed && now !== last) { last = now; tell(); } }, pause); };
  const drops = ['onDidCreate', 'onDidChange', 'onDidDelete'].flatMap(name => typeof watcher?.[name] === 'function' ? [watcher[name](heard)] : []);
  listeners.add(() => { last = signature(); });

  return {
    isAuto, optionsOf, settingsOf,
    /** Told when the settings are others, also when somebody else wrote them. */
    onDidChange(listener) { listeners.add(listener); return { dispose: () => listeners.delete(listener) }; },
    dispose() { isDisposed = true; clearTimeout(timer); command.dispose(); watcher?.dispose?.(); for (const drop of drops) drop?.dispose?.(); listeners.clear(); },
  };
}

module.exports = { CLEAN, FILTER, PROCESSING, SETTINGS, createBuildSettings };
