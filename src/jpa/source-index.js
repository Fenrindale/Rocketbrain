'use strict';
const path = require('node:path');
const { OLD, hearDisk } = require('../disk-events');

const SKIPPED = ['node_modules', '.git', '.idea', 'target', 'build', 'bin', 'out', '.gradle', '.vscode-test', 'test-output'];
const EXCLUDE = `**/{${SKIPPED.join(',')}}/**`;
const MOST_JAVA = 2000, MOST_MAPPINGS = 40, MOST_FILE = 1024 * 1024, MOST_BYTES = 20 * 1024 * 1024, MOST_CHECKS = 20;
const JAVA = /\.java$/i, ORM = /\/META-INF\/orm\.xml$/i;
const idOf = uri => uri.toString(), fold = uri => idOf(uri).toLowerCase();

/**
 * The Java and ORM mapping files that the JPA model is made from. They are searched for once, and again only after a file came or went; a file is read
 * again only after it changed on disk, and an open document counts as it is now. A file whose text stayed the same stays the same object { uri, text }.
 * Where not every change is told, as below a folder of files.watcherExclude and on a network share, the project is searched again and the sizes and
 * times of those files are compared after some seconds, when somebody asks: `mayBeOld` says that it is time for it.
 * `mappingFiles` gives the setting of that name. `changed` is called when `read` may give something else than the last time.
 */
