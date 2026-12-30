'use strict';

const { isSkipped } = require('../disk-events');

// Rerun Automatically of the test runner, as IntelliJ IDEA 2026.3 has it: while the button is pressed, a change of any file of the project
// saves the files and runs the tests of that tab again, some seconds after the last change. It belongs to what was run: the button is still
// pressed in the tab of the next run, and in the one that comes after the tab was closed. Without a tab nothing is saved and nothing runs.

const SHOWN = 'rocketbrain.desktop.debug.autoTests', KEPT = 'rocketbrain.testRunner.auto.v1';
const DELAY = 3, MOST_DELAY = 10;
// Folders whose files no test is written in.
const LEFT_OUT = ['node_modules', '.git', '.gradle', '.idea', 'target', 'build', 'out', 'bin'];
// The mark of the Java compiler on what it cannot read as Java. Whatever else is wrong with the code comes out in the build.
const SYNTAX = 0x40000000;
const isUnreadable = ({ source, code }) => source === 'Java' && (Number(typeof code === 'object' && code ? code.value : code) & SYNTAX) !== 0;

// store: the results of the runs. isBusy: tests run or are looked for. start: runs the tests of a run again and ends with them.
// fail: tells the user what went wrong. second, again: how long a second is, and the time until the next look, for the tests.
function createAutoTests(vscode, { store, isBusy, start, memory, fail, second = 1000, again = 500 }) {
  const kept = new Map(), whileSaving = new Set();
  let disposed = false, isSaving = false;
  const keyOf = run => run.owner ? `configuration ${run.owner}` : `name ${run.title}`;
  const settings = () => { const { delay, status } = memory?.get?.(KEPT) ?? {}; return { delay: Number.isInteger(delay) && delay > 0 && delay <= MOST_DELAY ? delay : DELAY, status: status !== false }; };
  const active = () => [...kept.values()].filter(item => item.isOn && item.run);
  const tell = () => { if (!disposed) void Promise.resolve(vscode.commands.executeCommand(SHOWN, { runs: active().map(item => item.run), ...settings() })).catch(() => undefined); };
  const documents = () => vscode.workspace.textDocuments ?? [];
  const isUnsaved = uri => documents().some(document => document.isDirty && document.uri.toString() === uri);
  const drop = item => { clearTimeout(item.timer); item.timer = undefined; item.changed.clear(); };
  const wait = (item, time) => { clearTimeout(item.timer); item.timer = setTimeout(() => void go(item), time); };
  const cannotBeRead = uri => { const document = documents().find(one => one.uri.toString() === uri); return document?.languageId === 'java' && (vscode.languages.getDiagnostics(document.uri) ?? []).some(isUnreadable); };

  async function go(item) {
    item.timer = undefined;
    if (disposed || !item.isOn || !item.run) return;
    // The run that goes on is not cut off, and half a line is no reason to save. Whoever finishes it changes the file once more; the
    // look after a while is for a compiler that tells its opinion late.
    if (item.isStarting || isBusy() || [...item.changed].some(cannotBeRead)) { wait(item, again); return; }
    const run = store.detail(item.run); if (!run || !vscode.workspace.isTrusted) return;
    item.isStarting = true;
    try {
      item.changed.clear(); whileSaving.clear(); isSaving = true;
      try { await vscode.workspace.saveAll?.(false); } finally { isSaving = false; }
      // What the save itself writes into the files is part of it. What was typed meanwhile is not.
      for (const uri of whileSaving) if (isUnsaved(uri)) { item.changed.add(uri); wait(item, settings().delay * second); }
      await start(run);
    } catch (error) {
      // Typing on ends the preparations of a run. The next one is on its way then.
      if (!disposed && !item.timer) fail(error);
    } finally { item.isStarting = false; }
  }
  const listener = vscode.workspace.onDidChangeTextDocument?.(({ document, contentChanges }) => {
    const on = contentChanges.length ? active() : []; if (!on.length) return;
    const { uri } = document, folders = (vscode.workspace.workspaceFolders ?? []).map(folder => folder.uri.fsPath);
    if (uri.scheme !== 'file' || !vscode.workspace.getWorkspaceFolder(uri) || isSkipped(folders, uri.fsPath, LEFT_OUT)) return;
    if (isSaving) { whileSaving.add(uri.toString()); return; }
    for (const item of on) { item.changed.add(uri.toString()); wait(item, settings().delay * second); }
  });
  tell();

  return {
    /** A run has begun: its tab takes the place of the last one. Says whether it began by itself. */
    began(run) {
      const item = kept.get(keyOf(run)); if (!item) { tell(); return false; }
      item.run = run.id;
      // It has everything that was saved before it.
      if (![...item.changed].some(isUnsaved)) drop(item);
      tell(); return item.isOn && item.isStarting;
    },
    /** The tab of a run was closed. The one of an earlier run says nothing. */
    closed(id) { for (const item of kept.values()) if (item.run === id) { item.run = undefined; drop(item); tell(); } },
    /** on: presses or releases the button of a run, or without an id all that are pressed. delay, status: the rows of the More menu. */
    async set({ id, on, delay, status } = {}) {
      if (typeof on === 'boolean') {
        const run = id && store.detail(id); if (id && (!run || run.restored)) throw Error('This test run is no longer kept.');
        const key = run && keyOf(run); if (key && !kept.has(key)) kept.set(key, { changed: new Set() });
        for (const item of key ? [kept.get(key)] : active()) { item.isOn = on; if (run && on) item.run = id; if (!on) drop(item); }
      }
      if (delay !== undefined || status !== undefined) await memory?.update?.(KEPT, { ...settings(), ...delay !== undefined && { delay }, ...status !== undefined && { status: status === true } });
      tell(); return true;
    },
    dispose() { disposed = true; listener?.dispose(); for (const item of kept.values()) drop(item); kept.clear(); }
  };
}

module.exports = { createAutoTests, SHOWN, KEPT };
