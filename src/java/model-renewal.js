'use strict';

const { hearDisk, isWithin } = require('../disk-events');
const { contained } = require('../project-files');

// Keeps the model of the Java projects as the disk and the Java engine have them. It is read anew when a source file or a folder came or
// went, when a saved file stands in another package and when a build file changed, once the disk is quiet, and when the engine says that it
// has taken something in. Typing does none of this.

const SOURCE = /\.(?:java|kt|groovy)$/iu;
const BUILD_FILE = /[\\/](?:pom\.xml|(?:build|settings)\.gradle(?:\.kts)?|gradle\.properties|\.project|\.classpath)$/iu;
const MODULE_FILE = /[\\/](?:[^\\/]+\.iml|\.idea[\\/](?:misc|modules|libraries[\\/][^\\/]+)\.xml)$/iu;
// What may be a folder: of a folder that comes or goes with its files only the folder itself is told.
const FOLDER = /[\\/][^\\/.]+$/iu, ENGINE_FILE = /[\\/]\.(?:project|classpath)$/iu;
// A build tells of very many of these at once, and none of them is a folder.
const CLASS = /\.class$/iu;
const OTHERS = ['.git', '.gradle', '.metadata', '.settings', 'node_modules'];

const touches = (root, file) => contained(root, file) || contained(file, root);

/**
 * projects: the projects as they were read last; canRead: whether the engine can answer now; read: reads them anew; packageIn: the package
 * of a source file with this text; packageMoved: whether a saved source file stands in another package than before, or was never read;
 * fileKey: one name for every way to write a path; placeOf: the file as the model names it; isBusy: whether a reading failed only because the
 * engine did not answer in time. The engine takes in a changed module file, or the first file of a folder without projects, only a while
 * later. It says so then (engineSays); if it doesn't, the projects are read once more after `later` ms. A project whose folder went and came
 * back is not looked for again by every import: bringBack(roots) is asked with the ones that are still missing after a reading, and answers
 * with those that the engine now takes in, or with nothing when it can't be asked at the moment.
 */
