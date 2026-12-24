'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { hearDisk, isWithin: isInFolder } = require('../disk-events');
const { contained } = require('../project-files');

// What the clients of the language engines do beside handing messages on: a request that the engine cannot answer ends in a plain sentence,
// a command that asked through the editor can hear of it, and a document whose file went away and came back is opened for the Java engine again.
// A build waits until the engine has heard of the last files, and a project that was opened through a link has its real paths there.

/** What people read where an engine failed. Its own words and the stack are for its output, whose name stands there as well. */
const failureTexts = (engine, output) => ({
  notDone: `The ${engine} engine could not do this. The reason is in the ${output} output.`,
  notStarted: `The ${engine} engine could not start. The reason is in the ${output} output.`,
  ended: `The ${engine} engine ended before it answered.`
});
const JAVA = failureTexts('Java', 'Rocketbrain Java'), { notDone: NOT_DONE, notStarted: NOT_STARTED } = JAVA;

/** The requests that still wait when the connection goes get this code from the library, which reads it as well. */
const LOST_CONNECTION = -32097;

/** An exception inside the engine, and one inside a command of the engine. */
const FAULT_CODES = new Set([-32603, -32001]);
/** The first is answered with this text and the stack as data; the second with whatever the exception says, which can be a sentence meant for people. These are not. */
const FAULT_TEXTS = [
  /^Internal error\b/u, /^(?:null)?$/u, /^Cannot (?:invoke|read|load|store|assign|throw|enter|exit)\b.* is null$/su, /\bout of (?:bounds|range)\b/u, /^begin -?\d+, end -?\d+, length \d+$/u,
  /^class \S+ cannot be cast to class /u, /^(?:[a-z]\w*\.)+[A-Z][\w$]*(?:Exception|Error)\b/u, /\[in .+\] does not exist$/su, /^Resource '.+' does not exist\.$/su, /^No value present$/u,
  // The library that the Python engine is made with puts this before every exception.
  /^Request \S+ failed (?:with message: |unexpectedly without )/u];
const isFault = error => FAULT_CODES.has(error?.code) && FAULT_TEXTS.some(text => text.test(error.message ?? ''));

/** A request that was cancelled, by the engine too, or whose document changed meanwhile: nothing failed. */
const GIVEN_UP = new Set([-32800, -32801, -32802]);
/** The same file whichever way its address is written: a drive letter in capitals, a colon as a sign or as its number. */
const addressOf = uri => { let text = String(uri); try { text = decodeURIComponent(text); } catch { /* Not every sign behind a % is a number. */ } return process.platform === 'win32' && /^file:/iu.test(text) ? text.toLowerCase() : text; };
const listeners = new Set();

/**
 * Asks through a command of the editor and hears of the requests that fail meanwhile. The editor answers such a command with nothing where an
 * engine failed and where there is nothing alike, and that nobody may tell people. `methods`: the requests behind the command.
 * It answers { answer, failure }, where failure is the sentence for the first of them that failed for this document.
 */
async function askEditor(uri, methods, ask) { const { answer, failure } = await hearEngines(uri, methods, ask); return { answer, failure }; }

/** The same, and isAsked says whether one of the requests went to an engine at all. */
async function hearEngines(uri, methods, ask) {
  const own = { address: addressOf(uri), methods, failure: undefined, isAsked: false }; listeners.add(own);
  try { const answer = await ask(); return { answer, failure: own.failure, isAsked: own.isAsked }; } finally { listeners.delete(own); }
}

/** What a Java engine that nobody can ask is said to be. In every other state it has a sentence of its own for people. */
const NOT_THERE = { starting: 'The Java engine is still starting.', stopped: 'The Java engine is not running.', disabled: 'The Java engine is switched off.' };
/** Another session has the project then, and it finds declarations but formats nothing for the editor. */
const FINDERS = new Set(['eclipse-isolated', 'container']);
/**
 * Why a Java file got no answer although no request failed: the engine that would give it has ended, could not start, is not up yet or is
 * switched off. `isChange`: the answer would have been a change of the code. `isUnasked`: the caller heard that no request went out
 * (hearEngines). That is so for a running engine as well until it has read the projects, minutes with a large one: the editor learns only
 * then what it can be asked.
 */
