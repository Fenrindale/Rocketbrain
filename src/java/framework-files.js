'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { hearDisk } = require('../disk-events');
const { contained } = require('../project-files');

// The models of Micronaut and Quarkus are made from the build files, the sources and the configuration files of a project. The editor asks
// for them at every key in a configuration file, so what was read for them is kept until the disk says that it is another one.

const fold = file => process.platform === 'linux' ? file : file.toLowerCase();
const plainLines = text => text.replace(/\r\n/g, '\n');

/** The disk for who has to know what is saved there at this moment: nothing is kept, and what stands in an editor does not count. */
const SAVED = { file: (_name, read) => read(), folder: (_name, _what, read) => read() };

/** The entries of a folder, `most` of them at the most, or nothing when there is no such folder. */
function readFolder(folder, most) {
  if (!fs.existsSync(folder)) return undefined;
  if (path.relative(folder, fs.realpathSync(folder))) return { isPhysical: false, entries: [] };
  const entries = [], handle = fs.opendirSync(folder);
  try { for (let entry; entries.length < most && (entry = handle.readSync()) !== null;) entries.push(entry); }
  finally { handle.closeSync(); }
  return { isPhysical: true, entries };
}

/**
 * Keeps the answers of the disk for the models of one framework. `now(root)` gives the disk below a project for one model:
 * `file(name, read)` answers what read() made of this file, an object with its `text` and the `bytes` of it, and `folder(name, what, read)`
 * what read() made of the entries of this folder and the texts of the files right in it. The same object comes back as long as nothing happened
 * there. Of an open document counts the text that it has now, saved or not.
 */
function keepFiles(vscode) {
  const { workspace } = vscode, files = new Map(), folders = new Map(), above = new Set(), drafts = new WeakMap();
  let disk, listeners = [];

  function forget() { files.clear(); folders.clear(); above.clear(); }
  function heard(file) {
    const place = fold(file);
    files.delete(place); folders.delete(path.dirname(place));
    // Of a folder that comes, goes or moves with its files only the folder itself is told.
    if (above.has(place)) for (const kept of [files, folders]) for (const name of kept.keys()) if (name === place || name.startsWith(place + path.sep)) kept.delete(name);
  }
  // Most projects are neither of the two: nobody listens before somebody asks.
  function listen() {
    if (disk) return;
    disk = hearDisk(vscode, heard);
    listeners = [workspace.onDidSaveTextDocument?.(({ uri }) => { if (uri.scheme === 'file') heard(uri.fsPath); }), workspace.onDidChangeWorkspaceFolders?.(forget)].filter(Boolean);
  }
  function answer(kept, key, folder, read) {
    let last = kept.get(key);
    if (!last) {
      try { last = { value: read() }; }
      // What the disk itself refuses may work a moment later. Everything else fails because of what stands in the files.
      catch (error) { if (error?.syscall) throw error; last = { error }; }
      kept.set(key, last);
      for (let at = folder; !above.has(at); at = path.dirname(at)) above.add(at);
    }
    if ('error' in last) throw last.error;
    return last.value;
  }
  function asOpen(document, saved) {
    const text = plainLines(document.getText()), last = drafts.get(document);
    if (text === plainLines(saved.text)) return saved;
    if (last?.saved === saved && last.draft.text === text) return last.draft;
    const draft = { ...saved, text, bytes: Buffer.byteLength(text) };
    drafts.set(document, { saved, draft });
    return draft;
  }

  function now(root) {
    listen();
    // The events name the files as the folders of the workspace are written. Of a project that is written in another way nothing would be told.
    // files.watcherExclude can leave out a file, and something in a folder.
    const isTold = disk.isWatching && (workspace.workspaceFolders ?? []).some(({ uri }) => uri.scheme === 'file' && contained(fold(uri.fsPath), fold(root)));
    const open = new Map(workspace.textDocuments.filter(document => !document.isClosed && document.uri.scheme === 'file').map(document => [fold(document.uri.fsPath), document]));
    return {
      file(name, read) {
        const key = fold(name), document = open.get(key), saved = isTold && !disk.isMissed(name) ? answer(files, key, path.dirname(key), read) : read();
        return document && saved ? asOpen(document, saved) : saved;
      },
      folder(name, what, read) {
        if (!isTold || disk.mayMiss(name)) return read();
        const key = fold(name);
        return answer(answer(folders, key, key, () => new Map()), what, key, read);
      }
    };
  }

  return { now, dispose() { disk?.dispose(); for (const item of listeners.splice(0)) item.dispose(); forget(); } };
}

module.exports = { SAVED, keepFiles, readFolder, plainLines };
