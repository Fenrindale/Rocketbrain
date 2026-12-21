'use strict';

const path = require('node:path');

const VIEW_ID = 'rocketbrain.java.findResults';
const PANEL_COMMAND = 'workbench.view.extension.rocketbrain-find-panel';
const COMMANDS = Object.freeze({
  options: 'rocketbrain.java.findUsages.options',
  group: 'rocketbrain.java.findUsages.group',
  preview: 'rocketbrain.java.findUsages.preview',
  pin: 'rocketbrain.java.findUsages.pin',
  rerun: 'rocketbrain.java.findUsages.rerun',
  jump: 'rocketbrain.java.findUsages.jump',
  close: 'rocketbrain.java.findUsages.close'
});
const GROUPS = Object.freeze({
  file: 'File', directory: 'Directory Structure', package: 'Package',
  module: 'Module', testProduction: 'Test / Production', provider: 'Reference source'
});
const MAX_SESSIONS = 12;
// The desktop build draws the Find tool window itself (desktop/workbench/rocketbrainFindWindow.ts).
const DESKTOP_COMMAND = 'rocketbrain.desktop.findUsagesWindow';

const ICONS = { class: 'symbol-class', interface: 'symbol-interface', Enum: 'symbol-enum', method: 'symbol-method', constructor: 'symbol-method', field: 'symbol-field', parameter: 'symbol-variable', local: 'symbol-variable', package: 'package' };
// access: what is read and written. The original counts every use of a class as a read.
function desktopUsages({ id, report, query }) {
  if (report.target) {
    const { target, heading, where } = report;
    return { id: String(id), title: `${target.tab} in ${where}`, caption: target.heading, icon: ICONS[target.heading] ?? ICONS[target.kind], ...(['type', 'field'].includes(target.usage) ? { access: true } : {}), name: target.name, ...(target.detail ? { detail: target.detail } : {}), where, heading: `${heading} in ${where}`, places: usagePlaces(report) };
  }
  const symbol = report.symbol || 'Usages', name = symbol.split('.').at(-1) || symbol, owner = name === symbol ? '' : symbol.slice(0, -name.length - 1);
  const where = query.scope === 'file' ? 'Current File' : 'Project Files';
  return { id: String(id), title: `${symbol} in ${where}`, caption: 'Symbol', name, ...(owner ? { detail: `of ${owner}` } : {}), where,
    places: usagePlaces(report) };
}
function usagePlaces(report) {
  return report.targets.map(({ uri, range, label, provider }) => ({ uri, line: range.start.line + 1, column: range.start.character + 1,
    endLine: range.end.line + 1, endColumn: range.end.character + 1, type: label || provider || 'Unclassified', ...(provider === 'text' ? { nonCode: true } : {}) }));
}

