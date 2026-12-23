'use strict';

const { OLD, hearDisk, isSkipped } = require('./disk-events');

// A feature that is asked again at every key looks for the same files and reads the same texts each time. What it found and read is kept
// here until something tells that it is another one.

const MOST_ASKED = 20, AT_ONCE = 20;
const isLocal = uri => uri?.scheme === 'file' && !uri.authority;
const fold = name => process.platform === 'linux' ? name : name.toLowerCase();
const keyOf = file => fold(file.replaceAll('\\', '/')), idOf = uri => fold(uri.toString());

/**
 * The files that findFiles(pattern, exclude(), most) gives, and what make(text, uri) makes of the text of each. named: tells by its name whether
 * a file can be one of them; skipped: the folders that `exclude` leaves out wherever they stand.
 * now() answers { uris, look, saved }: the list as it is now; look(uri) → { size, value() } of a file, of its document while it is open and else
 * of the disk; saved(uri) → the same of the disk. checkAll(): the next one looks for everything again, and reads what is another one.
 * isBrief: the list is wanted for one window only, so it lasts that long also where nobody tells of a change.
 * Any other list is looked over behind the answer once it is some seconds old, and so are the files: nobody tells of what lies below a linked
 * folder or is left out by files.watcherExclude, and the editor drops events when there are too many.
 */
