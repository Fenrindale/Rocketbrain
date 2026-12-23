'use strict';

const path = require('node:path');
const { OLD, hearDisk } = require('../disk-events');

const OUTSIDE = ['node_modules', '.git', '.idea', 'target', 'build', '.gradle', '.vscode-test', 'test-output'];
const KINDS = {
  java: { pattern: '**/*.java', name: /\.java$/i, maximum: 2000 },
  properties: { pattern: '**/application*.{properties,yml,yaml}', name: /(?:^|\/)application[^/]*\.(?:properties|ya?ml)$/i, maximum: 300 }
};
const MAX_FILE = 1024 * 1024, MAX_ALL = 20 * 1024 * 1024, MAX_QUESTIONS = 20;
const fold = uri => process.platform === 'linux' ? uri.toString() : uri.toString().toLowerCase();

/**
 * The Java and application files the Spring model is made of, kept from one model to the next. The project is searched again only after a file
 * came, went or was renamed, and a file is read again only after it changed on disk. An open document counts as it is now.
 * Where not every change is told, as below a folder of files.watcherExclude and on a network share, the project is searched again and the
 * sizes and times of those files are compared after some seconds, when somebody asks.
 * `heard(certain)` is called when something happened to these files; `certain` is false where only the next reading can tell.
 */