async function missingEngine(vscode, isChange = false, isUnasked = false) {
  const engine = await Promise.resolve(vscode.commands.executeCommand('rocketbrain.java.status')).catch(() => undefined);
  if (!engine) return undefined;
  if (engine.state === 'running') return isUnasked && engine.indexingPending ? NOT_THERE.starting : undefined;
  if (FINDERS.has(engine.state)) return isChange ? 'The Java engine cannot change the code of this project.' : undefined;
  return NOT_THERE[engine.state] ?? engine.message;
}
/** The engine knows the rows of its last completion list only. The editor may still ask for the rest of one of the list before. */
const isOldRow = (method, error) => method === 'completionItem/resolve' && [error?.message, error?.data].some(text => typeof text === 'string' && /\bInvalid completion proposal\b/u.test(text));
/** Those who listen for a request. One that names no document, as the one for the edit of a code action, is meant for all of them. */
const hearing = (method, uri) => [...listeners].filter(own => own.methods.includes(method) && (uri === undefined || addressOf(uri) === own.address));
function noteFailure(method, uri, text) { for (const own of hearing(method, uri)) own.failure ??= text; }

/**
 * The hook that every request of the client passes, those of the editor's features and those that Rocketbrain sends itself. What the
 * engine says about an exception goes to the output, and the same error goes on with a sentence for people. Every other answer stays as
 * it is: the library reads the codes of cancelled and outdated requests, and some commands answer with a sentence of their own.
 * `texts`: the sentences of this engine, from failureTexts.
 */
function plainAnswers(output, texts = JAVA) {
  return async (type, param, token, next) => {
    const method = type.method ?? type; for (const own of hearing(method, param?.textDocument?.uri)) own.isAsked = true;
    try { return await next(type, param, token); }
    catch (error) {
      if (isOldRow(method, error)) return param;
      const note = text => { if (!GIVEN_UP.has(error?.code)) noteFailure(method, param?.textDocument?.uri, text); };
      if (error?.code === LOST_CONNECTION) error.message = texts.ended;
      if (!isFault(error)) { note(error?.code === LOST_CONNECTION || FAULT_CODES.has(error?.code) ? error.message : texts.notDone); throw error; }
      // The library writes down most failed requests of the editor's features, but not the check before a rename or the edits for a
      // renamed file. So the reason is always written here, and a line of the library after it holds only the sentence.
      output.error(`Request ${method} failed.\n  Message: ${error.message}\n  Code: ${error.code}\n${typeof error.data === 'string' ? error.data : JSON.stringify(error.data) ?? ''}`);
      error.message = texts.notDone; error.data = undefined; note(texts.notDone);
      throw error;
    }
  };
}

/** The library shows a failed start and a lost connection whatever its options say. Here it only writes them down; who made the client says what became of the engine. */
const quietClient = LanguageClient => class extends LanguageClient {
  error(message, data, show) { super.error(message, data, show === 'force' ? false : show); }
};

const FILES = 'workspace/didChangeWatchedFiles', DELETED = 3;
const placeOf = uri => { const place = path.normalize(uri.fsPath); return process.platform === 'win32' ? place.toLowerCase() : place; };
const isWithin = (place, folder) => place === folder || place.startsWith(folder + path.sep);

/**
 * The engine closes its copy of a Java file when it hears that the file, or a folder above it, is gone, although the editor may still
 * hold the document: an open tab, unsaved text, or a document that code opened a moment ago. The library doesn't know that and never opens
 * such a document again, and the engine drops every later change of it without a word. Its answers are then about the text on disk.
 *
 * So a document that the editor held when its file went is opened once more when the file is back. Nothing is closed before: the engine
 * counts who uses its copy, and whether it handles the deletion or this opening first, one use is left for the editor's own closing.
 * While the file is away nothing is sent, as the engine would keep showing the problems of a file that is no more.
 *
 * This is the hook that every notification to the engine passes. So it sees the file changes as they are sent, those of the watchers and
 * those that Rocketbrain reports itself. The changes of one message count together: the engine handles one that is listed twice only once,
 * so a file that went and came back twice in the meantime gets one opening. A second would leave a copy behind when the tab is closed.
 * addressFor: the address that the engine has for a document.
 */
function reopenWhenBack(vscode, selector, open, addressFor = document => document.uri.toString()) {
  // Documents of which the engine no longer has a copy, by their address.
  const lost = new Map();
  const isGiven = document => !document.isClosed && document.uri.scheme === 'file' && vscode.languages.match(selector, document) > 0;
  return async (type, send, params) => {
    const method = type.method ?? type;
    // A document that is opened or closed for the engine is in step with it again.
    if (/^textDocument\/did(?:Open|Close)$/u.test(method)) lost.delete(params.textDocument.uri);
    if (method !== FILES) return send(type, params);
    const gone = params.changes.filter(item => item.type === DELETED).map(item => placeOf(vscode.Uri.parse(item.uri)));
    if (gone.length) for (const document of vscode.workspace.textDocuments) if (isGiven(document)) { const address = addressFor(document), own = placeOf(vscode.Uri.parse(address)); if (gone.some(place => isWithin(own, place))) lost.set(address, document); }
    await send(type, params);
    for (const [address, document] of lost) {
      if (isGiven(document) && !fs.existsSync(document.uri.fsPath)) continue;
      lost.delete(address);
      if (isGiven(document)) await open(document);
    }
  };
}

