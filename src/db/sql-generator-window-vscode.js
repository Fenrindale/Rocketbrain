'use strict';

const path = require('node:path');
const { webviewHtml, MODES, QUALIFY, PLACES } = require('./sql-generator-webview');
const { NAMES } = require('../inspections/sql-files');
const { LAYOUTS, compare, filesOf, many, textsOf, told, write } = require('./ddl-dump');

const VIEW_ID = 'rocketbrain.db.sqlGeneratorView';
const MEMORY_KEY = 'rocketbrain.db.sqlGenerator.options.v1';
const CHOICES = { mode: MODES.map(([value]) => value), qualify: QUALIFY.map(([value]) => value), place: PLACES.map(([value]) => value) };
const DEFAULTS = { mode: 'create', qualify: 'auto', place: 'column', ifExists: false, cascade: false, surrogate: false, reformat: false };
const BOXES = ['ifExists', 'cascade', 'surrogate', 'reformat'];
// An object whose engine does not say what it can do gets every choice but DROP CASCADE, as SQLite.
const EVERYTHING = { modes: CHOICES.mode, place: true, cascade: false, surrogate: false };

/** The options as the window keeps them between sessions; anything else falls back to DataGrip's first choice. */
function readOptions(raw) {
  const options = { ...DEFAULTS };
  for (const [key, values] of Object.entries(CHOICES)) if (values.includes(raw?.[key])) options[key] = raw[key];
  for (const key of BOXES) if (typeof raw?.[key] === 'boolean') options[key] = raw[key];
  return options;
}

/** The options as one object gets them: a choice its engine cannot do falls back to the first one, without changing what is kept. */
// Truncate table shows Generate alone, and DataGrip 2026.3 left its names as Auto writes them with Always chosen before (docs/desktop-04650-sql-generator-engines.md).
function usableOptions(options, can = EVERYTHING) {
  const mode = can.modes?.includes(options.mode) ? options.mode : 'create';
  return { ...options, mode, place: can.place && !(can.after === false && options.place === 'after') ? options.place : 'column', surrogate: can.surrogate ? options.surrogate : false, reformat: can.reformat ? options.reformat : false, ifExists: can.exists === false ? false : options.ifExists, cascade: can.cascade ? options.cascade : false, ...(mode === 'truncate' && { qualify: 'auto' }) };
}

/**
 * The SQL Generator tool window of DataGrip mode (docs/desktop-04640-sql-generator.md). `show(target)` puts the text of another object in it:
 * `target.generate(options)` gives the text for the options of the window, `target.console(text)` opens a query console with it, and
 * `target.can` says which Generate choices, Place constraints, DROP CASCADE and names of the server its engine has, with `exists: false` that it has no IF EXISTS, and with `after: false`
 * that it takes no constraint after the table; those are shown turned off. `target.reformat(text)` lays a text out as the code style says.
 * `target.dump()` gives the objects as Dump to DDL Data Source gets them (dumpOf of tree-objects-vscode.js), for the files of the tab Dump, and `target.reads` the dialect their texts are read in.
 * The window keeps the object it was opened for, whatever is chosen in Database Explorer afterwards, as DataGrip 2026.3 does.
 */
