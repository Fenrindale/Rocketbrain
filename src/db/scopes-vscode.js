'use strict';

const { normalizeScopes, matchesScope } = require('./scopes-model');

const STORAGE_KEY = 'rocketbrain.database.fileScopes.v1';
const COMMANDS = Object.freeze({
  state: 'rocketbrain.db.fileScopesState',
  save: 'rocketbrain.db.saveFileScopes',
  matches: 'rocketbrain.db.fileScopeMatches',
});

function registerDataGripFileScopes(context, vscode, { getMode = () => 'datagrip' } = {}) {
  const changes = new vscode.EventEmitter();
  const subscriptions = [changes];
  let disposed = false;
  let value = context.workspaceState?.get(STORAGE_KEY);
  let revision = Number.isSafeInteger(value?.revision) && value.revision >= 0 ? value.revision : 0;
  let scopes = [];
  let problem = '';
  let writeTail = Promise.resolve();
  try { scopes = normalizeScopes(value?.scopes || []); }
  catch { problem = 'Saved file scopes are invalid. Review Appearance & Behavior > Scopes.'; }
  const snapshot = () => ({ revision, scopes: scopes.map(row => ({ ...row })), problem });
  const saveNow = async (next, expectedRevision) => {
    // IntelliJ IDEA and DataGrip both have Settings › Appearance & Behavior › Scopes (orig-idea/settings-scopes-0283.png).
    if (disposed || !['datagrip', 'intellij'].includes(getMode()) || !vscode.workspace.isTrusted) {
      throw Error('Open a trusted project to edit file scopes.');
    }
    if (!context.workspaceState?.update) throw Error('Project-local storage is unavailable.');
    if (expectedRevision !== revision) throw Error('File scopes changed. Reopen Settings and review the current scopes.');
    const normalized = normalizeScopes(next);
    const nextRevision = revision + 1;
    await context.workspaceState.update(STORAGE_KEY, { revision: nextRevision, scopes: normalized });
    scopes = normalized; revision = nextRevision; problem = '';
    changes.fire(snapshot());
    return snapshot();
  };
  const save = async (next, expectedRevision) => {
    const requested = normalizeScopes(next);
    const pending = writeTail.then(() => saveNow(requested, expectedRevision));
    writeTail = pending.then(() => undefined, () => undefined);
    return pending;
  };
  subscriptions.push(vscode.commands.registerCommand(COMMANDS.state, snapshot));
  subscriptions.push(vscode.commands.registerCommand(COMMANDS.save, save));
  subscriptions.push(vscode.commands.registerCommand(COMMANDS.matches, request => {
    if (disposed || !request || request.expectedRevision !== revision ||
        typeof request.scopeId !== 'string' || typeof request.relativePath !== 'string') return undefined;
    const scope = scopes.find(row => row.id === request.scopeId);
    return scope ? matchesScope(scope, request.relativePath) : undefined;
  }));
  const result = { snapshot, save, onDidChange: changes.event,
    dispose() { disposed = true; for (const item of subscriptions) item.dispose(); } };
  context.subscriptions.push(result);
  return result;
}

module.exports = { STORAGE_KEY, COMMANDS, registerDataGripFileScopes };
