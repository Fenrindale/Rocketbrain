'use strict';

// A Java file that is about one class is shown in the Project view with the name of the class alone
// (docs/desktop-04910-project-row-keys.md). The names are read once and again after a change of the file.

const fs = require('node:fs/promises');
const path = require('node:path');
const { onlyType } = require('./row-subject');

/** Larger files keep their name, and so does a file that isn't read in this time, until it is. */
const MOST = 2 * 1024 * 1024, SOON = 400, STEP = 250;

/** nameOf(uri) answers the name of the class or undefined. changed() is called when a row has to be drawn again. */
function createClassNames(vscode, changed, { read = fs, soon = SOON } = {}) {
  const known = new Map(), timers = new Map(); let isDisposed = false, late;
  const keyOf = uri => uri.toString(), opened = uri => vscode.workspace.textDocuments?.find(document => !document.isClosed && document.uri?.toString() === keyOf(uri));
  const nameIn = (text, file) => { try { return onlyType(text, file)?.name; } catch { return undefined; } };
  async function find(uri) {
    const document = opened(uri); if (document?.isDirty) return nameIn(document.getText(), uri.fsPath);
    const status = await read.stat(uri.fsPath).catch(() => undefined), stamp = status && `${status.mtimeMs}/${status.size}`, before = known.get(keyOf(uri));
    if (before && before.stamp === stamp) return before.name;
    const name = status && status.size <= MOST ? nameIn(await read.readFile(uri.fsPath, 'utf8').catch(() => ''), uri.fsPath) : undefined;
    known.set(keyOf(uri), { stamp, name }); return name;
  }
  async function nameOf(uri) {
    // A file whose name can't be that of a class is never read.
    if (!/^[\p{L}_$][\p{L}\p{N}_$]*\.java$/u.test(path.basename(uri.fsPath))) return undefined;
    let timer; const found = find(uri), first = await Promise.race([found.then(name => ({ name })), new Promise(resolve => { timer = setTimeout(resolve, soon); })]); clearTimeout(timer);
    if (first) { shown.set(keyOf(uri), first.name); return first.name; }
    void found.then(name => { if (name && !isDisposed) { shown.set(keyOf(uri), name); late ??= setTimeout(() => { late = undefined; if (!isDisposed) changed(); }, STEP); } });
    shown.set(keyOf(uri), undefined); return undefined;
  }
  const shown = new Map();
  // Only a change that gives the row another name draws the tree again.
  const edits = vscode.workspace.onDidChangeTextDocument?.(({ document }) => {
    const key = document?.uri?.toString?.(); if (!key || !shown.has(key)) return; clearTimeout(timers.get(key));
    timers.set(key, setTimeout(() => { timers.delete(key); if (!isDisposed && !document.isClosed && nameIn(document.getText(), document.uri.fsPath) !== shown.get(key)) changed(); }, STEP));
  });
  return { nameOf, dispose() { isDisposed = true; edits?.dispose(); clearTimeout(late); for (const timer of timers.values()) clearTimeout(timer); timers.clear(); known.clear(); shown.clear(); } };
}

module.exports = { createClassNames };