function registerSqlGeneratorWindow(context, vscode, { memory = context.globalState } = {}) {
  let view, target, options = readOptions(memory?.get?.(MEMORY_KEY)), text = '', problem, revision = 0, folder = '', layout = '', isDumping = false;
  const subscriptions = [];
  const can = () => ({ ...EVERYTHING, ...target?.can, reformat: Boolean(target?.reformat) });
  const canDump = () => Boolean(target?.dump) && !isDumping && LAYOUTS.includes(layout) && path.isAbsolute(folder);
  const post = () => view?.webview.postMessage({ type: 'state', options: usableOptions(options, can()), can: can(), text, problem, ready: Boolean(target), dump: { path: folder, layout, ready: canDump() } });
  /** The button Dump: a file for each object in the folder of Path, which is made when it is not there. Files with another text are replaced only when that was agreed to. */
  async function dump() {
    if (!canDump()) return undefined;
    if (vscode.workspace.isTrusted === false) throw Error('Trust this workspace before writing files.');
    const own = target, root = path.normalize(folder), { qualify, place } = usableOptions(options, can()), wanted = { files: layout, qualify, place };
    isDumping = true; await post();
    try {
      const made = await own.dump(); if (!made) return { state: 'cancelled' };
      const read = await vscode.window.withProgress({ location: vscode.ProgressLocation?.Notification, title: `Dump to ${root}`, cancellable: true }, (report, token) => textsOf(made.objects, wanted, { report, token }));
      if (!read) return { state: 'cancelled' };
      const files = filesOf(read.texts, wanted, { dialect: own.reads, first: 0 }), found = await compare(root, files);
      if (found.replaced.length && await vscode.window.showWarningMessage(`${many(found.replaced.length)} in ${root} will be replaced.`, { modal: true, detail: found.replaced.slice(0, 10).map(file => file.path).join('\n') }, 'Replace') !== 'Replace') return { state: 'cancelled' };
      await write(root, [...found.made, ...found.replaced]);
      void Promise.resolve(vscode.window.showInformationMessage(told(made, files.length, root, { left: (made.left ?? 0) + read.without.length }), 'Open Folder')).then(answer => answer && vscode.env.openExternal(vscode.Uri.file(root)));
      return { state: 'written', files: files.length };
    } finally { isDumping = false; await post(); }
  }

  async function refresh() {
    const now = ++revision;
    if (target) {
      try {
        const wanted = usableOptions(options, can()), written = await target.generate(wanted), made = wanted.reformat && wanted.mode !== 'truncate' ? target.reformat(written) : written;
        if (now !== revision) return;
        [text, problem] = [made, undefined];
      } catch (error) {
        if (now !== revision) return;
        [text, problem] = ['', error.message];
      }
    }
    await post();
  }

  async function show(next) {
    target = next;
    await vscode.commands.executeCommand(`${VIEW_ID}.focus`);
    await refresh();
    // DataGrip puts the caret in the text.
    await view?.webview.postMessage({ type: 'focusText' });
  }

  async function handle(message) {
    switch (message?.type) {
      case 'ready': return post();
      case 'option': {
        const { key, value } = message;
        if (BOXES.includes(key) ? typeof value !== 'boolean' : !CHOICES[key]?.includes(value)) return undefined;
        options = { ...options, [key]: value };
        await memory?.update?.(MEMORY_KEY, options);
        return refresh();
      }
      case 'copy': if (text) await vscode.env.clipboard.writeText(text); return undefined;
      case 'save': {
        if (!text) return undefined;
        const uri = await vscode.window.showSaveDialog({ title: 'Save into File', filters: { 'SQL script': [...NAMES] }, saveLabel: 'Save' });
        if (uri) await vscode.workspace.fs.writeFile(uri, Buffer.from(text, 'utf8'));
        return uri;
      }
      case 'console': if (target && text) return target.console(text); return undefined;
      case 'dumpPath': if (typeof message.value !== 'string' || message.value.length > 4096) return undefined; folder = message.value.trim(); return post();
      case 'dumpLayout': if (!LAYOUTS.includes(message.value)) return undefined; layout = message.value; return post();
      case 'dumpFolder': {
        const [uri] = await vscode.window.showOpenDialog({ title: 'Folder for the Files', openLabel: 'Choose', canSelectFiles: false, canSelectFolders: true, canSelectMany: false, ...path.isAbsolute(folder) && { defaultUri: vscode.Uri.file(folder) } }) ?? [];
        if (uri?.scheme !== 'file') return undefined;
        folder = uri.fsPath; return post();
      }
      case 'dump': return dump();
      default: return undefined;
    }
  }

  if (vscode.window.registerWebviewViewProvider) subscriptions.push(vscode.window.registerWebviewViewProvider(VIEW_ID, {
    resolveWebviewView(resolved) {
      view = resolved;
      resolved.webview.options = { enableScripts: true, enableCommandUris: false, localResourceRoots: [] };
      resolved.webview.html = webviewHtml(resolved.webview);
      subscriptions.push(resolved.webview.onDidReceiveMessage(message => {
        void Promise.resolve(handle(message)).catch(error => vscode.window.showErrorMessage(`SQL Generator: ${error.message}`));
      }));
      subscriptions.push(resolved.onDidDispose?.(() => { if (view === resolved) view = undefined; }) || { dispose() {} });
    }
  }, { webviewOptions: { retainContextWhenHidden: true } }));
  const window = { show, handle, state: () => ({ options: { ...options }, text, problem, target }), dispose() { for (const item of subscriptions.splice(0)) item?.dispose?.(); } };
  context.subscriptions?.push(window);
  return window;
}

module.exports = { registerSqlGeneratorWindow, readOptions, usableOptions, VIEW_ID, MEMORY_KEY };
