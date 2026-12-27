'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { fileURLToPath } = require('node:url');
const { hearDisk, isWithin: isInFolder } = require('../disk-events');
const { contained } = require('../project-files');
const { isGeneratedFolder } = require('./workbench-source-layout');

// What the clients of the language engines do beside handing messages on: a request that the engine cannot answer ends in a plain sentence,
// a command that asked through the editor can hear of it, a document whose file went away and came back is opened for the Java engine again, and
// the text that this engine has of a document stays that of the editor.
// A build waits until the engine has heard of the last files, a project that was opened through a link has its real paths there, and one change
// of the projects waits for the other.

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
 * It answers { answer, failure }, where failure is the sentence for the first of them that failed for this document, and isAnswered where
 * Rocketbrain itself had the answer.
 */
async function askEditor(uri, methods, ask) { const { isAsked, ...said } = await hearEngines(uri, methods, ask); return said; }

/** The same, and isAsked says whether one of the requests went to an engine at all. */
async function hearEngines(uri, methods, ask) {
  const own = { address: addressOf(uri), methods, failure: undefined, isAsked: false }; listeners.add(own);
  try { const answer = await ask(); return { answer, failure: own.failure, isAsked: own.isAsked, ...own.isAnswered && { isAnswered: true } }; } finally { listeners.delete(own); }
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
/** Answers whether somebody listened. */
function noteFailure(method, uri, text) { const all = hearing(method, uri); for (const own of all) own.failure ??= text; return all.length > 0; }
/** Rocketbrain answered it by itself, as the layout of Java does, so whoever gets nothing has nothing to change. */
function noteAnswer(method, uri) { for (const own of hearing(method, uri)) own.isAsked = own.isAnswered = true; }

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

/**
 * The library shows a failed start and a lost connection whatever its options say. Here it only writes them down; who made the client says what became
 * of the engine. `heard` is told of each of these lines too: what the engine itself writes into its log as an error is among them.
 */
const quietClient = (LanguageClient, heard) => class extends LanguageClient {
  error(message, data, show) { heard?.(String(message)); super.error(message, data, show === 'force' ? false : show); }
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

const MANY_PIECES = 1000, OPEN = 'textDocument/didOpen', CHANGE = 'textDocument/didChange', CLOSE = 'textDocument/didClose';
/**
 * Keeps the text that the Java engine has of a document the same as that of the editor. A change goes to the engine as a piece, and the engine
 * puts it where its own copy has that place. Once the two texts differ, all that it says of the file is wrong, and formatting destroys the file.
 *
 * They differ when the engine has read the file by itself. It does so when it hears of a save, and a copy that was opened or saved and not
 * changed since then takes the text of the file whenever the engine looks at the disk. But another program may have written by then: the editor
 * reads that a moment later and tells it as a change of its old text. And who types on while a save is written has more than the file holds.
 *
 * So the first change after an opening and after a save takes the whole text along, and the copy is the engine's own from there on: every
 * other change goes as the piece that it is. With a save, and with news of the file, the two texts are compared, as the next change may never
 * come. With a save that is done in the same moment, or somebody could ask in between and be answered from the other text. So many pieces at once
 * as a new layout of a long file has also go as the whole text, for the engine puts them in one by one. A project that the
 * engine takes in later knows nothing of the documents that were opened before, so they are opened again.
 *
 * What a message has to carry is noted while the editor tells of it. It is sent a little later, and the document may have gone on by then.
 * `tell(method, params)` sends a notification to the engine, and `addressFor` is the address that the engine has for a document.
 */
function createEngineTexts(vscode, tell, addressFor = document => document.uri.toString()) {
  // By their address: the document, the version up to which the engine has or gets its text as a whole, and whether the copy still follows the file.
  const copies = new Map();
  const copyOf = document => copies.get(addressFor(document));
  const isCurrent = (address, copy) => copies.get(address) === copy && !copy.document.isClosed;
  const note = document => { copies.set(addressFor(document), { document, given: document.version, isOfDisk: true }); };
  const open = document => {
    note(document);
    return tell(OPEN, { textDocument: { uri: addressFor(document), languageId: document.languageId, version: document.version, text: document.getText() } });
  };
  /** The engine reads the file just now. Where that is not the text of the editor, it gets the editor's right after it. */
  function compare(address, copy) {
    if (!copy?.isOfDisk || !isCurrent(address, copy) || copy.document.uri.scheme !== 'file') return undefined;
    const { document } = copy, text = document.getText();
    // It reads in the charset that the build names for the sources, and only these letters are the same in all of them.
    try { if (/^\p{ASCII}*$/u.test(text) && fs.readFileSync(document.uri.fsPath, 'utf8').replace(/^\uFEFF/u, '') === text) return undefined; } catch { return undefined; } // News of its own tells of a file that is gone.
    copy.isOfDisk = false; copy.given = document.version;
    return tell(CHANGE, { textDocument: { uri: address, version: document.version }, contentChanges: [{ text }] });
  }
  return {
    open,
    middleware: {
      didOpen(document, next) { note(document); return next(document); },
      didChange(event, next) {
        const { document } = event, copy = copyOf(document);
        if (copy && (copy.isOfDisk || event.contentChanges.length >= MANY_PIECES)) { copy.isOfDisk = false; copy.given = document.version; copy.whole = { version: document.version, text: document.getText() }; }
        return next(event);
      },
      didSave(document, next) { const copy = copyOf(document), saved = next(document); if (copy) copy.isOfDisk = true; return Promise.all([saved, compare(addressFor(document), copy)]); },
      didClose(document, next) { copies.delete(addressFor(document)); return next(document); }
    },
    /** Goes around the hook for notifications. */
    told: hook => async (type, send, params) => {
      const method = type.method ?? type, address = params?.textDocument?.uri, copy = copies.get(address);
      if (method === CHANGE && copy) {
        const { version } = params.textDocument;
        if (copy.whole?.version === version) { params = { ...params, contentChanges: [{ text: copy.whole.text }] }; copy.whole = undefined; }
        // A piece that was on its way when the whole text was taken is in it.
        else if (version <= copy.given && params.contentChanges.some(change => change.range)) return;
      }
      // A document that is opened again for this message has its text already.
      const following = method === FILES ? [...copies].filter(([, item]) => item.isOfDisk) : [];
      await hook(type, send, params);
      if (!following.length) return;
      const news = new Set(params.changes.filter(item => item.type !== DELETED).map(item => placeOf(vscode.Uri.parse(item.uri))));
      const isTold = place => news.has(place) || path.dirname(place) !== place && isTold(path.dirname(place));
      await Promise.all(following.map(([own, item]) => isTold(placeOf(vscode.Uri.parse(own))) ? compare(own, item) : undefined));
    },
    /** The engine has taken in these projects: their folders as addresses. It goes on with a copy that it had before, or has none. A file that is gone waits until it is back. */
    async imported(folders) {
      const places = folders.map(folder => placeOf(vscode.Uri.parse(folder)).replace(/[\\/]+$/u, ''));
      for (const [address, copy] of [...copies]) {
        const place = placeOf(vscode.Uri.parse(address)); if (!isCurrent(address, copy) || copy.document.uri.scheme !== 'file' || !places.some(folder => isWithin(place, folder)) || !fs.existsSync(copy.document.uri.fsPath)) continue;
        await Promise.all([tell(CLOSE, { textDocument: { uri: address } }), open(copy.document)]);
      }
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

const COMMAND = 'workspace/executeCommand', IMPORT = 'java.project.changeImportedProjects', SETTINGS = 'workspace/didChangeConfiguration';
// The words of the engine: an update of the projects starts, something is done that has nothing to do with the projects, one of the two jobs
// broke off and says nothing more.
const UPDATE = /^Updating .*\bconfigurations?\b/u, ASIDE = /^(?:Publish Diagnostics|Validate documents|Searching|Background task)/u, BROKEN_OFF = /(?:^|\s|")(?:Applying the selected build files|Updating project configurations)/u;
/** What people read when the engine said nothing more in the middle of a change. */
const SILENT = 'The Java engine stopped responding and has to be restarted. Try again when it is ready.';
// A Gradle that is downloaded first is a long time without a word.
const isGradle = uris => uris.some(uri => { try { const place = fileURLToPath(uri); return /\.gradle(?:\.kts)?$/u.test(place) || ['build.gradle', 'build.gradle.kts', 'settings.gradle', 'settings.gradle.kts'].some(name => fs.existsSync(path.join(place, name))); } catch { return false; } });
const givenUp = () => Object.assign(Error('Request got cancelled'), { code: -32800 });
const patienceFor = uris => isGradle(uris) ? 600_000 : 120_000;
/**
 * The engine takes in a change of its projects, an import, a reload or a removal, with two jobs. The first holds the whole workspace and ends by
 * starting the second, the update. When two updates of earlier changes still run then, it waits for them, and they wait for the workspace: from
 * there on nothing about the projects is answered any more. A change is answered before even its first job begins, so three of them in a row,
 * one for each module, are enough for it when a pom.xml that was just saved keeps the engine busy.
 *
 * So a change goes out alone, whoever asks for it: the next one follows when the engine has said that the update of the last one is over. The
 * answer is held back as long, and who reads the projects then finds the new ones. Settings can start updates as well. They wait for the
 * change that is under way, and the next change waits for theirs.
 *
 * Should the engine get stuck all the same, nobody waits without end. When it says nothing about the projects for as long as `patience(uris)`
 * gives it, no change goes out any more and onSilence is called: with true when somebody still waits, who is told by the error. It is called
 * again whenever another change is asked for.
 * `settle` asks the engine for something small; when that is answered, all that it said before is here. `unfinished`: how long an update that
 * says nothing holds the next change up. `before`: what has to be done before a change goes out; it can answer what to call when that is over.
 */
function createProjectChanges({ settle, onSilence, before = () => {}, patience = patienceFor, unfinished = 20_000 }) {
  const checks = new Set();
  let last = Promise.resolve(), current, updates = 0, waiting = 0, heard = 0, isReporting = false, hasSettings = false, isStuck = false, end;
  const hear = () => { heard = Date.now(); for (const check of [...checks]) check(); };
  /** Answers true as soon as it is so, or false when the engine has said nothing for `longest`. */
  const until = (isSo, longest) => new Promise((resolve, reject) => {
    let timer; heard = Date.now();
    const finish = act => { clearTimeout(timer); checks.delete(check); act(); };
    const check = () => { if (end) finish(() => reject(end)); else if (isSo()) finish(() => resolve(true)); };
    // A computer that slept in between wakes with all of that time over, and the engine could say nothing either.
    const watch = () => { const now = Date.now(), rest = heard + longest - now; if (rest > 0) timer = setTimeout(() => { if (Date.now() - now - rest > 10_000) heard = Date.now(); watch(); }, rest); else finish(() => resolve(false)); };
    checks.add(check); watch(); check();
  });
  /** The answer to a request, once it is there and `isSo` holds. */
  async function through(sent, longest, isSo = () => true) {
    let answer, failure; sent.then(value => { answer = { value }; hear(); }, error => { failure = { error }; hear(); });
    if (!await until(() => failure || answer && isSo(), longest)) { isStuck = true; end = Error(SILENT); hear(); onSilence(waiting > 0); throw end; }
    if (failure) throw failure.error;
    return answer.value;
  }
  async function change(send, uris, token) {
    if (end) { if (isStuck) onSilence(true); throw end; }
    const own = current = { isSent: false, isUpdating: false, isBrokenOff: false }, longest = patience(uris);
    try {
      if (isReporting && hasSettings) { hasSettings = false; await through(settle().catch(() => {}), longest); }
      // An update that broke off does not say so, and a single one cannot hold up a change for good.
      if (!await until(() => !updates, unfinished)) updates = 0;
      if (token?.isCancellationRequested) throw givenUp();
      own.isSent = true;
      // An engine that doesn't report what it does can't be waited for.
      return await through(send(), longest, () => !isReporting || own.isBrokenOff || own.isUpdating && !updates);
    } finally { current = undefined; }
  }
  return {
    /** Goes around the way of a request to the engine. What went out can't be taken back: who gives up only waits no longer. */
    asked: next => (type, param, token) => {
      if ((type.method ?? type) !== COMMAND || param?.command !== IMPORT) return next(type, param, token);
      const run = last.then(() => end || before()).catch(() => {}).then(over => change(() => next(type, param), (param.arguments ?? []).flat(), token).finally(() => { if (typeof over === 'function') over(); })); let given;
      last = run.catch(() => {}); waiting++;
      return Promise.race([run, new Promise((_resolve, reject) => { given = token?.onCancellationRequested(() => reject(givenUp())); })]).finally(() => { waiting--; given?.dispose(); });
    },
    /** Settled as soon as the engine is through with every change that was asked for. */
    async settled() { for (let seen; seen !== last;) { seen = last; await seen; } },
    /** Goes around the hook for notifications. */
    told: hook => (type, send, params) => {
      if ((type.method ?? type) !== SETTINGS) return hook(type, send, params);
      const pass = () => { hasSettings = true; return hook(type, send, params); };
      if (!current) return pass();
      // Who sends them does not wait: the start of the engine, for which every request waits, stands behind them in one row (`serial` in index.js).
      last.then(pass).catch(() => {}); return Promise.resolve();
    },
    /** What the engine says of itself, of its jobs and in its log. */
    status({ type, message }) {
      if (type === 'Message' && UPDATE.test(message)) { isReporting = true; updates++; if (current?.isSent) current.isUpdating = true; }
      else if (type === 'ProjectStatus') updates = Math.max(0, updates - 1);
      hear();
    },
    progress({ task }) { isReporting = true; if (!ASIDE.test(task)) hear(); },
    noted(line) { if (current?.isSent && BROKEN_OFF.test(line)) { current.isBrokenOff = true; updates = 0; hear(); } },
    /** The engine is gone. */
    stop() { end ??= Object.assign(Error(JAVA.ended), { code: LOST_CONNECTION }); hear(); }
  };
}

const JAVA_FILE = /\.(?:java|kts?|groovy|gradle|jar)$|[\\/](?:pom\.xml|gradle\.properties|\.project|\.classpath|[^\\/.]+)$/iu;
// The folders that a build or a tool fills. Below src a package may have such a name.
const WRITTEN = ['target', 'build', 'out', 'bin', '.git', '.gradle', '.idea', 'node_modules'];
// The sources that annotation processors wrote are kept in mind for this project, by their folders.
const GENERATED = 'rocketbrain.java.generatedSources.v1', MOST_GENERATED = 200;
const hasSources = folder => { try { return fs.readdirSync(folder, { withFileTypes: true }).some(item => item.isDirectory() ? hasSources(path.join(folder, item.name)) : /\.java$/iu.test(item.name)); } catch { return false; } };
/**
 * What a build has to look at before the engine gets it. The library holds the news of the disk back until a quarter of a second went by
 * without more, and the engine does not build again for a file that it hears of just after a build. And the engine compares sources only:
 * where the compiled classes were deleted it finds nothing to do and writes none, or only those of a file that was saved since then. The same
 * goes for the sources that annotation processors wrote: once they are deleted only a build of everything writes them again.
 * projects: the projects as they were read last. `memory`: where the folders of such sources are kept, for one that is emptied while the
 * project is closed. `configured`: told the projects below a lombok.config that has changed, which counts only when all is compiled again.
 * `noticed`: when the editor has seen what was written just before the build was asked for;
 * `passedOn`: when the engine has heard of the last file; `longest`: files that keep coming hold no build up for longer.
 */
function createBuildStart(vscode, projects, { noticed = 150, passedOn = 350, longest = 3000, memory, configured, calm = 1000 } = {}) {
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
    if (configured && path.basename(file) === 'lombok.config' && !isInFolder(vscode.workspace, file, WRITTEN)) { configs.add(path.dirname(file)); clearTimeout(later); later = setTimeout(tellConfigured, calm); later.unref?.(); }
  });
  const configs = new Set(); let later;
  function tellConfigured() {
    const folders = [...configs]; configs.clear();
    const found = projects().filter(one => !one.buildOnly && folders.some(folder => contained(folder, one.root) || contained(one.root, folder))); if (found.length) configured(found);
  }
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
  /** The folders of generated sources that had files: they are looked at before each build, and a build of everything that does not fill one again ends that. */
  const filled = new Set(Array.isArray(memory?.get?.(GENERATED)) ? memory.get(GENERATED) : []);
  const keepFilled = change => { const was = JSON.stringify([...filled]); change(); if (JSON.stringify([...filled]) !== was) void Promise.resolve(memory?.update?.(GENERATED, [...filled].slice(-MOST_GENERATED))).catch(() => {}); };
  const generatedOf = ({ root, sourceRoots = [] }) => sourceRoots.filter(one => one.generated || root && isGeneratedFolder(root, one.path)).map(one => one.path);
  /** Asked for all of them, as each answer also keeps in mind what is there now. */
  const lacksGenerated = project => { let isLost = false; keepFilled(() => { for (const folder of generatedOf(project)) if (hasSources(folder)) filled.add(folder); else if (filled.has(folder)) isLost = true; }); return isLost; };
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
    /** The projects whose classes or generated sources are gone. With `uris` only these and those that they need. */
    uncompiled: uris => wantedOf(uris).filter(project => { const isLost = lacksGenerated(project); return isUncompiled(project) || isLost; }),
    /** Told after a build of everything, of the whole project or of these: 1 and 2 are the engine's answers for one that went through. */
    built(result, uris) {
      if ([1, 2, 'SUCCEED', 'WITH_ERROR'].includes(result)) for (const project of wantedOf(uris)) {
        for (const compiled of gone.values()) compiled.add(project.id);
        for (const [folder] of compiledRoots(project)) if (!fs.existsSync(folder)) absent.add(folder);
        keepFilled(() => { for (const folder of generatedOf(project)) if (hasSources(folder)) filled.add(folder); else filled.delete(folder); });
      }
      return result;
    },
    dispose() { clearTimeout(later); disk.dispose(); saves?.dispose(); }
  };
}

module.exports = { NOT_DONE, NOT_STARTED, addressesFor, askEditor, createBuildStart, createEngineTexts, createProjectChanges, failureTexts, hearEngines, missingEngine, noteAnswer, noteFailure, openedLinks, plainAnswers, quietClient, reopenWhenBack };
