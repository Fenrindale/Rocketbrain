'use strict';

const { webviewHtml, MODES, QUALIFY, PLACES } = require('./sql-generator-webview');

const VIEW_ID = 'rocketbrain.db.sqlGeneratorView';
const MEMORY_KEY = 'rocketbrain.db.sqlGenerator.options.v1';
const CHOICES = { mode: MODES.map(([value]) => value), qualify: QUALIFY.map(([value]) => value), place: PLACES.map(([value]) => value) };
const DEFAULTS = { mode: 'create', qualify: 'auto', place: 'column', ifExists: false };

/** The options as the window keeps them between sessions; anything else falls back to DataGrip's first choice. */
function readOptions(raw) {
  const options = { ...DEFAULTS };
  for (const [key, values] of Object.entries(CHOICES)) if (values.includes(raw?.[key])) options[key] = raw[key];
  if (typeof raw?.ifExists === 'boolean') options.ifExists = raw.ifExists;
  return options;
}

/**
 * The SQL Generator tool window of DataGrip mode (docs/desktop-04640-sql-generator.md). `show(target)` puts the text of another object in it:
 * `target.generate(options)` gives the text for the options of the window, `target.console(text)` opens a query console with it.
 * The window keeps the object it was opened for, whatever is chosen in Database Explorer afterwards, as DataGrip 2026.3 does.
 */
function registerSqlGeneratorWindow(context, vscode, { memory = context.globalState } = {}) {
  let view, target, options = readOptions(memory?.get?.(MEMORY_KEY)), text = '', problem, revision = 0;
  const subscriptions = [];
  const post = () => view?.webview.postMessage({ type: 'state', options, text, problem, ready: Boolean(target) });

  async function refresh() {
    const now = ++revision;
    if (target) {
      try {
        const made = await target.generate({ ...options });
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
        if (key === 'ifExists' ? typeof value !== 'boolean' : !CHOICES[key]?.includes(value)) return undefined;
        options = { ...options, [key]: value };
        await memory?.update?.(MEMORY_KEY, options);
        return refresh();
      }
      case 'copy': if (text) await vscode.env.clipboard.writeText(text); return undefined;
      case 'save': {
        if (!text) return undefined;
        const uri = await vscode.window.showSaveDialog({ title: 'Save into File', filters: { 'SQL script': ['sql'] }, saveLabel: 'Save' });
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

module.exports = { registerSqlGeneratorWindow, readOptions, VIEW_ID, MEMORY_KEY };
