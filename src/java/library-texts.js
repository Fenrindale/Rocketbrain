'use strict';

// The texts of the libraries of a Java project, for the scopes All Places and Project and Libraries of Find in Files
// (docs/desktop-05850-search-scopes.md): the JAR files with the archives of their sources, and the sources of the JDK.
// A text opens as the class the Java engine knows, so that everything works in it; where the engine does not have it, as a text to read.
const fs = require('node:fs/promises');
const path = require('node:path');
const { Worker } = require('node:worker_threads');
const { textIn } = require('./library-search-worker');

const SCHEME = 'rocketbrain-library', MOST_TEXT = 2000, MOST_FOUND = 5000, MOST_WAIT = 4000;
const key = file => path.normalize(file).toLowerCase();
const exists = file => fs.stat(file).then(stat => stat.isFile(), () => false);

/** Where the sources of a JAR file are: beside it, as Maven keeps them, or in the folder of its version, as Gradle does. */
async function sourcesOf(jar) {
  const name = `${path.basename(jar).replace(/\.jar$/iu, '')}-sources.jar`, beside = path.join(path.dirname(jar), name); if (await exists(beside)) return beside;
  if (!/^[\da-f]{30,40}$/iu.test(path.basename(path.dirname(jar)))) return undefined;
  const version = path.dirname(path.dirname(jar));
  for (const folder of await fs.readdir(version).catch(() => [])) { const file = path.join(version, folder, name); if (await exists(file)) return file; }
  return undefined;
}
/** The archives to look in: [{ file, jar }], where `jar` is the library a sources archive belongs to, and { file, isJdk } for the JDK. */
async function archivesOf({ libraries, attached = {}, home }) {
  const found = new Map(), add = (file, more) => { if (!found.has(key(file))) found.set(key(file), { file, ...more }); }, own = new Map(Object.entries(attached).map(([jar, sources]) => [key(jar), sources]));
  for (const { path: jar } of libraries) {
    if (typeof jar !== 'string' || !/\.(?:jar|zip)$/iu.test(jar) || !await exists(jar)) continue;
    const sources = own.get(key(jar)) ?? await sourcesOf(jar); if (sources && await exists(sources)) add(sources, { jar }); add(jar, {});
  }
  for (const file of home ? [path.join(home, 'lib', 'src.zip'), path.join(home, 'src.zip')] : []) if (await exists(file)) { add(file, { isJdk: true }); break; }
  return [...found.values()];
}

/** The address of an entry and back. */
const addressOf = (vscode, file, entry) => vscode.Uri.from({ scheme: SCHEME, path: `/${file.replaceAll('\\', '/').replace(/^\//u, '')}!/${entry}` });
function placeOf(uri) {
  const [, file, entry] = /^\/(.+?\.(?:jar|zip))!\/(.+)$/iu.exec(uri.path) ?? []; if (!entry) throw Error('This is no text of a library.');
  return { file: path.normalize(process.platform === 'win32' ? file : `/${file}`), entry };
}

