'use strict';

const { webviewHtml, MODES, QUALIFY, PLACES } = require('./sql-generator-webview');
const { NAMES } = require('../inspections/sql-files');

const VIEW_ID = 'rocketbrain.db.sqlGeneratorView';
const MEMORY_KEY = 'rocketbrain.db.sqlGenerator.options.v1';
const CHOICES = { mode: MODES.map(([value]) => value), qualify: QUALIFY.map(([value]) => value), place: PLACES.map(([value]) => value) };
const DEFAULTS = { mode: 'create', qualify: 'auto', place: 'column', ifExists: false, cascade: false };
const BOXES = ['ifExists', 'cascade'];
// An object whose engine does not say what it can do gets every choice but DROP CASCADE, as SQLite.
const EVERYTHING = { modes: CHOICES.mode, place: true, cascade: false };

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
  return { ...options, mode, place: can.place ? options.place : 'column', ifExists: can.exists === false ? false : options.ifExists, cascade: can.cascade ? options.cascade : false, ...(mode === 'truncate' && { qualify: 'auto' }) };
}

/**
 * The SQL Generator tool window of DataGrip mode (docs/desktop-04640-sql-generator.md). `show(target)` puts the text of another object in it:
 * `target.generate(options)` gives the text for the options of the window, `target.console(text)` opens a query console with it, and
 * `target.can` says which Generate choices, Place constraints and DROP CASCADE its engine has, and with `exists: false` that it has no IF EXISTS; those are
 * shown turned off.
 * The window keeps the object it was opened for, whatever is chosen in Database Explorer afterwards, as DataGrip 2026.3 does.
 */
function registerSqlGeneratorWindow(context, vscode, { memory = context.globalState } = {}) {
  let view, target, options = readOptions(memory?.get?.(MEMORY_KEY)), text = '', problem, revision = 0;
  const subscriptions = [];
  const can = () => ({ ...EVERYTHING, ...target?.can });
  const post = () => view?.webview.postMessage({ type: 'state', options: usableOptions(options, can()), can: can(), text, problem, ready: Boolean(target) });

  async function refresh() {
    const now = ++revision;
    if (target) {
      try {
        const made = await target.generate(usableOptions(options, can()));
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