/** The folders of the project that were opened through a link, a junction of Windows too: [the path that was opened, the real one]. */
const openedLinks = workspace => (workspace.workspaceFolders ?? []).filter(folder => folder.uri?.scheme === 'file').flatMap(({ uri: { fsPath } }) => {
  try { const real = fs.realpathSync(fsPath); return path.relative(real, fsPath) ? [[fsPath, real]] : []; } catch { return []; }
});
/** The same file below another folder, or undefined when it doesn't stand below this one. */
function placeBelow(file, from, to) {
  const below = path.relative(from, file);
  return below === '..' || below.startsWith('..' + path.sep) || path.isAbsolute(below) ? undefined : path.join(to, below);
}
/** The same value with every text in it passed through `turn`, the names of fields too: an edit has the addresses of its files there. */
const withTexts = (value, turn) => typeof value === 'string' ? turn(value) : Array.isArray(value) ? value.map(item => withTexts(item, turn)) :
  value && typeof value === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(value)) ? Object.fromEntries(Object.entries(value).map(([name, item]) => [turn(name), withTexts(item, turn)])) : value;
/**
 * The engine names the files of a project by their real paths, whatever path it was given. Then what it says of a file would not reach the
 * document of the editor, which has the path that was opened. So a project behind a link has its real addresses in the engine and in the
 * project model, and everyone else gets the editor's own. `toEngine` and `toEditor` turn all paths and addresses in a value; `converters` is
 * for what the library sends, `asked` and `told` go around the hooks for what Rocketbrain sends itself. Undefined without such a project.
 */