function createSourceIndex(vscode, { mappingFiles, changed }) {
  const { workspace } = vscode, watch = hearDisk(vscode, (file, what) => ({ new: appeared, gone: vanished, changed: altered })[what](vscode.Uri.file(file)));
  // Every event gets a number. What was found or read counts until a later event speaks of it, also when that event comes in the middle of the reading.
  // The looks without an event have numbers of their own: what no event would tell of counts for one of them only.
  let clock = 0, listsFrom = 0, textsFrom = 0, searching = 0, configured = new Set(), configuredUris = [], look = 0, lookedAt = -Infinity;
  const lists = {}, touched = new Map(), disk = new Map(), current = new Map(), checks = new Set(), asked = new Set();

  const isMissed = uri => !watch.isWatching || watch.isMissed(uri.fsPath);
  const mayMiss = () => !watch.isWatching || configuredUris.some(isMissed) || (workspace.workspaceFolders || []).some(({ uri }) => watch.mayMiss(uri.fsPath, SKIPPED));
  const mayBeOld = () => mayMiss() && Date.now() - lookedAt >= OLD;
  async function search(name, pattern, most) {
    const last = lists[name]?.at >= listsFrom ? lists[name] : undefined;
    if (last && (last.look === look || !mayMiss())) return last.uris;
    const at = clock, now = look; searching++;
    try {
      const found = await workspace.findFiles(pattern, EXCLUDE, most), keys = new Set(found.map(fold));
      // A search answers in any order. The same files keep theirs, so that they make the same model.
      const uris = last?.uris.length === found.length && last.uris.every(uri => keys.has(fold(uri))) ? last.uris : found;
      lists[name] = { at, look: now, uris, keys, full: uris.length >= most };
      return uris;
    } finally { searching--; }
  }
  async function onDisk(uri) {
    const kept = disk.get(idOf(uri)), last = kept && kept.at >= textsFrom && kept.at >= (touched.get(fold(uri)) || 0) ? kept : undefined;
    if (last && (last.look === look || !isMissed(uri))) return last;
    const at = clock, now = look, stat = await workspace.fs.stat(uri), sign = stat.mtime === undefined ? undefined : [stat.size, stat.mtime, stat.ctime].join();
    if (last && sign !== undefined && last.sign === sign) { last.look = now; return last; }
    const entry = { at, look: now, sign, size: stat.size, link: Boolean(vscode.FileType?.SymbolicLink && stat.type & vscode.FileType.SymbolicLink) };
    disk.set(idOf(uri), entry);
    return entry;
  }
  async function textOnDisk(uri, entry) { return entry.text ??= Buffer.from(await workspace.fs.readFile(uri)).toString('utf8'); }
  function fileWith(uri, text) {
    const last = current.get(idOf(uri)), file = last?.text === text ? last : { uri: idOf(uri), text };
    current.set(file.uri, file);
    return file;
  }
  /** The mapping files that the setting names, or nothing when it names none. */
  function configuredMappings() {
    const values = mappingFiles(), uris = [], issues = [];
    if (!Array.isArray(values) || !values.length) return;
    let complete = true;
    for (const value of values.slice(0, MOST_MAPPINGS)) {
      if (typeof value !== 'string' || !value.trim() || value.includes('\0') || /^\\\\/.test(value)) { issues.push({ message: 'An ORM mapping file setting is not a local workspace path.' }); complete = false; continue; }
      const candidates = path.isAbsolute(value) ? [vscode.Uri.file(value)] : (workspace.workspaceFolders || []).map(folder => vscode.Uri.file(path.resolve(folder.uri.fsPath, value)));
      for (const uri of candidates) if (uri.scheme === 'file' && workspace.getWorkspaceFolder(uri)) uris.push(uri); else { issues.push({ message: 'ORM mapping paths must stay inside a workspace folder.' }); complete = false; }
    }
    if (values.length > MOST_MAPPINGS) { issues.push({ message: 'ORM mapping file settings capped at 40 documents.' }); complete = false; }
    return { uris, issues, complete };
  }
  const listed = key => configured.has(key) || Object.values(lists).some(list => list.keys.has(key));
  function forgetUnlisted() { for (const kept of [touched, disk, current]) for (const id of kept.keys()) if (!listed(id.toLowerCase())) kept.delete(id); }

  async function read() {
    const isLook = mayBeOld(); if (isLook) look++;
    const files = [], mappings = [], issues = [], { java, mapping } = lists;
    let mappingFilesComplete = true, bytes = 0;
    const uris = await search('java', '**/*.java', MOST_JAVA + 1), settings = configuredMappings();
    let mappingUris = settings ? settings.uris : await search('mapping', '**/META-INF/orm.xml', MOST_MAPPINGS + 1);
    configuredUris = settings?.uris ?? []; configured = new Set(configuredUris.map(fold));
    if (java !== lists.java || mapping !== lists.mapping) forgetUnlisted();
    const open = new Map(workspace.textDocuments.map(document => [idOf(document.uri), document]));
    if (uris.length > MOST_JAVA) issues.push({ message: 'JPA source index capped at 2000 Java files.' });
    for (const uri of uris.slice(0, MOST_JAVA)) {
      try {
        const text = open.get(idOf(uri))?.getText(), entry = text === undefined ? await onDisk(uri) : { size: Buffer.byteLength(text, 'utf8'), text };
        if (entry.size > MOST_FILE || bytes + entry.size > MOST_BYTES) { issues.push({ uri: idOf(uri), message: 'A source file exceeded JPA index size limits and was omitted.' }); continue; }
        files.push(fileWith(uri, await textOnDisk(uri, entry))); bytes += entry.size;
      } catch { issues.push({ uri: idOf(uri), message: 'A JPA source file could not be read.' }); }
    }
    if (settings) { issues.push(...settings.issues); mappingFilesComplete = settings.complete; }
    mappingUris = [...new Map(mappingUris.map(uri => [idOf(uri), uri])).values()];
    if (mappingUris.length > MOST_MAPPINGS) { issues.push({ message: 'ORM mapping file index capped at 40 documents.' }); mappingFilesComplete = false; }
    for (const uri of mappingUris.slice(0, MOST_MAPPINGS)) {
      try {
        const text = open.get(idOf(uri))?.getText(), entry = await onDisk(uri), size = text === undefined ? entry.size : Buffer.byteLength(text, 'utf8');
        if (size > MOST_FILE || bytes + size > MOST_BYTES || entry.link) throw new Error('ORM XML size or local file limit exceeded.');
        mappings.push(fileWith(uri, text ?? await textOnDisk(uri, entry))); bytes += size;
      } catch { issues.push({ uri: idOf(uri), message: 'An ORM XML file could not be indexed; annotation defaults may be overridden.' }); mappingFilesComplete = false; }
    }
    // The seconds count from the end: who waited for a look that took longer than they are needs no other one.
    if (isLook) lookedAt = Date.now();
    return { files, mappingFiles: mappings, mappingFilesComplete, issues };
  }

  const isSource = uri => JAVA.test(idOf(uri)) || ORM.test(idOf(uri)) || configured.has(fold(uri));
  const isOpen = uri => workspace.textDocuments.some(document => idOf(document.uri) === idOf(uri));
  /** A place that the searches leave out: outside of the workspace, or in a folder of build results and the like. */
  function leftOut(uri) {
    if (configured.has(fold(uri))) return false;
    const folder = workspace.getWorkspaceFolder(uri);
    return !folder || idOf(uri).slice(idOf(folder.uri).length).split('/').some(part => SKIPPED.includes(part));
  }
  function touch(uri) { touched.set(fold(uri), ++clock); }
  function sourceCameOrWent(uri) { touch(uri); listsFrom = clock; changed(); }
  function sourcesIn(folder) {
    const start = fold(folder) + '/', inside = [];
    for (const keys of [configured, ...Object.values(lists).map(list => list.keys)]) for (const key of keys) if (key.startsWith(start)) inside.push(key);
    return inside;
  }
  /** Whether files of the model were in that folder. While a search is under way it may have seen some that are not listed yet. */
  const hadSources = folder => searching > 0 || sourcesIn(folder).length > 0;
  /** One event stands for all the files of a folder. */
  function folderCameOrWent(uri) { listsFrom = ++clock; for (const key of sourcesIn(uri)) touched.set(key, clock); changed(); }
  function check(run) { const work = run().finally(() => checks.delete(work)); checks.add(work); }
  function appeared(uri) {
    if (leftOut(uri)) return;
    if (isSource(uri)) { sourceCameOrWent(uri); return; }
    // It may be a folder with files in it. Asking the disk about very many at a time would take longer than one search.
    if (checks.size >= MOST_CHECKS) folderCameOrWent(uri);
    else check(async () => { try { if ((await workspace.fs.stat(uri)).type & vscode.FileType.Directory) folderCameOrWent(uri); } catch { /* It is gone again. */ } });
  }
  function vanished(uri) {
    if (leftOut(uri)) return;
    if (isSource(uri)) sourceCameOrWent(uri); else if (hadSources(uri)) folderCameOrWent(uri);
  }
  function altered(uri) {
    if (leftOut(uri)) return;
    // A folder that was exchanged for another within one moment is told as a change of the folder.
    if (!isSource(uri)) { if (hadSources(uri)) folderCameOrWent(uri); return; }
    // The text of an open document is the one that counts, and its own events tell when that changes.
    touch(uri); if (!isOpen(uri)) changed();
  }
  const concerns = document => document.uri.scheme === 'file' && isSource(document.uri) && !leftOut(document.uri);
  function opened(document) {
    const { uri } = document, key = fold(uri), list = JAVA.test(key) ? lists.java : lists.mapping;
    if (!list || !concerns(document)) return;
    // An open document may start with text that was never saved, and a new file is often opened before the watcher tells of it.
    if (listed(key)) { if (current.get(idOf(uri))?.text !== document.getText()) changed(); }
    else if (!list.full && !asked.has(key)) { asked.add(key); sourceCameOrWent(uri); }
  }
  function saved(document) { if (concerns(document)) { touch(document.uri); opened(document); } }
  function closed(document) {
    if (!concerns(document) || !listed(fold(document.uri))) return;
    // From now on the file on disk counts, and it is another one when the edits of the document were thrown away.
    const { uri } = document, text = document.getText();
    check(async () => { let same = false; try { same = await textOnDisk(uri, await onDisk(uri)) === text; } catch { /* Told as unreadable by the next reading. */ } if (!same) changed(); });
  }
  function renew() { listsFrom = textsFrom = ++clock; asked.clear(); }

  const subscriptions = [watch,
    workspace.onDidChangeWorkspaceFolders(() => { renew(); changed(); }),
    workspace.onDidOpenTextDocument?.(opened), workspace.onDidSaveTextDocument?.(saved), workspace.onDidCloseTextDocument?.(closed)].filter(Boolean);
  return {
    read, renew, mayBeOld,
    /** What an event left to find out, so that the next answer already counts with it. */
    pending: () => checks.size ? Promise.all(checks) : undefined,
    /** An open Java file as the model reads it, or nothing when it is too long for the model. */
    javaFile(document) { const text = document.getText(); return text.length > MOST_FILE ? undefined : fileWith(document.uri, text); },
    isJava: uri => JAVA.test(idOf(uri)),
    isMapping(uri) { const settings = configuredMappings(); return settings ? settings.uris.some(item => idOf(item) === idOf(uri)) : ORM.test(idOf(uri)); },
    dispose() { for (const item of subscriptions) item.dispose(); }
  };
}

module.exports = { createSourceIndex };