function createModelRenewal(vscode, { projects, canRead, read, packageIn, packageMoved, fileKey, placeOf = file => file, isBusy = () => false, bringBack = async () => [], note = () => {}, quiet = 1000, longest = 5000, later = 5000, retries = [10000, 20000, 40000] }) {
  const used = new Map();
  let timer, afterwards, since = 0, isOwed = false, checks = Promise.resolve(), disposed = false;
  // Whether an import is under way, whether the engine's word leads to the next reading, how many of those in a row showed nothing new and
  // when the last one was, and how many readings in a row the engine did not answer in time.
  let isImporting = false, isByEngine = false, vain = 0, vainAt = 0, failed = 0;
  function soon() {
    if (disposed) return;
    since ||= Date.now(); clearTimeout(timer);
    timer = setTimeout(renew, Math.max(0, Math.min(quiet, since + longest - Date.now()))); timer.unref?.();
  }
  function after(time) {
    if (disposed) return;
    clearTimeout(afterwards); afterwards = setTimeout(soon, time); afterwards.unref?.();
  }
  async function renew() {
    timer = undefined; since = 0; isOwed = true;
    // An engine that is starting has its projects read when it is ready.
    if (disposed || !canRead()) return;
    const before = projects(), wasByEngine = isByEngine; isByEngine = false;
    try { await read(); isOwed = false; failed = 0; vain = wasByEngine && projects() === before ? vain + 1 : 0; vainAt = Date.now(); await askForReturned(); }
    catch (error) {
      note(error);
      // After an import the engine builds the projects, and answers only when it is through.
      if (isBusy(error) && failed < retries.length) after(retries[failed++]); else failed = 0;
    }
  }
  const isInSources = file => projects().some(project => (project.sourceRoots ?? []).some(root => !root.unavailable && touches(root.path, file)));
  async function check(file) {
    // Once the projects are going to be read, no single file has to be looked at. A file beside the source folders is in no package.
    if (disposed || timer || projects().some(project => contained(project.root, file)) && !isInSources(file)) return;
    if (isOwed || await packageMoved(file)) soon();
  }
  // The roots of all projects so far, and those that left the model. When the folder of one of these comes back, only the folder is told, or
  // one around it, and no project that is left has to do with it.
  // The folders of projects that came, also of those that the model still has: the engine may let go of them only now.
  const roots = new Map(), returned = new Map(); let last, away = [];
  function remember() {
    const now = projects(); if (now === last) return;
    const here = new Set(now.map(({ root }) => { const key = fileKey(root); roots.set(key, root); return key; }));
    last = now; away = [...roots].filter(([key]) => !here.has(key));
  }
  function isBack(file) {
    for (const [key, root] of roots) if (contained(file, root)) returned.set(key, { root, until: Date.now() + longest + later });
    const back = away.filter(([, root]) => touches(root, file)); if (!back.length) return false;
    for (const [key] of back) roots.delete(key);
    away = away.filter(item => !back.includes(item)); return true;
  }
  async function askForReturned() {
    // The end of an import leads to the next reading.
    if (!returned.size || isImporting) return;
    const here = new Set(projects().map(({ root }) => fileKey(root))), missing = [];
    for (const [key, { root, until }] of returned) if (!here.has(key)) missing.push(root); else if (Date.now() > until) returned.delete(key);
    if (!missing.length) return;
    // Once for each return: a project that its build no longer names stays away.
    const asked = await bringBack(missing); for (const root of asked ?? []) returned.delete(fileKey(root));
    if (!asked || asked.length) after(later);
  }
  const disk = hearDisk(vscode, (seen, what) => {
    if (CLASS.test(seen)) return;
    remember();
    const file = placeOf(seen), isModule = MODULE_FILE.test(file), isBuild = isModule || BUILD_FILE.test(file), isSource = SOURCE.test(file), isSaved = what === 'changed';
    if (isWithin(vscode.workspace, seen, OTHERS) || !isBuild && !isSource && isSaved) return;
    if (isSaved && isSource) { checks = checks.then(() => check(file)).catch(note); return; }
    // Also when they are going to be read anyway: the engine may take it in only after that.
    if (what === 'new' && isBack(file)) { soon(); after(later); return; }
    if (!isBuild && !isSource && (timer || !(projects().some(project => touches(project.root, file)) && (FOLDER.test(file) || isInSources(file))))) return;
    soon();
    if (isModule || ENGINE_FILE.test(file) || !projects().length) after(later);
  });

  // The text of a changed document counted when the projects were read. Once it is saved, taken back or closed, the file counts again. Only
  // another package makes a difference: who types on and saves now and then must not have the projects read each time.
  function settled(document, isClosed = false) {
    if (!used.size || document.uri?.scheme !== 'file') return;
    const file = placeOf(document.uri.fsPath), key = fileKey(file), text = used.get(key);
    if (used.delete(key) && (isClosed || packageIn(file, text) !== packageIn(file, document.getText()))) soon();
  }
  const listeners = [vscode.workspace.onDidChangeTextDocument?.(({ document }) => { if (!document.isDirty) settled(document); }), vscode.workspace.onDidCloseTextDocument?.(document => settled(document, true))];

  return {
    soon,
    /** An import or a reload is asked for. The engine changes many classpaths one after the other then, and says 'done' at the end. */
    importStarts() { isImporting = true; },
    /**
     * The engine has another classpath ('changed'), or is through with an import or a reload ('done').
     * No reading makes the engine say so, as far as is known. Should one ever do it, there must be no quick circle: as long as the projects
     * stay the same, the time to the next reading grows.
     */
    engineSays(what) {
      clearTimeout(afterwards); isByEngine = true;
      if (what === 'done') isImporting = false;
      const pause = vain ? vainAt + Math.min(quiet * 2 ** vain, 30000) - Date.now() : 0;
      if (isImporting) after(later); else if (pause > quiet) after(pause - quiet); else soon();
    },
    /** For one reading of the projects: answers the text of a file that is changed in an editor and not saved. */
    openText() {
      const open = new Map((vscode.workspace.textDocuments ?? []).filter(item => item.isDirty && item.uri?.scheme === 'file').map(item => [fileKey(placeOf(item.uri.fsPath)), item]));
      return file => {
        const key = fileKey(file), document = open.get(key); if (!document || document.isClosed) return undefined;
        const text = document.getText(); used.set(key, text); return text;
      };
    },
    dispose() { disposed = true; clearTimeout(timer); clearTimeout(afterwards); disk.dispose(); for (const item of listeners.splice(0)) item?.dispose(); }
  };
}

module.exports = { createModelRenewal };