function keepFiles(vscode, { pattern, named = /(?:)/u, skipped, exclude = () => `**/{${skipped}}/**`, most, make, isBrief = false, token }) {
  const { workspace } = vscode, read = new Map(), doubts = new Map(), unlisted = new Set();
  let list, checked, drafts = new WeakMap(), settled = Promise.resolve();
  const folders = () => (workspace.workspaceFolders ?? []).map(folder => folder.uri);
  function renew() { list = undefined; doubts.clear(); }

  /** A new, gone, changed or opened name. A folder is told without the files in it. */
  function hear(file, what) {
    if (!list && !read.size || what === 'opened' && !named.test(file) || isSkipped(folders().map(uri => uri.fsPath), file, skipped)) return;
    // A build tells of very many classes at once. None of them is a folder.
    const key = keyOf(file), inside = `${key}/`, isClass = /\.class$/iu.test(file);
    if (what !== 'opened' && !read.delete(key) && !isClass) for (const name of read.keys()) if (name.startsWith(inside)) read.delete(name);
    if (!list) return;
    if (named.test(file) && (what === 'new' || what === 'gone')) { renew(); return; }
    // The rest is no news for the list, unless it is a folder, or a file that was away for the moment in which the project was searched.
    if (list.keys?.has(key) || isClass) return;
    if (list.folders?.has(key)) renew();
    else if (what === 'gone' && list.keys) { if (doubts.get(key)?.file === file) doubts.delete(key); } // A new folder that is spelled in another way is told before the former one.
    else if (doubts.size < MOST_ASKED) doubts.set(key, { file, what }); else renew(); // To ask the disk about many costs more than a search.
  }
  /** Decides about the names that the events left open. */
  async function settle() {
    const own = list; if (!own || !doubts.size) return;
    try { await own.found; } catch { return; }
    if (list !== own) return;
    const asked = [...doubts]; doubts.clear();
    const isNews = async ([key, { file, what }]) => {
      if (own.keys.has(key)) return false; if (own.folders.has(key)) return true; if (what === 'gone') return false;
      let type; try { ({ type } = await workspace.fs.stat(vscode.Uri.file(file))); } catch { return false; }
      if (type & vscode.FileType.Directory) return true;
      // The search may pass a file by for its own reasons, so for one file it is made anew only once.
      if (!named.test(file) || own.isFull || unlisted.has(key)) return false;
      unlisted.add(key); return true;
    };
    if ((await Promise.all(asked.map(isNews))).includes(true) && list === own) renew();
  }

  function search() {
    const own = { at: Date.now(), found: (async () => {
      const uris = await workspace.findFiles(pattern, exclude(), most, token) ?? [];
      own.keys = new Set(uris.map(uri => keyOf(uri.fsPath))); own.folders = new Set(); own.isFull = uris.length >= most;
      for (const key of own.keys) for (let at = key.lastIndexOf('/'); at > 0 && !own.folders.has(key.slice(0, at)); at = key.lastIndexOf('/', at - 1)) own.folders.add(key.slice(0, at));
      for (const key of read.keys()) if (!own.keys.has(key)) read.delete(key);
      for (const key of unlisted) if (own.keys.has(key)) unlisted.delete(key);
      return uris;
    })() };
    own.found.catch(() => { if (list === own) renew(); });
    return own;
  }

  /** Looks for everything again and compares the files that were read with those on the disk. Until that is done the former list counts. */
  async function check() {
    const former = list, own = checked = search(), isWanted = () => checked === own && list === former;
    try {
      const uris = await own.found, known = uris.filter(uri => read.has(keyOf(uri.fsPath)));
      while (known.length && isWanted()) await Promise.all(known.splice(0, AT_ONCE).map(async uri => {
        const key = keyOf(uri.fsPath), last = read.get(key), before = await last?.file.catch(() => undefined), now = before && await lookAt(uri, last).catch(() => undefined);
        if (now !== before && read.get(key) === last) if (now) read.set(key, { file: Promise.resolve(now) }); else read.delete(key);
      }));
      if (isWanted()) list = own;
    } catch { former.at = own.at; } finally { if (checked === own) checked = undefined; }
  }

  async function lookAt(uri, last) {
    const { mtime, size } = await workspace.fs.stat(uri), before = await last?.file.catch(() => undefined), id = uri.toString();
    if (before && before.id === id && before.mtime === mtime && before.size === size) return before;
    let made;
    return { id, mtime, size, value() {
      if (!made) { made = Promise.resolve(workspace.fs.readFile(uri)).then(bytes => make(Buffer.from(bytes).toString('utf8'), uri)); made.catch(() => { made = undefined; }); }
      return made;
    } };
  }
  function saved(uri) {
    const key = keyOf(uri.fsPath), last = read.get(key);
    if (last && !last.isOld && disk.isWatching && !disk.isMissed(uri.fsPath)) return last.file;
    // It has its place before it is read: an event in the middle of the reading takes it away again.
    const own = { file: lookAt(uri, last) }; read.set(key, own);
    own.file.catch(() => { if (read.get(key) === own) read.delete(key); });
    return own.file;
  }
  function draftOf(document, uri) {
    const text = document.getText(), last = drafts.get(document);
    if (last?.text === text) return last;
    let made; const own = { text, size: text.length, value: async () => made ??= make(text, uri) };
    drafts.set(document, own); return own;
  }
  async function now() {
    await (settled = settled.then(settle));
    if (!isBrief && !disk.isWatching) renew();
    if (list && !isBrief && !checked && Date.now() - list.at >= OLD) void check();
    const uris = await (list ??= search()).found, open = new Map((workspace.textDocuments ?? []).map(document => [idOf(document.uri), document]));
    return { uris, saved, async look(uri) { const document = open.get(idOf(uri)); return document ? draftOf(document, uri) : saved(uri); } };
  }

  const heardOf = what => ({ uri }) => { if (isLocal(uri)) hear(uri.fsPath, what); };
  const disk = hearDisk(vscode, hear), subscriptions = [disk, workspace.onDidSaveTextDocument?.(heardOf('changed')), workspace.onDidOpenTextDocument?.(heardOf('opened')),
    workspace.onDidChangeWorkspaceFolders?.(() => { renew(); read.clear(); unlisted.clear(); drafts = new WeakMap(); }),
    workspace.onDidChangeConfiguration?.(event => { if (['files.exclude', 'search'].some(name => event.affectsConfiguration(name))) { renew(); unlisted.clear(); } })];
  return { now, checkAll() { renew(); for (const item of read.values()) item.isOld = true; }, dispose() { for (const item of subscriptions.splice(0)) item?.dispose(); renew(); read.clear(); } };
}

module.exports = { keepFiles };