function keepSources(vscode, heard) {
  const { workspace } = vscode, lists = new Map(Object.keys(KINDS).map(kind => [kind, { turn: 0, keys: new Set() }]));
  const records = new Map(), folders = new Set(), questions = new Map(), passedOver = new Set(), drafts = new WeakMap();
  // Each time the files are looked at again without an event has a number; what was found or read in it counts until the next one.
  let reading = false, look = 0, lookedAt = -Infinity;
  const kindOf = uri => Object.keys(KINDS).find(kind => KINDS[kind].name.test(uri.path));
  // The search leaves these folders out below a folder of the workspace.
  const leftOut = uri => { const root = workspace.getWorkspaceFolder(uri)?.uri.path; return root === undefined || uri.path.slice(root.length).split('/').some(name => OUTSIDE.includes(name)); };
  const mayBeFolder = uri => !/\.class$/i.test(uri.path);
  /** Whether the text of this document can be part of the model. */
  const concerns = uri => Boolean(kindOf(uri)) && !leftOut(uri);
  /** Whether this document is small enough for the model. */
  const fits = document => Buffer.byteLength(document.getText()) <= MAX_FILE;
  const openDocuments = () => new Map(workspace.textDocuments.map(document => [fold(document.uri), document]));
  /** Whether a file of the model may come, go or change without a word, and whether this one may change so. */
  const mayMiss = () => !watch.isWatching || (workspace.workspaceFolders || []).some(({ uri }) => watch.mayMiss(uri.fsPath, OUTSIDE));
  const isMissed = uri => !watch.isWatching || watch.isMissed(uri.fsPath);
  const mayBeOld = () => mayMiss() && Date.now() - lookedAt >= OLD;

  function renew(...kinds) { for (const kind of kinds) { const list = lists.get(kind); list.turn++; list.uris = undefined; } }
  function forgetText(key) { const record = records.get(key); if (record) { record.turn++; record.disk = undefined; } }
  function forget() {
    renew(...lists.keys()); passedOver.clear();
    for (const key of records.keys()) forgetText(key);
  }
  /** A folder of these files was moved, deleted or put in place of another: the events name the folder alone. */
  function replaced(folder) {
    for (const key of records.keys()) if (key.startsWith(folder + '/')) forgetText(key);
    renew(...lists.keys()); heard(true);
  }
  /** What the kept list says of a file on the disk. One it does not have is searched for once more: the search may pass it over for its own reasons. */
  function standing(kind, key) {
    const list = lists.get(kind);
    if (list.uris && !list.keys.has(key) && !passedOver.has(key)) { passedOver.add(key); renew(kind); }
    return !list.uris ? 'searched' : list.keys.has(key) ? 'listed' : 'passed over';
  }

  function came(uri) {
    if (leftOut(uri)) return;
    const key = fold(uri), kind = kindOf(uri);
    if (folders.has(key)) return replaced(key);
    if (kind) {
      forgetText(key);
      const list = lists.get(kind);
      if (!list.uris || !list.keys.has(key)) renew(kind);
      heard(true);
    } else if (mayBeFolder(uri)) {
      // It may have brought files along. To ask the disk about many of them costs more than one search.
      if (questions.size < MAX_QUESTIONS) questions.set(key, uri); else { questions.clear(); renew(...lists.keys()); }
      heard(false);
    }
  }
  function went(uri) {
    if (leftOut(uri)) return;
    const key = fold(uri), kind = kindOf(uri);
    questions.delete(key);
    if (folders.has(key)) return replaced(key);
    if (kind) { records.delete(key); passedOver.delete(key); renew(kind); heard(true); }
    else if (reading && mayBeFolder(uri)) { renew(...lists.keys()); heard(false); } // The search under way may have found files in it just before.
  }
  function changed(uri) {
    if (leftOut(uri)) return;
    const key = fold(uri), kind = kindOf(uri);
    if (folders.has(key)) return replaced(key);
    if (!kind) return;
    forgetText(key);
    const at = standing(kind, key);
    if (at === 'searched' || at === 'listed' && !openDocuments().has(key)) heard(true);
  }
  function saved({ uri }) {
    if (!concerns(uri)) return;
    forgetText(fold(uri));
    if (standing(kindOf(uri), fold(uri)) === 'searched') heard(true);
  }
  // An opened document may already differ from its file, a closed one gives its place back to the file.
  function opened(document) {
    if (concerns(document.uri) && (reading || records.get(fold(document.uri))?.file?.text !== document.getText())) heard(false);
  }
  function closed({ uri }) {
    const record = records.get(fold(uri));
    if (concerns(uri) && (reading || record && record.disk?.text !== record.file?.text)) heard(false);
  }

  async function answerQuestions() {
    const asked = [...lists.values()].some(list => list.uris) ? [...questions.values()] : [];
    questions.clear();
    const isFolder = async uri => { try { return Boolean((await workspace.fs.stat(uri)).type & vscode.FileType.Directory); } catch { return false; } };
    if ((await Promise.all(asked.map(isFolder))).includes(true)) renew(...lists.keys());
  }
  async function find(kind) {
    const list = lists.get(kind), { pattern, maximum } = KINDS[kind], known = list.uris, now = look;
    if (known && (list.look === now || !mayMiss())) return known;
    const { turn } = list, found = await workspace.findFiles(pattern, `**/{${OUTSIDE}}/**`, maximum + 1), keys = new Set(found.map(fold));
    // A search answers in any order. The same files keep theirs, so that they make the same model.
    const uris = known && found.length === known.length && known.every(uri => keys.has(fold(uri))) ? known : found;
    for (const key of keys) {
      let folder = key.slice(0, key.lastIndexOf('/'));
      while (folder && !folders.has(folder)) { folders.add(folder); folder = folder.slice(0, Math.max(0, folder.lastIndexOf('/'))); }
    }
    if (list.turn === turn) {
      Object.assign(list, { uris, keys, look: now });
      // No event names the files of a folder that went or moved. The next search does not find them, and their texts are let go.
      const open = openDocuments();
      for (const key of records.keys()) if (KINDS[kind].name.test(key) && !keys.has(key) && !open.has(key)) records.delete(key);
    }
    return uris;
  }
  /** The file of an open document as it is now. The same text gives the same object, so that it is parsed once. */
  function fileOf(document) {
    const uri = document.uri.toString(), text = document.getText(), same = file => file?.uri === uri && file.text === text;
    let file = drafts.get(document);
    if (!same(file)) { file = records.get(fold(document.uri))?.file; if (!same(file)) file = { uri, text }; drafts.set(document, file); }
    return file;
  }
  async function readKind(kind, roots = []) {
    const uris = await find(kind), { maximum } = KINDS[kind], open = openDocuments(), files = [], issues = [];
    const normalize = value => process.platform === 'win32' ? decodeURIComponent(value).toLowerCase() : decodeURIComponent(value);
    const allowed = roots.flatMap(root => path.isAbsolute(root) ? [vscode.Uri.file(root)] : (workspace.workspaceFolders || []).map(folder => vscode.Uri.joinPath(folder.uri, root)))
      .map(root => normalize(root.toString()).replace(/\/$/, '') + '/');
    let bytes = 0;
    if (uris.length > maximum) issues.push(`Spring index capped at ${maximum} matching files.`);
    for (const uri of uris.slice(0, maximum)) {
      try {
        const name = uri.toString(), key = fold(uri), document = open.get(key);
        if (roots.length && !allowed.some(root => normalize(name).startsWith(root))) continue;
        if (!records.has(key)) records.set(key, { turn: 0 });
        const record = records.get(key), { turn } = record;
        let disk = record.disk;
        if (!document && !(disk && (disk.look === look || !isMissed(uri)))) {
          const now = look, { size, mtime, ctime } = await workspace.fs.stat(uri), sign = mtime === undefined ? undefined : [size, mtime, ctime].join();
          if (disk && sign !== undefined && disk.sign === sign) disk.look = now; else disk = { size, sign, look: now };
          if (record.turn === turn) record.disk = disk;
        }
        const size = document ? Buffer.byteLength(document.getText()) : disk.size;
        if (size > MAX_FILE || bytes + size > MAX_ALL) { issues.push('Spring index omitted files above its size/total limits.'); continue; }
        bytes += size;
        if (!document) disk.text ??= Buffer.from(await workspace.fs.readFile(uri)).toString('utf8');
        const text = document ? document.getText() : disk.text;
        if (record.file?.uri !== name || record.file.text !== text) { const draft = document && fileOf(document); record.file = draft?.uri === name ? draft : { uri: name, text }; }
        files.push(record.file);
      } catch (error) { issues.push(`Could not read ${workspace.asRelativePath(uri)}: ${error.message}`); }
    }
    return { files, issues };
  }
  async function read(roots) {
    reading = true;
    const isLook = mayBeOld(); if (isLook) look++;
    try {
      await answerQuestions();
      const [java, properties] = await Promise.all([readKind('java'), readKind('properties', roots)]);
      // The seconds count from the end: who waited for a look that took longer than they are needs no other one.
      if (isLook) lookedAt = Date.now();
      return { java, properties };
    } finally { reading = false; }
  }

  // A folder that was moved or deleted is told by its own name only, never by the files in it.
  const watch = hearDisk(vscode, (file, what) => ({ new: came, gone: went, changed })[what](vscode.Uri.file(file)));
  const subscriptions = [watch, workspace.onDidSaveTextDocument?.(saved), workspace.onDidOpenTextDocument?.(opened), workspace.onDidCloseTextDocument?.(closed),
    workspace.onDidChangeWorkspaceFolders(() => { forget(); heard(true); }),
    workspace.onDidChangeConfiguration(event => { if (['files.exclude', 'search'].some(name => event.affectsConfiguration(name))) { forget(); heard(true); } })
  ].filter(Boolean);
  return { read, mayBeOld, fileOf, concerns, fits, forget, dispose() { for (const item of subscriptions) item.dispose(); } };
}

module.exports = { keepSources };
