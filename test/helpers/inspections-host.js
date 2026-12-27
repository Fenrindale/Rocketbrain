'use strict';

// src/inspections/inspections-vscode.js on files that are only kept in memory.

const path = require('node:path');
const { COMMANDS, USE_COMMAND, registerInspections } = require('../../src/inspections/inspections-vscode');

class EventEmitter { listeners = new Set(); event = listener => { this.listeners.add(listener); return { dispose: () => this.listeners.delete(listener) }; }; fire(value) { for (const listener of [...this.listeners]) listener(value); } dispose() { this.listeners.clear(); } }
class Uri {
  constructor(value, scheme = 'memory') { this.scheme = scheme; this.path = this.fsPath = value; }
  toString() { return `${this.scheme}:${this.path}`; }
  static file(value) { return new Uri(value, 'file'); }
  static joinPath(base, ...parts) { return new Uri(path.posix.join(base.path, ...parts), base.scheme); }
}
const IDEA = '/project/.idea/inspectionProfiles/';
const PREFIX = 'org.eclipse.jdt.core.compiler.problem.';

async function inspectionsHost(t, { files = {}, mode = 'intellij', trusted = true, stored = {}, folder = true, early } = {}) {
  const disk = new Map(Object.entries(files)), commands = new Map(), told = [], watchers = [], opened = new EventEmitter(), edited = new EventEmitter(), closed = new EventEmitter(), grants = new EventEmitter();
  const shown = new Map(), reports = [], dialogs = [];
  const missing = uri => Object.assign(Error(`No file ${uri.path}`), { code: 'FileNotFound' });
  const vscode = { EventEmitter, Uri, FileType: { File: 1, Directory: 2 },
    Range: class { constructor(start, end) { this.start = start; this.end = end; } }, Diagnostic: class { constructor(range, message, severity) { Object.assign(this, { range, message, severity }); } },
    DiagnosticSeverity: { Warning: 1 }, RelativePattern: class { constructor(base, pattern) { this.base = base; this.pattern = pattern; } },
    commands: { registerCommand(id, run) { commands.set(id, run); return { dispose() { commands.delete(id); } }; }, async executeCommand(id, value) { told.push([id, value]); } },
    languages: { createDiagnosticCollection: () => ({ set: (uri, list) => shown.set(uri.toString(), list), delete: uri => shown.delete(uri.toString()), dispose() { shown.clear(); } }) },
    window: { showSaveDialog: async options => { dialogs.push(options); return new Uri('/out/profile.xml'); }, showOpenDialog: async options => { dialogs.push(options); return [new Uri('/in/Other one.xml')]; } },
    workspace: { isTrusted: trusted, textDocuments: [], workspaceFolders: folder ? [{ uri: new Uri('/project') }] : undefined,
      onDidOpenTextDocument: opened.event, onDidChangeTextDocument: edited.event, onDidCloseTextDocument: closed.event, onDidGrantWorkspaceTrust: grants.event,
      createFileSystemWatcher: pattern => { const changed = new EventEmitter(); watchers.push({ pattern, changed }); return { onDidChange: changed.event, onDidCreate: changed.event, onDidDelete: changed.event, dispose() { } }; },
      fs: {
        async readFile(uri) { if (!disk.has(uri.path)) throw missing(uri); return new TextEncoder().encode(disk.get(uri.path)); },
        async writeFile(uri, bytes) { disk.set(uri.path, new TextDecoder().decode(bytes)); },
        async createDirectory() { }, async delete(uri) { if (!disk.delete(uri.path)) throw missing(uri); },
        async stat(uri) { if (!disk.has(uri.path)) throw missing(uri); return {}; },
        async readDirectory(uri) { const names = [...disk.keys()].filter(file => path.posix.dirname(file) === uri.path); if (!names.length) throw missing(uri); return names.map(file => [path.posix.basename(file), 1]); },
      } } };
  const context = { subscriptions: [], globalStorageUri: new Uri('/ide', 'vscode-userdata'), globalState: { get: key => stored[key], update: async (key, value) => { stored[key] = value; } } };
  const at = { mode, editor: {}, codeStyle: undefined }; vscode.workspace.getConfiguration = (section, scope) => ({ get: name => section === 'editor' && scope?.languageId === 'java' ? at.editor[name] : name === 'rocketbrain.java.codeStyle' ? at.codeStyle : undefined });
  const api = registerInspections(context, vscode, { getMode: () => at.mode, report: message => reports.push(message) });
  t.after(() => api.dispose());
  early?.(api, told);
  await api.ready;
  const run = (name, value) => commands.get(COMMANDS[name])(value);
  const table = () => told.filter(([id]) => id === USE_COMMAND).at(-1)[1];
  const engine = async () => Object.fromEntries(disk.get((await api.engineSettingsUrl()).slice('file:'.length)).trim().split('\n').map(line => line.split('=')));
  return { api, at, commands, disk, dialogs, engine, reports, run, shown, stored, table, told, vscode, watchers, opened, edited, grants };
}

module.exports = { EventEmitter, IDEA, PREFIX, inspectionsHost };
