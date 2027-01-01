'use strict';

// The editors of a window as the tabs of definitions use them: documents with drafts, the file system of the drafts, tabs and the commands of the windows. For the tests of definitions that are changed there.
const assert = require('node:assert/strict');
const { registerObjectSources } = require('../../src/db/object-source-vscode');

/**
 * { vscode, app, state, errors, told, tabs, providers, run(verb) }. `state` has what the windows answer: `review(request)` for Object Migration, `refresh` for the question before Refresh; and `enabled`, the key of
 * Submit, and `diff`, what Compare opened. `execute(id, ...args)` answers other commands. `database` is that of registerObjectSources.
 */
function definitionHost(t, { execute, database } = {}) {
  const commands = new Map(), providers = new Map(), models = new Map(), errors = [], told = [], state = {}, tabs = [];
  const noop = () => ({ dispose() {} });
  class Event {
    listeners = new Set();
    event = listener => { this.listeners.add(listener); return { dispose: () => this.listeners.delete(listener) }; };
    fire(value) { for (const listener of this.listeners) listener(value); }
    dispose() { this.listeners.clear(); }
  }
  const changed = new Event(), active = new Event(), closed = new Event();
  const uri = value => ({ ...value, with: other => uri({ ...value, ...other }),
    toString: () => `${value.scheme}:${value.path}?${value.query}#${value.fragment}` });
  const register = (key, provider) => { providers.set(key, provider); return noop(); };
  const workspace = { isTrusted: true, registerTextDocumentContentProvider: register, registerFileSystemProvider: (key, provider) => { provider.onDidChangeFile(found => { for (const { uri: at } of found) models.get(String(at))?.reload(); }); return register(key, provider); },
    onDidCloseTextDocument: closed.event, onDidChangeTextDocument: changed.event,
    async openTextDocument(target) {
      if (models.has(String(target))) return models.get(String(target));
      const provider = providers.get(target.scheme);
      let text = provider.readFile ? provider.readFile(target).toString() : provider.provideTextDocumentContent(target);
      const document = { uri: target, languageId: 'sql', version: 1, isClosed: false, isDirty: false, getText: () => text, positionAt: offset => offset,
        change(next) { text = next; document.version++; document.isDirty = true; changed.fire({ document }); },
        async save() { provider.writeFile(target, Buffer.from(text), { overwrite: true }); document.isDirty = false; return true; },
        // An editor without changes shows what the file holds now.
        reload() { if (document.isDirty || !provider.readFile) return; const next = provider.readFile(target).toString(); if (next !== text) { text = next; document.version++; changed.fire({ document }); } },
        close() { document.isClosed = true; models.delete(String(target)); closed.fire(document); }
      };
      models.set(String(target), document);
      return document;
    } };
  const window = { onDidChangeActiveTextEditor: active.event, showErrorMessage: message => errors.push(message), showWarningMessage: message => { (state.warnings ?? errors).push(message); }, showInformationMessage: message => { told.push(message); },
    registerFileDecorationProvider: provider => register('decorations', provider), withProgress: (_, work) => work({}, { onCancellationRequested: noop }),
    tabGroups: { get all() { return [{ tabs }]; }, async close(list) { for (const tab of list) { const document = models.get(String(tab.input.uri)); assert.equal(document.isDirty, false, 'closing asks nothing'); tabs.splice(tabs.indexOf(tab), 1); document.close(); } } },
    async showTextDocument(document) {
      if (!tabs.some(tab => String(tab.input.uri) === String(document.uri))) tabs.push({ input: { uri: document.uri } });
      window.activeTextEditor = { document, async edit(work) { work({ replace: (_, text) => document.change(text) }); return true; } };
      active.fire(window.activeTextEditor);
      return window.activeTextEditor;
    } };
  const vscode = { workspace, window, Uri: { from: uri }, EventEmitter: Event, Range: class {}, ThemeColor: class { constructor(id) { this.id = id; } }, CancellationError: class extends Error {},
    FileSystemError: { FileNotFound: () => Error('missing'), NoPermissions: () => Error('denied') }, FileChangeType: { Changed: 1 },
    FileType: { File: 1 }, ProgressLocation: { Notification: 1 },
    commands: { registerCommand(id, action) { commands.set(id, action); return noop(); },
      async executeCommand(id, ...args) {
        if (id === 'setContext') state.enabled = args[1];
        else if (id === 'rocketbrain.desktop.objectMigration') return state.review?.(args[0]);
        else if (id === 'rocketbrain.desktop.question') return state.refresh;
        else if (id === 'vscode.diff') state.diff = args;
        else if (execute) return execute(id, ...args);
        else assert.fail(id);
      } } };
  const app = registerObjectSources(vscode, { desktop: true, database: { onDidChangeDatabase: noop, ...database } });
  t.after(() => app.dispose());
  return { vscode, app, state, errors, told, tabs, providers, run: verb => commands.get(`rocketbrain.db.${verb}ObjectSource`)() };
}

module.exports = { definitionHost };
