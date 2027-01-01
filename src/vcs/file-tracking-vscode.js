'use strict';

// What Git is told of files that are made, moved and deleted in Rocketbrain (Settings > Version Control > Confirmation;
// docs/desktop-04990-git-and-execute.md, docs/desktop-05860-rename-and-delete.md). A new file is asked about, added or left alone. A file Git
// knows stays the same file for it when it gets another name or place, and leaves the index when it is deleted. Files that other programs make
// are added only where new files are added without a question, and when that is wanted for them too.

const fs = require('node:fs/promises');
const path = require('node:path');
const { createActions } = require('./git-log-actions');
const { onCreated } = require('../made-files');

const SECTION = 'rocketbrain.vcs.confirm', QUESTION = 'rocketbrain.desktop.question', MOST_SHOWN = 8, MOST_FILES = 2000, AT_ONCE = 200, REST = 5, BUSY_TURNS = 12;
const parts = text => text.split('\0').filter(Boolean);

function registerFileTracking(vscode, { delay = 200, actions = createActions(), note = () => {} } = {}) {
  const subscriptions = [], waiting = new Map(), leaving = new Map(), strange = new Map(), removed = new Set(); let timer, leavingTimer, strangeTimer, watcher, last = Promise.resolve(), disposed = false;
  const isUsable = () => !disposed && vscode.workspace.isTrusted !== false && (vscode.workspace.workspaceFolders ?? []).length > 0;
  const isLocal = uri => uri?.scheme === 'file' && !uri.authority && !/[\\/]\.git(?:[\\/]|$)/iu.test(uri.fsPath);
  // One thing after the other: a question may stand while the next files are made.
  const next = work => { last = last.then(() => isUsable() ? work() : undefined).catch(note); return last; };
  // Another Git program, as the one that shows the states of the files, holds the index for a moment when it has changed. Nothing is done then.
  async function run(root, args, options) {
    for (let turn = 1; ; turn++) try { return await actions.git(root, ['--literal-pathspecs', ...args], { quiet: true, ...options }); } catch (error) { if (turn > BUSY_TURNS || disposed || !/index\.lock/u.test(error.message)) throw error; await new Promise(resolve => setTimeout(resolve, turn * 50)); }
  }
  /** The repository a file of the project belongs to, and its name there. The folder may be gone with the file. */
  function finder() {
    const folders = new Map();
    const rootOf = async folder => {
      let there = folder; while (!await fs.stat(there).then(about => about.isDirectory(), () => false)) { const up = path.dirname(there); if (up === there) return undefined; there = up; }
      const { out } = await actions.git(there, ['rev-parse', '--show-toplevel'], { quiet: true, allow: [128] }); return out.trim() ? { root: path.resolve(out.trim()), real: path.join(await fs.realpath(there), path.relative(there, folder)) } : undefined;
    };
    return async uri => {
      if (!vscode.workspace.getWorkspaceFolder?.(uri)) return undefined; const folder = path.dirname(uri.fsPath); if (!folders.has(folder)) folders.set(folder, rootOf(folder).catch(() => undefined));
      const at = await folders.get(folder), name = at && path.relative(at.root, path.join(at.real, path.basename(uri.fsPath))).split(path.sep).join('/'); return name && !name.startsWith('../') && !path.isAbsolute(name) ? { root: at.root, name } : undefined;
    };
  }
  async function add(root, names) { for (let at = 0; at < names.length; at += AT_ONCE) await run(root, ['add', '--', ...names.slice(at, at + AT_ONCE)]); }

  /** The names of files in their repositories: Map of root to names. */
  async function placed(files) { const find = finder(), roots = new Map(); for (const uri of files) { const at = await find(uri); if (at) roots.set(at.root, [...roots.get(at.root) ?? [], at.name]); } return roots; }
  const keyOf = (root, name) => path.join(root, name).toLowerCase();

  async function created() {
    const files = [...waiting.values()], section = vscode.workspace.getConfiguration(SECTION), choice = section.get('created', 'ask'); waiting.clear(); if (choice === 'none' && !removed.size) return;
    // What Git ignores or knows already is no question. A folder stands for the files in it.
    const found = []; for (const [root, names] of await placed(files)) {
      const { out } = await run(root, ['ls-files', '-z', '--others', '--exclude-standard', '--', ...names]); let unknown = parts(out).slice(0, MOST_FILES);
      // A file that was taken out of the index when it was deleted goes back with it: the deletion was undone.
      const back = unknown.filter(name => removed.delete(keyOf(root, name))); if (back.length) { unknown = unknown.filter(name => !back.includes(name)); await add(root, back); }
      if (unknown.length && choice !== 'none') found.push({ root, names: unknown });
    }
    const all = found.flatMap(({ root, names }) => names.map(name => path.join(root, name))); if (!all.length) return;
    if (choice !== 'silent') {
      const isOne = all.length === 1, answer = await vscode.commands.executeCommand(QUESTION, { title: isOne ? 'Add File to Git' : 'Add Files to Git', ok: 'Add', cancel: 'Cancel', again: true, width: 440,
        message: `${isOne ? 'Add this new file to Git?' : 'Add these new files to Git?'}\n${all.slice(0, MOST_SHOWN).join('\n')}${all.length > MOST_SHOWN ? `\nand ${all.length - MOST_SHOWN} more` : ''}\n\n${isOne ? 'It' : 'They'} can also be added by hand later.` });
      if (!answer || disposed) return;
      if (answer.again === false) { const own = section.inspect?.('created'), { Global, Workspace } = vscode.ConfigurationTarget ?? { Global: 1, Workspace: 2 }; await section.update('created', answer.isAccepted ? 'silent' : 'none', own?.workspaceValue === undefined ? Global : Workspace); }
      if (!answer.isAccepted) return;
    }
    try { for (const { root, names } of found) await add(root, names); } catch (error) { void vscode.window.showErrorMessage?.(`The new files could not be added to Git: ${error.message}`); }
  }
  function made(uris) {
    for (const uri of uris) if (isLocal(uri)) waiting.set(uri.fsPath.toLowerCase(), uri); if (!waiting.size) return;
    // One command may make several files, one after the other.
    clearTimeout(timer); timer = setTimeout(() => { void next(created); }, delay);
  }

  /** Files that another program made, where new files are added without a question. */
  async function strangers() {
    const files = [...strange.values()]; strange.clear(); if (!isWatching()) return;
    for (const [root, names] of await placed(files)) { const { out } = await run(root, ['ls-files', '-z', '--others', '--exclude-standard', '--', ...names]); const unknown = parts(out).slice(0, MOST_FILES); if (unknown.length) await add(root, unknown); }
  }
  const isWatching = () => { const section = vscode.workspace.getConfiguration(SECTION); return section.get('created', 'ask') === 'silent' && section.get('createdOutside', false) === true; };
  function watch() {
    if (disposed || isWatching() === Boolean(watcher)) return; if (watcher) { watcher.dispose(); watcher = undefined; clearTimeout(strangeTimer); strange.clear(); return; }
    watcher = vscode.workspace.createFileSystemWatcher?.('**/*', false, true, true); watcher?.onDidCreate(uri => {
      // Another program may still write, and Git itself may be at work.
      if (!isUsable() || !isLocal(uri)) return; strange.set(uri.fsPath.toLowerCase(), uri); clearTimeout(strangeTimer); strangeTimer = setTimeout(() => { void next(strangers); }, delay * REST);
    });
  }

  /** Files that are gone leave the index too. Nobody is asked, as in IntelliJ IDEA: the file is gone already. */
  async function deleted() {
    const files = [...leaving.values()]; leaving.clear(); if (vscode.workspace.getConfiguration(SECTION).get('deleted', 'ask') === 'none') return;
    try {
      for (const [root, names] of await placed(files)) {
        const known = parts((await run(root, ['ls-files', '-z', '--stage', '--', ...names])).out).map(line => /^\d+ [\da-f]+ (\d)\t([\s\S]*)$/u.exec(line)).filter(Boolean).slice(0, MOST_FILES), gone = [];
        // The states of a stopped merge stay, and so does what stands there again.
        for (const [, state, name] of known) if (state === '0' && !await fs.lstat(path.join(root, name)).then(() => true, () => false)) gone.push(name);
        for (let at = 0; at < gone.length; at += AT_ONCE) await run(root, ['rm', '--cached', '-q', '--ignore-unmatch', '--', ...gone.slice(at, at + AT_ONCE)]);
        for (const name of gone) removed.add(keyOf(root, name));
      }
    } catch (error) { void vscode.window.showErrorMessage?.(`The deleted files could not be removed from Git: ${error.message}`); }
  }
  function gone(uris) {
    for (const uri of uris) if (isLocal(uri)) leaving.set(uri.fsPath.toLowerCase(), uri); if (!leaving.size) return;
    clearTimeout(leavingTimer); leavingTimer = setTimeout(() => { void next(deleted); }, delay);
  }

  /** What was tracked at the old place is tracked at the new one. */
  async function moved(files) {
    const find = finder(), failed = [];
    // A file that Git does not take is no reason to leave the others.
    for (const { oldUri, newUri } of files) try {
      const old = await find(oldUri), to = await find(newUri); if (!old || !to || old.root !== to.root || old.name === to.name) continue; const { root } = old, isThere = name => fs.lstat(path.join(root, name)).then(() => true, () => false);
      const { out } = await run(root, ['ls-files', '-z', '--stage', '--', old.name]), entries = parts(out).map(line => /^\d+ [\da-f]+ (\d)\t([\s\S]*)$/u.exec(line)).filter(Boolean);
      // Files of a stopped merge stay as they are; their three states would be lost.
      if (!entries.length || entries.length > MOST_FILES || entries.some(entry => entry[1] !== '0')) continue; const gone = [], wanted = [];
      for (const [, , name] of entries) {
        const target = to.name + name.slice(old.name.length); if (!await isThere(target)) continue; wanted.push(target);
        // Something else may stand at the old place again. Where only the case of a name changed, the old name finds the new file.
        if (name.toLowerCase() === target.toLowerCase() || !await isThere(name)) gone.push(name);
      }
      for (let at = 0; at < gone.length; at += AT_ONCE) await run(root, ['rm', '--cached', '-q', '--ignore-unmatch', '--', ...gone.slice(at, at + AT_ONCE)]);
      // An ignored place is no reason to lose the file.
      for (let at = 0; at < wanted.length; at += AT_ONCE) await run(root, ['add', '-f', '--', ...wanted.slice(at, at + AT_ONCE)]);
    } catch (error) { failed.push(error); }
    if (failed.length) throw failed[0];
  }

  const on = (event, heard) => { const subscription = event?.(heard); if (subscription) subscriptions.push(subscription); };
  on(vscode.workspace.onDidCreateFiles, ({ files }) => { if (isUsable()) made(files); }); on(onCreated, uris => { if (isUsable()) made(uris); });
  on(vscode.workspace.onDidDeleteFiles, ({ files }) => { if (isUsable()) gone(files); }); on(vscode.workspace.onDidChangeConfiguration, event => { if (event.affectsConfiguration(SECTION)) watch(); }); watch();
  on(vscode.workspace.onDidRenameFiles, ({ files }) => { const own = files.filter(item => isLocal(item.oldUri) && isLocal(item.newUri)); if (own.length && isUsable()) void next(() => moved(own)); });
  return { settled: async () => { await new Promise(resolve => setTimeout(resolve, delay + 20)); await last; }, dispose() { disposed = true; for (const item of [timer, leavingTimer, strangeTimer]) clearTimeout(item); watcher?.dispose(); for (const item of subscriptions) item.dispose(); } };
}

module.exports = { SECTION, registerFileTracking };