function groupKeys(target, mode, vscode) {
  const display = target.displayPath.replaceAll('\\', '/');
  const segments = display.split('/');
  const file = segments.at(-1);
  const directory = segments.slice(0, -1).join('/') || '(workspace root)';
  if (mode === 'file') return [[display, file, display]];
  if (mode === 'directory') {
    const parts = segments.slice(0, -1);
    return [
      ...(parts.length ? parts.map((name, index) => [parts.slice(0, index + 1).join('/'), name, '']) : [['(workspace root)', directory, '']]),
      [display, file, display]
    ];
  }
  if (mode === 'testProduction') {
    const kind = /(^|\/)src\/test\//i.test(display) ? 'Tests' : 'Production / Other';
    return [[kind, kind, ''], [display, file, display]];
  }
  if (mode === 'provider') {
    const label = target.label || target.provider || 'Other reference';
    return [[target.provider || label, label, ''], [display, file, display]];
  }
  if (mode === 'package') {
    const match = display.match(/(?:^|\/)src\/(?:main|test)\/(?:java|kotlin)\/(.+)\/[^/]+$/i);
    const pkg = match ? match[1].replaceAll('/', '.') : '(no source package)';
    return [[pkg, pkg, ''], [display, file, display]];
  }
  const uri = vscode.Uri.parse(target.uri);
  const folder = vscode.workspace.getWorkspaceFolder(uri);
  const folderName = folder?.name || '(workspace)';
  const sourceRoot = display.match(/^(.*?)\/?src\/(?:main|test)\//i)?.[1];
  const module = sourceRoot && sourceRoot !== folderName ? folderName + '/' + sourceRoot : folderName;
  return [[module, module, ''], [display, file, display]];
}

function buildGroups(session, vscode) {
  const roots = [], maps = new WeakMap();
  for (const target of session.report.targets) {
    let children = roots;
    for (const [key, label, description] of groupKeys(target, session.grouping, vscode)) {
      if (!maps.has(children)) maps.set(children, new Map());
      const index = maps.get(children);
      if (!index.has(key)) {
        const group = {kind: 'group', session, key, label, description, children: [], count: 0};
        index.set(key, group);
        children.push(group);
      }
      const group = index.get(key);
      group.count++;
      children = group.children;
    }
    children.push({kind: 'target', session, target});
  }
  return roots;
}

function createUsageResultsView(vscode, {inspect, reveal, progress, desktop = false, settings}) {
  if (!vscode.window.createTreeView || !vscode.EventEmitter || !vscode.TreeItem || !vscode.commands?.registerCommand) return null;
  const changed = new vscode.EventEmitter();
  const sessions = [];
  let active, disposed = false, nextId = 1, previewGeneration = 0;
  const states = vscode.TreeItemCollapsibleState;
  const provider = {
    onDidChangeTreeData: changed.event,
    getTreeItem(node) {
      if (node.kind === 'session') {
        const item = new vscode.TreeItem(node.report.symbol || 'Usages', states.Expanded);
        item.description = `${node.report.targets.length} results · ${node.query.scope}${node.pinned ? ' · pinned' : ''}`;
        item.contextValue = node.pinned ? 'rocketbrain.findUsages.pinned' : 'rocketbrain.findUsages.session';
        item.tooltip = node.report.notes.join('\n') || node.query.uri.fsPath;
        return item;
      }
      if (node.kind === 'group') {
        const item = new vscode.TreeItem(node.label, states.Collapsed);
        item.description = `${node.count}${node.description && node.description !== node.label ? ' · ' + node.description : ''}`;
        item.contextValue = 'rocketbrain.findUsages.group';
        return item;
      }
      const {target} = node;
      const item = new vscode.TreeItem(`Line ${target.range.start.line + 1}:${target.range.start.character + 1}`, states.None);
      item.description = target.label || target.provider || '';
      item.tooltip = `${target.displayPath}:${target.range.start.line + 1}:${target.range.start.character + 1}`;
      item.contextValue = 'rocketbrain.findUsages.target';
      item.command = {command: COMMANDS.jump, title: node.session.preview ? 'Preview Source' : 'Jump to Source',
        arguments: [node, node.session.preview]};
      return item;
    },
    getChildren(node) {
      if (!node) return [...sessions].reverse();
      if (node.kind === 'session') return buildGroups(node, vscode);
      return node.children || [];
    }
  };
  const view = vscode.window.createTreeView(VIEW_ID, {treeDataProvider: provider, showCollapseAll: true});
  const subscriptions = [view, changed];
  const reportError = error => void vscode.window.showErrorMessage('Find Usages: ' + error.message);
  const selectedSession = node => (desktop && node?.id !== undefined ? sessions.find(item => String(item.id) === String(node.id)) : undefined) || node?.session || (node?.kind === 'session' ? node : undefined) ||
    view.selection?.[0]?.session || (view.selection?.[0]?.kind === 'session' ? view.selection[0] : undefined) || active;
  const selectedTarget = node => node?.kind === 'target' ? node : view.selection?.find(item => item.kind === 'target');

  async function jump(node, preserveFocus = false) {
    if (disposed || !vscode.workspace.isTrusted) throw Error('Trust the workspace before opening a usage.');
    const chosen = selectedTarget(node);
    if (!chosen || !sessions.includes(chosen.session)) throw Error('Select a usage in the Find results.');
    if (chosen.session.report.targets[chosen.target.id] !== chosen.target) {
      throw Error('The Find results changed. Select a current usage.');
    }
    active = chosen.session;
    return reveal(chosen.session.report, chosen.target.id, {preserveFocus});
  }

  async function show(session, panel = false, newTab = false) {
    changed.fire();
    if (desktop) { await vscode.commands.executeCommand(DESKTOP_COMMAND, desktopUsages(session), ...(newTab ? [true] : [])); return; }
    if (panel) await vscode.commands.executeCommand(PANEL_COMMAND);
    await view.reveal?.(session, {focus: true, expand: true});
  }

  async function present(report, query, {newTab = false, session: own} = {}) {
    if (disposed) return;
    // Rocketbrain Desktop tells where the next results go: a tab of their own, or the chosen one (docs/desktop-04560-tool-window-menus.md).
    const target = desktop && !own && !newTab ? await Promise.resolve(vscode.commands.executeCommand('rocketbrain.desktop.findTab.target')).catch(() => undefined) : undefined;
    if (target?.own) newTab = true;
    let session = own && sessions.includes(own) ? own : target ? !target.own && sessions.find(item => String(item.id) === target.id) || undefined
      : !newTab && active && !active.pinned && sessions.includes(active) ? active : undefined;
    if (!session) {
      session = {kind: 'session', id: nextId++, pinned: false, preview: false, grouping: 'file'};
      sessions.push(session);
    }
    session.report = report;
    session.query = Object.freeze({...query});
    session.generation = (session.generation || 0) + 1;
    active = session;
    while (sessions.length > MAX_SESSIONS) {
      const index = sessions.findIndex(item => !item.pinned && item !== active);
      if (index < 0) break;
      sessions.splice(index, 1);
    }
    await show(session, true, newTab);
    return session;
  }

  async function rerun(node) {
    const session = selectedSession(node);
    if (!session || !sessions.includes(session)) throw Error('Select a Find Usages result tab.');
    const query = session.query, generation = session.generation;
    const report = await progress('Find Usages · Rerun', cancellation => inspect({...query, cancellation}));
    if (!sessions.includes(session) || session.generation !== generation || session.query !== query) {
      throw Error('The Find results changed during rerun. Search again.');
    }
    session.report = report;
    session.generation++;
    active = session;
    await show(session);
    return report;
  }

  async function options(node) {
    const session = selectedSession(node);
    if (!session) throw Error('Select a Find Usages result tab.');
    if (session.query.chosen && settings) return settings(session.query, session);
    const scopes = {file: 'Current File', folder: 'Containing Workspace Folder', workspace: 'Open Workspace'};
    const picked = await vscode.window.showQuickPick(Object.entries(scopes).map(([scope, label]) => ({
      scope, label, description: scope === session.query.scope ? 'Current' : ''
    })), {title: 'Find Usages · Scope'});
    if (!picked) return session.report;
    const nextQuery = Object.freeze({...session.query, scope: picked.scope});
    const query = session.query, generation = session.generation;
    const report = await progress('Find Usages · Rerun', cancellation => inspect({...nextQuery, cancellation}));
    if (!sessions.includes(session) || session.generation !== generation || session.query !== query) {
      throw Error('The Find results changed during scope selection. Search again.');
    }
    session.query = nextQuery;
    session.report = report;
    session.generation++;
    active = session;
    await show(session);
    return report;
  }

  async function group(node) {
    const session = selectedSession(node);
    if (!session) throw Error('Select a Find Usages result tab.');
    const picked = await vscode.window.showQuickPick(Object.entries(GROUPS).map(([mode, label]) => ({
      label, description: mode === session.grouping ? 'Current' : '', mode
    })), {title: 'Find Usages · Group By'});
    if (picked) {
      session.grouping = picked.mode;
      active = session;
      changed.fire();
    }
    return session.grouping;
  }

  function pin(node) {
    const session = selectedSession(node);
    if (!session) throw Error('Select a Find Usages result tab.');
    session.pinned = !session.pinned;
    active = session;
    changed.fire();
    return session.pinned;
  }

  async function preview(node) {
    const session = selectedSession(node);
    if (!session) throw Error('Select a Find Usages result tab.');
    session.preview = !session.preview;
    active = session;
    changed.fire();
    if (session.preview && selectedTarget(node)) await jump(node, true);
    return session.preview;
  }

  function close(node) {
    // The Find tool window names the tab it closed; another tab is not meant then.
    const session = desktop && typeof node?.id === 'string' ? sessions.find(item => String(item.id) === node.id) : selectedSession(node);
    if (!session) return false;
    const index = sessions.indexOf(session);
    if (index < 0) return false;
    sessions.splice(index, 1);
    if (active === session) active = sessions.at(-1);
    changed.fire();
    return true;
  }

  if (view.onDidChangeSelection) subscriptions.push(view.onDidChangeSelection(event => {
    const node = event.selection?.[0];
    if (!node) return;
    active = selectedSession(node);
    const generation = ++previewGeneration;
    if (node.kind === 'target' && node.session.preview) Promise.resolve().then(async () => {
      if (generation === previewGeneration) await jump(node, true);
    }).catch(reportError);
  }));
  for (const [name, action] of Object.entries({group, preview, pin, rerun, jump, close, options})) {
    subscriptions.push(vscode.commands.registerCommand(COMMANDS[name], async (...args) => {
      try { return await action(...args); }
      catch (error) { reportError(error); return null; }
    }));
  }
  return {present, rerun, options, group, pin, preview, jump, close, hasSession: () => !!active,
    getChildren: provider.getChildren,
    dispose() { if (disposed) return; disposed = true; previewGeneration++; for (const item of subscriptions) item.dispose(); }};
}

module.exports = {VIEW_ID, COMMANDS, GROUPS, buildGroups, createUsageResultsView, desktopUsages};
