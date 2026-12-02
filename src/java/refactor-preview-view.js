'use strict';

const path = require('node:path');

const VIEW_ID = 'rocketbrain.java.refactorPreview';
const PANEL_COMMAND = 'workbench.view.extension.rocketbrain-find-panel';
const COMMANDS = Object.freeze({
  diff: 'rocketbrain.java.refactorPreview.diff',
  toggle: 'rocketbrain.java.refactorPreview.toggle',
  verifySelection: 'rocketbrain.java.refactorPreview.verifySelection',
  apply: 'rocketbrain.java.refactorPreview.apply',
  cancel: 'rocketbrain.java.refactorPreview.cancel',
  close: 'rocketbrain.java.refactorPreview.close',
  undo: 'rocketbrain.java.refactorPreview.undo'
});

function editLabel(edit) {
  const location = `${edit.range.start.line + 1}:${edit.range.start.character + 1}`;
  const replacement = edit.newText.replace(/\s+/gu, ' ').slice(0, 72);
  return `${location}  ${replacement || '(remove)'}`;
}

function createRefactorPreviewView(vscode, actions) {
  if (!vscode.window?.createTreeView || !vscode.TreeItem || !vscode.EventEmitter || !vscode.commands?.registerCommand) return null;
  const changed = new vscode.EventEmitter(), sessions = [];
  const states = vscode.TreeItemCollapsibleState;
  let active, disposed = false;
  const provider = {
    onDidChangeTreeData: changed.event,
    getChildren(node) {
      if (!node) return [...sessions].reverse();
      if (node.kind === 'session') {
        const files = node.plan.documents.map((file, index) => ({kind: 'file', session: node, file, index}));
        const operations = node.plan.resourceOperations.map((operation, index) => ({kind: 'resource', session: node, operation, index}));
        const comments = node.optionalGroups.map(group => ({kind: 'optional', session: node, group}));
        return [...files, ...operations,
          ...(comments.length ? [{kind: 'group', session: node, label: 'Optional TODO / NOTE usages', children: comments}] : [])];
      }
      if (node.kind === 'file') return node.file.edits.map((edit, index) => ({kind: 'edit', session: node.session,
        fileIndex: node.index, edit, index}));
      return node.children || [];
    },
    getTreeItem(node) {
      if (node.kind === 'session') {
        const item = new vscode.TreeItem(node.plan.title, states.Expanded);
        item.description = node.stage === 'pending' ?
          `${node.plan.documents.length} files · ${node.selectionDirty ? 'selection needs review' : 'ready'}` : node.stage;
        item.tooltip = [...node.plan.warnings, `Review expires ${new Date(node.plan.expiresAt).toLocaleTimeString()}`].join('\n');
        item.contextValue = node.stage === 'pending' ? 'rocketbrain.refactor.pending' : 'rocketbrain.refactor.applied';
        return item;
      }
      if (node.kind === 'group') return new vscode.TreeItem(node.label, states.Expanded);
      if (node.kind === 'file') {
        const uri = vscode.Uri.parse(node.file.uri);
        const item = new vscode.TreeItem(path.basename(uri.fsPath), states.Collapsed);
        item.description = `${node.file.edits.length} required edits · ${uri.fsPath}`;
        item.contextValue = 'rocketbrain.refactor.file';
        item.command = {command: COMMANDS.diff, title: 'Show Diff', arguments: [node]};
        return item;
      }
      if (node.kind === 'edit') {
        const item = new vscode.TreeItem(editLabel(node.edit), states.None);
        item.description = 'required';
        item.contextValue = 'rocketbrain.refactor.edit';
        item.command = {command: COMMANDS.diff, title: 'Show Diff', arguments: [node]};
        return item;
      }
      if (node.kind === 'optional') {
        const uri = vscode.Uri.parse(node.group.uri);
        const item = new vscode.TreeItem(path.basename(uri.fsPath), states.None);
        item.description = `${node.group.count} comment usages · ${node.session.selected.has(node.group.id) ? 'included' : 'excluded'}`;
        item.tooltip = uri.fsPath;
        item.contextValue = node.session.selectionLocked ? 'rocketbrain.refactor.optionalLocked' : 'rocketbrain.refactor.optional';
        if (vscode.TreeItemCheckboxState && !node.session.selectionLocked) item.checkboxState = node.session.selected.has(node.group.id) ?
          vscode.TreeItemCheckboxState.Checked : vscode.TreeItemCheckboxState.Unchecked;
        return item;
      }
      const operation = node.operation;
      const uri = vscode.Uri.parse(operation.uri);
      const label = operation.kind === 'create' ? 'Create' : operation.kind === 'delete' ? 'Delete' : 'Move';
      const item = new vscode.TreeItem(`${label} ${path.basename(uri.fsPath)}`, states.None);
      item.description = 'required';
      item.tooltip = operation.newUri ? `${uri.fsPath} → ${vscode.Uri.parse(operation.newUri).fsPath}` : uri.fsPath;
      item.contextValue = 'rocketbrain.refactor.resource';
      return item;
    }
  };
  const view = vscode.window.createTreeView(VIEW_ID, {treeDataProvider: provider, showCollapseAll: true});
  const subscriptions = [view, changed];
  const current = node => node?.session || (node?.kind === 'session' ? node : undefined) ||
    view.selection?.[0]?.session || (view.selection?.[0]?.kind === 'session' ? view.selection[0] : undefined) || active;
  const reportError = error => void vscode.window.showErrorMessage('Refactoring Preview: ' + error.message);
  const setStage = async session => {
    await vscode.commands.executeCommand('setContext', 'rocketbrain.java.refactorPreviewActive', !!session);
    await vscode.commands.executeCommand('setContext', 'rocketbrain.java.refactorPreviewPending', session?.stage === 'pending');
    await vscode.commands.executeCommand('setContext', 'rocketbrain.java.refactorPreviewApplied',
      session?.stage === 'applied' && !!session.result?.undoAvailable);
  };
  const notify = () => {changed.fire(); void setStage(active).catch(reportError);};

  async function present(plan) {
    if (disposed) throw Error('The Refactoring Preview is closed.');
    const session = {kind: 'session', plan, stage: 'pending', selected: new Set(),
      optionalGroups: plan.optionalCommentGroups || [], selectionDirty: false, selectionLocked: false};
    session.completion = new Promise(resolve => {session.resolve = resolve;});
    sessions.push(session);
    active = session;
    try {
      changed.fire();
      await setStage(session);
      await vscode.commands.executeCommand(PANEL_COMMAND);
      await view.reveal?.(session, {focus: true, expand: true});
    } catch (error) {
      actions.removePlan(plan.id);
      sessions.splice(sessions.indexOf(session), 1);
      active = sessions.at(-1);
      notify();
      session.resolve({state: 'cancelled', id: plan.id});
      throw error;
    }
    return session.completion;
  }

  async function diff(node) {
    const session = current(node);
    if (!session || session.stage !== 'pending') throw Error('Choose a current refactoring preview.');
    const index = node?.kind === 'file' ? node.index : node?.kind === 'edit' ? node.fileIndex : undefined;
    if (index === undefined) throw Error('Select a changed file or usage to view its diff.');
    active = session;
    await actions.validate(session.plan.id);
    await actions.openDiff(session.plan, index);
    return session.plan.documents[index];
  }

  function toggle(node, checked) {
    const session = current(node);
    if (node?.kind !== 'optional' || !session || session.stage !== 'pending' || session.selectionLocked) {
      throw Error('Only optional comment usages can be included or excluded. Required code edits remain selected.');
    }
    const include = checked === undefined ? !session.selected.has(node.group.id) : !!checked;
    if (include) session.selected.add(node.group.id);
    else session.selected.delete(node.group.id);
    session.selectionDirty = true;
    active = session;
    notify();
    return include;
  }

  async function verifySelection(node) {
    const session = current(node);
    if (!session || session.stage !== 'pending') throw Error('Choose a current refactoring preview.');
    if (!session.selectionDirty) {
      await actions.validate(session.plan.id);
      const index = session.plan.documents.findIndex(file => !file.binary && file.edits.length);
      if (index >= 0) await actions.openDiff(session.plan, index);
      return session.plan;
    }
    const oldId = session.plan.id;
    // The planner creates a new guarded plan and verifies every required edit.
    // Its existing selection API consumes the previous plan even on failure.
    try {
      const plan = await actions.selectOptionalComments(oldId, [...session.selected]);
      session.plan = plan;
      session.selectionDirty = false;
      session.selectionLocked = true;
      active = session;
      notify();
      const index = plan.documents.findIndex(file => !file.binary && file.edits.length);
      if (index >= 0) await actions.openDiff(plan, index);
      return plan;
    } catch (error) {
      session.stage = 'invalid';
      session.resolve({state: 'cancelled', id: oldId, reason: error.message});
      notify();
      throw error;
    }
  }

  async function apply(node) {
    const session = current(node);
    if (!session || session.stage !== 'pending') throw Error('Choose a current refactoring preview.');
    if (session.selectionDirty) throw Error('Selection changed. Use Preview Selected to rebuild and validate the plan before applying.');
    await actions.validate(session.plan.id);
    const result = await actions.apply(session.plan.id);
    session.stage = result.state;
    session.result = result;
    active = session;
    session.resolve(result);
    notify();
    return result;
  }

  function cancel(node) {
    const session = current(node);
    if (!session || session.stage !== 'pending') return false;
    actions.removePlan(session.plan.id);
    session.stage = 'cancelled';
    const result = {state: 'cancelled', id: session.plan.id};
    session.resolve(result);
    sessions.splice(sessions.indexOf(session), 1);
    active = sessions.at(-1);
    notify();
    return true;
  }

  function close(node) {
    const session = current(node);
    if (!session) return false;
    if (session.stage === 'pending') return cancel(session);
    const index = sessions.indexOf(session);
    if (index < 0) return false;
    sessions.splice(index, 1);
    if (active === session) active = sessions.at(-1);
    notify();
    return true;
  }

  async function undo(node) {
    const session = current(node);
    if (!session || session.stage !== 'applied' || !session.result.undoAvailable) {
      throw Error('This refactoring has no guarded text undo. Use normal Undo or the deletion restoration action where available.');
    }
    const result = await actions.undo(session.plan.id);
    session.stage = result.state;
    active = session;
    notify();
    return result;
  }

  if (view.onDidChangeSelection) subscriptions.push(view.onDidChangeSelection(event => {
    active = current(event.selection?.[0]);
    notify();
  }));
  if (view.onDidChangeCheckboxState) subscriptions.push(view.onDidChangeCheckboxState(event => {
    for (const [node, state] of event.items || []) {
      try {toggle(node, state === vscode.TreeItemCheckboxState.Checked);}
      catch (error) {reportError(error);changed.fire();}
    }
  }));
  for (const [name, action] of Object.entries({diff, toggle, verifySelection, apply, cancel, close, undo})) {
    subscriptions.push(vscode.commands.registerCommand(COMMANDS[name], async (...args) => {
      try {return await action(...args);}
      catch (error) {reportError(error);return null;}
    }));
  }
  return {present, diff, toggle, verifySelection, apply, cancel, close, undo, getChildren: provider.getChildren,
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const session of sessions) if (session.stage === 'pending') {
        actions.removePlan(session.plan.id);
        session.resolve({state: 'cancelled', id: session.plan.id});
      }
      sessions.length = 0;
      active = undefined;
      void setStage(undefined).catch(() => {});
      for (const item of subscriptions) item.dispose();
    }};
}

module.exports = {VIEW_ID, COMMANDS, editLabel, createRefactorPreviewView};
