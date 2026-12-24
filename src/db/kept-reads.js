'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { hearDisk } = require('../disk-events');

const fold = file => process.platform === 'win32' ? path.resolve(file).toLowerCase() : path.resolve(file);
const isBelow = (folder, key) => key.startsWith(folder.endsWith(path.sep) ? folder : folder + path.sep);

/**
 * What was read from the folders and the files of the project, kept until the disk says that it is another one. Nobody tells of what lies
 * outside of the project (attached directories, scratches) or is left out by files.watcherExclude: a folder there is read each time, and a
 * file again when its time or size differs. `heard(file, what, isFolder)` is called after each event of hearDisk; isFolder: a folder that was
 * read before. leftOut: the names of the folders that nobody goes into.
 */
function keepReads(vscode, heard = () => {}, leftOut = []) {
  // The place stays when what was read is forgotten: an event names a folder alone, and it has to be known as one.
  const { workspace } = vscode, folders = new Map(), files = new Map();
  // Another map after everything was forgotten: a file that is looked at just then must not be put among what is read after it.
  let signed = new Map();
  const forgetEntries = key => { if (folders.has(key)) folders.set(key, undefined); }, forgetText = key => { if (files.has(key)) files.set(key, undefined); };
  function forgetFiles() { files.clear(); signed = new Map(); }
  function forget() { for (const key of folders.keys()) forgetEntries(key); forgetFiles(); }
  const disk = hearDisk(vscode, (file, what) => {
    const key = fold(file), isFolder = folders.has(key);
    // What goes and comes at once is told as changed: a folder can be a file now, and a file a folder, which only the files in it tell.
    if (what === 'changed' && !isFolder) forgetText(key); else { files.delete(key); forgetEntries(path.dirname(key)); }
    if (what === 'new' && !folders.has(path.dirname(key))) forgetEntries(path.dirname(path.dirname(key)));
    if (isFolder) {
      for (const inside of folders.keys()) if (inside === key || isBelow(key, inside)) forgetEntries(inside);
      for (const inside of files.keys()) if (isBelow(key, inside)) files.delete(inside);
    }
    heard(file, what, isFolder);
  });
  // The watcher tells of a save a moment later. A file that nobody read may be a new one.
  const subscriptions = [disk, workspace.onDidSaveTextDocument?.(document => {
    if (document?.uri?.scheme !== 'file') return;
    const key = fold(document.uri.fsPath);
    if (files.has(key)) forgetText(key); else forgetEntries(path.dirname(key));
  }), workspace.onDidChangeWorkspaceFolders?.(forget)];
  const isWatched = key => disk.isWatching && (workspace.workspaceFolders ?? []).some(({ uri }) => {
    const root = fold(uri.fsPath);
    return key === root || isBelow(root, key);
  });
  function keep(map, key, reading, failed) {
    map.set(key, reading);
    reading.catch(() => { if (map.get(key) === reading) failed(); });
    return reading;
  }
  return {
    /** What read() makes of the entries of a folder. */
    async folder(place, read) {
      const key = fold(place);
      return isWatched(key) && !disk.mayMiss(place, leftOut) ? folders.get(key) ?? keep(folders, key, read(), () => forgetEntries(key)) : read();
    },
    /** What read(await stat()) makes of a file. */
    async file(place, stat, read) {
      const key = fold(place);
      if (isWatched(key) && !disk.isMissed(place)) return files.get(key) ?? keep(files, key, stat().then(read), () => files.delete(key));
      const map = signed, about = await stat(), sign = [about.size, about.mtimeMs ?? about.mtime, about.ctimeMs ?? about.ctime, about.ino].join(), last = map.get(key);
      if (last?.sign === sign) return last.found;
      const next = { sign, found: read(about) };
      map.set(key, next);
      next.found.catch(() => { if (map.get(key) === next) map.delete(key); });
      return next.found;
    },
    /** Reads all of it anew. */
    forget,
    /** Reads the files anew, but not the folders. */
    forgetFiles,
    /** Reads one file and the folders it stands in anew, for somebody who saw that it is not as it was read. */
    forgetFile(place) {
      const key = fold(place); files.delete(key); signed.delete(key);
      for (let at = key, above; (above = path.dirname(at)) !== at; at = above) forgetEntries(above);
    },
    dispose() { for (const item of subscriptions) item?.dispose?.(); }
  };
}

/**
 * Finds the folders among new places, for those who count them by the files in them: a folder that comes with its files is told alone. A build
 * or Git tells of thousands of files at once, so only some are looked at at a time, and none whose `isWanted` says no by then.
 */
function folderLook(most = 20) {
  const places = []; let asked = 0;
  function next() {
    while (asked < most && places.length) {
      const { file, isWanted, found } = places.shift();
      if (!isWanted()) continue;
      asked++;
      void fs.lstat(file).then(about => { if (about.isDirectory() && isWanted()) found(); }, () => {}).finally(() => { asked--; next(); });
    }
  }
  return (file, isWanted, found) => { places.push({ file, isWanted, found }); next(); };
}

/** To be awaited between the files of a long list. What is kept is there without waiting, and thousands in one go would hold up the keys. */
function takingTurns(every = 100) {
  let done = 0;
  return () => ++done % every ? undefined : new Promise(resolve => { setImmediate(resolve); });
}

module.exports = { fold, folderLook, keepReads, takingTurns };
