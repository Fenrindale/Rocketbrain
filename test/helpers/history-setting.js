'use strict';

// A project in a temporary folder with its Local History, and the parts of VS Code it needs.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { registerLocalHistory } = require('../../src/local-history-vscode');

class Uri { constructor(file) { this.scheme = 'file'; this.fsPath = path.resolve(file); } static file(file) { return new Uri(file); } toString() { return `file:${this.fsPath}`; } }
class Emitter { constructor() { this.told = []; this.event = listener => { this.told.push(listener); return { dispose: () => { this.told = this.told.filter(one => one !== listener); } }; }; } fire(value) { for (const listener of [...this.told]) listener(value); } }

async function setting(t, files = {}, options = {}) {
  // share: another setting, whose folder and storage this window has as well.
  // prepare(vscode): what else the window has before its history begins.
  const { share, prepare = () => {}, ...given } = options, folder = share ? path.dirname(share.root) : await fs.promises.mkdtemp(path.join(os.tmpdir(), 'rb-history-host-')), root = path.join(folder, 'shop'), storage = path.join(folder, 'storage');
  const at = name => path.join(root, name), put = (name, text) => { fs.mkdirSync(path.dirname(at(name)), { recursive: true }); fs.writeFileSync(at(name), text); };
  fs.mkdirSync(root, { recursive: true }); for (const [name, text] of Object.entries(files)) put(name, text);
  fs.mkdirSync(path.join(storage, 'query-consoles'), { recursive: true });
  const events = Object.fromEntries(['onWillSaveTextDocument', 'onDidSaveTextDocument', 'onDidCreateFiles', 'onDidDeleteFiles', 'onDidRenameFiles', 'onDidChangeWorkspaceFolders', 'onDidGrantWorkspaceTrust'].map(name => [name, new Emitter()]));
  const watchers = [], registered = new Map(), errors = [], shown = [], copied = []; let answer = () => undefined;
  const vscode = {
    Uri, RelativePattern: class { constructor(uri, pattern) { this.base = uri.fsPath; this.pattern = pattern; } }, Range: class { constructor(...at) { this.at = at; } },
    WorkspaceEdit: class { constructor() { this.edits = []; } replace(uri, range, text) { this.edits.push([uri, text]); } },
    env: { clipboard: { writeText: async text => { copied.push(text); } } },
    window: { activeTextEditor: undefined, showErrorMessage: async text => { errors.push(text); } },
    commands: { registerCommand: (id, work) => { registered.set(id, work); return { dispose: () => registered.delete(id) }; }, executeCommand: async (id, ...values) => { if (id.startsWith('rocketbrain.desktop.')) { shown.push(values[0]); return answer(values[0], id); } return registered.get(id)(...values); } },
    workspace: { isTrusted: true, workspaceFolders: [{ name: 'shop', uri: Uri.file(root) }], textDocuments: [], ...Object.fromEntries(Object.entries(events).map(([name, emitter]) => [name, emitter.event])),
      createFileSystemWatcher: ({ base }) => { const kinds = { create: new Emitter(), change: new Emitter(), remove: new Emitter() }, watcher = { base, kinds, onDidCreate: kinds.create.event, onDidChange: kinds.change.event, onDidDelete: kinds.remove.event, dispose() { watcher.disposed = true; } }; watchers.push(watcher); return watcher; },
      applyEdit: async edit => { for (const [uri, text] of edit.edits) vscode.workspace.textDocuments.find(one => one.uri.toString() === uri.toString()).text = text; return true; } }
  };
  const document = (name, text) => { const one = { uri: Uri.file(at(name)), text: text ?? fs.readFileSync(at(name), 'utf8'), getText: () => one.text, get isDirty() { return fs.existsSync(at(name)) && fs.readFileSync(at(name), 'utf8') !== one.text; }, get lineCount() { return one.text.split('\n').length; }, save: async () => { events.onWillSaveTextDocument.fire({ document: one }); fs.writeFileSync(at(name), one.text); await one.reported?.(); events.onDidSaveTextDocument.fire(one); return true; } }; vscode.workspace.textDocuments.push(one); return one; };
  prepare(vscode); const history = registerLocalHistory(vscode, { context: { globalStorageUri: Uri.file(storage) }, settle: 5, ...given });
  t.after(async () => { await history.dispose(); await fs.promises.rm(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); });
  await history.storeOf(at('x')).scan();
  const call = (id, ...values) => registered.get(`rocketbrain.localHistory.${id}`)(...values), outside = (kind, name) => watchers.find(({ base }) => base === root).kinds[kind].fire(Uri.file(at(name)));
  return { root, at, put, vscode, events, history, errors, shown, copied, watchers, document, call, outside, uri: name => Uri.file(at(name)), answer: work => { answer = work; }, storage };
}

module.exports = { setting };
