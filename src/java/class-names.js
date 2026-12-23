'use strict';

// A Java file that is about one class is shown in the Project view with the name of the class alone
// (docs/desktop-04910-project-row-keys.md). A name is read once and again only after a change of the file was heard, or when the tree is
// read again (renew), for files whose changes are not heard.

const fs = require('node:fs/promises');
const path = require('node:path');
const { onlyType } = require('./row-subject');

/** Larger files keep their name, and so does a file that isn't read in this time, until it is. */
const MOST = 2 * 1024 * 1024, SOON = 400, STEP = 250;

/** nameOf(uri) answers the name of the class or undefined. changed(uris) is called when the rows of these files have to be drawn again. */
function createClassNames(vscode, changed, { read = fs, soon = SOON } = {}) {
  const known = new Map(), shown = new Map(), timers = new Map(), late = new Map(), { workspace } = vscode; let isDisposed = false, lateTimer, turn = 0;
  const keyOf = uri => uri.toString(), opened = uri => workspace.textDocuments?.find(document => !document.isClosed && document.uri?.toString() === keyOf(uri));
  const nameIn = (text, file) => { try { return onlyType(text, file)?.name; } catch { return undefined; } };
  const watcher = workspace.createFileSystemWatcher?.('**/*.java');
  async function find(uri) {
    const key = keyOf(uri), document = opened(uri); if (document?.isDirty) return nameIn(document.getText(), uri.fsPath);
    const before = known.get(key), asked = turn; if (before?.isCurrent) return before.name;
    const status = await read.stat(uri.fsPath).catch(() => undefined), stamp = status && `${status.mtimeMs}/${status.size}`;
    // Only where the disk is watched a name stays without another look at the file, and not when a change came while it was read.
    const keep = name => { known.set(key, { stamp, name, isCurrent: Boolean(watcher) && asked === turn }); return name; };
    if (before && before.stamp === stamp) return keep(before.name);
    return keep(status && status.size <= MOST ? nameIn(await read.readFile(uri.fsPath, 'utf8').catch(() => ''), uri.fsPath) : undefined);
  }
  async function nameOf(uri) {
    // A file whose name can't be that of a class is never read.
    if (!/^[\p{L}_$][\p{L}\p{N}_$]*\.java$/u.test(path.basename(uri.fsPath))) return undefined;
    let timer; const found = find(uri), first = await Promise.race([found.then(name => ({ name })), new Promise(resolve => { timer = setTimeout(resolve, soon); })]); clearTimeout(timer);
    if (first) { shown.set(keyOf(uri), first.name); return first.name; }
    void found.then(name => {
      if (!name || isDisposed) return; shown.set(keyOf(uri), name); late.set(keyOf(uri), uri);
      lateTimer ??= setTimeout(() => { lateTimer = undefined; const uris = [...late.values()]; late.clear(); if (!isDisposed) changed(uris); }, STEP);
    });
    shown.set(keyOf(uri), undefined); return undefined;
  }
  // Only a change that gives the row another name draws it again.
  const look = (uri, name) => {
    const key = keyOf(uri); if (isDisposed || !shown.has(key)) return; clearTimeout(timers.get(key));
    timers.set(key, setTimeout(async () => { timers.delete(key); const next = await name(); if (!isDisposed && shown.has(key) && next !== shown.get(key)) changed([uri]); }, STEP));
  };
  const renew = () => { turn++; for (const own of known.values()) own.isCurrent = false; };
  const forget = uri => { turn++; const key = keyOf(uri), before = known.get(key); if (before) before.isCurrent = false; };
  const onDisk = uri => { forget(uri); look(uri, () => find(uri)); };
  const subscriptions = [watcher, watcher?.onDidChange?.(onDisk), watcher?.onDidCreate?.(onDisk), watcher?.onDidDelete?.(uri => { forget(uri); known.delete(keyOf(uri)); shown.delete(keyOf(uri)); }),
    workspace.onDidChangeTextDocument?.(({ document }) => { const { uri } = document ?? {}; if (uri?.toString) look(uri, () => document.isClosed ? find(uri) : nameIn(document.getText(), uri.fsPath)); }),
    // The disk is heard a moment after a save; a text closed without one leaves the name of the file as it is.
    workspace.onDidSaveTextDocument?.(({ uri }) => forget(uri)), workspace.onDidCloseTextDocument?.(({ uri }) => look(uri, () => find(uri)))];
  return { nameOf, renew, dispose() { isDisposed = true; for (const item of subscriptions) item?.dispose?.(); clearTimeout(lateTimer); for (const timer of timers.values()) clearTimeout(timer); for (const map of [timers, known, shown, late]) map.clear(); } };
}

module.exports = { createClassNames };