function addressesFor(vscode) {
  const links = openedLinks(vscode.workspace); if (!links.length) return undefined;
  const place = (file, from, to) => { for (const link of links) { const found = placeBelow(file, link[from], link[to]); if (found) return found; } return undefined; };
  const turn = (uri, from, to) => { const found = uri.scheme === 'file' && place(uri.fsPath, from, to); return found ? vscode.Uri.file(found) : uri; };
  const text = (value, from, to) => {
    if (/^file:\/\//iu.test(value)) { try { const uri = vscode.Uri.parse(value), found = turn(uri, from, to); return found === uri ? value : found.toString(); } catch { return value; } }
    return path.isAbsolute(value) && !value.includes('\n') && place(value, from, to) || value;
  };
  const toEngine = value => withTexts(value, item => text(item, 0, 1)), toEditor = value => withTexts(value, item => text(item, 1, 0));
  return {
    toEngine, toEditor, converters: { code2Protocol: uri => turn(uri, 0, 1).toString(), protocol2Code: value => turn(vscode.Uri.parse(value), 1, 0) },
    // What a command answers stays as it is: most of them are about the project model.
    asked: hook => async (type, param, token, next) => {
      const answer = await hook(type, toEditor(param), token, (own, value, sign) => next(own, toEngine(value), sign));
      return (type.method ?? type) === 'workspace/executeCommand' ? answer : toEditor(answer);
    },
    told: hook => (type, send, params) => hook(type, send, toEngine(params))
  };
}

const JAVA_FILE = /\.(?:java|kts?|groovy|gradle|jar)$|[\\/](?:pom\.xml|gradle\.properties|\.project|\.classpath|[^\\/.]+)$/iu;
// The folders that a build or a tool fills. Below src a package may have such a name.
const WRITTEN = ['target', 'build', 'out', 'bin', '.git', '.gradle', '.idea', 'node_modules'];
/**
 * What a build has to look at before the engine gets it. The library holds the news of the disk back until a quarter of a second went by
 * without more, and the engine does not build again for a file that it hears of just after a build. And the engine compares sources only:
 * where the compiled classes were deleted it finds nothing to do and writes none, or only those of a file that was saved since then.
 * projects: the projects as they were read last. `noticed`: when the editor has seen what was written just before the build was asked for;
 * `passedOn`: when the engine has heard of the last file; `longest`: files that keep coming hold no build up for longer.
 */
function createBuildStart(vscode, projects, { noticed = 150, passedOn = 350, longest = 3000 } = {}) {
  // The folders that were deleted, and the projects that were compiled as a whole since then. For the others the classes below such a folder
  // are looked at one by one. Not each time: a file that never becomes a class of its name would always ask for a build of everything, and so
  // would a project that the engine cannot compile. `absent`: the output folders that such a build did not bring.
  const gone = new Map(), absent = new Set(), saved = new Map(); let heard = 0;
  // The engine is told at once of a Java file that the editor saves. That the disk has it too a moment later is nothing to wait for.
  const saves = vscode.workspace.onDidSaveTextDocument?.(({ uri }) => { if (/\.java$/iu.test(uri.fsPath)) saved.set(uri.fsPath, Date.now()); });
  const isOwn = (file, what) => what === 'changed' && Date.now() - (saved.get(file) ?? 0) < 1000;
  const disk = hearDisk(vscode, (file, what) => {
    if (JAVA_FILE.test(file) && !isOwn(file, what) && (!isInFolder(vscode.workspace, file, WRITTEN) || isInFolder(vscode.workspace, file, ['src']))) heard = Date.now();
    if (what === 'gone' && !path.extname(file) && !isInFolder(vscode.workspace, file, ['.git', 'node_modules'])) gone.set(file, new Set());
  });
  const namesIn = folder => { try { return fs.readdirSync(folder); } catch { return []; } };
  const lacksClasses = (folder, packages) => packages.some(({ name, unresolved, files }) => {
    if (unresolved) return false;
    const names = new Set(namesIn(path.join(folder, ...name.startsWith('(') ? [] : name.split('.'))));
    return files.some(file => file.language === 'java' && !/^(?:package|module)-info\.java$/u.test(file.name) && !names.has(file.name.replace(/\.java$/iu, '.class')));
  });
  /** The folders with Java files of a project as [where their classes go, the packages]. */
  const compiledRoots = ({ sourceRoots = [], outputRoots = [] }) => sourceRoots.filter(root => !root.unavailable && root.packages.some(item => item.files.some(file => file.language === 'java')))
    .map(root => [root.outputPath ?? outputRoots.find(item => item.default)?.path, root.packages]).filter(([folder]) => folder);
  const isUncompiled = project => compiledRoots(project).some(([folder, packages]) => {
    if (!fs.existsSync(folder)) return !absent.has(folder);
    absent.delete(folder); return [...gone].some(([place, compiled]) => !compiled.has(project.id) && contained(place, folder)) && lacksClasses(folder, packages);
  });
  const wantedOf = uris => {
    const all = projects(), keyOf = uri => { try { return fs.realpathSync(vscode.Uri.parse(uri).fsPath).toLowerCase(); } catch { return uri; } }, asked = uris && new Map(uris.map(uri => [keyOf(uri), uri]));
    // With the address that was asked for, as one that is written otherwise would name a second project.
    const wanted = asked ? all.flatMap(item => { const uri = asked.get(keyOf(item.uri)); return uri ? [{ ...item, uri }] : []; }) : [...all];
    for (const { libraries = [] } of wanted) for (const { projectDependency } of libraries) { const needed = projectDependency && all.find(item => item.id === projectDependency.id); if (needed && !wanted.some(item => item.id === needed.id)) wanted.push(needed); }
    return wanted;
  };
  return {
    async filesAreKnown(cancellation) {
      for (const start = Date.now(), end = start + longest; !cancellation?.isCancellationRequested;) {
        const rest = Math.min(Math.max(heard + passedOn, start + noticed), end) - Date.now(); if (rest <= 0) return;
        await new Promise(resolve => setTimeout(resolve, rest));
      }
    },
    /** The projects whose classes are gone. With `uris` only these and those that they need. */
    uncompiled: uris => wantedOf(uris).filter(isUncompiled),
    /** Told after a build of everything, of the whole project or of these: 1 and 2 are the engine's answers for one that went through. */
    built(result, uris) {
      if ([1, 2, 'SUCCEED', 'WITH_ERROR'].includes(result)) for (const project of wantedOf(uris)) {
        for (const compiled of gone.values()) compiled.add(project.id);
        for (const [folder] of compiledRoots(project)) if (!fs.existsSync(folder)) absent.add(folder);
      }
      return result;
    },
    dispose() { disk.dispose(); saves?.dispose(); }
  };
}

module.exports = { NOT_DONE, NOT_STARTED, addressesFor, askEditor, createBuildStart, failureTexts, hearEngines, missingEngine, noteFailure, openedLinks, plainAnswers, quietClient, reopenWhenBack };
