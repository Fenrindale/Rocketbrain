'use strict';

// What Git is told of files that are made and moved in Rocketbrain (Settings > Version Control > Confirmation;
// docs/desktop-05010-git-and-execute.md). A new file is asked about, added or left alone. A file Git knows stays the same file for it when it
// gets another name or place. Files that come from elsewhere, or that Git makes itself, are not looked at.

const fs = require('node:fs/promises');
const path = require('node:path');
const { createActions } = require('./git-log-actions');
const { onCreated } = require('../made-files');

const SECTION = 'rocketbrain.vcs.confirm', QUESTION = 'rocketbrain.desktop.question', MOST_SHOWN = 8, MOST_FILES = 2000, AT_ONCE = 200;
const parts = text => text.split('\0').filter(Boolean);

function registerFileTracking(vscode, { delay = 200, actions = createActions(), note = () => {} } = {}) {
  const subscriptions = [], waiting = new Map(); let timer, last = Promise.resolve(), disposed = false;
  const isUsable = () => !disposed && vscode.workspace.isTrusted !== false && (vscode.workspace.workspaceFolders ?? []).length > 0;
  const isLocal = uri => uri?.scheme === 'file' && !uri.authority && !/[\\/]\.git(?:[\\/]|$)/iu.test(uri.fsPath);
  // One thing after the other: a question may stand while the next files are made.
  const next = work => { last = last.then(() => isUsable() ? work() : undefined).catch(note); return last; };
  const run = (root, args, options) => actions.git(root, ['--literal-pathspecs', ...args], { quiet: true, ...options });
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

  async function created() {
    const files = [...waiting.values()], find = finder(), roots = new Map(), section = vscode.workspace.getConfiguration(SECTION); waiting.clear(); const choice = section.get('created', 'ask'); if (choice === 'none') return;
    // What Git ignores or knows already is no question. A folder stands for the files in it.
    for (const uri of files) { const at = await find(uri); if (at) roots.set(at.root, [...roots.get(at.root) ?? [], at.name]); }
    const found = []; for (const [root, names] of roots) { const { out } = await run(root, ['ls-files', '-z', '--others', '--exclude-standard', '--', ...names]); const unknown = parts(out).slice(0, MOST_FILES); if (unknown.length) found.push({ root, names: unknown }); }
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

  /** What was tracked at the old place is tracked at the new one. */
  async function moved(files) {
    const find = finder();
    for (const { oldUri, newUri } of files) {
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
    }
  }

  const on = (event, heard) => { const subscription = event?.(heard); if (subscription) subscriptions.push(subscription); };
  on(vscode.workspace.onDidCreateFiles, ({ files }) => { if (isUsable()) made(files); }); on(onCreated, uris => { if (isUsable()) made(uris); });
  on(vscode.workspace.onDidRenameFiles, ({ files }) => { const own = files.filter(item => isLocal(item.oldUri) && isLocal(item.newUri)); if (own.length && isUsable()) void next(() => moved(own)); });
  return { settled: async () => { await new Promise(resolve => setTimeout(resolve, delay + 20)); await last; }, dispose() { disposed = true; clearTimeout(timer); for (const item of subscriptions) item.dispose(); } };
}

module.exports = { SECTION, registerFileTracking };