function createLibraryTexts(vscode, { libraries, attached = () => ({}), home = () => undefined, start = async () => {}, worker = path.join(__dirname, 'library-search-worker.js') }) {
  const running = new Map();
  const archives = () => archivesOf({ libraries: libraries(), attached: attached(), home: home() });
  function stop(id) { const own = running.get(id); running.delete(id); own?.(); }
  /** Finds a text: { places: [{ uri, line, column, endLine, endColumn, text, from, to }], more }. A search with the same id takes the place of the one before. */
  async function search({ id, text, regex = false, words = false, matchCase = false, include = [], exclude = [], limit = 100 } = {}) {
    const nothing = { places: [], more: false }; if (vscode.workspace.isTrusted === false || typeof text !== 'string' || !text || text.length > MOST_TEXT) return nothing;
    stop(id); let isOver = false, end = () => { isOver = true; }; running.set(id, () => end());
    const own = running.get(id), list = await archives(); if (isOver || !list.length) { if (running.get(id) === own) running.delete(id); return nothing; }
    const names = value => (Array.isArray(value) ? value : []).filter(name => typeof name === 'string').slice(0, 40), most = Math.min(MOST_FOUND, Math.max(1, Number(limit) || 1));
    const answer = await new Promise((resolve, reject) => {
      const thread = new Worker(worker, { workerData: { librarySearch: { archives: list.map(item => item.file), text, regex, words, matchCase, include: names(include), exclude: names(exclude), limit: most } } });
      const done = (settle, value) => { settle(value); void thread.terminate(); }; end = () => done(resolve, nothing);
      thread.on('message', message => message.error ? done(reject, Error(message.error)) : done(resolve, message.answer)); thread.on('error', error => done(reject, error)); thread.on('exit', () => resolve(nothing));
    }).finally(() => { if (running.get(id) === own) running.delete(id); });
    return { places: answer.places.map(({ archive, entry, ...place }) => ({ uri: addressOf(vscode, list[archive].file, entry).toString(), ...place })), more: answer.more };
  }

  /** The text of an address. Only the archives of the project are read. */
  async function textOf(uri) {
    const { file, entry } = placeOf(uri), archive = (await archives()).find(item => key(item.file) === key(file)); if (!archive) throw Error(`${path.basename(file)} is no library of this project any more.`);
    const text = textIn(archive.file, entry); if (text === undefined) throw Error(`${entry} is not in ${path.basename(file)} any more.`); return { archive, entry, text };
  }
  /** The class the Java engine has for an entry with Java sources, if its text is the same at that line. */
  async function classFor({ archive, entry, text }, line) {
    const parts = entry.replace(/\.java$/iu, '').split('/'), simple = parts.pop(); if (!/\.java$/iu.test(entry) || !(archive.jar || archive.isJdk) || /^(?:module|package)-info$/u.test(simple)) return undefined;
    // The sources of a JDK since 9 stand in a folder for each module.
    const module = archive.isJdk && parts[0]?.includes('.') ? parts.shift() : undefined, inPackage = parts.join('.'), holder = module ?? (archive.jar ? path.basename(archive.jar) : 'rt.jar');
    await start(); const wanted = text.split('\n')[line - 1]?.trimEnd();
    // The engine calls it by the file of its source when it has that, and by the one of its class otherwise.
    for (const symbol of await vscode.commands.executeCommand('vscode.executeWorkspaceSymbolProvider', simple) ?? []) {
      const uri = symbol?.location?.uri; if (symbol?.name !== simple || uri?.scheme !== 'jdt' || ![`/${holder}/${inPackage}/${simple}.class`, `/${holder}/${inPackage}/${simple}.java`].some(name => name.toLowerCase() === uri.path.toLowerCase())) continue;
      const document = await vscode.workspace.openTextDocument(uri); if (line <= document.lineCount && document.lineAt(line - 1).text.trimEnd() === wanted) return document;
    }
    return undefined;
  }
  /** Opens a place that was found. */
  async function open({ uri: address, line = 1, column = 1, endLine = line, endColumn = column, keep = false, beside = false } = {}) {
    const uri = vscode.Uri.parse(address), own = await textOf(uri); let timer;
    const known = await Promise.race([classFor(own, line).catch(() => undefined), new Promise(resolve => { timer = setTimeout(resolve, MOST_WAIT); })]); clearTimeout(timer);
    const selection = new vscode.Range(line - 1, column - 1, endLine - 1, endColumn - 1);
    await vscode.window.showTextDocument(known ?? await vscode.workspace.openTextDocument(uri), { preview: false, preserveFocus: keep, selection, ...beside ? { viewColumn: vscode.ViewColumn.Beside } : {} });
  }
  const provider = vscode.workspace.registerTextDocumentContentProvider(SCHEME, { provideTextDocumentContent: async uri => (await textOf(uri)).text });
  return { archives, open, search, stop, dispose() { for (const id of [...running.keys()]) stop(id); provider.dispose(); } };
}

module.exports = { SCHEME, addressOf, archivesOf, createLibraryTexts, placeOf, sourcesOf };
